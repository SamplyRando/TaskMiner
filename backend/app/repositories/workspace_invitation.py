from datetime import datetime

from typing import Any
from uuid import UUID

from sqlalchemy import func, or_, select, update
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session, joinedload

from app.models.user import User
from app.models.workspace import Workspace
from app.models.workspace_invitation import (
    InvitationEmailDeliveryStatus,
    InvitationStatus,
    WorkspaceInvitation,
)
from app.models.workspace_member import WorkspaceMember
from app.schemas.workspace_invitation import InvitationCreate, InvitationListParams


class InvitationTokenConflictError(Exception):
    """Raised when persistence rejects a duplicate invitation token."""


class WorkspaceMemberConflictError(Exception):
    """Raised when an invitation would create a duplicate membership."""


class WorkspaceInvitationRepository:
    """Persistence operations for workspace invitations."""

    def __init__(self, session: Session) -> None:
        self.session = session

    def create(
        self,
        workspace: Workspace,
        actor: User,
        data: InvitationCreate,
        *,
        token: str,
        expires_at: datetime,
    ) -> WorkspaceInvitation:
        invitation = WorkspaceInvitation(
            workspace_id=workspace.id,
            invited_by_id=actor.id,
            email=str(data.email),
            role=data.role,
            token=token,
            expires_at=expires_at,
        )
        self.session.add(invitation)

        try:
            self.session.commit()
            self.session.refresh(invitation)
        except IntegrityError as exc:
            self.session.rollback()
            raise InvitationTokenConflictError from exc
        except SQLAlchemyError:
            self.session.rollback()
            raise
        return invitation

    def list_by_workspace(
        self,
        workspace: Workspace,
        params: InvitationListParams,
    ) -> tuple[list[WorkspaceInvitation], int]:
        filters = [
            WorkspaceInvitation.workspace_id == workspace.id,
            Workspace.deleted_at.is_(None),
        ]
        if params.search is not None:
            pattern = f"%{params.search}%"
            filters.append(
                or_(
                    WorkspaceInvitation.email.ilike(pattern),
                    User.email.ilike(pattern),
                    User.full_name.ilike(pattern),
                )
            )

        total_statement = (
            select(func.count(WorkspaceInvitation.id))
            .join(Workspace, WorkspaceInvitation.workspace_id == Workspace.id)
            .outerjoin(User, WorkspaceInvitation.invited_by_id == User.id)
            .where(*filters)
        )
        total = int(self.session.scalar(total_statement) or 0)

        sort_columns: dict[str, Any] = {
            "email": WorkspaceInvitation.email,
            "role": WorkspaceInvitation.role,
            "status": WorkspaceInvitation.status,
            "created_at": WorkspaceInvitation.created_at,
            "expires_at": WorkspaceInvitation.expires_at,
        }
        sort_field = params.sort.removeprefix("-")
        sort_column = sort_columns[sort_field]
        sort_expression = (
            sort_column.desc() if params.sort.startswith("-") else sort_column.asc()
        )

        statement = (
            select(WorkspaceInvitation)
            .join(Workspace, WorkspaceInvitation.workspace_id == Workspace.id)
            .outerjoin(User, WorkspaceInvitation.invited_by_id == User.id)
            .where(*filters)
            .order_by(
                sort_expression,
                WorkspaceInvitation.id.desc(),
            )
            .offset(params.skip)
            .limit(params.limit)
        )
        return list(self.session.scalars(statement).unique().all()), total

    def list_pending_for_email(
        self,
        email: str,
        now: datetime,
    ) -> list[WorkspaceInvitation]:
        statement = (
            select(WorkspaceInvitation)
            .join(Workspace, WorkspaceInvitation.workspace_id == Workspace.id)
            .options(
                joinedload(WorkspaceInvitation.workspace),
                joinedload(WorkspaceInvitation.invited_by),
            )
            .where(
                func.lower(WorkspaceInvitation.email) == email.strip().lower(),
                WorkspaceInvitation.status == InvitationStatus.PENDING,
                WorkspaceInvitation.expires_at > now,
                Workspace.deleted_at.is_(None),
            )
            .order_by(WorkspaceInvitation.created_at.desc())
        )
        return list(self.session.scalars(statement).all())

    def get_by_token(
        self,
        token: str,
        *,
        for_update: bool = False,
    ) -> WorkspaceInvitation | None:
        statement = (
            select(WorkspaceInvitation)
            .join(Workspace, WorkspaceInvitation.workspace_id == Workspace.id)
            .where(
                WorkspaceInvitation.token == token,
                Workspace.deleted_at.is_(None),
            )
        )
        if for_update:
            statement = statement.with_for_update(of=WorkspaceInvitation)
        return self.session.scalar(statement)

    def get_by_id_for_workspace(
        self,
        invitation_id: UUID,
        workspace: Workspace,
        *,
        for_update: bool = False,
    ) -> WorkspaceInvitation | None:
        statement = select(WorkspaceInvitation).where(
            WorkspaceInvitation.id == invitation_id,
            WorkspaceInvitation.workspace_id == workspace.id,
        )
        if for_update:
            statement = statement.with_for_update(of=WorkspaceInvitation)
        return self.session.scalar(statement)

    def reserve_email_delivery(
        self,
        invitation: WorkspaceInvitation,
        now: datetime,
    ) -> WorkspaceInvitation:
        invitation.email_delivery_status = InvitationEmailDeliveryStatus.PENDING
        invitation.email_last_attempted_at = now
        return self._commit(invitation)

    def mark_email_sent(
        self,
        invitation: WorkspaceInvitation,
        now: datetime,
    ) -> WorkspaceInvitation:
        invitation.email_delivery_status = InvitationEmailDeliveryStatus.SENT
        invitation.email_sent_at = now
        return self._commit(invitation)

    def mark_email_failed(
        self,
        invitation: WorkspaceInvitation,
    ) -> WorkspaceInvitation:
        invitation.email_delivery_status = InvitationEmailDeliveryStatus.FAILED
        return self._commit(invitation)

    def mark_email_skipped(
        self,
        invitation: WorkspaceInvitation,
    ) -> WorkspaceInvitation:
        invitation.email_delivery_status = InvitationEmailDeliveryStatus.SKIPPED
        return self._commit(invitation)

    def expire_pending_for_workspace(
        self,
        workspace: Workspace,
        now: datetime,
    ) -> None:
        statement = (
            update(WorkspaceInvitation)
            .where(
                WorkspaceInvitation.workspace_id == workspace.id,
                WorkspaceInvitation.status == InvitationStatus.PENDING,
                WorkspaceInvitation.expires_at <= now,
            )
            .values(
                status=InvitationStatus.EXPIRED,
                updated_at=now,
            )
        )
        try:
            self.session.execute(statement)
            self.session.commit()
        except SQLAlchemyError:
            self.session.rollback()
            raise

    def expire(
        self,
        invitation: WorkspaceInvitation,
        now: datetime,
    ) -> WorkspaceInvitation:
        invitation.status = InvitationStatus.EXPIRED
        try:
            self.session.commit()
            self.session.refresh(invitation)
        except SQLAlchemyError:
            self.session.rollback()
            raise
        return invitation

    def accept(
        self,
        invitation: WorkspaceInvitation,
        user: User,
        now: datetime,
    ) -> WorkspaceInvitation:
        member = WorkspaceMember(
            workspace_id=invitation.workspace_id,
            user_id=user.id,
            role=invitation.role,
        )
        invitation.status = InvitationStatus.ACCEPTED
        invitation.accepted_at = now
        self.session.add(member)

        try:
            self.session.commit()
            self.session.refresh(invitation)
        except IntegrityError as exc:
            self.session.rollback()
            raise WorkspaceMemberConflictError from exc
        except SQLAlchemyError:
            self.session.rollback()
            raise
        return invitation

    def revoke(
        self,
        invitation: WorkspaceInvitation,
        now: datetime,
    ) -> WorkspaceInvitation:
        invitation.status = InvitationStatus.REVOKED
        invitation.revoked_at = now
        try:
            self.session.commit()
            self.session.refresh(invitation)
        except SQLAlchemyError:
            self.session.rollback()
            raise
        return invitation

    def _commit(
        self,
        invitation: WorkspaceInvitation,
    ) -> WorkspaceInvitation:
        try:
            self.session.commit()
            self.session.refresh(invitation)
        except SQLAlchemyError:
            self.session.rollback()
            raise
        return invitation
