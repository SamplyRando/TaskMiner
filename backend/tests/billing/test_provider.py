from dataclasses import replace
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
import time
from typing import Any
from uuid import uuid4

import pytest
import stripe

from app.billing.factory import build_billing_provider
from app.billing.provider import (
    BillingCheckoutSession,
    BillingConfigurationError,
    BillingPortalRequest,
    BillingProviderError,
    BillingSignatureError,
    CheckoutSessionRequest,
)
from app.billing.stripe_provider import StripeBillingProvider
from app.core.config import Settings


def build_settings(**overrides: object) -> Settings:
    values: dict[str, Any] = {
        "DATABASE_URL": "postgresql://user:password@host/database",
        "SECRET_KEY": "billing-test-secret-key-at-least-32-characters",
        "ACCESS_TOKEN_EXPIRE_MINUTES": 30,
        "ALGORITHM": "HS256",
    }
    values.update(overrides)
    return Settings(_env_file=None, **values)  # type: ignore[call-arg]


def configured_provider() -> StripeBillingProvider:
    provider = build_billing_provider(
        build_settings(
            STRIPE_SECRET_KEY="stripe-test-secret",
            STRIPE_WEBHOOK_SECRET="stripe-test-webhook-secret",
            STRIPE_PRO_PRICE_ID="price_test_pro",
        )
    )
    assert isinstance(provider, StripeBillingProvider)
    return provider


def test_billing_is_disabled_without_server_credentials() -> None:
    settings = build_settings()

    assert settings.billing_enabled is False
    with pytest.raises(
        BillingConfigurationError,
        match="Stripe billing is not configured",
    ):
        build_billing_provider(settings)


def test_billing_requires_all_three_server_values() -> None:
    settings = build_settings(
        STRIPE_SECRET_KEY="stripe-test-secret",
        STRIPE_PRO_PRICE_ID="price_test_pro",
    )

    assert settings.billing_enabled is False


@pytest.mark.parametrize(
    ("include_attempt_id", "include_branding"),
    [(False, False), (True, False), (True, True)],
    ids=["checkbox", "dialog", "direct"],
)
def test_checkout_uses_backend_price_workspace_metadata_and_known_customer(
    monkeypatch: pytest.MonkeyPatch,
    include_attempt_id: bool,
    include_branding: bool,
) -> None:
    provider = configured_provider()
    captured: dict[str, object] = {}

    def create(params: object, options: object) -> object:
        captured["params"] = params
        captured["options"] = options
        return stripe.checkout.Session.construct_from(
            {
                "id": "cs_test_safe",
                "url": "https://checkout.stripe.com/c/pay/test",
                "expires_at": int(
                    (datetime.now(timezone.utc) + timedelta(minutes=30)).timestamp()
                ),
            },
            "stripe-test-secret",
        )

    monkeypatch.setattr(provider._client.v1.checkout.sessions, "create", create)
    workspace_id = uuid4()
    attempt_id = uuid4()

    result = provider.create_checkout_session(
        CheckoutSessionRequest(
            workspace_id=workspace_id,
            attempt_id=attempt_id,
            include_attempt_id=include_attempt_id,
            include_branding=include_branding,
            customer_email="owner@example.com",
            customer_id="cus_existing",
            price_id="price_test_pro",
            success_url="https://www.taskminer.app/app/workspaces?billing=success",
            cancel_url="https://www.taskminer.app/app/workspaces?billing=cancelled",
            expires_at=datetime.now(timezone.utc) + timedelta(minutes=30),
        )
    )

    params = captured["params"]
    assert isinstance(params, dict)
    assert params["line_items"] == [{"price": "price_test_pro", "quantity": 1}]
    assert params["customer"] == "cus_existing"
    assert "customer_email" not in params
    # The payment page itself states the obligation to pay, in French.
    assert params["locale"] == "fr"
    notice = params["custom_text"]["submit"]["message"]
    assert "Commande avec obligation de paiement : 12,00 €" in notice
    assert params["metadata"] == {"workspace_id": str(workspace_id)}
    subscription_metadata = {"workspace_id": str(workspace_id)}
    if include_attempt_id:
        subscription_metadata["checkout_attempt_id"] = str(attempt_id)
    assert params["subscription_data"] == {"metadata": subscription_metadata}
    if include_branding:
        assert params["branding_settings"] == {
            "button_color": "#6D3BCD",
            "display_name": "TaskMiner",
            "font_family": "inter",
            "icon": {"type": "url", "url": "https://www.taskminer.app/icon-512.png"},
        }
    else:
        assert "branding_settings" not in params
    assert isinstance(params["expires_at"], int)
    assert captured["options"] == {
        "idempotency_key": f"taskminer-pro-checkout-{workspace_id}-{attempt_id}"
    }
    assert isinstance(result, BillingCheckoutSession)
    assert result.id == "cs_test_safe"
    assert result.url.startswith("https://checkout.stripe.com/")


