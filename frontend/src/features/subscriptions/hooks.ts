import { useQuery } from "@tanstack/react-query";

import { getSubscriptionContract } from "@/api/billing";
import { getWorkspaceSubscription } from "@/api/subscription";

export const subscriptionKeys = {
  all: ["workspace-subscriptions"] as const,
  detail: (workspaceId: string) =>
    [...subscriptionKeys.all, workspaceId] as const,
};

export const useWorkspaceSubscription = (
  workspaceId: string | null,
  enabled = true,
) =>
  useQuery({
    enabled: enabled && workspaceId !== null,
    queryFn: () => getWorkspaceSubscription(workspaceId ?? ""),
    queryKey: subscriptionKeys.detail(workspaceId ?? ""),
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    staleTime: 30_000,
  });

/** The plan is part of the key: a new contract follows each activation. */
export const useSubscriptionContract = (
  workspaceId: string | null,
  plan: string | undefined,
  isOwner: boolean,
) =>
  useQuery({
    enabled: isOwner && workspaceId !== null && plan !== undefined,
    queryFn: () => getSubscriptionContract(workspaceId ?? ""),
    queryKey: [...subscriptionKeys.all, workspaceId, "contract", plan],
    refetchOnMount: "always",
    staleTime: 30_000,
  });
