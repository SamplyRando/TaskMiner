from datetime import datetime
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

from app.schemas.task import STATUS_PATTERN


Objective = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=500),
]


class ProjectMilestoneCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=255)
    phase: str | None = Field(default=None, min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=2_000)
    due_date: datetime | None = None


class ProjectMilestoneUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str | None = Field(default=None, min_length=1, max_length=255)
    phase: str | None = Field(default=None, min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=2_000)
    due_date: datetime | None = None

    @model_validator(mode="after")
    def reject_null_name(self) -> Self:
        if "name" in self.model_fields_set and self.name is None:
            raise ValueError("name cannot be null")
        return self


class ProjectMilestoneRead(BaseModel):
    model_config = ConfigDict(from_attributes=True, extra="forbid")

    id: UUID
    name: str
    phase: str | None
    description: str | None
    due_date: datetime | None
    position: int


class ProjectTaskStatusRead(BaseModel):
    model_config = ConfigDict(from_attributes=True, extra="forbid")

    key: str
    label: str
    position: int
    is_completed: bool


class ProjectTaskStatusCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    label: str = Field(min_length=1, max_length=100)
    is_completed: bool = False


class ProjectTaskStatusUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    label: str | None = Field(default=None, min_length=1, max_length=100)
    is_completed: bool | None = None


class ProjectTaskStatusReorder(BaseModel):
    model_config = ConfigDict(extra="forbid")

    keys: list[str] = Field(min_length=2, max_length=10)

    @model_validator(mode="after")
    def unique_keys(self):
        if len(self.keys) != len(set(self.keys)):
            raise ValueError("status keys must be unique")
        return self


class ProjectTaskStatusDelete(BaseModel):
    model_config = ConfigDict(extra="forbid")

    replacement_status: str | None = Field(default=None, pattern=STATUS_PATTERN)


class ProjectCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=5_000)
    due_date: datetime | None = None
    start_date: datetime | None = None
    objectives: list[Objective] = Field(default_factory=list, max_length=10)

    @model_validator(mode="after")
    def validate_dates(self) -> Self:
        if (
            self.start_date is not None
            and self.due_date is not None
            and self.start_date.date() > self.due_date.date()
        ):
            raise ValueError("start_date must not be after due_date")
        return self


class ProjectUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str | None = Field(default=None, min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=5_000)
    due_date: datetime | None = None
    start_date: datetime | None = None
    objectives: list[Objective] | None = Field(default=None, max_length=10)

    @model_validator(mode="after")
    def reject_null_required_fields(self) -> Self:
        for field in ("name", "objectives"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null")
        return self


class ProjectListParams(BaseModel):
    model_config = ConfigDict(extra="forbid")

    skip: int = Field(default=0, ge=0)
    limit: int = Field(default=20, ge=1, le=100)
    search: str | None = Field(default=None, min_length=1, max_length=255)
    workspace_id: UUID | None = None
    sort: Literal[
        "created_at",
        "updated_at",
        "name",
        "-created_at",
        "-updated_at",
        "-name",
    ] = "-created_at"


class ProjectRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    description: str | None
    due_date: datetime | None
    start_date: datetime | None
    objectives: list[str]
    owner_id: UUID
    workspace_id: UUID
    created_at: datetime
    updated_at: datetime
    task_statuses: list[ProjectTaskStatusRead]
    milestones: list[ProjectMilestoneRead]
    task_count: int = 0
    completed_task_count: int = 0
