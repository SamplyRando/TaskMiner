"""Append-only copies of the request shown before a Pro checkout."""

from dataclasses import dataclass


@dataclass(frozen=True)
class ConsentCopy:
    request: str
    button: str | None = None
    information: str | None = None


IMMEDIATE_SERVICE_CONSENT_TYPE = "immediate_service_before_withdrawal_period_end"
CHECKBOX_CONSENT_VERSION = "2026-12-29-v2"
LEGACY_CONSENT_VERSIONS = {"2026-09-12-v1", CHECKBOX_CONSENT_VERSION}
DIALOG_CONSENT_VERSION = "2026-12-30-v3"
IMMEDIATE_SERVICE_CONSENT_TEXT_VERSION = "2026-12-30-v4"
CONSENT_COPIES = {
    "2026-09-12-v1": ConsentCopy(
        "Je demande que l’accès à TaskMiner Pro commence immédiatement, "
        "avant la fin du délai légal de rétractation de 14 jours."
    ),
    CHECKBOX_CONSENT_VERSION: ConsentCopy(
        "Je demande à bénéficier de l’accès Pro dès la validation de mon paiement, "
        "avant la fin du délai de rétractation de 14 jours."
    ),
    DIALOG_CONSENT_VERSION: ConsentCopy(
        request="Je demande l’activation de Pro dès le paiement, avant la fin des "
        "14 jours de rétractation. Je comprends que ce droit prend fin une fois "
        "le service entièrement exécuté.",
        button="Demander l’accès immédiat et continuer",
        information="Consommateurs, vous pouvez vous rétracter en ligne depuis "
        "Abonnement. Seul le service déjà fourni est dû au prorata.",
    ),
    IMMEDIATE_SERVICE_CONSENT_TEXT_VERSION: ConsentCopy(
        request="En cliquant, je demande l’accès Pro dès le paiement et reconnais "
        "perdre mon droit de rétractation après exécution complète du contrat.",
        button="Passer à Pro",
        information="Consommateurs : 14 jours pour se rétracter en ligne. "
        "Seul le service fourni est dû au prorata.",
    ),
}
