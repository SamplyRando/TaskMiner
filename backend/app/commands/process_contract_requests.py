"""Retry unsent contract e-mails and unapplied requests. Safe to run hourly."""

import logging

from app.api.deps import build_contract_service
from app.database.database import SessionLocal


logger = logging.getLogger(__name__)


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    with SessionLocal() as session:
        count = build_contract_service(session).process_pending()
    logger.info("Contract follow-up complete: processed=%s", count)


if __name__ == "__main__":
    main()
