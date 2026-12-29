from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.models.task import TaskPriority
from app.schemas.project import Objective
from app.schemas.task import STATUS_PATTERN, has_cycle


TemplateSubtask = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=255),
]


class ProjectTemplateStatus(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    key: str = Field(pattern=STATUS_PATTERN)
    label: str = Field(min_length=1, max_length=100)
    position: int = Field(ge=0, le=9)
    is_completed: bool


class ProjectTemplateTask(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    title: str = Field(min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=5_000)
    priority: TaskPriority = TaskPriority.MEDIUM
    status: str = Field(pattern=STATUS_PATTERN)
    estimated_hours: int | None = Field(default=None, ge=1, le=2_000)
    subtasks: list[TemplateSubtask] = Field(default_factory=list, max_length=50)
    milestone: int | None = Field(default=None, ge=0)
    depends_on: list[int] = Field(default_factory=list, max_length=50)


class ProjectTemplateMilestone(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=255)
    phase: str | None = Field(default=None, min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=2_000)


class ProjectTemplate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    format: Literal["taskminer-project-template"]
    version: Literal[1, 2]
    name: str = Field(min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=5_000)
    objectives: list[Objective] = Field(default_factory=list, max_length=10)
    milestones: list[ProjectTemplateMilestone] = Field(
        default_factory=list,
        max_length=50,
    )
    statuses: list[ProjectTemplateStatus] = Field(min_length=2, max_length=10)
    tasks: list[ProjectTemplateTask] = Field(default_factory=list, max_length=500)

    @model_validator(mode="after")
    def validate_workflow(self) -> Self:
        keys = [status.key for status in self.statuses]
        positions = [status.position for status in self.statuses]
        if len(keys) != len(set(keys)):
            raise ValueError("template status keys must be unique")
        if sorted(positions) != list(range(len(positions))):
            raise ValueError("template status positions must be contiguous")
        if sum(status.is_completed for status in self.statuses) != 1:
            raise ValueError("template must define exactly one completed status")
        if any(task.status not in set(keys) for task in self.tasks):
            raise ValueError("template task references an unknown status")
        for index, task in enumerate(self.tasks):
            if task.milestone is not None and task.milestone >= len(self.milestones):
                raise ValueError("template task references an unknown milestone")
            if any(item < 0 or item >= len(self.tasks) for item in task.depends_on):
                raise ValueError("template task references an unknown dependency")
            if index in task.depends_on:
                raise ValueError("template task cannot depend on itself")
        if has_cycle([task.depends_on for task in self.tasks]):
            raise ValueError("template dependencies must not be circular")
        return self
