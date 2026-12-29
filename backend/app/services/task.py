from collections.abc import Sequence
from uuid import UUID

from app.core.events import (
    ActivityEventType,
    ActivityResourceType,
    DomainEvent,
    publish,
)
from app.models.project import Project
from app.models.task import Task, TaskStatus
from app.models.user import User
from app.repositories.project import ProjectRepository
from app.repositories.task import TaskRepository
from app.schemas.pagination import PaginatedResponse
from app.schemas.task import (
    TaskCreate,
    TaskListParams,
    TaskRead,
    TaskSubtaskWrite,
    TaskUpdate,
)
from app.services.permission import PermissionService


class TaskProjectNotFoundError(Exception):
    """Raised when a task's parent project is inaccessible."""


class TaskNotFoundError(Exception):
    """Raised when a task is inaccessible to the requested owner."""


class TaskStatusInvalidError(Exception):
    """Raised when a status does not belong to the task's project workflow."""


class TaskStructureError(Exception):
    """Raised when dates, a milestone, or a dependency break project coherence."""

    def __init__(self, code: str, message: str) -> None:
        self.code = code
        self.message = message
        super().__init__(message)

    def as_detail(self) -> dict[str, str]:
        return {"code": self.code, "message": self.message}


def creates_cycle(
    edges: Sequence[tuple[UUID, UUID]],
    task_id: UUID,
    prerequisite_ids: Sequence[UUID],
) -> bool:
    """Tell whether task_id is reachable from one of its future prerequisites."""

    graph: dict[UUID, list[UUID]] = {}
    for source, target in edges:
        if source != task_id:
            graph.setdefault(source, []).append(target)
    pending = list(prerequisite_ids)
    visited: set[UUID] = set()
    while pending:
        current = pending.pop()
        if current == task_id:
            return True
        if current not in visited:
            visited.add(current)
            pending.extend(graph.get(current, []))
    return False


