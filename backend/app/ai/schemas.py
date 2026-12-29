from datetime import date, datetime
import hashlib
import json
from typing import Annotated, Literal, Self
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

from app.ai.holidays import HolidayCalendarCode
from app.models.task import TaskPriority, TaskStatus
from app.models.workspace_member import WorkspaceMemberRole
from app.schemas.project import ProjectCreate
from app.schemas.task import STATUS_PATTERN, TaskCreate


class AICapabilitiesResponse(BaseModel):
    """Safe provider metadata exposed to authenticated clients."""

    model_config = ConfigDict(extra="forbid")

    project_planning: bool = True
    project_editing: bool = True
    provider: Literal["mock", "openai"]
    provider_label: str


class AIWorkspaceUsageResponse(BaseModel):
    """Current UTC-month AI usage visible to workspace administrators."""

    model_config = ConfigDict(extra="forbid")

    period_start: datetime
    period_end: datetime
    request_limit: int = Field(gt=0)
    requests_used: int = Field(ge=0)
    requests_remaining: int = Field(ge=0)
    successful_requests: int = Field(ge=0)
    failed_requests: int = Field(ge=0)
    input_tokens: int = Field(ge=0)
    output_tokens: int = Field(ge=0)
    total_tokens: int = Field(ge=0)
    estimated_cost_usd: float = Field(ge=0)
    pricing_configured: bool
    average_latency_ms: int | None = Field(default=None, ge=0)


class AIProjectPlanRequest(BaseModel):
    """Validated context used to generate a transient project-plan draft."""

    model_config = ConfigDict(extra="forbid")

    workspace_id: UUID
    project_id: UUID | None = None
    prompt: str = Field(min_length=10, max_length=5_000)
    target_date: date | None = None
    start_date: date | None = None
    timezone: str = Field(default="Europe/Paris", max_length=64)
    # Null follows the user's timezone.
    holiday_calendar: HolidayCalendarCode | None = None

    @field_validator("timezone")
    @classmethod
    def known_timezone(cls, value: str) -> str:
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError, OSError) as exc:
            raise ValueError("timezone must be a valid IANA name") from exc
        return value

    @model_validator(mode="after")
    def coherent_dates(self) -> Self:
        if (
            self.start_date is not None
            and self.target_date is not None
            and self.start_date > self.target_date
        ):
            raise ValueError("start_date must not be after target_date")
        return self

    @field_validator("prompt", mode="before")
    @classmethod
    def trim_prompt(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip()
        return value


ShortText = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=255),
]
LongText = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=500),
]


