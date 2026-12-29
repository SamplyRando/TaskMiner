"""add subscription contracts and online withdrawal or termination requests

Purely additive: no existing table is modified.

Revision ID: b7e1c4a9d2f6
Revises: a9b4d7e2c5f3
Create Date: 2026-12-29 21:00:00.000000
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa


revision: str = "b7e1c4a9d2f6"
down_revision: str | None = "a9b4d7e2c5f3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

NEW_ID = sa.text("gen_random_uuid()")
MOMENT = sa.DateTime(timezone=True)


def upgrade() -> None:
    op.create_table(
        "subscription_contracts",
        sa.Column("id", sa.UUID(), server_default=NEW_ID, nullable=False),
        sa.Column("reference", sa.String(length=20), nullable=False),
        sa.Column("workspace_id", sa.UUID(), nullable=True),
        sa.Column("workspace_name", sa.String(length=255), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=True),
        sa.Column("customer_email", sa.String(length=320), nullable=False),
        sa.Column("stripe_subscription_id", sa.String(length=255), nullable=False),
        sa.Column("price_cents", sa.Integer(), nullable=False),
        sa.Column("concluded_at", MOMENT, nullable=False),
        sa.Column("period_end", MOMENT, nullable=True),
        sa.Column("withdrawal_deadline", MOMENT, nullable=False),
        sa.Column("consent_text_version", sa.String(length=32), nullable=True),
        sa.Column("consent_accepted_at", MOMENT, nullable=True),
        sa.Column("confirmation_sent_at", MOMENT, nullable=True),
        sa.Column("ended_at", MOMENT, nullable=True),
        sa.Column("created_at", MOMENT, server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(
            ["workspace_id"], ["workspaces.id"], ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("reference"),
        sa.UniqueConstraint("stripe_subscription_id"),
    )
    op.create_index(
        "ix_subscription_contracts_workspace_id",
        "subscription_contracts",
        ["workspace_id"],
    )
    op.create_index(
        "ix_subscription_contracts_user_id",
        "subscription_contracts",
        ["user_id"],
    )
    op.create_table(
        "contract_requests",
        sa.Column("id", sa.UUID(), server_default=NEW_ID, nullable=False),
        sa.Column("contract_id", sa.UUID(), nullable=False),
        sa.Column("kind", sa.String(length=20), nullable=False),
        sa.Column("full_name", sa.String(length=255), nullable=False),
        sa.Column("email", sa.String(length=320), nullable=False),
        sa.Column("submitted_at", MOMENT, nullable=False),
        sa.Column("effective_at", MOMENT, nullable=True),
        sa.Column("stripe_applied_at", MOMENT, nullable=True),
        sa.Column("acknowledged_at", MOMENT, nullable=True),
        sa.Column("operator_notified_at", MOMENT, nullable=True),
        sa.CheckConstraint(
            "kind IN ('withdrawal', 'termination')",
            name="ck_contract_requests_kind",
        ),
        sa.ForeignKeyConstraint(
            ["contract_id"], ["subscription_contracts.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("contract_id", "kind", name="uq_contract_requests_kind"),
    )


def downgrade() -> None:
    op.drop_table("contract_requests")
    op.drop_table("subscription_contracts")
