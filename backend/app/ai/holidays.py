"""National public holidays, computed offline so that a plan never depends on an API."""

from datetime import date, timedelta
from functools import lru_cache
from typing import Literal


HolidayCalendarCode = Literal["FR", "none"]

_FRENCH_FIXED_DAYS = (
    (1, 1),
    (5, 1),
    (5, 8),
    (7, 14),
    (8, 15),
    (11, 1),
    (11, 11),
    (12, 25),
)


def easter_sunday(year: int) -> date:
    """Gregorian computus (Meeus/Jones/Butcher)."""

    a, (b, c) = year % 19, divmod(year, 100)
    d, e = divmod(b, 4)
    g = (8 * b + 13) // 25
    h = (19 * a + b - d - g + 15) % 30
    i, k = divmod(c, 4)
    weekday = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * weekday) // 451
    month, day = divmod(h + weekday - 7 * m + 114, 31)
    return date(year, month, day + 1)


@lru_cache(maxsize=64)
def french_holidays(year: int) -> frozenset[date]:
    """The eleven days of article L3133-1 of the French labour code.

    The two extra days of Alsace-Moselle and overseas days are not included.
    """

    easter = easter_sunday(year)
    movable = (easter + timedelta(days=offset) for offset in (1, 39, 50))
    return frozenset(
        [date(year, month, day) for month, day in _FRENCH_FIXED_DAYS] + [*movable]
    )


def is_holiday(value: date, calendar: HolidayCalendarCode) -> bool:
    return calendar == "FR" and value in french_holidays(value.year)


def default_calendar(timezone: str) -> HolidayCalendarCode:
    """French holidays only make sense by default for a user in France."""

    return "FR" if timezone == "Europe/Paris" else "none"