class TaskService:
    """Application service for task-related use cases."""

    def __init__(
        self,
        repository: TaskRepository,
        project_repository: ProjectRepository,
        permission_service: PermissionService,
    ) -> None:
        self.repository = repository
        self.project_repository = project_repository
        self.permission_service = permission_service

    def create_task(
        self,
        owner: User,
        project_id: UUID,
        data: TaskCreate,
    ) -> Task:
        project = self._get_accessible_project(owner, project_id)
        self.permission_service.require_task_management(owner, project.workspace_id)
        data = self._validated_data(project, data)
        self._require_milestone(project, data.milestone_id)
        self._active_prerequisites(project, data.dependency_ids)
        task = self.repository.create(project, data)
        publish(self.task_created_event(owner, project, task))
        return task

    def stage_task(
        self,
        actor: User,
        project: Project,
        data: TaskCreate,
        *,
        source: str,
    ) -> tuple[Task, DomainEvent]:
        """Stage a task and its event inside a caller-owned transaction."""

        task = self.repository.create(
            project,
            self._validated_data(project, data),
            commit=False,
        )
        return task, self.task_created_event(
            actor,
            project,
            task,
            source=source,
        )

    @staticmethod
    def task_created_event(
        actor: User,
        project: Project,
        task: Task,
        *,
        source: str | None = None,
    ) -> DomainEvent:
        metadata = {
            "project_id": str(project.id),
            "title": task.title,
        }
        if source is not None:
            metadata["source"] = source
        return DomainEvent(
            event_type=ActivityEventType.TASK_CREATED,
            resource_type=ActivityResourceType.TASK,
            workspace_id=project.workspace_id,
            resource_id=task.id,
            actor_id=actor.id,
            new_values={
                "description": task.description,
                "due_date": (
                    task.due_date.isoformat() if task.due_date is not None else None
                ),
                "priority": task.priority.value,
                "status": task.status,
                "title": task.title,
            },
            metadata=metadata,
        )

    def list_project_tasks(self, owner: User, project_id: UUID) -> list[Task]:
        project = self._get_accessible_project(owner, project_id)
        return self.repository.list_by_project(project)

    def list_tasks(
        self,
        owner: User,
        params: TaskListParams,
    ) -> PaginatedResponse[TaskRead]:
        tasks, total = self.repository.list_for_user(owner, params)
        return PaginatedResponse[TaskRead](
            items=[TaskRead.model_validate(task) for task in tasks],
            total=total,
            skip=params.skip,
            limit=params.limit,
        )

    def get_task(self, owner: User, task_id: UUID) -> Task:
        task = self.repository.get_by_id_for_user(task_id, owner)
        if task is None:
            raise TaskNotFoundError
        return task

    def update_task(
        self,
        owner: User,
        task_id: UUID,
        data: TaskUpdate,
    ) -> Task:
        task = self.repository.get_by_id_for_user(task_id, owner)
        if task is None:
            raise TaskNotFoundError
        self.permission_service.require_task_management(
            owner,
            task.project.workspace_id,
        )
        data = self._validated_update(task.project, data)
        self._validate_structure(task, data)
        changed_fields = data.model_fields_set
        old_values = TaskRead.model_validate(task).model_dump(
            mode="json",
            include=changed_fields,
        )
        if data.subtasks is not None:
            self.repository.set_subtasks(task, data.subtasks)
        if data.dependency_ids is not None:
            task.prerequisites = self._active_prerequisites(
                task.project,
                data.dependency_ids,
            )
        updated_task = self.repository.update(task, data)
        new_values = TaskRead.model_validate(updated_task).model_dump(
            mode="json",
            include=changed_fields,
        )
        publish(
            self.task_updated_event(
                owner,
                task,
                changed_fields,
                old_values,
                new_values,
            )
        )
        return updated_task

    def stage_task_update(
        self,
        actor: User,
        project: Project,
        task: Task,
        data: TaskUpdate,
        *,
        source: str,
    ) -> tuple[Task, DomainEvent]:
        """Stage an update and event inside a caller-owned transaction."""

        data = self._validated_update(project, data)
        changed_fields = data.model_fields_set
        old_values = TaskRead.model_validate(task).model_dump(
            mode="json",
            include=changed_fields,
        )
        updated_task = self.repository.update(task, data, commit=False)
        new_values = TaskRead.model_validate(updated_task).model_dump(
            mode="json",
            include=changed_fields,
        )
        return updated_task, self.task_updated_event(
            actor,
            task,
            changed_fields,
            old_values,
            new_values,
            source=source,
            project=project,
        )

    @staticmethod
    def task_updated_event(
        actor: User,
        task: Task,
        changed_fields: set[str],
        old_values: dict[str, object],
        new_values: dict[str, object],
        *,
        source: str | None = None,
        project: Project | None = None,
    ) -> DomainEvent:
        metadata: dict[str, object] = {"fields": sorted(changed_fields)}
        if source is not None:
            metadata["source"] = source
        workspace_id = (
            project.workspace_id if project is not None else task.project.workspace_id
        )
        return DomainEvent(
            event_type=ActivityEventType.TASK_UPDATED,
            resource_type=ActivityResourceType.TASK,
            workspace_id=workspace_id,
            resource_id=task.id,
            actor_id=actor.id,
            old_values=old_values,
            new_values=new_values,
            metadata=metadata,
        )

    def delete_task(self, owner: User, task_id: UUID) -> None:
        task = self.repository.get_by_id_for_user(task_id, owner)
        if task is None:
            raise TaskNotFoundError
        self.permission_service.require_task_management(
            owner,
            task.project.workspace_id,
        )
        self.repository.delete(task)
        publish(
            DomainEvent(
                event_type=ActivityEventType.TASK_DELETED,
                resource_type=ActivityResourceType.TASK,
                workspace_id=task.project.workspace_id,
                resource_id=task.id,
                actor_id=owner.id,
                old_values={
                    "description": task.description,
                    "priority": task.priority.value,
                    "status": task.status,
                    "title": task.title,
                },
                metadata={
                    "project_id": str(task.project_id),
                    "title": task.title,
                },
            )
        )

    def _get_accessible_project(self, owner: User, project_id: UUID) -> Project:
        project = self.project_repository.get_by_id_for_user(project_id, owner)
        if project is None:
            raise TaskProjectNotFoundError
        return project

    def duplicate_task(self, actor: User, task_id: UUID) -> Task:
        source = self.repository.get_by_id_for_user(task_id, actor)
        if source is None:
            raise TaskNotFoundError
        project = source.project
        self.permission_service.require_task_management(actor, project.workspace_id)
        title = f"{source.title[:247].rstrip()} (copie)"
        duplicate = self.repository.create(
            project,
            TaskCreate(
                title=title,
                description=source.description,
                status=source.status,
                priority=source.priority,
                due_date=source.due_date,
                start_date=source.start_date,
                estimated_hours=source.estimated_hours,
                milestone_id=source.milestone_id,
                dependency_ids=source.dependency_ids,
                subtasks=[
                    TaskSubtaskWrite(title=item.title) for item in source.subtasks
                ],
            ),
        )
        publish(self.task_created_event(actor, project, duplicate, source="duplicate"))
        return duplicate

    def _validate_structure(self, task: Task, data: TaskUpdate) -> None:
        changed = data.model_fields_set
        start_date = data.start_date if "start_date" in changed else task.start_date
        due_date = data.due_date if "due_date" in changed else task.due_date
        if (
            {"start_date", "due_date"} & changed
            and start_date is not None
            and due_date is not None
            and start_date.date() > due_date.date()
        ):
            raise TaskStructureError(
                "task_dates_inverted",
                "The start date must not be after the due date.",
            )
        if "milestone_id" in changed:
            self._require_milestone(task.project, data.milestone_id)
        if data.dependency_ids:
            edges = self.repository.lock_dependency_graph(task.project_id)
            if creates_cycle(edges, task.id, data.dependency_ids):
                raise TaskStructureError(
                    "task_dependency_cycle",
                    "This dependency would make tasks wait for each other.",
                )
            self._active_prerequisites(task.project, data.dependency_ids)

    @staticmethod
    def _require_milestone(project: Project, milestone_id: UUID | None) -> None:
        if milestone_id is not None and all(
            milestone.id != milestone_id for milestone in project.milestones
        ):
            raise TaskStructureError(
                "task_milestone_invalid",
                "This milestone does not belong to the project.",
            )

    def _active_prerequisites(
        self,
        project: Project,
        task_ids: Sequence[UUID],
    ) -> list[Task]:
        tasks = self.repository.list_active_in_project(project.id, task_ids)
        if len(tasks) != len(set(task_ids)):
            raise TaskStructureError(
                "task_dependency_invalid",
                "A prerequisite does not belong to the project.",
            )
        return tasks

    @staticmethod
    def _resolve_status(project: Project, requested: str) -> str:
        by_key = {status.key: status for status in project.task_statuses}
        if requested in by_key:
            return requested
        incomplete = [
            status for status in project.task_statuses if not status.is_completed
        ]
        completed = next(
            (status for status in project.task_statuses if status.is_completed),
            None,
        )
        legacy_mapping = {
            TaskStatus.TODO.value: incomplete[0].key if incomplete else None,
            TaskStatus.IN_PROGRESS.value: (
                incomplete[1].key
                if len(incomplete) > 1
                else incomplete[0].key
                if incomplete
                else None
            ),
            TaskStatus.DONE.value: completed.key if completed else None,
        }
        resolved = legacy_mapping.get(requested)
        if resolved is None:
            raise TaskStatusInvalidError
        return resolved

    def _validated_data(self, project: Project, data: TaskCreate) -> TaskCreate:
        status = self._resolve_status(project, data.status)
        return data.model_copy(update={"status": status})

    def _validated_update(self, project: Project, data: TaskUpdate) -> TaskUpdate:
        if data.status is None:
            return data
        status = self._resolve_status(project, data.status)
        return data.model_copy(update={"status": status})
