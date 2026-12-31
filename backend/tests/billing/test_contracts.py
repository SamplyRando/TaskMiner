from collections.abc import Generator, Mapping
from datetime import date, datetime, timedelta, timezone
from uuid import uuid4

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import (
    build_contract_service,
    get_billing_provider_dependency,
    get_email_provider,
)
from app.billing.consent import IMMEDIATE_SERVICE_CONSENT_TYPE
from app.billing.contract_emails import contract_confirmation
from app.billing.contracts import new_reference, normalize_reference
from app.billing.legal import (
    PARIS,
    format_day,
    proportional_refund_cents,
    withdrawal_deadline,
)
from app.email.provider import EmailDeliveryResult, EmailMessage, EmailProviderError
from app.email.service import EmailService
from app.main import app
from app.models.billing_checkout_consent import BillingCheckoutConsent
from app.models.subscription_contract import ContractRequest, SubscriptionContract
from app.models.workspace import Workspace
from tests.billing.test_service import (
    CHECKBOX_CONSENT_PAYLOAD,
    CHECKOUT_CONSENT_PAYLOAD,
    DIALOG_CONSENT_PAYLOAD,
    StubBillingProvider,
    make_event,
    make_subscription_state,
    override_billing,
)
from tests.factories import CreatedWorkspace, RegisteredUser


class Mailbox:
    provider_name = "noop"

    def __init__(self) -> None:
        self.messages: list[EmailMessage] = []
        self.failures_remaining = 0

    def send(self, message: EmailMessage) -> EmailDeliveryResult:
        if self.failures_remaining:
            self.failures_remaining -= 1
            raise EmailProviderError("tests-only failure")
        self.messages.append(message)
        return EmailDeliveryResult(delivered=True)

    def to(self, recipient: str) -> list[EmailMessage]:
        return [item for item in self.messages if item.recipient == recipient]


@pytest.fixture
def mailbox() -> Generator[Mailbox, None, None]:
    box = Mailbox()
    app.dependency_overrides[get_email_provider] = lambda: box
    yield box
    app.dependency_overrides.pop(get_email_provider, None)


@pytest.fixture
def stripe_stub(
    monkeypatch: pytest.MonkeyPatch,
) -> Generator[StubBillingProvider, None, None]:
    provider = StubBillingProvider()
    override_billing(monkeypatch, provider)
    monkeypatch.setattr("app.api.deps.get_billing_provider", lambda: provider)
    yield provider
    app.dependency_overrides.pop(get_billing_provider_dependency, None)


def subscribe(
    client: TestClient,
    workspace: CreatedWorkspace,
    provider: StubBillingProvider,
    *,
    concluded_at: datetime | None = None,
    payload: Mapping[str, object] | None = None,
) -> str:
    """Go through the consent, Checkout and the activation webhook."""

    checkout = client.post(
        f"/api/v1/workspaces/{workspace.id}/billing/checkout",
        headers=workspace.owner.headers,
        json=CHECKOUT_CONSENT_PAYLOAD if payload is None else payload,
    )
    assert checkout.status_code == 200
    request = provider.checkout_requests[-1]
    provider.event = make_event(
        workspace.id,
        created_at=concluded_at,
        checkout_attempt_id=request.attempt_id if request.include_attempt_id else None,
    )
    response = client.post("/api/v1/billing/stripe/webhook", content=b"{}")
    assert response.status_code == 200
    contract = client.get(
        f"/api/v1/workspaces/{workspace.id}/billing/contract",
        headers=workspace.owner.headers,
    ).json()
    return str(contract["reference"])


def declaration(reference: str, email: str = "ada@example.com") -> dict[str, str]:
    return {"reference": reference, "full_name": "Ada Lovelace", "email": email}


def test_the_withdrawal_period_ends_on_a_working_day() -> None:
    def last_day(value: datetime) -> date:
        return withdrawal_deadline(value).date()

    # Tuesday 29 December 2026 + 14 days = Tuesday 12 January 2027.
    assert last_day(datetime(2026, 12, 29, 10, tzinfo=timezone.utc)) == date(
        2027, 1, 12
    )
    # 23:30 UTC is already the next day in Paris.
    assert last_day(datetime(2026, 12, 29, 23, 30, tzinfo=timezone.utc)) == date(
        2027, 1, 13
    )
    # Saturday 2 January runs until Monday; Easter Monday until Tuesday.
    assert last_day(datetime(2026, 12, 19, 10, tzinfo=timezone.utc)) == date(2027, 1, 4)
    assert last_day(datetime(2027, 3, 15, 10, tzinfo=timezone.utc)) == date(2027, 3, 30)


