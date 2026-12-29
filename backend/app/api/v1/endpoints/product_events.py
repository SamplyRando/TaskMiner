from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict

from app.api.deps import CurrentUserDep, RequestRateLimitServiceDep
from app.core.config import settings
from app.services.product_event import (
    AnonymousEventName,
    ClientEventName,
    record_product_event,
)
from app.services.request_rate_limit import (
    RateLimitScope,
    RequestRateLimitExceededError,
    resolve_client_address,
)


router = APIRouter()


class AnonymousProductEvent(BaseModel):
    """Only a name: no identifier, no free text."""

    model_config = ConfigDict(extra="forbid")

    name: AnonymousEventName


class ClientProductEvent(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: ClientEventName


@router.post("/public", status_code=status.HTTP_204_NO_CONTENT)
def record_anonymous_event(
    request: Request,
    data: AnonymousProductEvent,
    rate_limiter: RequestRateLimitServiceDep,
) -> None:
    address = resolve_client_address(
        peer_host=request.client.host if request.client is not None else None,
        real_ip=request.headers.get("X-Real-IP"),
        forwarded_for=request.headers.get("X-Forwarded-For"),
        trusted_proxy_hops=settings.trusted_proxy_hops,
    )
    try:
        rate_limiter.enforce(
            action="product_event",
            scopes=[RateLimitScope("ip", address)],
            limit=30,
            window_seconds=600,
        )
    except RequestRateLimitExceededError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many requests.",
        ) from exc
    record_product_event(data.name)


@router.post("", status_code=status.HTTP_204_NO_CONTENT)
def record_client_event(
    data: ClientProductEvent,
    current_user: CurrentUserDep,
    rate_limiter: RequestRateLimitServiceDep,
) -> None:
    try:
        rate_limiter.enforce(
            action="product_event",
            scopes=[RateLimitScope("user", str(current_user.id))],
            limit=30,
            window_seconds=600,
        )
    except RequestRateLimitExceededError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many requests.",
        ) from exc
    record_product_event(data.name, user_id=current_user.id)