class AIGeneratedTask(BaseModel):
    """One task suggestion in a generated project-plan draft."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(
        min_length=1,
        max_length=255,
        description=(
            "A specific, imperative action naming the concrete work to perform; "
            "never a vague coordination placeholder."
        ),
    )
    description: str | None = Field(
        default=None,
        max_length=5_000,
        description=(
            "A concise execution brief stating the objective, expected deliverable, "
            "and observable success criterion when appropriate. Prefer a clearly "
            "identified, context-specific recommendation over a placeholder whenever "
            "an operational choice is open. Include useful relative timing when no "
            "absolute schedule is grounded. Include providers, contacts, URLs, "
            "prices, or external facts only when explicitly present in supplied "
            "context; otherwise identify only the genuinely missing factual decision "
            "as to confirm, in the user's language."
        ),
    )
    priority: TaskPriority
    status: TaskStatus = TaskStatus.TODO
    suggested_due_date: date | None = Field(
        default=None,
        description=(
            "Null, unless the brief itself fixes this task on a precise calendar "
            "day. TaskMiner computes every other date from estimates and "
            "dependencies."
        ),
    )
    suggested_start_date: date | None = Field(
        default=None,
        description="Always null: TaskMiner computes it.",
    )
    estimated_hours: int | None = Field(
        default=None,
        ge=1,
        le=2_000,
        description="Realistic effort in working hours for one person.",
    )
    duration_days: int | None = Field(
        default=None,
        ge=1,
        le=250,
        description=(
            "Elapsed working days when waiting for somebody else lasts longer than "
            "the effort: printing, delivery, administrative approval, recruitment, "
            "app store review. Otherwise null."
        ),
    )
    subtasks: list[ShortText] = Field(
        default_factory=list,
        max_length=10,
        description=(
            "Two to six concrete checklist steps when the task has several parts; "
            "otherwise empty."
        ),
    )
    milestone: str | None = Field(
        default=None,
        max_length=255,
        description="Exact name of the milestone that closes this task's phase.",
    )
    order: int = Field(ge=1)
    depends_on: list[int] = Field(default_factory=list)
    suggested_assignee_id: UUID | None = Field(
        default=None,
        description=(
            "A user_id selected only from available_members when the context "
            "supports the assignment; otherwise null."
        ),
    )


class AIWorkspaceMemberContext(BaseModel):
    """Minimal active-member context safe to send to an AI provider."""

    model_config = ConfigDict(extra="forbid")

    user_id: UUID
    display_name: str = Field(min_length=1, max_length=255)
    role: WorkspaceMemberRole


class AIProjectPlanningContext(BaseModel):
    """Server-owned context used for assignment suggestions."""

    model_config = ConfigDict(extra="forbid")

    project_name: str | None = Field(default=None, min_length=1, max_length=255)
    project_description: str | None = Field(default=None, max_length=5_000)
    assignable_members: list[AIWorkspaceMemberContext]
    today: date | None = None
    team_size: int = Field(default=1, ge=1)
    previous_attempt_error: str | None = Field(default=None, max_length=100)


class AIGeneratedMilestone(BaseModel):
    """One milestone suggestion in a generated project-plan draft."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(
        min_length=1,
        max_length=255,
        description="Verifiable outcome that closes the phase.",
    )
    phase: str | None = Field(
        default=None,
        max_length=255,
        description="Short name of the project phase closed by this milestone.",
    )
    description: str | None = Field(default=None, max_length=2_000)
    suggested_due_date: date | None = Field(
        default=None,
        description="Always null: TaskMiner computes it.",
    )
    order: int = Field(ge=1)


class AIPlanSchedule(BaseModel):
    """Deterministic feasibility assessment computed by TaskMiner."""

    model_config = ConfigDict(extra="forbid")

    start_date: date
    end_date: date
    requested_target_date: date | None
    suggested_target_date: date | None
    feasible: bool
    working_days_needed: int = Field(ge=1)
    working_days_available: int | None = Field(ge=0)
    total_estimated_hours: int = Field(ge=1)
    team_size: int = Field(ge=1)
    holiday_calendar: HolidayCalendarCode = "none"
    holidays: list[date] = Field(default_factory=list)


class AIFixedDate(BaseModel):
    """A day the brief imposes on one task."""

    model_config = ConfigDict(extra="forbid")

    order: int
    due_date: date


class AIProjectPlanDraft(BaseModel):
    """Untrusted structure proposed by an AI provider."""

    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(
        default=None,
        max_length=120,
        description="Short, specific project name in the user's language.",
    )
    objectives: list[LongText] = Field(
        default_factory=list,
        max_length=6,
        description="Outcomes the project must reach, grounded in the brief.",
    )
    start_date: date | None = Field(
        default=None,
        description="Start day only if the brief states one; otherwise null.",
    )
    target_date: date | None = Field(
        default=None,
        description=(
            "Delivery day only if the brief states one, absolute or relative to "
            "today; otherwise null."
        ),
    )
    people_count: int | None = Field(
        default=None,
        ge=1,
        le=50,
        description=(
            "Number of people the brief says will do the work, its author included; "
            "null when the brief does not say."
        ),
    )
    questions: list[LongText] = Field(
        default_factory=list,
        max_length=5,
        description=(
            "Facts missing from the brief whose answer would materially change the "
            "plan, phrased as short questions."
        ),
    )
    summary: str = Field(min_length=1, max_length=2_000)
    tasks: list[AIGeneratedTask]
    milestones: list[AIGeneratedMilestone]
    warnings: list[str] = Field(
        description=(
            "Only unresolved factual inputs that block or materially affect execution, "
            "conflicts, and real risks. Do not warn merely because an operational "
            "recommendation can still be adapted, and do not repeat equivalent "
            "schedule warnings."
        )
    )


