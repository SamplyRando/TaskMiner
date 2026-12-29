export type BillingCheckoutRedirect = {
  checkout_url: string;
};

export type BillingPortalRedirect = {
  portal_url: string;
};

export type ContractRequestKind = "termination" | "withdrawal";

export type ContractRequestInput = {
  email: string;
  full_name: string;
  reference: string;
};

export type ContractRequestReceipt = {
  acknowledgement_sent: boolean;
  effective_at: string | null;
  email: string;
  reference: string;
  submitted_at: string;
  workspace_name: string;
};

export type SubscriptionContract = {
  can_withdraw: boolean;
  concluded_at: string;
  ended_at: string | null;
  reference: string;
  termination_submitted_at: string | null;
  withdrawal_deadline: string;
  withdrawal_submitted_at: string | null;
};
