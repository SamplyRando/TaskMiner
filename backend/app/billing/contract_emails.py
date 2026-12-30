"""Durable copies of what the subscriber agreed to or asked for."""

from dataclasses import dataclass

from app.billing.consent import CONSENT_COPIES
from app.billing.legal import (
    REFUND_DAYS,
    SELLER,
    SELLER_CONTACT,
    format_day,
    format_moment,
    format_price,
)
from app.models.subscription_contract import (
    ContractRequest,
    ContractRequestKind,
    SubscriptionContract,
)
from app.subscriptions.plans import PLAN_LIMITS, PlanCode


@dataclass(frozen=True)
class Notice:
    subject: str
    heading: str
    paragraphs: tuple[str, ...]
    action: tuple[str, str] | None = None


def contract_confirmation(contract: SubscriptionContract) -> Notice:
    """Article L221-13: everything essential is in the message, not behind a link."""

    limits = PLAN_LIMITS[PlanCode.PRO]
    price = format_price(contract.price_cents)
    paragraphs = [
        f"Votre abonnement TaskMiner Pro est actif pour l’espace de travail "
        f"« {contract.workspace_name} » depuis le {format_moment(contract.concluded_at)}."
        " Conservez cet e-mail : il confirme votre contrat.",
        f"Référence du contrat : {contract.reference}",
        f"Service : jusqu’à {limits.projects_per_workspace} projets, "
        f"{limits.members_per_workspace} membres et {limits.ai_requests_per_month} "
        "requêtes IA par mois pour cet espace de travail.",
        f"Prix : {price} par mois, prix total. TVA non applicable, art. 293 B du CGI. "
        "Paiement via Stripe.",
        "Durée : abonnement mensuel, renouvelé automatiquement au même tarif jusqu’à "
        "sa résiliation. Vous pouvez résilier en ligne à tout moment ; l’accès Pro "
        "reste ouvert jusqu’à la fin du mois payé.",
    ]
    consent = CONSENT_COPIES.get(contract.consent_text_version or "")
    if contract.consent_accepted_at is not None and consent is not None:
        paragraphs.append(
            f"Votre demande du {format_moment(contract.consent_accepted_at)} : "
            f"« {consent.request} »"
        )
        if consent.button:
            paragraphs.append(f"Bouton utilisé : « {consent.button} »")
        if consent.information:
            paragraphs.append(consent.information)
    paragraphs += [
        "Droit de rétractation (consommateurs) : vous pouvez changer d’avis sans "
        f"motif jusqu’au {format_day(contract.withdrawal_deadline)} inclus, avec le "
        "bouton ci-dessous, ou par une déclaration envoyée à hello@taskminer.app. "
        f"Vous êtes alors remboursé sous {REFUND_DAYS} jours, moins la part "
        "strictement proportionnelle aux jours d’accès déjà fournis à votre demande.",
        "Modèle de déclaration : « Je vous notifie ma rétractation du contrat "
        f"TaskMiner Pro {contract.reference}, conclu le "
        f"{format_day(contract.concluded_at)}. Nom, adresse, date. »",
        "Réclamation : écrivez d’abord à hello@taskminer.app. Sans solution, un "
        "consommateur peut saisir gratuitement le CM2C, 49 rue de Ponthieu, "
        "75008 Paris, www.cm2c.net.",
        f"Vendeur : {SELLER}. Contact : {SELLER_CONTACT}.",
    ]
    return Notice(
        subject="Confirmation de votre abonnement TaskMiner Pro",
        heading="Votre abonnement TaskMiner Pro",
        paragraphs=tuple(paragraphs),
        action=("Renoncer au contrat ici", _form_path("retractation", contract)),
    )


def request_acknowledgement(
    contract: SubscriptionContract,
    request: ContractRequest,
) -> Notice:
    identity = (
        f"Contrat {contract.reference}, TaskMiner Pro, espace de travail "
        f"« {contract.workspace_name} », conclu le {format_day(contract.concluded_at)}."
    )
    author = f"Déclaration faite par {request.full_name} ({request.email})."
    if request.kind == ContractRequestKind.WITHDRAWAL.value:
        return Notice(
            subject="Accusé de réception de votre rétractation",
            heading="Votre rétractation est enregistrée",
            paragraphs=(
                "Nous avons bien reçu votre déclaration de rétractation le "
                f"{format_moment(request.submitted_at)}.",
                f"Contenu de votre déclaration : « Je notifie ma rétractation du "
                f"contrat désigné ci-dessous. » {identity} {author}",
                "Votre abonnement prend fin et aucun nouveau prélèvement ne sera "
                "effectué. Vos projets sont conservés, dans les limites de l’offre "
                "gratuite.",
                f"Vous serez remboursé au plus tard {REFUND_DAYS} jours après cette "
                "demande, par le même moyen de paiement. Seule la part strictement "
                "proportionnelle aux jours d’accès déjà fournis à votre demande peut "
                "être déduite.",
                f"Vendeur : {SELLER}. Contact : {SELLER_CONTACT}.",
            ),
        )
    effective = (
        f"Elle prend effet le {format_day(request.effective_at)} : l’accès Pro reste "
        "ouvert jusque-là"
        if request.effective_at is not None
        else "Elle prend effet à la fin de la période déjà payée"
    )
    return Notice(
        subject="Confirmation de la résiliation de votre abonnement",
        heading="Votre résiliation est enregistrée",
        paragraphs=(
            "Nous avons bien reçu la notification de votre résiliation le "
            f"{format_moment(request.submitted_at)}.",
            f"{identity} {author}",
            f"{effective}, puis les limites de l’offre gratuite s’appliquent. Aucun "
            "nouveau prélèvement ne sera effectué et vos projets sont conservés.",
            "Le mois en cours n’est pas remboursé. Si vous êtes un consommateur et que "
            "vous avez souscrit il y a moins de 14 jours, la rétractation, elle, "
            "ouvre droit à un remboursement.",
            f"Vendeur : {SELLER}. Contact : {SELLER_CONTACT}.",
        ),
    )


def operator_notice(
    contract: SubscriptionContract,
    request: ContractRequest,
    refund_cents: int | None,
) -> Notice:
    withdrawal = request.kind == ContractRequestKind.WITHDRAWAL.value
    paragraphs = [
        f"Contrat {contract.reference}, conclu le {format_moment(contract.concluded_at)}.",
        f"Demande reçue le {format_moment(request.submitted_at)}.",
        f"Abonnement Stripe : {contract.stripe_subscription_id}.",
        "Arrêt de l’abonnement dans Stripe : "
        + ("fait." if request.stripe_applied_at else "À FAIRE, l’appel a échoué."),
    ]
    if withdrawal and refund_cents is not None:
        paragraphs.append(
            f"Remboursement à effectuer dans Stripe : {format_price(refund_cents)}, à "
            f"vérifier, au plus tard {REFUND_DAYS} jours après la demande. Il n’est "
            "pas automatique."
        )
    return Notice(
        subject=f"{'Rétractation' if withdrawal else 'Résiliation'} {contract.reference}",
        heading="Rétractation à traiter" if withdrawal else "Résiliation reçue",
        paragraphs=tuple(paragraphs),
    )


def _form_path(page: str, contract: SubscriptionContract) -> str:
    # In the fragment: it never reaches a server log nor an analytics tool.
    return f"/{page}#{contract.reference}"
