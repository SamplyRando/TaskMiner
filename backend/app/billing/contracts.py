"""Online contract life: confirmation, withdrawal and termination.

A request is recorded first and always. Stripe and e-mail come after; whatever fails
is retried by `python -m app.commands.process_contract_requests`, never lost.
"""

from collections.abc import Callable
from datetime import datetime, timezone
import logging
import re
import secrets
from uuid import UUID

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.billing.consent import IMMEDIATE_SERVICE_CONSENT_TYPE, LEGACY_CONSENT_VERSIONS
from app.billing.contract_emails import (
    Notice,
    contract_confirmation,
    operator_notice,
    request_acknowledgement,
)
from app.billing.legal import proportional_refund_cents, withdrawal_deadline
from app.billing.provider import BillingProvider, BillingProviderError
from app.email.provider import EmailProviderError
from app.email.service import EmailService
from app.models.billing_checkout_consent import BillingCheckoutConsent
from app.models.subscription_contract import (
    ContractRequest,
    ContractRequestKind,
    SubscriptionContract,
)
from app.models.user import User
from app.models.workspace import Workspace
from app.subscriptions.plans import PRO_MONTHLY_PRICE_CENTS


logger = logging.getLogger(__name__)

# No I, L, O, U: a reference can be read aloud or copied by hand.
_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"


class ContractNotFoundError(Exception):
    """Raised when no contract matches the reference."""


class WithdrawalPeriodOverError(Exception):
    """Raised when the withdrawal period has expired."""


class ContractEndedError(Exception):
    """Raised when there is nothing left to end."""


def new_reference() -> str:
    code = "".join(secrets.choice(_ALPHABET) for _ in range(12))
    return f"TM-{code[:4]}-{code[4:8]}-{code[8:]}"


def normalize_reference(value: str) -> str:
    code = re.sub(r"[^0-9A-Z]", "", value.upper()).removeprefix("TM")
    code = code.translate(str.maketrans("OIL", "011"))
    return f"TM-{code[:4]}-{code[4:8]}-{code[8:]}"


def record_contract(
    session: Session,
    *,
    workspace_id: UUID,
    stripe_subscription_id: str,
    concluded_at: datetime,
    period_end: datetime | None,
    checkout_attempt_id: UUID | None,
) -> None:
    """Add the contract to the caller's transaction, once per Stripe subscription."""

    known = session.scalar(
        select(SubscriptionContract.id).where(
            SubscriptionContract.stripe_subscription_id == stripe_subscription_id
        )
    )
    workspace = session.get(Workspace, workspace_id)
    if known is not None or workspace is None:
        return
    owner = session.get(User, workspace.owner_id)
    if owner is None:
        return
    evidence = select(BillingCheckoutConsent).where(
        BillingCheckoutConsent.workspace_id == workspace_id,
        BillingCheckoutConsent.user_id == owner.id,
        BillingCheckoutConsent.consent_type == IMMEDIATE_SERVICE_CONSENT_TYPE,
    )
    if checkout_attempt_id is not None:
        consent = session.scalar(
            evidence.where(
                BillingCheckoutConsent.checkout_attempt_id == checkout_attempt_id
            )
        )
    else:
        # Older checkbox checkouts carried only a workspace ID. Never attribute
        # a button click to a subscription without its matching attempt ID.
        consent = session.scalar(
            evidence.order_by(BillingCheckoutConsent.accepted_at.desc()).limit(1)
        )
        if consent is not None and consent.text_version not in LEGACY_CONSENT_VERSIONS:
            consent = None
    session.add(
        SubscriptionContract(
            reference=new_reference(),
            workspace_id=workspace_id,
            workspace_name=workspace.name,
            user_id=owner.id,
            customer_email=owner.email,
            stripe_subscription_id=stripe_subscription_id,
            price_cents=PRO_MONTHLY_PRICE_CENTS,
            concluded_at=concluded_at,
            period_end=period_end,
            withdrawal_deadline=withdrawal_deadline(concluded_at),
            consent_text_version=consent.text_version if consent else None,
            consent_accepted_at=consent.accepted_at if consent else None,
        )
    )


def end_contract(
    session: Session,
    stripe_subscription_id: str,
    ended_at: datetime,
) -> None:
    contract = session.scalar(
        select(SubscriptionContract).where(
            SubscriptionContract.stripe_subscription_id == stripe_subscription_id
        )
    )
    if contract is not None and contract.ended_at is None:
        contract.ended_at = ended_at