def test_checkout_idempotency_is_scoped_to_one_attempt(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    provider = configured_provider()
    sessions_by_key: dict[str, object] = {}
    captured_keys: list[str] = []

    def create(params: object, options: object) -> object:
        del params
        assert isinstance(options, dict)
        key = options["idempotency_key"]
        assert isinstance(key, str)
        captured_keys.append(key)
        if key not in sessions_by_key:
            session_number = len(sessions_by_key) + 1
            sessions_by_key[key] = stripe.checkout.Session.construct_from(
                {
                    "id": f"cs_test_{session_number}",
                    "url": (f"https://checkout.stripe.com/c/pay/test-{session_number}"),
                    "expires_at": int(
                        (datetime.now(timezone.utc) + timedelta(minutes=30)).timestamp()
                    ),
                },
                "stripe-test-secret",
            )
        return sessions_by_key[key]

    monkeypatch.setattr(provider._client.v1.checkout.sessions, "create", create)
    request = CheckoutSessionRequest(
        workspace_id=uuid4(),
        attempt_id=uuid4(),
        customer_email="owner@example.com",
        customer_id=None,
        price_id="price_test_pro",
        success_url="https://www.taskminer.app/app/workspaces?billing=success",
        cancel_url="https://www.taskminer.app/app/workspaces?billing=cancelled",
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=30),
    )

    first = provider.create_checkout_session(request)
    retry = provider.create_checkout_session(request)
    later = provider.create_checkout_session(replace(request, attempt_id=uuid4()))

    assert captured_keys[0] == captured_keys[1]
    assert first.url == retry.url
    assert captured_keys[2] != captured_keys[0]
    assert later.url != first.url