class AIProjectPlanResponse(AIProjectPlanDraft):
    """Coherent, dated and non-persisted plan returned for user review."""

    schedule: AIPlanSchedule | None = None
    fixed_dates: list[AIFixedDate] = Field(default_factory=list)


class AIScheduleTask(BaseModel):
    model_config = ConfigDict(extra="forbid")

    order: int = Field(ge=1)
    estimated_hours: int | None = Field(default=None, ge=1, le=2_000)
    depends_on: list[int] = Field(default_factory=list, max_length=50)
    duration_days: int | None = Field(default=None, ge=1, le=250)
    fixed_due_date: date | None = None


class AIScheduleRequest(BaseModel):
    """Recompute dates of a reviewed draft without any AI request."""

    model_config = ConfigDict(extra="forbid")

    workspace_id: UUID
    start_date: date
    target_date: date | None = None
    team_size: int | None = Field(default=None, ge=1, le=50)
    holiday_calendar: HolidayCalendarCode = "none"
    tasks: list[AIScheduleTask] = Field(min_length=1, max_length=50)

    @model_validator(mode="after")
    def validate_references(self) -> Self:
        orders = [task.order for task in self.tasks]
        if len(orders) != len(set(orders)):
            raise ValueError("task order values must be unique")
        for task in self.tasks:
            if task.order in task.depends_on:
                raise ValueError("a task cannot depend on itself")
            if not set(task.depends_on) <= set(orders):
                raise ValueError("depends_on must reference a supplied task")
        return self


class AIScheduledTask(BaseModel):
    model_config = ConfigDict(extra="forbid")

    order: int
    start_date: date
    due_date: date


class AIScheduleResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    tasks: list[AIScheduledTask]
    schedule: AIPlanSchedule


