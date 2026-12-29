from collections.abc import Sequence
from datetime import datetime, time, timedelta, timezone
from typing import Any
from uuid import UUID

from sqlalchemy import ColumnElement, and_, exists, func, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, aliased, joinedload

from app.models.project import Project
from app.models.task import Task
from app.models.task_structure import TaskDependency, TaskSubtask
from app.models.user import User
from app.models.workspace import Workspace
from app.models.workspace_member import WorkspaceMember
from app.schemas.task import (
    TaskCreate,
    TaskListParams,
    TaskSubtaskWrite,
    TaskUpdate,
)


UPCOMING_WINDOW = timedelta(days=7)
UPDATABLE_FIELDS = (
    "title",
    "description",
    "status",
    "priority",
    "due_date",
    "start_date",
    "estimated_hours",
    "milestone_id",
)


def blocked_expression() -> ColumnElement[bool]:
    """An open task waiting for at least one active, unfinished prerequisite."""

    prerequisite = aliased(Task)
    return and_(
        ~Task.status_is_completed,
        exists()
        .where(
            TaskDependency.task_id == Task.id,
            TaskDependency.depends_on_task_id == prerequisite.id,
            prerequisite.deleted_at.is_(None),
            ~prerequisite.status_is_completed,
        )
        .correlate(Task),
    )