def test_checkout_uses_owner_email_until_customer_is_known(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    provider = configured_provider()
    captured: dict[str, object] = {}

    def create(params: object, options: object) -> object:
        captured["params"] = params
        captured["options"] = options
        return stripe.checkout.Session.construct_from(
            {
                "id": "cs_test_safe",
                "url": "https://checkout.stripe.com/test",
                "expires_at": int(
                    (datetime.now(timezone.utc) + timedelta(minutes=30)).timestamp()
                ),
            },
            "stripe-test-secret",
        )

    monkeypatch.setattr(provider._client.v1.checkout.sessions, "create", create)
    provider.create_checkout_session(
        CheckoutSessionRequest(
            workspace_id=uuid4(),
            attempt_id=uuid4(),
            customer_email="owner@example.com",
            customer_id=None,
            price_id="price_test_pro",
            success_url="https://www.taskminer.app/app/workspaces?billing=success",
            cancel_url="https://www.taskminer.app/app/workspaces?billing=cancelled",
            expires_at=datetime.now(timezone.utc) + timedelta(minutes=30),
        )
    )

    params = captured["params"]
    assert isinstance(params, dict)
    assert params["customer_email"] == "owner@example.com"
    assert "customer" not in params


def test_portal_uses_customer_and_safe_return_url(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    provider = configured_provider()
    captured: dict[str, object] = {}

    def create(params: object) -> object:
        captured["params"] = params
        return stripe.billing_portal.Session.construct_from(
            {"id": "bps_test", "url": "https://billing.stripe.com/p/test"},
            "stripe-test-secret",
        )

    monkeypatch.setattr(provider._client.v1.billing_portal.sessions, "create", create)

    result = provider.create_portal_session(
        BillingPortalRequest(
            customer_id="cus_existing",
            return_url="https://www.taskminer.app/app/workspaces",
        )
    )

    assert captured["params"] == {
        "customer": "cus_existing",
        "return_url": "https://www.taskminer.app/app/workspaces",
    }
    assert result.url == "https://billing.stripe.com/p/test"


def test_provider_hides_stripe_errors(monkeypatch: pytest.MonkeyPatch) -> None:
    provider = configured_provider()

    def fail(params: object, options: object) -> object:
        del params, options
        raise stripe.APIConnectionError("sensitive-upstream-detail")

    monkeypatch.setattr(provider._client.v1.checkout.sessions, "create", fail)

    with pytest.raises(
        BillingProviderError,
        match="billing provider is temporarily unavailable",
    ) as error:
        provider.create_checkout_session(
            CheckoutSessionRequest(
                workspace_id=uuid4(),
                attempt_id=uuid4(),
                customer_email="owner@example.com",
                customer_id=None,
                price_id="price_test_pro",
                success_url="https://www.taskminer.app/app/workspaces?billing=success",
                cancel_url="https://www.taskminer.app/app/workspaces?billing=cancelled",
                expires_at=datetime.now(timezone.utc) + timedelta(minutes=30),
            )
        )

    assert "sensitive-upstream-detail" not in str(error.value)


def test_real_signature_verification_and_event_normalization() -> None:
    webhook_secret = "stripe-test-webhook-secret"
    provider = StripeBillingProvider("stripe-test-secret", webhook_secret)
    workspace_id = uuid4()
    attempt_id = uuid4()
    timestamp = int(time.time())
    payload = json.dumps(
        {
            "id": "evt_test_subscription",
            "type": "customer.subscription.updated",
            "created": timestamp,
            "data": {
                "object": {
                    "id": "sub_test",
                    "customer": "cus_test",
                    "status": "active",
                    "metadata": {
                        "workspace_id": str(workspace_id),
                        "checkout_attempt_id": str(attempt_id),
                    },
                    "cancel_at_period_end": False,
                    "cancel_at": timestamp + 3600,
                    "current_period_start": timestamp - 60,
                    "current_period_end": timestamp + 3600,
                    "items": {"data": [{"price": {"id": "price_test_pro"}}]},
                }
            },
        },
        separators=(",", ":"),
    ).encode()
    signature = hmac.new(
        webhook_secret.encode(),
        f"{timestamp}.{payload.decode()}".encode(),
        hashlib.sha256,
    ).hexdigest()

    event = provider.parse_webhook(payload, f"t={timestamp},v1={signature}")

    assert event.event_id == "evt_test_subscription"
    assert event.workspace_id == workspace_id
    assert event.checkout_attempt_id == attempt_id
    assert event.customer_id == "cus_test"
    assert event.subscription_id == "sub_test"
    assert event.price_id == "price_test_pro"
    assert event.provider_status == "active"
    assert event.cancel_at_period_end is False
    assert event.cancel_at == datetime.fromtimestamp(
        timestamp + 3600,
        tz=timezone.utc,
    )
    assert event.created_at == datetime.fromtimestamp(timestamp, tz=timezone.utc)


def test_retrieve_subscription_returns_normalized_current_state(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    provider = configured_provider()
    workspace_id = uuid4()
    now = int(time.time())

    def retrieve(subscription_id: str) -> object:
        assert subscription_id == "sub_test"
        return stripe.Subscription.construct_from(
            {
                "id": "sub_test",
                "customer": "cus_test",
                "status": "active",
                "metadata": {"workspace_id": str(workspace_id)},
                "cancel_at_period_end": True,
                "cancel_at": now + 3600,
                "current_period_start": now,
                "current_period_end": now + 3600,
                "items": {"data": [{"price": {"id": "price_test_pro"}}]},
            },
            "stripe-test-secret",
        )

    monkeypatch.setattr(provider._client.v1.subscriptions, "retrieve", retrieve)

    state = provider.retrieve_subscription("sub_test")

    assert state.workspace_id == workspace_id
    assert state.customer_id == "cus_test"
    assert state.subscription_id == "sub_test"
    assert state.price_id == "price_test_pro"
    assert state.provider_status == "active"
    assert state.cancel_at_period_end is True
    assert state.cancel_at == datetime.fromtimestamp(now + 3600, tz=timezone.utc)


def test_expired_checkout_event_exposes_only_normalized_session_identity() -> None:
    webhook_secret = "stripe-test-webhook-secret"
    provider = StripeBillingProvider("stripe-test-secret", webhook_secret)
    workspace_id = uuid4()
    timestamp = int(time.time())
    payload = json.dumps(
        {
            "id": "evt_checkout_expired",
            "type": "checkout.session.expired",
            "created": timestamp,
            "data": {
                "object": {
                    "id": "cs_test_expired",
                    "metadata": {"workspace_id": str(workspace_id)},
                    "status": "expired",
                }
            },
        },
        separators=(",", ":"),
    ).encode()
    signature = hmac.new(
        webhook_secret.encode(),
        f"{timestamp}.{payload.decode()}".encode(),
        hashlib.sha256,
    ).hexdigest()

    event = provider.parse_webhook(payload, f"t={timestamp},v1={signature}")

    assert event.event_type == "checkout.session.expired"
    assert event.workspace_id == workspace_id
    assert event.checkout_session_id == "cs_test_expired"
    assert event.subscription_id is None


def test_invalid_webhook_signature_is_rejected() -> None:
    provider = configured_provider()

    with pytest.raises(BillingSignatureError):
        provider.parse_webhook(b"{}", "t=1,v1=invalid")


@pytest.mark.parametrize(
    ("status", "immediately", "expected"),
    [
        ("active", True, ["retrieve", "cancel"]),
        ("active", False, ["retrieve", "update"]),
        # Already over in Stripe: nothing to change, and no error.
        ("canceled", True, ["retrieve"]),
    ],
)
def test_ending_a_subscription_now_or_at_the_end_of_the_period(
    monkeypatch: pytest.MonkeyPatch,
    status: str,
    immediately: bool,
    expected: list[str],
) -> None:
    provider = configured_provider()
    calls: list[str] = []

    def answer(name: str) -> Any:
        def call(subscription_id: str, params: object = None) -> object:
            assert subscription_id == "sub_test"
            calls.append(name)
            if name == "update":
                assert params == {"cancel_at_period_end": True}
            return stripe.Subscription.construct_from(
                {
                    "id": "sub_test",
                    "customer": "cus_test",
                    "status": status,
                    "metadata": {"workspace_id": str(uuid4())},
                    "cancel_at_period_end": name == "update",
                    "items": {
                        "data": [
                            {
                                "price": {"id": "price_test_pro"},
                                "current_period_start": 1_800_000_000,
                                "current_period_end": 1_802_592_000,
                            }
                        ]
                    },
                },
                "stripe-test-secret",
            )

        return call

    for name in ("retrieve", "cancel", "update"):
        monkeypatch.setattr(provider._client.v1.subscriptions, name, answer(name))

    state = provider.end_subscription("sub_test", immediately=immediately)

    assert calls == expected
    assert (state is None) is (status == "canceled")


def test_a_stripe_outage_while_ending_is_a_provider_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    provider = configured_provider()

    def fail(*_: object) -> object:
        raise stripe.APIConnectionError("private detail")

    monkeypatch.setattr(provider._client.v1.subscriptions, "retrieve", fail)

    with pytest.raises(BillingProviderError):
        provider.end_subscription("sub_test", immediately=True)
