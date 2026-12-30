import { ApiError, apiClient } from "@/api/client";
import type { ImmediateAccessRequest } from "@/features/subscriptions/checkout-consent";
import type {
  BillingCheckoutRedirect,
  BillingPortalRedirect,
  ContractRequestInput,
  ContractRequestKind,
  ContractRequestReceipt,
  SubscriptionContract,
} from "@/types/billing";

export const createBillingCheckout = async (
  request: ImmediateAccessRequest & { workspaceId: string },
): Promise<BillingCheckoutRedirect> => {
  const response = await apiClient.post<BillingCheckoutRedirect>(
    `/workspaces/${request.workspaceId}/billing/checkout`,
    {
      immediate_service_requested: request.immediateServiceRequested,
      consent_text_version: request.consentTextVersion,
    },
  );
  return response.data;
};

export const createBillingPortal = async (
  workspaceId: string,
): Promise<BillingPortalRedirect> => {
  const response = await apiClient.post<BillingPortalRedirect>(
    `/workspaces/${workspaceId}/billing/portal`,
  );
  return response.data;
};

/** Null for a workspace without contract, and for anyone but its subscriber. */
export const getSubscriptionContract = async (
  workspaceId: string,
): Promise<SubscriptionContract | null> => {
  const response = await apiClient.get<SubscriptionContract | null>(
    `/workspaces/${workspaceId}/billing/contract`,
  );
  return response.data;
};

export const submitContractRequest = async (
  kind: ContractRequestKind,
  request: ContractRequestInput,
): Promise<ContractRequestReceipt> => {
  const response = await apiClient.post<ContractRequestReceipt>(
    kind === "withdrawal" ? "/billing/withdrawals" : "/billing/terminations",
    request,
  );
  return response.data;
};

export const redirectToBillingUrl = (
  url: string,
  navigate: (target: string) => void = (target) => {
    window.location.assign(target);
  },
): void => {
  const target = new URL(url);
  const isStripeHost =
    target.hostname === "stripe.com" || target.hostname.endsWith(".stripe.com");
  if (target.protocol !== "https:" || !isStripeHost) {
    throw new ApiError("La redirection de paiement est invalide.");
  }
  navigate(target.toString());
};