class TaskRepository:
    """Persistence operations for owner-scoped tasks."""

    def __init__(self, session: Session) -> None:
        self.session = session

    def create(
        self,
        project: Project,
        data: TaskCreate,
        *,
        commit: bool = True,
    ) -> Task:
        task = Task(
            title=data.title,
            description=data.description,
            status=data.status,
            priority=data.priority,
            due_date=data.due_date,
            start_date=data.start_date,
            estimated_hours=data.estimated_hours,
            milestone_id=data.milestone_id,
            position=self._next_position(project.id),
            project_id=project.id,
        )
        self.set_subtasks(task, data.subtasks)
        if data.dependency_ids:
            task.prerequisites = self.list_active_in_project(
                project.id,
                data.dependency_ids,
            )
        self.session.add(task)

        if commit:
            try:
                self.session.commit()
                self.session.refresh(task)
            except SQLAlchemyError:
                self.session.rollback()
                raise
        else:
            self.session.flush()

        return task

    def _next_position(self, project_id: UUID) -> int:
        highest = self.session.scalar(
            select(func.max(Task.position)).where(Task.project_id == project_id)
        )
        return int(highest or 0) + 1

    @staticmethod
    def set_subtasks(task: Task, subtasks: Sequence[TaskSubtaskWrite]) -> None:
        task.subtasks = [
            TaskSubtask(title=item.title, is_done=item.is_done, position=position)
            for position, item in enumerate(subtasks)
        ]

    def list_active_in_project(
        self,
        project_id: UUID,
        task_ids: Sequence[UUID],
    ) -> list[Task]:
        if not task_ids:
            return []
        return list(
            self.session.scalars(
                select(Task).where(
                    Task.id.in_(task_ids),
                    Task.project_id == project_id,
                    Task.deleted_at.is_(None),
                )
            ).all()
        )

    def lock_dependency_graph(self, project_id: UUID) -> list[tuple[UUID, UUID]]:
        """Serialize graph changes for a project and return (task, prerequisite)."""

        self.session.execute(
            select(Project.id).where(Project.id == project_id).with_for_update()
        )
        rows = self.session.execute(
            select(TaskDependency.task_id, TaskDependency.depends_on_task_id)
            .join(Task, Task.id == TaskDependency.task_id)
            .where(Task.project_id == project_id)
        ).all()
        return [(row[0], row[1]) for row in rows]

    def commit(self) -> None:
        try:
            self.session.commit()
        except SQLAlchemyError:
            self.session.rollback()
            raise

    def rollback(self) -> None:
        self.session.rollback()

    def get_by_id_for_owner(
        self,
        task_id: UUID,
        owner: User,
    ) -> Task | None:
        statement = (
            select(Task)
            .join(Project, Task.project_id == Project.id)
            .join(Workspace, Project.workspace_id == Workspace.id)
            .where(
                Task.id == task_id,
                Workspace.owner_id == owner.id,
                Task.deleted_at.is_(None),
                Project.deleted_at.is_(None),
                Workspace.deleted_at.is_(None),
            )
        )
        return self.session.scalar(statement)

    def get_by_id_for_user(self, task_id: UUID, user: User) -> Task | None:
        """Return an active task only from a workspace visible to the user."""

        statement = (
            select(Task)
            .join(Project, Task.project_id == Project.id)
            .join(Workspace, Project.workspace_id == Workspace.id)
            .join(
                WorkspaceMember,
                WorkspaceMember.workspace_id == Workspace.id,
            )
            .where(
                Task.id == task_id,
                WorkspaceMember.user_id == user.id,
                Task.deleted_at.is_(None),
                Project.deleted_at.is_(None),
                Workspace.deleted_at.is_(None),
            )
        )
        return self.session.scalar(statement)

    def list_by_project(self, project: Project) -> list[Task]:
        statement = (
            select(Task)
            .where(
                Task.project_id == project.id,
                Task.deleted_at.is_(None),
            )
            .options(joinedload(Task.project), joinedload(Task.assigned_user))
            .order_by(Task.position.asc(), Task.created_at.asc(), Task.id.asc())
        )
        return list(self.session.scalars(statement).all())

    def get_active_by_project_for_update(
        self,
        task_id: UUID,
        project: Project,
    ) -> Task | None:
        statement = (
            select(Task)
            .where(
                Task.id == task_id,
                Task.project_id == project.id,
                Task.deleted_at.is_(None),
            )
            .with_for_update()
        )
        return self.session.scalar(statement)

    def list_for_user(
        self,
        user: User,
        params: TaskListParams,
    ) -> tuple[list[Task], int]:
        """List active tasks from all workspaces visible to the current member."""

        filters = [
            WorkspaceMember.user_id == user.id,
            Workspace.deleted_at.is_(None),
            Project.deleted_at.is_(None),
            Task.deleted_at.is_(None),
        ]
        if params.search is not None:
            pattern = f"%{params.search}%"
            filters.append(
                or_(
                    func.unaccent(Task.title).ilike(func.unaccent(pattern)),
                    func.unaccent(Task.description).ilike(func.unaccent(pattern)),
                )
            )
        if params.status is not None:
            filters.append(Task.status == params.status)
        if params.priority is not None:
            filters.append(Task.priority == params.priority)
        if params.project_id is not None:
            filters.append(Task.project_id == params.project_id)
        if params.workspace_id is not None:
            filters.append(Project.workspace_id == params.workspace_id)

        if params.milestone_id is not None:
            filters.append(Task.milestone_id == params.milestone_id)
        if params.assigned_user_id is not None:
            filters.append(Task.assigned_user_id == params.assigned_user_id)
        if params.unassigned:
            filters.append(Task.assigned_user_id.is_(None))
        if params.completed is not None:
            completed: ColumnElement[bool] = Task.status_is_completed.expression
            filters.append(completed if params.completed else ~completed)
        if params.blocked:
            filters.append(blocked_expression())
        if params.due is not None:
            # Due dates are calendar days: a task is late from the following day.
            today = params.today or datetime.now(timezone.utc).date()
            day_start = datetime.combine(today, time.min, tzinfo=timezone.utc)
            day_end = day_start + timedelta(days=1)
            filters.append(~Task.status_is_completed)
            if params.due == "overdue":
                filters.append(Task.due_date < day_start)
            elif params.due == "today":
                filters.extend([Task.due_date >= day_start, Task.due_date < day_end])
            else:
                filters.extend(
                    [
                        Task.due_date >= day_end,
                        Task.due_date < day_end + UPCOMING_WINDOW,
                    ]
                )

        base = (
            select(Task)
            .join(Project, Task.project_id == Project.id)
            .join(Workspace, Project.workspace_id == Workspace.id)
            .join(
                WorkspaceMember,
                WorkspaceMember.workspace_id == Workspace.id,
            )
        )
        total_statement = select(func.count()).select_from(
            base.where(*filters).subquery()
        )
        total = int(self.session.scalar(total_statement) or 0)

        sort_columns: dict[str, Any] = {
            "created_at": Task.created_at,
            "updated_at": Task.updated_at,
            "title": Task.title,
            "due_date": Task.due_date,
            "priority": Task.priority,
            "position": Task.position,
        }
        sort_field = params.sort.removeprefix("-")
        sort_column = sort_columns[sort_field]
        sort_expression = (
            sort_column.desc() if params.sort.startswith("-") else sort_column.asc()
        ).nulls_last()
        statement = (
            base.where(*filters)
            .options(joinedload(Task.project), joinedload(Task.assigned_user))
            .order_by(sort_expression, Task.position.asc(), Task.id.asc())
            .offset(params.skip)
            .limit(params.limit)
        )
        return list(self.session.scalars(statement).unique().all()), total

    def update(
        self,
        task: Task,
        data: TaskUpdate,
        *,
        commit: bool = True,
    ) -> Task:
        updates = data.model_dump(exclude_unset=True)
        for field in UPDATABLE_FIELDS:
            if field in updates:
                setattr(task, field, updates[field])

        if commit:
            try:
                self.session.commit()
                self.session.refresh(task)
            except SQLAlchemyError:
                self.session.rollback()
                raise
        else:
            self.session.flush()

        return task

    def assign(
        self,
        task: Task,
        assigned_user: User,
        *,
        commit: bool = True,
    ) -> Task:
        task.assigned_user_id = assigned_user.id
        if commit:
            try:
                self.session.commit()
                self.session.refresh(task)
            except SQLAlchemyError:
                self.session.rollback()
                raise
        else:
            self.session.flush()
        return task

    def unassign(self, task: Task) -> Task:
        task.assigned_user_id = None
        try:
            self.session.commit()
            self.session.refresh(task)
        except SQLAlchemyError:
            self.session.rollback()
            raise
        return task

    def delete(self, task: Task) -> None:
        task.deleted_at = datetime.now(timezone.utc)
        try:
            self.session.commit()
            self.session.refresh(task)
        except SQLAlchemyError:
            self.session.rollback()
            raise
