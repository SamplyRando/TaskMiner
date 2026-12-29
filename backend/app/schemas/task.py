from datetime import date, datetime
from typing import Literal, Self
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.task import TaskPriority, TaskStatus


STATUS_PATTERN = r"^[a-z][a-z0-9_-]{0,63}$"


def has_cycle(dependencies: list[list[int]]) -> bool:
    """Detect a cycle in index-based dependencies (Kahn's algorithm)."""

    remaining = {index: set(items) for index, items in enumerate(dependencies)}
    while remaining:
        ready = {index for index, items in remaining.items() if not items}
        if not ready:
            return True
        remaining = {
            index: items - ready
            for index, items in remaining.items()
            if index not in ready
        }
    return False


def _reject_inverted_dates(
    start_date: datetime | None,
    due_date: datetime | None,
) -> None:
    if (
        start_date is not None
        and due_date is not None
        and start_date.date() > due_date.date()
    ):
        raise ValueError("start_date must not be after due_date")


class TaskSubtaskWrite(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    title: str = Field(min_length=1, max_length=255)
    is_done: bool = False


class TaskSubtaskRead(BaseModel):
    model_config = ConfigDict(from_attributes=True, extra="forbid")

    id: UUID
    title: str
    is_done: bool


class TaskDependencyRead(BaseModel):
    """Enough of a prerequisite to explain why a task is blocked."""

    model_config = ConfigDict(from_attributes=True, extra="forbid")

    id: UUID
    title: str
    status_label: str
    status_is_completed: bool
    due_date: datetime | None


class TaskCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    title: str = Field(min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=5_000)
    status: str = Field(default=TaskStatus.TODO.value, pattern=STATUS_PATTERN)
    priority: TaskPriority = TaskPriority.MEDIUM
    due_date: datetime | None = None
    start_date: datetime | None = None
    estimated_hours: int | None = Field(default=None, ge=1, le=2_000)
    milestone_id: UUID | None = None
    dependency_ids: list[UUID] = Field(default_factory=list, max_length=50)
    subtasks: list[TaskSubtaskWrite] = Field(default_factory=list, max_length=50)

    @model_validator(mode="after")
    def validate_dates(self) -> Self:
        _reject_inverted_dates(self.start_date, self.due_date)
        return self


class TaskUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    title: str | None = Field(default=None, min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=5_000)
    status: str | None = Field(default=None, pattern=STATUS_PATTERN)
    priority: TaskPriority | None = None
    due_date: datetime | None = None
    start_date: datetime | None = None
    estimated_hours: int | None = Field(default=None, ge=1, le=2_000)
    milestone_id: UUID | None = None
    dependency_ids: list[UUID] | None = Field(default=None, max_length=50)
    subtasks: list[TaskSubtaskWrite] | None = Field(default=None, max_length=50)

    @model_validator(mode="after")
    def reject_null_required_fields(self) -> Self:
        required_fields = (
            "title",
            "status",
            "priority",
            "dependency_ids",
            "subtasks",
        )
        for field in required_fields:
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null")
        return self


class TaskListParams(BaseModel):
    model_config = ConfigDict(extra="forbid")

    skip: int = Field(default=0, ge=0)
    limit: int = Field(default=20, ge=1, le=100)
    search: str | None = Field(default=None, min_length=1, max_length=255)
    status: str | None = Field(default=None, pattern=STATUS_PATTERN)
    priority: TaskPriority | None = None
    project_id: UUID | None = None
    workspace_id: UUID | None = None
    milestone_id: UUID | None = None
    assigned_user_id: UUID | None = None
    unassigned: bool = False
    completed: bool | None = None
    blocked: bool = False
    due: Literal["overdue", "today", "upcoming"] | None = None
    today: date | None = Field(
        default=None,
        description="Caller's local calendar day; defaults to the current UTC day.",
    )
    sort: Literal[
        "created_at",
        "updated_at",
        "title",
        "due_date",
        "-due_date",
        "priority",
        "-priority",
        "position",
        "-created_at",
        "-updated_at",
        "-title",
    ] = "-created_at"


class TaskRead(BaseModel):
    model_config = ConfigDict(from_attributes=True, extra="forbid")

    id: UUID
    title: str
    description: str | None
    status: str
    status_label: str
    status_is_completed: bool
    priority: TaskPriority
    due_date: datetime | None
    start_date: datetime | None
    estimated_hours: int | None
    position: int
    project_id: UUID
    project_name: str
    milestone_id: UUID | None
    milestone_name: str | None
    assigned_user_id: UUID | None
    assigned_user_name: str | None
    dependency_ids: list[UUID]
    dependencies: list[TaskDependencyRead]
    subtasks: list[TaskSubtaskRead]
    is_blocked: bool
    created_at: datetime
    updated_at: datetime
