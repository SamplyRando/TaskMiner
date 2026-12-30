from hashlib import sha256
from uuid import UUID

from fastapi import APIRouter, Header, HTTPException, Request, status
from fastapi.concurrency import run_in_threadpool

from app.api.deps import (
    BillingServiceDep,
    ContractServiceDep,
    CurrentUserDep,
    RequestRateLimitServiceDep,
)
from app.billing.contracts import (
    ContractEndedError,
    ContractNotFoundError,
    WithdrawalPeriodOverError,
)
from app.billing.provider import (
    BillingProviderError,
    BillingSignatureError,
)
from app.billing.service import (
    BillingConsentRequiredError,
    BillingEventConflictError,
    BillingEventInvalidError,
    BillingStateError,
)
from app.schemas.billing import (
    BillingCheckoutCreate,
    BillingCheckoutRead,
    BillingPortalRead,
    BillingWebhookRead,
    ContractRequestCreate,
    ContractRequestRead,
    SubscriptionContractRead,
)
from app.core.config import settings
from app.models.subscription_contract import ContractRequestKind
from app.services.product_event import record_product_event
from app.services.permission import PermissionDeniedError
from app.services.request_rate_limit import (
    RateLimitScope,
    RequestRateLimitExceededError,
    resolve_client_address,
)
from app.services.workspace import WorkspaceNotFoundError


router = APIRouter()
workspace_router = APIRouter()


@workspace_router.post(
    "/{workspace_id}/billing/checkout",
    response_model=BillingCheckoutRead,
)
def create_checkout_session(
    workspace_id: UUID,
    payload: BillingCheckoutCreate,
    current_user: CurrentUserDep,
    service: BillingServiceDep,
) -> BillingCheckoutRead:
    try:
        redirect = service.create_checkout(
            current_user,
            workspace_id,
            immediate_service_requested=payload.immediate_service_requested,
            consent_text_version=payload.consent_text_version,
        )
    except WorkspaceNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workspace not found.",
        ) from exc
    except PermissionDeniedError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the workspace owner can manage billing.",
        ) from exc
    except BillingConsentRequiredError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={
                "code": "billing_immediate_service_consent_required",
                "message": (
                    "Explicit consent is required before starting Pro Checkout."
                ),
            },
        ) from exc
    except BillingStateError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "billing_state_conflict",
                "message": str(exc),
            },
        ) from exc
    except BillingProviderError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={
                "code": "billing_provider_unavailable",
                "message": "Billing is temporarily unavailable. Please try again.",
            },
        ) from exc
    record_product_event(
        "checkout_started",
        user_id=current_user.id,
        dedupe_key=sha256(redirect.url.encode()).hexdigest(),
    )
    return BillingCheckoutRead(checkout_url=redirect.url)


@workspace_router.post(
    "/{workspace_id}/billing/portal",
    response_model=BillingPortalRead,
)
def create_billing_portal_session(
    workspace_id: UUID,
    current_user: CurrentUserDep,
    service: BillingServiceDep,
) -> BillingPortalRead:
    try:
        redirect = service.create_portal(current_user, workspace_id)
    except WorkspaceNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workspace not found.",
        ) from exc
    except PermissionDeniedError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the workspace owner can manage billing.",
        ) from exc
    except BillingStateError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "billing_state_conflict",
                "message": str(exc),
            },
        ) from exc
    except BillingProviderError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={
                "code": "billing_provider_unavailable",
                "message": "Billing is temporarily unavailable. Please try again.",
            },
        ) from exc
    return BillingPortalRead(portal_url=redirect.url)


