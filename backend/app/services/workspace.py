from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import TYPE_CHECKING, Callable, Literal
from uuid import UUID

from app.models.user import User
from app.models.workspace import Workspace
from app.repositories.workspace import WorkspaceRepository
from app.repositories.workspace_invitation import WorkspaceInvitationRepository
from app.schemas.workspace import (
    DefaultWorkspaceRead,
    PendingInvitationRead,
    RecoverableWorkspaceRead,
    WorkspaceCreate,
    WorkspaceRead,
    WorkspaceUpdate,
)
from app.core.events import (
    ActivityEventType,
    ActivityResourceType,
    DomainEvent,
    publish,
)

if TYPE_CHECKING:
    from app.services.subscription import SubscriptionService


DEFAULT_WORKSPACE_NAME = "Mon espace de travail"


class WorkspaceNotFoundError(Exception):
    """Raised when a workspace is inaccessible to the current owner."""


class WorkspaceRecoveryExpiredError(Exception):
    """Raised when a deleted workspace is outside the recovery window."""


class WorkspaceService:
    """Application service for workspace use cases."""

    def __init__(
        self,
        repository: WorkspaceRepository,
        subscription_service: SubscriptionService,
        invitation_repository: WorkspaceInvitationRepository,
        clock: Callable[[], datetime] | None = None,
    ) -> None:
        self.repository = repository
        self.subscription_service = subscription_service
        self.invitation_repository = invitation_repository
        self.clock = clock or (lambda: datetime.now(timezone.utc))

    def create_workspace(
        self,
        owner: User,
        data: WorkspaceCreate,
    ) -> Workspace:
        self.subscription_service.enforce_owned_workspace_limit(owner.id)
        return self.repository.create(owner, data)

    def ensure_default_workspace(
        self,
        user: User,
        *,
        force: bool = False,
    ) -> DefaultWorkspaceRead:
        """Give a first workspace to a user who has none, exactly once.

        The user row lock serializes refreshes, tabs and retries. A pending
        invitation or a deliberately deleted workspace is reported instead of being
        silently overridden; `force` records the user's explicit choice.
        """

        self.subscription_service.serialize_owned_workspace_creation(user.id)
        existing = self.repository.list_for_user(user)
        if existing:
            return self._resolved("ready", existing[0])
        if not force:
            invitations = self.invitation_repository.list_pending_for_email(
                user.email,
                self.clock(),
            )
            if invitations:
                return DefaultWorkspaceRead(
                    status="invitation_pending",
                    invitations=[
                        PendingInvitationRead(
                            token=invitation.token,
                            workspace_name=invitation.workspace.name,
                            role=invitation.role,
                            invited_by_name=(
                                invitation.invited_by.full_name
                                if invitation.invited_by is not None
                                else None
                            ),
                        )
                        for invitation in invitations
                    ],
                )
            if self.repository.has_deleted_owned(user):
                return DefaultWorkspaceRead(
                    status="workspace_deleted",
                    recoverable=self.list_recoverable_workspaces(user),
                )
        self.subscription_service.enforce_owned_workspace_limit(user.id)
        return self._resolved(
            "created",
            self.repository.create(user, WorkspaceCreate(name=DEFAULT_WORKSPACE_NAME)),
        )

    @staticmethod
    def _resolved(
        status: Literal["ready", "created"],
        workspace: Workspace,
    ) -> DefaultWorkspaceRead:
        return DefaultWorkspaceRead(
            status=status,
            workspace=WorkspaceRead.model_validate(workspace),
        )

    def list_workspaces(self, user: User) -> list[Workspace]:
        return self.repository.list_for_user(user)

    def get_workspace(self, user: User, workspace_id: UUID) -> Workspace:
        workspace = self.repository.get_for_user(workspace_id, user)
        if workspace is None:
            raise WorkspaceNotFoundError
        return workspace

    def update_workspace(
        self,
        owner: User,
        workspace_id: UUID,
        data: WorkspaceUpdate,
    ) -> Workspace:
        workspace = self.repository.get_by_id_for_owner(workspace_id, owner)
        if workspace is None:
            raise WorkspaceNotFoundError
        return self.repository.update(workspace, data)

    def delete_workspace(self, owner: User, workspace_id: UUID) -> None:
        workspace = self.repository.get_by_id_for_owner(workspace_id, owner)
        if workspace is None:
            raise WorkspaceNotFoundError
        self.subscription_service.enforce_workspace_deletion_allowed(workspace.id)
        self.repository.delete(workspace)

    def list_recoverable_workspaces(
        self,
        owner: User,
    ) -> list[RecoverableWorkspaceRead]:
        cutoff = self.clock() - timedelta(days=30)
        return [
            RecoverableWorkspaceRead(
                id=workspace.id,
                name=workspace.name,
                description=workspace.description,
                deleted_at=workspace.deleted_at,
                recoverable_until=workspace.deleted_at + timedelta(days=30),
            )
            for workspace in self.repository.list_recoverable_by_owner(owner, cutoff)
            if workspace.deleted_at is not None
        ]

    def restore_workspace(self, owner: User, workspace_id: UUID) -> Workspace:
        workspace = self.repository.get_deleted_by_id_for_owner(workspace_id, owner)
        if workspace is None:
            raise WorkspaceNotFoundError
        assert workspace.deleted_at is not None
        if workspace.deleted_at < self.clock() - timedelta(days=30):
            raise WorkspaceRecoveryExpiredError
        self.subscription_service.enforce_owned_workspace_limit(owner.id)
        restored = self.repository.restore(workspace)
        publish(
            DomainEvent(
                event_type=ActivityEventType.WORKSPACE_UPDATED,
                resource_type=ActivityResourceType.WORKSPACE,
                workspace_id=restored.id,
                resource_id=restored.id,
                actor_id=owner.id,
                metadata={"source": "workspace_restore"},
            )
        )
        return restored