def test_the_refund_only_keeps_the_days_provided() -> None:
    start = datetime(2027, 1, 1, tzinfo=timezone.utc)
    end = start + timedelta(days=30)

    def refund(days: float) -> int:
        return proportional_refund_cents(
            1_200,
            period_start=start,
            period_end=end,
            withdrawn_at=start + timedelta(days=days),
        )

    assert refund(0) == 1_200
    assert refund(3) == 1_080
    assert refund(30) == 0
    assert refund(45) == 0
    assert format_day(start.astimezone(PARIS)) == "1er janvier 2027"


def test_references_survive_a_manual_copy() -> None:
    reference = new_reference()

    assert normalize_reference(reference.lower().replace("-", " ")) == reference
    assert normalize_reference("tm-oil0-0000-0000") == "TM-0110-0000-0000"


def test_a_subscription_is_confirmed_once_on_a_durable_medium(
    client: TestClient,
    workspace: CreatedWorkspace,
    database_session: Session,
    stripe_stub: StubBillingProvider,
    mailbox: Mailbox,
) -> None:
    reference = subscribe(client, workspace, stripe_stub)

    [message] = mailbox.to(workspace.owner.email)
    for expected in (
        reference,
        "12,00 € par mois",
        "TVA non applicable",
        "En cliquant, je demande l’accès Pro dès le paiement et reconnais perdre "
        "mon droit de rétractation après exécution complète du contrat.",
        "Bouton utilisé : « Passer à Pro »",
        "Consommateurs : 14 jours pour se rétracter en ligne. Seul le service "
        "fourni est dû au prorata.",
        "Droit de rétractation",
        "renouvelé automatiquement",
        "SIREN 988 573 580",
        "CM2C",
        f"/retractation#{reference}",
    ):
        assert expected in message.text
    consent = database_session.scalar(select(BillingCheckoutConsent))
    contract = database_session.scalar(select(SubscriptionContract))
    assert consent is not None and contract is not None
    assert contract.consent_text_version == consent.text_version == "2026-12-30-v4"
    assert contract.consent_accepted_at == consent.accepted_at
    assert contract.confirmation_sent_at is not None

    # The renewal opens neither a new contract nor a new withdrawal period.
    stripe_stub.event = make_event(
        workspace.id,
        event_id="evt_renewal",
        created_at=datetime.now(timezone.utc) + timedelta(days=30),
    )
    client.post("/api/v1/billing/stripe/webhook", content=b"{}")

    assert database_session.scalar(select(func.count(SubscriptionContract.id))) == 1
    assert len(mailbox.messages) == 1


def test_dialog_checkout_keeps_its_original_button_and_wording(
    client: TestClient,
    workspace: CreatedWorkspace,
    database_session: Session,
    stripe_stub: StubBillingProvider,
    mailbox: Mailbox,
) -> None:
    subscribe(client, workspace, stripe_stub, payload=DIALOG_CONSENT_PAYLOAD)
    contract = database_session.scalars(select(SubscriptionContract)).one()
    [message] = mailbox.to(workspace.owner.email)
    assert contract.consent_text_version == "2026-12-30-v3"
    for expected in (
        "Je demande l’activation de Pro dès le paiement, avant la fin des 14 jours "
        "de rétractation. Je comprends que ce droit prend fin une fois le service "
        "entièrement exécuté.",
        "Demander l’accès immédiat et continuer",
        "Consommateurs, vous pouvez vous rétracter en ligne depuis Abonnement. "
        "Seul le service déjà fourni est dû au prorata.",
    ):
        assert expected in message.text
    assert "Passer à Pro" not in message.text