@router.post(
    "/stripe/webhook",
    response_model=BillingWebhookRead,
)
async def stripe_webhook(
    request: Request,
    service: BillingServiceDep,
    contracts: ContractServiceDep,
    stripe_signature: str | None = Header(default=None, alias="Stripe-Signature"),
) -> BillingWebhookRead:
    payload = await request.body()
    try:
        event = service.provider.parse_webhook(payload, stripe_signature)
        result = service.handle_webhook(event)
    except BillingSignatureError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "invalid_webhook_signature",
                "message": "Invalid webhook signature.",
            },
        ) from exc
    except BillingEventInvalidError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "invalid_billing_event",
                "message": "Invalid billing event.",
            },
        ) from exc
    except BillingEventConflictError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "billing_event_conflict",
                "message": "Billing event conflicts with persisted workspace state.",
            },
        ) from exc
    except BillingProviderError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={
                "code": "billing_provider_unavailable",
                "message": "Billing synchronization is temporarily unavailable.",
            },
        ) from exc
    activation = service.activated_subscription(event)
    if activation is not None:
        owner_id, subscription_id = activation
        record_product_event(
            "subscription_activated",
            user_id=owner_id,
            dedupe_key=subscription_id,
        )
        # In the thread pool: this webhook runs on the event loop.
        await run_in_threadpool(contracts.confirm_new_contract, subscription_id)
    return BillingWebhookRead(
        duplicate=result.duplicate,
        handled=result.handled,
    )


@workspace_router.get(
    "/{workspace_id}/billing/contract",
    response_model=SubscriptionContractRead | None,
)
def read_current_contract(
    workspace_id: UUID,
    current_user: CurrentUserDep,
    contracts: ContractServiceDep,
) -> SubscriptionContractRead | None:
    contract = contracts.current(current_user, workspace_id)
    if contract is None:
        return None
    withdrawal = contract.request(ContractRequestKind.WITHDRAWAL)
    termination = contract.request(ContractRequestKind.TERMINATION)
    return SubscriptionContractRead(
        reference=contract.reference,
        concluded_at=contract.concluded_at,
        withdrawal_deadline=contract.withdrawal_deadline,
        can_withdraw=contracts.can_withdraw(contract),
        withdrawal_submitted_at=withdrawal.submitted_at if withdrawal else None,
        termination_submitted_at=termination.submitted_at if termination else None,
        ended_at=contract.ended_at,
    )


def _submit_contract_request(
    kind: ContractRequestKind,
    request: Request,
    data: ContractRequestCreate,
    contracts: ContractServiceDep,
    rate_limiter: RequestRateLimitServiceDep,
) -> ContractRequestRead:
    address = resolve_client_address(
        peer_host=request.client.host if request.client is not None else None,
        real_ip=request.headers.get("X-Real-IP"),
        forwarded_for=request.headers.get("X-Forwarded-For"),
        trusted_proxy_hops=settings.trusted_proxy_hops,
    )
    try:
        rate_limiter.enforce(
            action="contract_request",
            scopes=[RateLimitScope("ip", address)],
            limit=20,
            window_seconds=3_600,
        )
        submitted = contracts.submit(
            kind,
            reference=data.reference,
            full_name=data.full_name,
            email=data.email,
        )
    except RequestRateLimitExceededError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many requests.",
            headers={"Retry-After": str(exc.retry_after_seconds)},
        ) from exc
    except ContractNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "code": "contract_not_found",
                "message": "No contract matches this reference.",
            },
        ) from exc
    except WithdrawalPeriodOverError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "withdrawal_period_over",
                "message": "The withdrawal period is over.",
            },
        ) from exc
    except ContractEndedError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "contract_ended",
                "message": "This contract has already ended.",
            },
        ) from exc
    return ContractRequestRead(
        reference=submitted.contract.reference,
        workspace_name=submitted.contract.workspace_name,
        submitted_at=submitted.submitted_at,
        effective_at=submitted.effective_at,
        email=submitted.email,
        acknowledgement_sent=submitted.acknowledged_at is not None,
    )


@router.post("/withdrawals", response_model=ContractRequestRead)
def withdraw_from_contract(
    request: Request,
    data: ContractRequestCreate,
    contracts: ContractServiceDep,
    rate_limiter: RequestRateLimitServiceDep,
) -> ContractRequestRead:
    """Public on purpose: withdrawing must not be harder than subscribing."""

    return _submit_contract_request(
        ContractRequestKind.WITHDRAWAL, request, data, contracts, rate_limiter
    )


@router.post("/terminations", response_model=ContractRequestRead)
def terminate_contract(
    request: Request,
    data: ContractRequestCreate,
    contracts: ContractServiceDep,
    rate_limiter: RequestRateLimitServiceDep,
) -> ContractRequestRead:
    return _submit_contract_request(
        ContractRequestKind.TERMINATION, request, data, contracts, rate_limiter
    )
