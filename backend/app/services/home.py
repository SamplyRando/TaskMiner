from datetime import date, datetime, timezone
from typing import Literal
from uuid import UUID

from app.models.user import User
from app.schemas.home import HomeRead, HomeTaskGroup
from app.schemas.project import ProjectListParams
from app.schemas.task import TaskListParams
from app.services.project import ProjectService
from app.services.task import TaskService


HOME_TASK_LIMIT = 5
HOME_PROJECT_LIMIT = 4


class HomeService:
    """Compose the daily overview from the existing, permission-scoped lists."""

    def __init__(
        self,
        project_service: ProjectService,
        task_service: TaskService,
    ) -> None:
        self.project_service = project_service
        self.task_service = task_service

    def get_home(self, user: User, workspace_id: UUID, today: date | None) -> HomeRead:
        day = today or datetime.now(timezone.utc).date()
        projects = self.project_service.list_projects(
            user,
            ProjectListParams(
                workspace_id=workspace_id,
                sort="-updated_at",
                limit=HOME_PROJECT_LIMIT,
            ),
        )
        return HomeRead(
            projects=projects.items,
            project_total=projects.total,
            overdue=self._group(user, workspace_id, day, "overdue"),
            today=self._group(user, workspace_id, day, "today"),
            upcoming=self._group(user, workspace_id, day, "upcoming"),
        )

    def _group(
        self,
        user: User,
        workspace_id: UUID,
        today: date,
        due: Literal["overdue", "today", "upcoming"],
    ) -> HomeTaskGroup:
        page = self.task_service.list_tasks(
            user,
            TaskListParams(
                workspace_id=workspace_id,
                due=due,
                today=today,
                sort="due_date",
                limit=HOME_TASK_LIMIT,
            ),
        )
        return HomeTaskGroup(items=page.items, total=page.total)
