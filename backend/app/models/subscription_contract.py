from datetime import datetime
from enum import Enum
from uuid import UUID, uuid4

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import UUID as PostgreSQLUUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.database import Base


class ContractRequestKind(str, Enum):
    # Withdrawal undoes a recent consumer contract; termination ends any contract at
    # the end of the paid period. They never share a form nor a consequence.
    WITHDRAWAL = "withdrawal"
    TERMINATION = "termination"


class SubscriptionContract(Base):
    """Evidence of one concluded Pro subscription.

    It outlives the account and the workspace: what was agreed must stay provable.
    """

    __tablename__ = "subscription_contracts"

    id: Mapped[UUID] = mapped_column(
        PostgreSQLUUID(as_uuid=True),
        primary_key=True,
        default=uuid4,
        server_default=text("gen_random_uuid()"),
    )
    # Known only to the subscriber: it opens the public withdrawal form.
    reference: Mapped[str] = mapped_column(String(20), nullable=False, unique=True)
    workspace_id: Mapped[UUID | None] = mapped_column(
        PostgreSQLUUID(as_uuid=True),
        ForeignKey("workspaces.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    workspace_name: Mapped[str] = mapped_column(String(255), nullable=False)
    user_id: Mapped[UUID | None] = mapped_column(
        PostgreSQLUUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    customer_email: Mapped[str] = mapped_column(String(320), nullable=False)
    stripe_subscription_id: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
        unique=True,
    )
    price_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    concluded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
    )
    period_end: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    withdrawal_deadline: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
    )
    # Copy of the express request made before Checkout (billing_checkout_consents).
    consent_text_version: Mapped[str | None] = mapped_column(String(32))
    consent_accepted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True)
    )
    confirmation_sent_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True)
    )
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    requests: Mapped[list["ContractRequest"]] = relationship(
        back_populates="contract",
        cascade="all, delete-orphan",
    )

    def request(self, kind: ContractRequestKind) -> "ContractRequest | None":
        return next((item for item in self.requests if item.kind == kind.value), None)


class ContractRequest(Base):
    """One withdrawal or termination notified online by the subscriber."""

    __tablename__ = "contract_requests"
    __table_args__ = (
        UniqueConstraint("contract_id", "kind", name="uq_contract_requests_kind"),
        CheckConstraint(
            "kind IN ('withdrawal', 'termination')",
            name="ck_contract_requests_kind",
        ),
    )

    id: Mapped[UUID] = mapped_column(
        PostgreSQLUUID(as_uuid=True),
        primary_key=True,
        default=uuid4,
        server_default=text("gen_random_uuid()"),
    )
    contract_id: Mapped[UUID] = mapped_column(
        PostgreSQLUUID(as_uuid=True),
        ForeignKey("subscription_contracts.id", ondelete="CASCADE"),
        nullable=False,
    )
    kind: Mapped[str] = mapped_column(String(20), nullable=False)
    full_name: Mapped[str] = mapped_column(String(255), nullable=False)
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    submitted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
    )
    effective_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Null until Stripe has really stopped, or scheduled the end of, the billing.
    stripe_applied_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    operator_notified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True)
    )
    contract: Mapped[SubscriptionContract] = relationship(back_populates="requests")