def test_legacy_checkout_and_historical_confirmation_keep_their_own_wording(
    client: TestClient,
    workspace: CreatedWorkspace,
    database_session: Session,
    stripe_stub: StubBillingProvider,
    mailbox: Mailbox,
) -> None:
    subscribe(client, workspace, stripe_stub, payload=CHECKBOX_CONSENT_PAYLOAD)
    contract = database_session.scalars(select(SubscriptionContract)).one()
    [message] = mailbox.to(workspace.owner.email)
    assert contract.consent_text_version == "2026-12-29-v2"
    assert (
        "Je demande à bénéficier de l’accès Pro dès la validation de mon paiement"
        in message.text
    )
    assert "Bouton utilisé" not in message.text

    contract.consent_text_version = "2026-09-12-v1"
    text = " ".join(contract_confirmation(contract).paragraphs)
    assert "Je demande que l’accès à TaskMiner Pro commence immédiatement" in text
    assert "Bouton utilisé" not in text
    contract.consent_text_version = "unknown"
    assert "Votre demande du" not in " ".join(
        contract_confirmation(contract).paragraphs
    )


@pytest.mark.parametrize("match", ["original", "unknown", "absent", "other_owner"])
def test_contract_never_infers_button_click_from_latest_workspace_consent(
    client: TestClient,
    workspace: CreatedWorkspace,
    database_session: Session,
    stripe_stub: StubBillingProvider,
    mailbox: Mailbox,
    match: str,
) -> None:
    # A webhook may be delayed past a subsequent checkout attempt.
    original_id = uuid4()
    accepted_at = datetime.now(timezone.utc) - timedelta(hours=1)
    for attempt_id, timestamp, version in [
        (original_id, accepted_at, "2026-12-30-v3"),
        (uuid4(), accepted_at + timedelta(minutes=45), "2026-12-30-v4"),
    ]:
        database_session.add(
            BillingCheckoutConsent(
                workspace_id=workspace.id,
                user_id=None if match == "other_owner" else workspace.owner.id,
                checkout_attempt_id=attempt_id,
                consent_type=IMMEDIATE_SERVICE_CONSENT_TYPE,
                text_version=version,
                accepted_at=timestamp,
            )
        )
    database_session.commit()
    stripe_stub.event = make_event(
        workspace.id,
        checkout_attempt_id={"absent": None, "unknown": uuid4()}.get(
            match, original_id
        ),
    )
    response = client.post("/api/v1/billing/stripe/webhook", content=b"{}")
    assert response.status_code == 200
    contract = database_session.scalars(select(SubscriptionContract)).one()
    [message] = mailbox.to(workspace.owner.email)
    if match == "original":
        assert contract.consent_accepted_at == accepted_at
        assert "Demander l’accès immédiat et continuer" in message.text
    else:
        assert contract.consent_accepted_at is None
        assert contract.consent_text_version is None
        assert "Votre demande du" not in message.text


def test_a_consumer_withdraws_without_signing_in(
    client: TestClient,
    workspace: CreatedWorkspace,
    database_session: Session,
    stripe_stub: StubBillingProvider,
    mailbox: Mailbox,
) -> None:
    reference = subscribe(
        client,
        workspace,
        stripe_stub,
        concluded_at=datetime.now(timezone.utc) - timedelta(days=3),
    )

    first = client.post("/api/v1/billing/withdrawals", json=declaration(reference))
    again = client.post("/api/v1/billing/withdrawals", json=declaration(reference))

    assert first.status_code == 200
    assert first.json()["acknowledgement_sent"] is True
    assert again.json() == first.json()
    # Stopped at once, a single time.
    assert stripe_stub.end_requests == [("sub_test", True)]
    [receipt] = mailbox.to("ada@example.com")
    assert receipt.subject == "Accusé de réception de votre rétractation"
    assert "heure de Paris" in receipt.text
    assert "Ada Lovelace" in receipt.text and reference in receipt.text
    # Someone else's address was used: the subscriber is told too.
    assert len(mailbox.to(workspace.owner.email)) == 2
    [operator] = mailbox.to("hello@taskminer.app")
    assert "10,80 €" in operator.text
    assert "Ada Lovelace" not in operator.text
    assert database_session.scalar(select(func.count(ContractRequest.id))) == 1

    contract = client.get(
        f"/api/v1/workspaces/{workspace.id}/billing/contract",
        headers=workspace.owner.headers,
    ).json()
    assert contract["can_withdraw"] is False
    assert contract["withdrawal_submitted_at"] is not None
    # There is nothing left to terminate.
    response = client.post("/api/v1/billing/terminations", json=declaration(reference))
    assert response.status_code == 409