class AIApprovedMilestone(BaseModel):
    """One user-reviewed milestone, referenced by name from approved tasks."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=255)
    phase: str | None = Field(default=None, min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=2_000)
    due_date: datetime | None = None


class AIApprovedTask(TaskCreate):
    """One user-reviewed task accepted for persistence."""

    source_order: int = Field(ge=1)
    description: str | None = Field(default=None, max_length=5_000)
    assigned_user_id: UUID | None = None
    milestone: str | None = Field(default=None, max_length=255)
    depends_on: list[int] = Field(default_factory=list, max_length=50)

    @model_validator(mode="after")
    def reject_persisted_references(self) -> Self:
        if self.milestone_id is not None or self.dependency_ids:
            raise ValueError("a draft task references milestone and depends_on only")
        return self


class AIApplyProjectPlanRequest(BaseModel):
    """Strict payload for applying an explicitly approved AI draft."""

    model_config = ConfigDict(extra="forbid")

    workspace_id: UUID
    project_id: UUID | None = None
    project: ProjectCreate | None = None
    tasks: list[AIApprovedTask] = Field(min_length=1, max_length=50)
    milestones: list[AIApprovedMilestone] = Field(default_factory=list, max_length=50)
    source_task_count: int = Field(ge=1, le=50)
    idempotency_key: UUID

    @model_validator(mode="after")
    def validate_project_mode_and_dependencies(self) -> Self:
        if self.project_id is None and self.project is None:
            raise ValueError("project is required when project_id is omitted")
        if self.project_id is not None and self.project is not None:
            raise ValueError("project must be omitted when project_id is provided")
        if self.source_task_count < len(self.tasks):
            raise ValueError("source_task_count cannot be smaller than tasks")

        milestone_names = [milestone.name for milestone in self.milestones]
        if len(milestone_names) != len(set(milestone_names)):
            raise ValueError("milestone names must be unique")

        source_orders = [task.source_order for task in self.tasks]
        if len(source_orders) != len(set(source_orders)):
            raise ValueError("task source_order values must be unique")
        valid_orders = set(source_orders)
        dependencies: dict[int, set[int]] = {}
        for task in self.tasks:
            task_dependencies = set(task.depends_on)
            if task.source_order in task_dependencies:
                raise ValueError("a task cannot depend on itself")
            if not task_dependencies <= valid_orders:
                raise ValueError("depends_on must reference an approved task")
            dependencies[task.source_order] = task_dependencies
        self._validate_acyclic_dependencies(dependencies)
        return self

    @staticmethod
    def _validate_acyclic_dependencies(
        dependencies: dict[int, set[int]],
    ) -> None:
        visiting: set[int] = set()
        visited: set[int] = set()

        def visit(order: int) -> None:
            if order in visiting:
                raise ValueError("task dependencies must not contain a cycle")
            if order in visited:
                return
            visiting.add(order)
            for dependency in dependencies[order]:
                visit(dependency)
            visiting.remove(order)
            visited.add(order)

        for source_order in dependencies:
            visit(source_order)

    def request_hash(self) -> str:
        """Return a stable fingerprint without retaining the approved content."""

        payload = self.model_dump(mode="json", exclude={"idempotency_key"})
        serialized = json.dumps(payload, sort_keys=True, separators=(",", ":"))
        return hashlib.sha256(serialized.encode()).hexdigest()


class AIApplyProjectPlanResponse(BaseModel):
    """Minimal result of an atomic project-plan application."""

    model_config = ConfigDict(extra="forbid")

    project_id: UUID
    created_project: bool
    created_task_ids: list[UUID]
    created_task_count: int = Field(ge=0)
    created_milestone_count: int = Field(default=0, ge=0)
    created_dependency_count: int = Field(default=0, ge=0)
    created_assignment_count: int = Field(ge=0)
    skipped_task_count: int = Field(ge=0)
    idempotent_replay: bool
    warnings: list[str] = Field(default_factory=list)


AIChangeField = Literal["title", "description", "status", "priority", "due_date"]


class AIProjectChangePlanRequest(BaseModel):
    """Natural-language instruction scoped to one existing project."""

    model_config = ConfigDict(extra="forbid")

    workspace_id: UUID
    project_id: UUID
    instruction: str = Field(min_length=10, max_length=5_000)

    @field_validator("instruction", mode="before")
    @classmethod
    def trim_instruction(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip()
        return value


class AITaskChangeState(BaseModel):
    """Supported mutable task fields at one point in time."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=5_000)
    status: str = Field(pattern=STATUS_PATTERN)
    priority: TaskPriority
    due_date: datetime | None = None


class AIProjectTaskContext(BaseModel):
    """Safe server-owned task context supplied to an AI provider."""

    model_config = ConfigDict(extra="forbid")

    id: UUID
    state: AITaskChangeState
    # Read-only: it follows the due date when a change is applied.
    start_date: datetime | None = None
    assigned_user_id: UUID | None = None
    assigned_user_name: str | None = Field(default=None, max_length=255)


class AIProjectStatusContext(BaseModel):
    """One server-owned valid status available to project-change generation."""

    model_config = ConfigDict(extra="forbid")

    key: str = Field(pattern=STATUS_PATTERN)
    label: str = Field(min_length=1, max_length=100)
    is_completed: bool


class AIProjectContext(BaseModel):
    """Safe project snapshot used for change-plan generation."""

    model_config = ConfigDict(extra="forbid")

    id: UUID
    name: str = Field(min_length=1, max_length=255)
    description: str | None = None
    statuses: list[AIProjectStatusContext] = Field(
        default_factory=lambda: [
            AIProjectStatusContext(key="todo", label="À faire", is_completed=False),
            AIProjectStatusContext(
                key="in_progress",
                label="En cours",
                is_completed=False,
            ),
            AIProjectStatusContext(key="done", label="Terminée", is_completed=True),
        ],
        min_length=2,
        max_length=10,
    )
    tasks: list[AIProjectTaskContext]


