from collections.abc import Callable, Mapping
from datetime import datetime, timezone
from math import ceil
from typing import Literal, cast
from urllib.parse import urlparse
from uuid import UUID

import stripe

from app.billing.legal import format_price
from app.billing.provider import (
    BillingCheckoutSession,
    BillingEvent,
    BillingPortalRequest,
    BillingProviderError,
    BillingRedirect,
    BillingSignatureError,
    BillingSubscriptionState,
    CheckoutSessionRequest,
)
from app.subscriptions.plans import PRO_MONTHLY_PRICE_CENTS


CHECKOUT_ORDER_NOTICE = (
    f"Commande avec obligation de paiement : {format_price(PRO_MONTHLY_PRICE_CENTS)} "
    "aujourd’hui, puis chaque mois jusqu’à résiliation. TVA non applicable, "
    "art. 293 B du CGI."
)


class StripeBillingProvider:
    """Stripe SDK adapter that returns only TaskMiner billing primitives."""

    provider_name: Literal["stripe"] = "stripe"

    def __init__(
        self,
        secret_key: str,
        webhook_secret: str,
        *,
        client: stripe.StripeClient | None = None,
    ) -> None:
        self._webhook_secret = webhook_secret
        self._client = client or stripe.StripeClient(secret_key)

    def create_checkout_session(
        self,
        request: CheckoutSessionRequest,
    ) -> BillingCheckoutSession:
        metadata = {"workspace_id": str(request.workspace_id)}
        subscription_metadata = metadata.copy()
        if request.include_attempt_id:
            subscription_metadata["checkout_attempt_id"] = str(request.attempt_id)
        params: stripe.params.checkout.SessionCreateParams = {
            "cancel_url": request.cancel_url,
            "client_reference_id": str(request.workspace_id),
            "line_items": [{"price": request.price_id, "quantity": 1}],
            "metadata": metadata,
            "mode": "subscription",
            "success_url": request.success_url,
            "subscription_data": {"metadata": subscription_metadata},
            "expires_at": ceil(request.expires_at.timestamp()),
            "locale": "fr",
            # Shown by Stripe right next to the button that concludes the contract.
            "custom_text": {"submit": {"message": CHECKOUT_ORDER_NOTICE}},
        }
        if request.include_branding:
            params["branding_settings"] = {
                "button_color": "#6D3BCD",
                "display_name": "TaskMiner",
                "font_family": "inter",
                "icon": {
                    "type": "url",
                    "url": "https://www.taskminer.app/icon-512.png",
                },
            }
        if request.customer_id is not None:
            params["customer"] = request.customer_id
        else:
            params["customer_email"] = request.customer_email

        try:
            session = self._client.v1.checkout.sessions.create(
                params,
                options={
                    "idempotency_key": (
                        f"taskminer-pro-checkout-{request.workspace_id}-"
                        f"{request.attempt_id}"
                    )
                },
            )
        except stripe.StripeError as exc:
            raise BillingProviderError(
                "The billing provider is temporarily unavailable."
            ) from exc

        session_id = _optional_string(session.id)
        expires_at = _timestamp(session.expires_at)
        if session_id is None or expires_at is None:
            raise BillingProviderError(
                "The billing provider returned an incomplete Checkout session."
            )
        return BillingCheckoutSession(
            id=session_id,
            url=_provider_redirect_url(session.url),
            expires_at=expires_at,
        )

    def create_portal_session(
        self,
        request: BillingPortalRequest,
    ) -> BillingRedirect:
        params: stripe.params.billing_portal.SessionCreateParams = {
            "customer": request.customer_id,
            "return_url": request.return_url,
        }
        try:
            session = self._client.v1.billing_portal.sessions.create(params)
        except stripe.StripeError as exc:
            raise BillingProviderError(
                "The billing provider is temporarily unavailable."
            ) from exc

        return BillingRedirect(url=_provider_redirect_url(session.url))

    def parse_webhook(self, payload: bytes, signature: str | None) -> BillingEvent:
        try:
            event = stripe.Webhook.construct_event(
                payload,
                signature,
                self._webhook_secret,
            )
        except (ValueError, stripe.SignatureVerificationError) as exc:
            raise BillingSignatureError("Invalid Stripe webhook signature.") from exc

        raw = cast(Mapping[str, object], event.to_dict())
        return _normalize_event(raw)

    def end_subscription(
        self,
        subscription_id: str,
        *,
        immediately: bool,
    ) -> BillingSubscriptionState | None:
        try:
            # Stripe refuses to change a canceled subscription: read it first.
            subscription = self._client.v1.subscriptions.retrieve(subscription_id)
            if subscription.status in {"canceled", "incomplete_expired"}:
                return None
            if immediately:
                subscription = self._client.v1.subscriptions.cancel(
                    subscription_id,
                    {"invoice_now": False, "prorate": False},
                )
            else:
                subscription = self._client.v1.subscriptions.update(
                    subscription_id,
                    {"cancel_at_period_end": True},
                )
        except stripe.StripeError as exc:
            raise BillingProviderError(
                "The billing provider is temporarily unavailable."
            ) from exc
        raw = cast(Mapping[str, object], subscription.to_dict())
        return _normalize_subscription_state(raw)

    def retrieve_subscription(
        self,
        subscription_id: str,
    ) -> BillingSubscriptionState:
        try:
            subscription = self._client.v1.subscriptions.retrieve(subscription_id)
        except stripe.StripeError as exc:
            raise BillingProviderError(
                "The billing provider is temporarily unavailable."
            ) from exc
        raw = cast(Mapping[str, object], subscription.to_dict())
        try:
            return _normalize_subscription_state(raw)
        except BillingSignatureError as exc:
            raise BillingProviderError(
                "The billing provider returned an invalid subscription state."
            ) from exc


