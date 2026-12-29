from datetime import datetime
from typing import Literal, Self
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.workspace_member import WorkspaceMemberRole


class WorkspaceCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=5_000)


class WorkspaceUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str | None = Field(default=None, min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=5_000)

    @model_validator(mode="after")
    def reject_null_name(self) -> Self:
        if "name" in self.model_fields_set and self.name is None:
            raise ValueError("name cannot be null")
        return self


class WorkspaceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True, extra="forbid")

    id: UUID
    name: str
    description: str | None
    owner_id: UUID
    created_at: datetime
    updated_at: datetime


class RecoverableWorkspaceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True, extra="forbid")

    id: UUID
    name: str
    description: str | None
    deleted_at: datetime
    recoverable_until: datetime


class PendingInvitationRead(BaseModel):
    model_config = ConfigDict(extra="forbid")

    token: str
    workspace_name: str
    role: WorkspaceMemberRole
    invited_by_name: str | None


class DefaultWorkspaceRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    force: bool = Field(
        default=False,
        description=(
            "Create a personal workspace even when an invitation is pending "
            "or a workspace was deliberately deleted."
        ),
    )


class DefaultWorkspaceRead(BaseModel):
    """Outcome of the idempotent first-workspace resolution."""

    model_config = ConfigDict(extra="forbid")

    status: Literal["ready", "created", "invitation_pending", "workspace_deleted"]
    workspace: WorkspaceRead | None = None
    invitations: list[PendingInvitationRead] = Field(default_factory=list)
    recoverable: list[RecoverableWorkspaceRead] = Field(default_factory=list)
