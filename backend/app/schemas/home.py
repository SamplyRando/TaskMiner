from pydantic import BaseModel, ConfigDict, Field

from app.schemas.project import ProjectRead
from app.schemas.task import TaskRead


class HomeTaskGroup(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[TaskRead]
    total: int = Field(ge=0)


class HomeRead(BaseModel):
    model_config = ConfigDict(extra="forbid")

    projects: list[ProjectRead]
    project_total: int = Field(ge=0)
    overdue: HomeTaskGroup
    today: HomeTaskGroup
    upcoming: HomeTaskGroup