def _provider_redirect_url(value: str | None) -> str:
    if value is None:
        raise BillingProviderError("The billing provider returned no redirect URL.")
    parsed = urlparse(value)
    if parsed.scheme != "https" or not (
        parsed.hostname == "stripe.com"
        or (parsed.hostname is not None and parsed.hostname.endswith(".stripe.com"))
    ):
        raise BillingProviderError(
            "The billing provider returned an unsafe redirect URL."
        )
    return value


def _normalize_event(raw: Mapping[str, object]) -> BillingEvent:
    event_id = _required_string(raw.get("id"))
    event_type = _required_string(raw.get("type"))
    created_at = _timestamp(raw.get("created"))
    if created_at is None:
        raise BillingSignatureError("Invalid Stripe webhook payload.")

    data = _mapping(raw.get("data"))
    obj = _mapping(data.get("object"))
    metadata = _mapping(obj.get("metadata"))
    workspace_id = _metadata_uuid(metadata.get("workspace_id"))

    event_customer = _identifier(obj.get("customer"))
    event_subscription = _identifier(obj.get("subscription"))
    provider_status = _optional_string(obj.get("status"))
    payment_status = _optional_string(obj.get("payment_status"))

    if event_type.startswith("customer.subscription."):
        event_subscription = _identifier(obj.get("id"))
    elif event_type == "invoice.payment_failed":
        event_subscription = event_subscription or _invoice_subscription_id(obj)

    return BillingEvent(
        event_id=event_id,
        event_type=event_type,
        created_at=created_at,
        workspace_id=workspace_id,
        customer_id=event_customer,
        subscription_id=event_subscription,
        price_id=_price_id(obj),
        provider_status=provider_status,
        payment_status=payment_status,
        current_period_start=_period_timestamp(obj, "current_period_start", min),
        current_period_end=_period_timestamp(obj, "current_period_end", max),
        cancel_at_period_end=obj.get("cancel_at_period_end") is True,
        cancel_at=_timestamp(obj.get("cancel_at")),
        checkout_session_id=(
            _identifier(obj.get("id"))
            if event_type.startswith("checkout.session.")
            else None
        ),
        checkout_attempt_id=_metadata_uuid(metadata.get("checkout_attempt_id")),
    )


def _normalize_subscription_state(
    obj: Mapping[str, object],
) -> BillingSubscriptionState:
    subscription_id = _required_string(obj.get("id"))
    provider_status = _required_string(obj.get("status"))
    metadata = _mapping(obj.get("metadata"))
    return BillingSubscriptionState(
        workspace_id=_metadata_uuid(metadata.get("workspace_id")),
        customer_id=_identifier(obj.get("customer")),
        subscription_id=subscription_id,
        price_id=_price_id(obj),
        provider_status=provider_status,
        current_period_start=_period_timestamp(obj, "current_period_start", min),
        current_period_end=_period_timestamp(obj, "current_period_end", max),
        cancel_at_period_end=obj.get("cancel_at_period_end") is True,
        cancel_at=_timestamp(obj.get("cancel_at")),
    )


def _mapping(value: object) -> Mapping[str, object]:
    return value if isinstance(value, Mapping) else {}


def _required_string(value: object) -> str:
    result = _optional_string(value)
    if result is None:
        raise BillingSignatureError("Invalid Stripe webhook payload.")
    return result


def _optional_string(value: object) -> str | None:
    return value if isinstance(value, str) and value else None


def _identifier(value: object) -> str | None:
    if isinstance(value, str):
        return value
    return _optional_string(_mapping(value).get("id"))


def _metadata_uuid(value: object) -> UUID | None:
    raw = _optional_string(value)
    if raw is None:
        return None
    try:
        return UUID(raw)
    except ValueError:
        return None


def _timestamp(value: object) -> datetime | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    try:
        return datetime.fromtimestamp(value, tz=timezone.utc)
    except (OverflowError, OSError, ValueError):
        return None


def _price_id(obj: Mapping[str, object]) -> str | None:
    items = _mapping(obj.get("items"))
    data = items.get("data")
    if not isinstance(data, list) or not data:
        return None
    price = _mapping(_mapping(data[0]).get("price"))
    return _optional_string(price.get("id"))


def _period_timestamp(
    obj: Mapping[str, object],
    field: str,
    choose: Callable[[list[datetime]], datetime],
) -> datetime | None:
    direct = _timestamp(obj.get(field))
    if direct is not None:
        return direct
    items = _mapping(obj.get("items"))
    data = items.get("data")
    if not isinstance(data, list):
        return None
    values = [
        value
        for item in data
        if (value := _timestamp(_mapping(item).get(field))) is not None
    ]
    return choose(values) if values else None


def _invoice_subscription_id(obj: Mapping[str, object]) -> str | None:
    parent = _mapping(obj.get("parent"))
    details = _mapping(parent.get("subscription_details"))
    return _identifier(details.get("subscription"))
