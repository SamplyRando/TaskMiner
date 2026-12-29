"""Print the product funnel: python -m app.commands.product_funnel --days 30."""

import argparse
from datetime import datetime, timedelta, timezone
import sys

from sqlalchemy import CursorResult, delete

from app.database.database import SessionLocal
from app.models.product_event import ProductEvent
from app.services.product_event import FUNNEL_STEPS, funnel_counts


def main() -> None:
    parser = argparse.ArgumentParser(description="Entonnoir produit TaskMiner")
    parser.add_argument("--days", type=int, default=30, help="période analysée")
    parser.add_argument(
        "--purge-older-than-days",
        type=int,
        default=None,
        help="supprime les événements de mesure plus anciens (ex. 390 = 13 mois)",
    )
    options = parser.parse_args()
    now = datetime.now(timezone.utc)

    with SessionLocal() as session:
        if options.purge_older_than_days is not None:
            cutoff = now - timedelta(days=options.purge_older_than_days)
            result = session.execute(
                delete(ProductEvent).where(ProductEvent.created_at < cutoff)
            )
            session.commit()
            assert isinstance(result, CursorResult)
            sys.stdout.write(f"{result.rowcount} événements purgés." + "\n")
        counts = funnel_counts(session, now - timedelta(days=options.days))

    sys.stdout.write(f"Entonnoir TaskMiner, {options.days} derniers jours" + "\n")
    sys.stdout.write(f"{'Étape':<36}{'Événements':>12}{'Comptes':>10}" + "\n")
    for name, label in FUNNEL_STEPS:
        events, users = counts.get(name, (0, 0))
        sys.stdout.write(f"{label:<36}{events:>12}{users:>10}" + "\n")


if __name__ == "__main__":
    main()
