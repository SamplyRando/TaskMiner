from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StrictBool, field_validator

from app.billing.consent import (
    DIALOG_CONSENT_VERSION,
    IMMEDIATE_SERVICE_CONSENT_TEXT_VERSION,
)


class BillingCheckoutCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    immediate_service_requested: StrictBool
    # The former checkbox client sent only the mandatory boolean.
    consent_text_version: str | None = None

    @field_validator("consent_text_version")
    @classmethod
    def validate_consent_version(cls, value: str | None) -> str:
        if value not in (
            DIALOG_CONSENT_VERSION,
            IMMEDIATE_SERVICE_CONSENT_TEXT_VERSION,
        ):
            raise ValueError("Unsupported consent version.")
        return value


class BillingCheckoutRead(BaseModel):
    model_config = ConfigDict(extra="forbid")

    checkout_url: str


class BillingPortalRead(BaseModel):
    model_config = ConfigDict(extra="forbid")

    portal_url: str


class BillingWebhookRead(BaseModel):
    model_config = ConfigDict(extra="forbid")

    received: bool = True
    duplicate: bool
    handled: bool


class ContractRequestCreate(BaseModel):
    """The three facts article 11a allows a trader to ask for, and nothing more."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    reference: str = Field(min_length=12, max_length=40)
    full_name: str = Field(min_length=1, max_length=255)
    email: EmailStr


class ContractRequestRead(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reference: str
    workspace_name: str
    submitted_at: datetime
    effective_at: datetime | None
    email: str
    acknowledgement_sent: bool


class SubscriptionContractRead(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reference: str
    concluded_at: datetime
    withdrawal_deadline: datetime
    can_withdraw: bool
    withdrawal_submitted_at: datetime | None
    termination_submitted_at: datetime | None
    ended_at: datetime | None
