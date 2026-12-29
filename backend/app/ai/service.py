from collections.abc import Callable
from datetime import datetime, timezone
import re
from time import monotonic
from zoneinfo import ZoneInfo

from app.ai.brief_dates import extract_brief_dates
from app.ai.holidays import default_calendar
from app.ai.planner import (
    DEFAULT_TASK_HOURS,
    PlanningWindow,
    describe_schedule,
    finalize_plan,
)
from app.ai.provider import (
    AIProvider,
    AIProviderRefusalError,
    AIProviderResponseError,
    AIProviderResult,
    AIProviderUsage,
)
from app.ai.scheduler import SchedulableTask, build_schedule
from app.ai.schemas import (
    AIProjectPlanRequest,
    AIProjectPlanningContext,
    AIProjectPlanResponse,
    AIScheduledTask,
    AIScheduleRequest,
    AIScheduleResponse,
    AIWorkspaceMemberContext,
)
from app.ai.usage_service import AIUsageService
from app.models.user import User
from app.repositories.project import ProjectRepository
from app.repositories.workspace_member import WorkspaceMemberRepository
from app.services.permission import PermissionService


class AIProjectNotFoundError(Exception):
    """Raised when the requested project is unavailable in the workspace."""


# One corrective attempt, only while the user is still reasonably waiting.
MAX_GENERATION_ATTEMPTS = 2
RETRY_DEADLINE_SECONDS = 35.0


def merge_usage(
    first: AIProviderUsage | None,
    second: AIProviderUsage | None,
) -> AIProviderUsage | None:
    if first is None or second is None:
        return first or second
    return AIProviderUsage(
        input_tokens=first.input_tokens + second.input_tokens,
        output_tokens=first.output_tokens + second.output_tokens,
        total_tokens=first.total_tokens + second.total_tokens,
        cached_input_tokens=first.cached_input_tokens + second.cached_input_tokens,
        cache_write_input_tokens=(
            first.cache_write_input_tokens + second.cache_write_input_tokens
        ),
    )


class AIService:
    """Application service for provider-neutral AI planning use cases."""

    def __init__(
        self,
        provider: AIProvider,
        permission_service: PermissionService,
        project_repository: ProjectRepository,
        member_repository: WorkspaceMemberRepository,
        usage_service: AIUsageService,
        clock: Callable[[], datetime] | None = None,
    ) -> None:
        self.provider = provider
        self.permission_service = permission_service
        self.project_repository = project_repository
        self.member_repository = member_repository
        self.usage_service = usage_service
        self.clock = clock or (lambda: datetime.now(timezone.utc))

    async def generate_project_plan(
        self,
        user: User,
        request: AIProjectPlanRequest,
    ) -> AIProjectPlanResponse:
        workspace = self.permission_service.require_task_management(
            user,
            request.workspace_id,
        )
        project = None
        if request.project_id is not None:
            project = self.project_repository.get_active_by_workspace(
                request.project_id,
                workspace.id,
            )
            if project is None:
                raise AIProjectNotFoundError

        members = self.member_repository.list_active_by_workspace(workspace)
        planning_context = AIProjectPlanningContext(
            project_name=project.name if project is not None else None,
            project_description=(project.description if project is not None else None),
            # Names are personal data: only people the user already named in the brief
            # are identified to the provider.
            assignable_members=[
                AIWorkspaceMemberContext(
                    user_id=member.user_id,
                    display_name=member.user.full_name.strip(),
                    role=member.role,
                )
                for member in members
                if _is_mentioned(member.user.full_name, request.prompt)
            ],
            today=self.clock().astimezone(ZoneInfo(request.timezone)).date(),
            team_size=max(1, len(members)),
        )

        return await self.usage_service.run_generation(
            user=user,
            workspace_id=workspace.id,
            workspace_owner_id=workspace.owner_id,
            operation_type="project_plan",
            provider=self.provider,
            generate=lambda: self._generate(request, planning_context),
        )

    async def _generate(
        self,
        request: AIProjectPlanRequest,
        context: AIProjectPlanningContext,
    ) -> AIProviderResult[AIProjectPlanResponse]:
        """Generate, repair and date a plan, with one bounded corrective attempt."""

        assert context.today is not None
        started = monotonic()
        usage: AIProviderUsage | None = None
        for attempt in range(1, MAX_GENERATION_ATTEMPTS + 1):
            try:
                result = await self.provider.generate_project_plan(request, context)
                usage = merge_usage(usage, result.usage)
                plan = finalize_plan(
                    result.value,
                    window=PlanningWindow(
                        today=context.today,
                        start=request.start_date,
                        target=request.target_date,
                    ),
                    brief_dates=extract_brief_dates(request.prompt, context.today),
                    team_size=context.team_size,
                    allowed_assignee_ids=frozenset(
                        member.user_id for member in context.assignable_members
                    ),
                    holidays=(
                        request.holiday_calendar or default_calendar(request.timezone)
                    ),
                )
                return AIProviderResult(value=plan, usage=usage)
            except AIProviderResponseError as error:
                usage = merge_usage(usage, error.usage)
                error.usage = usage
                if (
                    isinstance(error, AIProviderRefusalError)
                    or attempt == MAX_GENERATION_ATTEMPTS
                    or monotonic() - started > RETRY_DEADLINE_SECONDS
                ):
                    raise
                context = context.model_copy(
                    update={"previous_attempt_error": str(error) or "invalid_response"}
                )
        raise AIProviderResponseError("unreachable")

    def schedule_plan(
        self,
        user: User,
        request: AIScheduleRequest,
    ) -> AIScheduleResponse:
        """Recompute the dates of a reviewed draft; no provider, no quota."""

        workspace = self.permission_service.require_task_management(
            user,
            request.workspace_id,
        )
        team_size = request.team_size or max(
            1,
            len(self.member_repository.list_active_by_workspace(workspace)),
        )
        schedule = build_schedule(
            [
                SchedulableTask(
                    order=task.order,
                    hours=task.estimated_hours or DEFAULT_TASK_HOURS,
                    depends_on=tuple(task.depends_on),
                    fixed_due_date=task.fixed_due_date,
                    duration_days=task.duration_days,
                )
                for task in request.tasks
            ],
            start=request.start_date,
            target=request.target_date,
            team_size=team_size,
            holidays=request.holiday_calendar,
        )
        return AIScheduleResponse(
            tasks=[
                AIScheduledTask(order=order, start_date=item.start, due_date=item.due)
                for order, item in sorted(schedule.tasks.items())
            ],
            schedule=describe_schedule(
                schedule,
                request.target_date,
                sum(
                    task.estimated_hours or DEFAULT_TASK_HOURS for task in request.tasks
                ),
                team_size,
                request.holiday_calendar,
            ),
        )


def _is_mentioned(full_name: str | None, brief: str) -> bool:
    parts = (full_name or "").split()
    return bool(parts) and any(
        re.search(rf"\b{re.escape(part)}\b", brief, re.IGNORECASE) is not None
        for part in parts
        if len(part) > 2
    )
