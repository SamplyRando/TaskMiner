"""Deterministic extraction of dates written in a French or English brief."""

from calendar import monthrange
from dataclasses import dataclass
from datetime import date, timedelta
import re
import unicodedata


_NUMBERS = {
    "un": 1, "une": 1, "a": 1, "one": 1,
    "deux": 2, "two": 2,
    "trois": 3, "three": 3,
    "quatre": 4, "four": 4,
    "cinq": 5, "five": 5,
    "six": 6,
    "sept": 7, "seven": 7,
    "huit": 8, "eight": 8,
    "neuf": 9, "nine": 9,
    "dix": 10, "ten": 10,
    "quinze": 15, "fifteen": 15,
}  # fmt: skip
_MONTHS = {
    "janvier": 1, "january": 1, "fevrier": 2, "february": 2, "mars": 3, "march": 3,
    "avril": 4, "april": 4, "mai": 5, "may": 5, "juin": 6, "june": 6,
    "juillet": 7, "july": 7, "aout": 8, "august": 8, "septembre": 9, "september": 9,
    "octobre": 10, "october": 10, "novembre": 11, "november": 11,
    "decembre": 12, "december": 12,
}  # fmt: skip
_MONTH_PATTERN = "|".join(sorted(_MONTHS, key=len, reverse=True))
_NUMBER_PATTERN = r"\d{1,3}|" + "|".join(sorted(_NUMBERS, key=len, reverse=True))

_RELATIVE = re.compile(
    rf"\b(?P<prefix>dans|d'ici|sous|en|in|within)\s+(?:environ\s+|about\s+)?"
    rf"(?P<count>{_NUMBER_PATTERN})\s+"
    r"(?P<unit>jours?|semaines?|mois|days?|weeks?|months?)\b"
)
_ABSOLUTE = re.compile(
    r"\b(?P<iso>\d{4}-\d{2}-\d{2})\b"
    r"|\b(?P<d1>\d{1,2})/(?P<m1>\d{1,2})/(?P<y1>\d{4})\b"
    rf"|\b(?P<d2>\d{{1,2}})(?:er)?\s+(?P<m2>{_MONTH_PATTERN})(?:\s+(?P<y2>\d{{4}}))?\b"
    rf"|\b(?P<m3>{_MONTH_PATTERN})\s+(?P<d3>\d{{1,2}})(?:st|nd|rd|th)?"
    r"(?:,?\s+(?P<y3>\d{4}))?\b"
    rf"|\bfin\s+(?P<m4>{_MONTH_PATTERN})(?:\s+(?P<y4>\d{{4}}))?\b"
    r"|\b(?P<eom>fin du mois|end of the month)\b"
)
_START_CUE = re.compile(
    r"(?:a partir du|a compter du|des le|debut(?:er|ant|e)?(?: prevu)? le"
    r"|commen(?:ce|cer|cant)(?:ra)? le|demarr(?:e|er|age)(?: prevu)? le"
    r"|starting(?: on)?|from|start on)\s*$"
)
_DEADLINE_WORDS = re.compile(
    r"livr|delai|echeance|deadline|avant|d'ici|au plus tard|termin|pret|lanc"
    r"|mise en ligne|deliver|launch|due|ready|before"
)


@dataclass(frozen=True)
class BriefDates:
    """Dates explicitly written by the user, already resolved to calendar days."""

    start: date | None
    target: date | None
    mentioned: frozenset[date]


def extract_brief_dates(
    text: str,
    today: date,
    *,
    require_deadline_wording: bool = True,
) -> BriefDates:
    """Resolve explicit and relative dates against the user's real current day."""

    normalized = _normalize(text)
    start: date | None = None
    targets: list[date] = []
    mentioned: set[date] = set()

    for match in _ABSOLUTE.finditer(normalized):
        value = _absolute_date(match, today)
        if value is None:
            continue
        mentioned.add(value)
        if _START_CUE.search(normalized[: match.start()]):
            start = value
        elif not require_deadline_wording or _is_deadline(normalized, match.start()):
            targets.append(value)

    for match in _RELATIVE.finditer(normalized):
        value = _shift(today, match["count"], match["unit"])
        if value is None:
            continue
        mentioned.add(value)
        if (
            not require_deadline_wording
            or match["prefix"] in {"d'ici", "sous", "within"}
            or _is_deadline(normalized, match.start())
        ):
            targets.append(value)

    return BriefDates(
        start=start,
        target=max(targets) if targets else None,
        mentioned=frozenset(mentioned),
    )


def _normalize(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text.replace("’", "'").casefold())
    return "".join(char for char in decomposed if not unicodedata.combining(char))


def _is_deadline(text: str, position: int) -> bool:
    """Look for deadline wording in the sentence that leads to the date."""

    sentence_start = max(text.rfind(mark, 0, position) for mark in ".!?\n") + 1
    return _DEADLINE_WORDS.search(text[sentence_start:position]) is not None


def _shift(today: date, count: str, unit: str) -> date | None:
    amount = int(count) if count.isdigit() else _NUMBERS[count]
    if amount == 0:
        return None
    if unit.startswith(("jour", "day")):
        return today + timedelta(days=amount)
    if unit.startswith(("semaine", "week")):
        return today + timedelta(weeks=amount)
    month_index = today.month - 1 + amount
    year, month = today.year + month_index // 12, month_index % 12 + 1
    return date(year, month, min(today.day, monthrange(year, month)[1]))


def _absolute_date(match: re.Match[str], today: date) -> date | None:
    try:
        if match["iso"]:
            return date.fromisoformat(match["iso"])
        if match["d1"]:
            return date(int(match["y1"]), int(match["m1"]), int(match["d1"]))
        if match["eom"]:
            return date(today.year, today.month, monthrange(today.year, today.month)[1])
        if match["m4"]:
            month = _MONTHS[match["m4"]]
            year = int(match["y4"]) if match["y4"] else today.year
            if not match["y4"] and month < today.month:
                year += 1
            return date(year, month, monthrange(year, month)[1])
        day, month_name, explicit_year = (
            (match["d2"], match["m2"], match["y2"])
            if match["d2"]
            else (match["d3"], match["m3"], match["y3"])
        )
        month = _MONTHS[month_name]
        if explicit_year:
            return date(int(explicit_year), month, int(day))
        candidate = date(today.year, month, int(day))
        # A day written without a year means its next occurrence.
        if candidate < today:
            candidate = date(today.year + 1, month, int(day))
        return candidate
    except ValueError:
        return None
