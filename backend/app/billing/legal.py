"""Deterministic rules of the French consumer code for distance subscriptions.

Texts used: articles L221-13, L221-18, L221-19, L221-21, L221-24, L221-25 and
L215-1-1 of the consumer code, article 11a of directive 2011/83/EU.
"""

from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from app.ai.scheduler import next_working_day


PARIS = ZoneInfo("Europe/Paris")
WITHDRAWAL_DAYS = 14
REFUND_DAYS = 14

# Published by the publisher on the legal notice page.
SELLER = (
    "Iskander Hadji, entrepreneur individuel, SIREN 988 573 580, "
    "15 rue François de Vaux de Foletier, 17000 La Rochelle, France"
)
SELLER_CONTACT = "hello@taskminer.app, 06 14 71 30 20"

_MONTHS = (
    "janvier",
    "février",
    "mars",
    "avril",
    "mai",
    "juin",
    "juillet",
    "août",
    "septembre",
    "octobre",
    "novembre",
    "décembre",
)


def withdrawal_deadline(concluded_at: datetime) -> datetime:
    """Last instant of the withdrawal period.

    The day of the contract does not count, and a period that would end on a
    Saturday, a Sunday or a public holiday runs until the next working day.
    """

    last_day = concluded_at.astimezone(PARIS).date() + timedelta(days=WITHDRAWAL_DAYS)
    return datetime.combine(
        next_working_day(last_day, "FR"),
        time(23, 59, 59),
        tzinfo=PARIS,
    )


def proportional_refund_cents(
    price_cents: int,
    *,
    period_start: datetime,
    period_end: datetime,
    withdrawn_at: datetime,
) -> int:
    """Price paid minus the part already provided, rounded for the consumer."""

    total = (period_end - period_start).total_seconds()
    if total <= 0:
        return price_cents
    used = (withdrawn_at - period_start).total_seconds()
    share = min(max(used / total, 0.0), 1.0)
    return price_cents - int(price_cents * share)


def format_day(value: datetime) -> str:
    local = value.astimezone(PARIS)
    day = "1er" if local.day == 1 else str(local.day)
    return f"{day} {_MONTHS[local.month - 1]} {local.year}"


def format_moment(value: datetime) -> str:
    local = value.astimezone(PARIS)
    return f"{format_day(value)} à {local:%H h %M} (heure de Paris)"


def format_price(cents: int) -> str:
    return f"{cents // 100},{cents % 100:02d} €"