class AIProjectTaskChange(BaseModel):
    """One provider-proposed update to a real task."""

    model_config = ConfigDict(extra="forbid")

    change_id: UUID
    entity_type: Literal["task"] = "task"
    task_id: UUID
    task_title: str = Field(min_length=1, max_length=255)
    before: AITaskChangeState
    after: AITaskChangeState
    changed_fields: list[AIChangeField] = Field(min_length=1, max_length=5)
    reason: str = Field(min_length=1, max_length=1_000)

    @model_validator(mode="after")
    def validate_changed_fields(self) -> Self:
        _validate_task_change(self.before, self.after, self.changed_fields)
        return self


class AIProjectChangePlanResponse(BaseModel):
    """Read-only structured change plan based on current server state."""

    model_config = ConfigDict(extra="forbid")

    summary: str = Field(min_length=1, max_length=2_000)
    project_id: UUID
    changes: list[AIProjectTaskChange]
    warnings: list[str]


class AIApprovedTaskChange(BaseModel):
    """One user-reviewed task mutation approved for application."""

    model_config = ConfigDict(extra="forbid")

    change_id: UUID
    task_id: UUID
    before: AITaskChangeState
    after: AITaskChangeState
    changed_fields: list[AIChangeField] = Field(min_length=1, max_length=5)

    @model_validator(mode="after")
    def validate_changed_fields(self) -> Self:
        _validate_task_change(self.before, self.after, self.changed_fields)
        return self


class AIApplyProjectChangePlanRequest(BaseModel):
    """Strict payload for applying reviewed task changes atomically."""

    model_config = ConfigDict(extra="forbid")

    workspace_id: UUID
    project_id: UUID
    source_change_count: int = Field(ge=1, le=50)
    changes: list[AIApprovedTaskChange] = Field(min_length=1, max_length=50)
    idempotency_key: UUID

    @model_validator(mode="after")
    def validate_change_set(self) -> Self:
        if self.source_change_count < len(self.changes):
            raise ValueError("source_change_count cannot be smaller than changes")
        task_ids = [change.task_id for change in self.changes]
        if len(task_ids) != len(set(task_ids)):
            raise ValueError("each task can appear only once")
        change_ids = [change.change_id for change in self.changes]
        if len(change_ids) != len(set(change_ids)):
            raise ValueError("change_id values must be unique")
        return self

    def request_hash(self) -> str:
        payload = self.model_dump(mode="json", exclude={"idempotency_key"})
        serialized = json.dumps(payload, sort_keys=True, separators=(",", ":"))
        return hashlib.sha256(serialized.encode()).hexdigest()


class AIApplyProjectChangePlanResponse(BaseModel):
    """Result of an atomic, idempotent AI-assisted task update."""

    model_config = ConfigDict(extra="forbid")

    project_id: UUID
    modified_task_ids: list[UUID]
    modified_task_count: int = Field(ge=0)
    changed_field_count: int = Field(ge=0)
    skipped_change_count: int = Field(ge=0)
    idempotent_replay: bool


class AIProjectChangeConflict(BaseModel):
    """Current task state that no longer matches a reviewed snapshot."""

    model_config = ConfigDict(extra="forbid")

    task_id: UUID
    task_title: str = Field(min_length=1, max_length=255)
    expected: AITaskChangeState
    current: AITaskChangeState


def _validate_task_change(
    before: AITaskChangeState,
    after: AITaskChangeState,
    changed_fields: list[AIChangeField],
) -> None:
    if len(changed_fields) != len(set(changed_fields)):
        raise ValueError("changed_fields must be unique")
    actual_changes = {
        field
        for field in ("title", "description", "status", "priority", "due_date")
        if getattr(before, field) != getattr(after, field)
    }
    if set(changed_fields) != actual_changes:
        raise ValueError("changed_fields must exactly describe before/after changes")