def test_withdrawal_is_refused_after_the_period_but_termination_stays_open(
    client: TestClient,
    workspace: CreatedWorkspace,
    stripe_stub: StubBillingProvider,
    mailbox: Mailbox,
) -> None:
    reference = subscribe(
        client,
        workspace,
        stripe_stub,
        concluded_at=datetime.now(timezone.utc) - timedelta(days=25),
    )
    period_end = datetime(2027, 3, 14, 12, tzinfo=timezone.utc)
    stripe_stub.current_subscription = make_subscription_state(
        workspace.id, cancel_at_period_end=True, cancel_at=period_end
    )

    withdrawal = client.post("/api/v1/billing/withdrawals", json=declaration(reference))
    termination = client.post(
        "/api/v1/billing/terminations", json=declaration(reference)
    )

    assert withdrawal.status_code == 409
    assert withdrawal.json()["detail"]["code"] == "withdrawal_period_over"
    assert termination.status_code == 200
    assert stripe_stub.end_requests == [("sub_test", False)]
    [message] = mailbox.to("ada@example.com")
    assert "Elle prend effet le 14 mars 2027" in message.text
    assert "n’est pas remboursé" in message.text


def test_a_provider_failure_never_loses_a_withdrawal(
    client: TestClient,
    workspace: CreatedWorkspace,
    database_session: Session,
    stripe_stub: StubBillingProvider,
    mailbox: Mailbox,
) -> None:
    reference = subscribe(client, workspace, stripe_stub)
    stripe_stub.end_failures_remaining = 1
    mailbox.failures_remaining = 1

    response = client.post("/api/v1/billing/withdrawals", json=declaration(reference))

    assert response.status_code == 200
    assert response.json()["acknowledgement_sent"] is False
    [operator] = mailbox.to("hello@taskminer.app")
    assert "À FAIRE" in operator.text

    service = build_contract_service(
        database_session,
        EmailService(mailbox, sender="TaskMiner <a@b.c>", frontend_url="https://t.app"),  # type: ignore[arg-type]
    )
    assert service.process_pending() == 1
    assert service.process_pending() == 0
    assert stripe_stub.end_requests == [("sub_test", True)]
    assert len(mailbox.to("ada@example.com")) == 1


def test_the_end_of_the_subscription_closes_the_contract(
    client: TestClient,
    workspace: CreatedWorkspace,
    database_session: Session,
    stripe_stub: StubBillingProvider,
    mailbox: Mailbox,
) -> None:
    reference = subscribe(client, workspace, stripe_stub)
    stripe_stub.event = make_event(
        workspace.id,
        event_id="evt_deleted",
        event_type="customer.subscription.deleted",
        provider_status="canceled",
        created_at=datetime.now(timezone.utc) + timedelta(minutes=1),
    )
    client.post("/api/v1/billing/stripe/webhook", content=b"{}")

    contract = database_session.scalar(select(SubscriptionContract))
    assert contract is not None and contract.ended_at is not None
    response = client.post("/api/v1/billing/terminations", json=declaration(reference))
    assert response.json()["detail"]["code"] == "contract_ended"

    # The evidence outlives the workspace.
    row = database_session.get(Workspace, workspace.id)
    database_session.delete(row)
    database_session.commit()
    database_session.expire_all()
    contract = database_session.scalar(select(SubscriptionContract))
    assert contract is not None and contract.workspace_id is None


def test_references_cannot_be_guessed_nor_read_by_others(
    client: TestClient,
    workspace: CreatedWorkspace,
    other_user: RegisteredUser,
    stripe_stub: StubBillingProvider,
    mailbox: Mailbox,
) -> None:
    subscribe(client, workspace, stripe_stub)

    assert (
        client.get(
            f"/api/v1/workspaces/{workspace.id}/billing/contract",
            headers=other_user.headers,
        ).json()
        is None
    )
    codes = [
        client.post(
            "/api/v1/billing/withdrawals", json=declaration(new_reference())
        ).status_code
        for _ in range(21)
    ]
    assert codes[0] == 404
    assert codes[-1] == 429
    assert stripe_stub.end_requests == []
