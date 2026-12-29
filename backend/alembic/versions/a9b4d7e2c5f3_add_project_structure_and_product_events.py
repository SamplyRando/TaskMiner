"""add project structure (milestones, dependencies, subtasks) and product events

Purely additive: existing rows keep their values, `position` is backfilled from the
creation order. The downgrade drops only what this revision adds.

Revision ID: a9b4d7e2c5f3
Revises: f8c2d4a6b9e1
Create Date: 2026-12-29 18:00:00.000000
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "a9b4d7e2c5f3"
down_revision: str | None = "f8c2d4a6b9e1"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

NEW_ID = sa.text("gen_random_uuid()")


def upgrade() -> None:
    op.create_table(
        "project_milestones",
        sa.Column("id", sa.UUID(), server_default=NEW_ID, nullable=False),
        sa.Column("project_id", sa.UUID(), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("phase", sa.String(length=255), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("due_date", sa.DateTime(timezone=True), nullable=True),
        sa.Column("position", sa.Integer(), server_default="0", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint("name <> ''", name="ck_project_milestones_name_not_empty"),
        sa.CheckConstraint("position >= 0", name="ck_project_milestones_position"),
        sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_project_milestones_project_id", "project_milestones", ["project_id"]
    )

    op.add_column(
        "projects",
        sa.Column("start_date", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "projects",
        sa.Column(
            "objectives",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
    )

    op.add_column(
        "tasks", sa.Column("start_date", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column("tasks", sa.Column("estimated_hours", sa.Integer(), nullable=True))
    op.add_column(
        "tasks",
        sa.Column("position", sa.Integer(), server_default="0", nullable=False),
    )
    op.add_column("tasks", sa.Column("milestone_id", sa.UUID(), nullable=True))
    op.create_check_constraint(
        "ck_tasks_estimated_hours_positive",
        "tasks",
        "estimated_hours IS NULL OR estimated_hours > 0",
    )
    op.create_foreign_key(
        "fk_tasks_milestone_id",
        "tasks",
        "project_milestones",
        ["milestone_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index("ix_tasks_milestone_id", "tasks", ["milestone_id"])
    op.execute(
        """
        UPDATE tasks SET position = ranked.position
        FROM (
            SELECT id, row_number() OVER (
                PARTITION BY project_id ORDER BY created_at, id
            ) AS position
            FROM tasks
        ) AS ranked
        WHERE tasks.id = ranked.id
        """
    )

    op.create_table(
        "task_dependencies",
        sa.Column("task_id", sa.UUID(), nullable=False),
        sa.Column("depends_on_task_id", sa.UUID(), nullable=False),
        sa.CheckConstraint(
            "task_id <> depends_on_task_id", name="ck_task_dependencies_not_self"
        ),
        sa.ForeignKeyConstraint(["task_id"], ["tasks.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["depends_on_task_id"], ["tasks.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("task_id", "depends_on_task_id"),
    )
    op.create_index(
        "ix_task_dependencies_depends_on_task_id",
        "task_dependencies",
        ["depends_on_task_id"],
    )

    op.create_table(
        "task_subtasks",
        sa.Column("id", sa.UUID(), server_default=NEW_ID, nullable=False),
        sa.Column("task_id", sa.UUID(), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column(
            "is_done", sa.Boolean(), server_default=sa.text("false"), nullable=False
        ),
        sa.Column("position", sa.Integer(), server_default="0", nullable=False),
        sa.CheckConstraint("title <> ''", name="ck_task_subtasks_title_not_empty"),
        sa.ForeignKeyConstraint(["task_id"], ["tasks.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_task_subtasks_task_id", "task_subtasks", ["task_id"])

    op.create_table(
        "product_events",
        sa.Column("id", sa.UUID(), server_default=NEW_ID, nullable=False),
        sa.Column("name", sa.String(length=64), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=True),
        sa.Column("dedupe_key", sa.String(length=160), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("dedupe_key"),
    )
    op.create_index("ix_product_events_user_id", "product_events", ["user_id"])
    op.create_index(
        "ix_product_events_name_created", "product_events", ["name", "created_at"]
    )


def downgrade() -> None:
    op.drop_table("product_events")
    op.drop_table("task_subtasks")
    op.drop_table("task_dependencies")
    op.drop_index("ix_tasks_milestone_id", table_name="tasks")
    op.drop_constraint("fk_tasks_milestone_id", "tasks", type_="foreignkey")
    op.drop_constraint("ck_tasks_estimated_hours_positive", "tasks", type_="check")
    for column in ("milestone_id", "position", "estimated_hours", "start_date"):
        op.drop_column("tasks", column)
    op.drop_column("projects", "objectives")
    op.drop_column("projects", "start_date")
    op.drop_table("project_milestones")
