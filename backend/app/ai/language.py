import re


_FRENCH_TEXT_MARKERS = {
    "afin",
    "auprès",
    "avec",
    "dans",
    "de",
    "des",
    "du",
    "la",
    "lancement",
    "le",
    "les",
    "mon",
    "notre",
    "organise",
    "pour",
    "projet",
    "précise",
    "tâche",
    "utilisateurs",
    "un",
    "une",
    "je",
    "site",
}
_ENGLISH_TEXT_MARKERS = {
    "and",
    "for",
    "from",
    "launch",
    "project",
    "the",
    "this",
    "users",
    "with",
}


def is_likely_french(value: str) -> bool:
    normalized_value = value.casefold()
    normalized_words = set(re.findall(r"[\wÀ-ÿ]+", normalized_value))
    french_score = len(normalized_words & _FRENCH_TEXT_MARKERS)
    english_score = len(normalized_words & _ENGLISH_TEXT_MARKERS)
    has_french_diacritic = bool(re.search(r"[àâçéèêëîïôûùüÿœ]", normalized_value))
    return (
        has_french_diacritic and french_score >= 1 and french_score >= english_score
    ) or (french_score >= 2 and french_score > english_score)
