"""First-party product funnel.

Events carry a name, an optional internal user id and a timestamp. They never carry
content, e-mail or IP address and are never forwarded to a marketing tool.
"""

from datetime import datetime
import logging
from typing import Literal, get_args
from uuid import UUID

from sqlalchemy import func, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.events import ActivityEventType, DomainEvent, subscribe, unsubscribe
from app.database.database import SessionLocal
from app.models.product_event import ProductEvent
from app.models.task import Task


logger = logging.getLogger(__name__)

AnonymousEventName = Literal["landing_page_view", "signup_started"]
ClientEventName = Literal["upgrade_clicked"]
ServerEventName = Literal[
    "signup_completed",
    "email_verified",
    "workspace_created",
    "ai_generation_started",
    "ai_generation_completed",
    "ai_generation_failed",
    "project_created",
    "onboarding_completed",
    "first_task_completed",
    "checkout_started",
    "subscription_activated",
]
ProductEventName = AnonymousEventName | ClientEventName | ServerEventName

FUNNEL_STEPS: tuple[tuple[str, str], ...] = (
    ("landing_page_view", "Visites de la page d'accueil"),
    ("signup_started", "Inscriptions commencées"),
    ("signup_completed", "Comptes créés"),
    ("email_verified", "Adresses e-mail confirmées"),
    ("workspace_created", "Espaces de travail créés"),
    ("ai_generation_started", "Générations IA lancées"),
    ("ai_generation_completed", "Générations IA réussies"),
    ("ai_generation_failed", "Générations IA en échec"),
    ("project_created", "Projets créés"),
    ("onboarding_completed", "Premier projet créé"),
    ("first_task_completed", "Première tâche terminée"),
    ("upgrade_clicked", "Clics sur l'offre Pro"),
    ("checkout_started", "Paiements commencés"),
    ("subscription_activated", "Abonnements Pro activés"),
)


def record_product_event(
    name: ProductEventName,
    *,
    user_id: UUID | None = None,
    dedupe_key: str | None = None,
) -> None:
    """Store an event once. Call after commit; measuring never breaks a use case."""

    try:
        with SessionLocal() as session:
            session.execute(text("SET LOCAL lock_timeout = '1s'"))
            session.execute(
                insert(ProductEvent)
                .values(
                    name=name,
                    user_id=user_id,
                    dedupe_key=f"{name}:{dedupe_key}" if dedupe_key else None,
                )
                .on_conflict_do_nothing(index_elements=[ProductEvent.dedupe_key])
            )
            session.commit()
    except Exception:
        logger.exception("Product event could not be recorded name=%s", name)


class ProductEventListener:
    """Derive funnel events from operations that actually succeeded."""

    def __init__(self) -> None:
        self._handler = self.handle

    def start(self) -> None:
        subscribe(self._handler)

    def stop(self) -> None:
        unsubscribe(self._handler)

    def handle(self, event: DomainEvent) -> None:
        if not event.success or event.actor_id is None:
            return
        user_id = event.actor_id
        if event.event_type == ActivityEventType.PROJECT_CREATED:
            record_product_event(
                "project_created",
                user_id=user_id,
                dedupe_key=str(event.resource_id),
            )
            record_product_event(
                "onboarding_completed",
                user_id=user_id,
                dedupe_key=str(user_id),
            )
        elif event.event_type == ActivityEventType.TASK_UPDATED and "status" in (
            event.new_values or {}
        ):
            if self._is_completed(event.resource_id):
                record_product_event(
                    "first_task_completed",
                    user_id=user_id,
                    dedupe_key=str(user_id),
                )

    @staticmethod
    def _is_completed(task_id: UUID) -> bool:
        try:
            with SessionLocal() as session:
                task = session.get(Task, task_id)
                return task is not None and task.status_is_completed
        except Exception:
            logger.exception("Completed task lookup failed for product measurement")
            return False


def funnel_counts(
    session: Session,
    since: datetime,
) -> dict[str, tuple[int, int]]:
    """Return (events, distinct known users) by event name."""

    rows = session.execute(
        select(
            ProductEvent.name,
            func.count(ProductEvent.id),
            func.count(func.distinct(ProductEvent.user_id)),
        )
        .where(ProductEvent.created_at >= since)
        .group_by(ProductEvent.name)
    ).all()
    return {row[0]: (row[1], row[2]) for row in rows}


ANONYMOUS_EVENT_NAMES = frozenset(get_args(AnonymousEventName))
