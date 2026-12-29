from datetime import date

import pytest

from app.ai.brief_dates import extract_brief_dates


TODAY = date(2026, 12, 29)


@pytest.mark.parametrize(
    ("brief", "expected"),
    [
        ("Un site avec une livraison prévue dans trois semaines…", date(2027, 1, 19)),
        ("Il faut livrer d’ici 2 mois", date(2027, 2, 28)),
        ("Application à terminer avant le 15 mars", date(2027, 3, 15)),
        ("Lancement le 1er février 2027", date(2027, 2, 1)),
        ("Échéance : 31/01/2027", date(2027, 1, 31)),
        ("À livrer pour fin janvier", date(2027, 1, 31)),
        ("Prêt avant fin du mois", date(2026, 12, 31)),
        ("Deliver the site within 10 days", date(2027, 1, 8)),
        ("The launch is due by March 3, 2027", date(2027, 3, 3)),
        ("Livraison le 2027-04-02", date(2027, 4, 2)),
    ],
)
def test_deadline_is_resolved_from_the_real_day(brief: str, expected: date) -> None:
    assert extract_brief_dates(brief, TODAY).target == expected


@pytest.mark.parametrize(
    "brief",
    [
        "Créer un site internet",
        "Une réunion est prévue dans deux semaines avec le client",
        "Un budget de 3 000 euros et 12 pages",
        "Livraison le 31 février",
    ],
)
def test_no_deadline_is_invented(brief: str) -> None:
    assert extract_brief_dates(brief, TODAY).target is None


def test_start_and_deadline_are_told_apart() -> None:
    dates = extract_brief_dates(
        "Le projet démarre le 11 janvier 2027 et doit être livré avant le 12 mars.",
        TODAY,
    )

    assert dates.start == date(2027, 1, 11)
    assert dates.target == date(2027, 3, 12)