class ContractService:
    def __init__(
        self,
        session: Session,
        email_service: EmailService,
        billing_provider: BillingProvider | None,
        *,
        operator_email: str,
        clock: Callable[[], datetime] | None = None,
    ) -> None:
        self.session = session
        self.email_service = email_service
        self.billing_provider = billing_provider
        self.operator_email = operator_email
        self.clock = clock or (lambda: datetime.now(timezone.utc))

    def current(self, user: User, workspace_id: UUID) -> SubscriptionContract | None:
        """Latest contract of a workspace, for the person who signed it."""

        return self.session.scalar(
            select(SubscriptionContract)
            .where(
                SubscriptionContract.workspace_id == workspace_id,
                SubscriptionContract.user_id == user.id,
            )
            .order_by(SubscriptionContract.concluded_at.desc())
            .limit(1)
        )

    def can_withdraw(self, contract: SubscriptionContract) -> bool:
        return (
            contract.request(ContractRequestKind.WITHDRAWAL) is None
            and self.clock() <= contract.withdrawal_deadline
        )

    def submit(
        self,
        kind: ContractRequestKind,
        *,
        reference: str,
        full_name: str,
        email: str,
    ) -> ContractRequest:
        contract = self.session.scalar(
            select(SubscriptionContract)
            .where(SubscriptionContract.reference == normalize_reference(reference))
            .with_for_update()
        )
        if contract is None:
            raise ContractNotFoundError
        existing = contract.request(kind)
        if existing is not None:
            # A second click or a reload shows the same receipt.
            self.session.rollback()
            return existing
        now = self.clock()
        if kind is ContractRequestKind.WITHDRAWAL:
            if now > contract.withdrawal_deadline:
                raise WithdrawalPeriodOverError
        elif (
            contract.ended_at is not None
            or contract.request(ContractRequestKind.WITHDRAWAL) is not None
        ):
            raise ContractEndedError
        request = ContractRequest(
            contract=contract,
            kind=kind.value,
            full_name=full_name,
            email=email,
            submitted_at=now,
            effective_at=(
                now if kind is ContractRequestKind.WITHDRAWAL else contract.period_end
            ),
        )
        self.session.add(request)
        self.session.commit()
        self._process(request)
        return request

    def process_pending(self) -> int:
        """Retry every message or Stripe change that did not go through."""

        contracts = self.session.scalars(
            select(SubscriptionContract).where(
                SubscriptionContract.confirmation_sent_at.is_(None)
            )
        ).all()
        for contract in contracts:
            self._confirm(contract)
        requests = self.session.scalars(
            select(ContractRequest).where(
                or_(
                    ContractRequest.stripe_applied_at.is_(None),
                    ContractRequest.acknowledged_at.is_(None),
                    ContractRequest.operator_notified_at.is_(None),
                )
            )
        ).all()
        for request in requests:
            self._process(request)
        return len(contracts) + len(requests)

    def confirm_new_contract(self, stripe_subscription_id: str) -> None:
        contract = self.session.scalar(
            select(SubscriptionContract).where(
                SubscriptionContract.stripe_subscription_id == stripe_subscription_id,
                SubscriptionContract.confirmation_sent_at.is_(None),
            )
        )
        if contract is not None:
            self._confirm(contract)

    def _confirm(self, contract: SubscriptionContract) -> None:
        if self._send(
            contract.customer_email,
            contract_confirmation(contract),
            f"contract-confirmation-{contract.id}",
        ):
            contract.confirmation_sent_at = self.clock()
        self.session.commit()

    def _process(self, request: ContractRequest) -> None:
        contract = request.contract
        withdrawal = request.kind == ContractRequestKind.WITHDRAWAL.value
        if request.stripe_applied_at is None and self.billing_provider is not None:
            try:
                state = self.billing_provider.end_subscription(
                    contract.stripe_subscription_id,
                    immediately=withdrawal,
                )
            except BillingProviderError:
                logger.error("Contract request %s: Stripe change failed", request.id)
            else:
                request.stripe_applied_at = self.clock()
                if not withdrawal and state is not None:
                    request.effective_at = (
                        state.cancel_at
                        or state.current_period_end
                        or request.effective_at
                    )
            self.session.commit()
        if request.acknowledged_at is None:
            notice = request_acknowledgement(contract, request)
            sent = self._send(request.email, notice, f"contract-request-{request.id}")
            if sent and request.email.casefold() != contract.customer_email.casefold():
                # The subscriber learns about a request made with another address.
                self._send(
                    contract.customer_email, notice, f"contract-copy-{request.id}"
                )
            if sent:
                request.acknowledged_at = self.clock()
            self.session.commit()
        if request.operator_notified_at is None:
            refund = (
                proportional_refund_cents(
                    contract.price_cents,
                    period_start=contract.concluded_at,
                    period_end=contract.period_end,
                    withdrawn_at=request.submitted_at,
                )
                if withdrawal and contract.period_end is not None
                else None
            )
            if self._send(
                self.operator_email,
                operator_notice(contract, request, refund),
                f"contract-operator-{request.id}",
            ):
                request.operator_notified_at = self.clock()
            self.session.commit()

    def _send(self, recipient: str, notice: Notice, idempotency_key: str) -> bool:
        try:
            result = self.email_service.send_notice(
                recipient=recipient,
                subject=notice.subject,
                heading=notice.heading,
                paragraphs=notice.paragraphs,
                action=notice.action,
                idempotency_key=idempotency_key,
            )
        except EmailProviderError:
            logger.error("Contract e-mail %s failed", idempotency_key)
            return False
        return result.delivered
