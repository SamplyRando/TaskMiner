import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { redirectToBillingUrl } from "@/api/billing";
import { EntityPageHeader } from "@/components/entity-page-header";
import { NoticeToast, type Notice } from "@/components/ui/notice-toast";
import { BillingCheckoutConsentDialog } from "@/features/subscriptions/billing-checkout-consent-dialog";
import {
  useBillingCheckout,
  useBillingPortal,
} from "@/features/subscriptions/billing-hooks";
import type { ImmediateAccessRequest } from "@/features/subscriptions/checkout-consent";
import { ContractSummary } from "@/features/subscriptions/contract-summary";
import {
  useSubscriptionContract,
  useWorkspaceSubscription,
} from "@/features/subscriptions/hooks";
import { planCatalog } from "@/features/subscriptions/plan-catalog";
import { WorkspacePlanCard } from "@/features/subscriptions/workspace-plan-card";
import { useActiveWorkspace } from "@/hooks/use-active-workspace";
import { metaPixel } from "@/lib/meta-pixel";
import { countUpgradeClick } from "@/lib/product-events";
import { useAuthStore } from "@/store/auth-store";

/** Stripe confirms through a webhook that can land after the redirect. */
const ACTIVATION_POLL_MS = 2_500;
const ACTIVATION_POLL_LIMIT = 12;

/** Opens a complete declaration: nothing is sent before the user does it. */
const getWithdrawalLink = (workspaceName: string, email: string): string => {
  const body = [
    "Bonjour,",
    "",
    "Je vous notifie par la présente ma rétractation du contrat portant sur l’abonnement TaskMiner Pro.",
    "",
    `Espace de travail concerné : ${workspaceName}`,
    `Adresse e-mail du compte : ${email}`,
    "Date de souscription : ",
    "Nom : ",
  ].join("\n");
  return `mailto:hello@taskminer.app?subject=${encodeURIComponent("TaskMiner - Rétractation")}&body=${encodeURIComponent(body)}`;
};

type PaymentReturn = "cancelled" | "success" | null;

export function SubscriptionPage() {
  const currentUserId = useAuthStore((state) => state.currentUser?.id ?? "");
  const currentUserEmail = useAuthStore(
    (state) => state.currentUser?.email ?? "",
  );
  const { activeWorkspace } = useActiveWorkspace();
  const [searchParams, setSearchParams] = useSearchParams();
  const billingActionLocked = useRef(false);
  const [paymentReturn] = useState<PaymentReturn>(() => {
    const result = searchParams.get("billing");
    return result === "success" || result === "cancelled" ? result : null;
  });
  const [notice, setNotice] = useState<Notice | null>(
    paymentReturn === "cancelled"
      ? {
          message:
            "Paiement annulé : rien n’a été débité et votre offre reste inchangée.",
          type: "info",
        }
      : null,
  );
  const [pollCount, setPollCount] = useState(0);
  const [redirectError, setRedirectError] = useState<unknown>();
  const [checkoutWorkspaceId, setCheckoutWorkspaceId] = useState<string | null>(
    null,
  );
  const upgradeButton = useRef<HTMLButtonElement>(null);
  const subscription = useWorkspaceSubscription(activeWorkspace?.id ?? null);
  const checkout = useBillingCheckout();
  const portal = useBillingPortal();
  const isPro = subscription.data?.plan === "pro";
  const isOwner = activeWorkspace?.owner_id === currentUserId;
  const contract = useSubscriptionContract(
    activeWorkspace?.id ?? null,
    subscription.data?.plan,
    isOwner,
  );
  // Also true once the wait gives up: the payment itself went through.
  const isActivating = paymentReturn === "success" && !isPro;
  const awaitsActivation =
    paymentReturn === "success" &&
    !isPro &&
    pollCount < ACTIVATION_POLL_LIMIT &&
    !subscription.isError;

  // A refresh must not replay the message of a past payment.
  useEffect(() => {
    if (!searchParams.has("billing")) return;
    const next = new URLSearchParams(searchParams);
    next.delete("billing");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const refetchSubscription = subscription.refetch;
  useEffect(() => {
    if (!awaitsActivation) return undefined;
    const timeout = window.setTimeout(() => {
      void refetchSubscription().finally(() => {
        setPollCount((count) => count + 1);
      });
    }, ACTIVATION_POLL_MS);
    return () => {
      window.clearTimeout(timeout);
    };
  }, [awaitsActivation, pollCount, refetchSubscription]);

  const checkoutOpen =
    checkoutWorkspaceId === activeWorkspace?.id &&
    isOwner &&
    subscription.data?.billing_enabled === true &&
    !subscription.data.billing_portal_available &&
    !isPro &&
    !isActivating;

  const handleBillingAction = async (
    action: ImmediateAccessRequest | "portal",
  ) => {
    if (!activeWorkspace || !isOwner || billingActionLocked.current) return;
    if (action !== "portal" && !checkoutOpen) return;
    billingActionLocked.current = true;
    setRedirectError(undefined);
    checkout.reset();
    portal.reset();
    try {
      if (action !== "portal") {
        const redirect = await checkout.mutateAsync({
          ...action,
          workspaceId: activeWorkspace.id,
        });
        // The Checkout Session exists: the owner is really leaving for Stripe.
        metaPixel.track("InitiateCheckout", {
          content_name: "TaskMiner Pro",
          currency: "EUR",
          value: planCatalog.pro.monthlyPriceEur,
        });
        redirectToBillingUrl(redirect.checkout_url);
        setCheckoutWorkspaceId(null);
      } else {
        const redirect = await portal.mutateAsync(activeWorkspace.id);
        redirectToBillingUrl(redirect.portal_url);
      }
    } catch (error) {
      setRedirectError(error);
    } finally {
      billingActionLocked.current = false;
    }
  };

  if (!activeWorkspace) return null;

  const actionError = redirectError ?? checkout.error ?? portal.error ?? null;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <EntityPageHeader
        actions={null}
        description="Offre et consommation de votre espace."
        title="Abonnement"
      />

      {paymentReturn === "success" ? (
        <div
          aria-live="polite"
          className="border-info-border bg-info-subtle text-info rounded-card border px-4 py-3 text-sm"
          role="status"
        >
          {isPro
            ? "Paiement confirmé : TaskMiner Pro est actif pour cet espace de travail."
            : awaitsActivation
              ? "Paiement reçu. Activation de TaskMiner Pro en cours…"
              : "L’activation prend plus de temps que prévu. Inutile de payer à nouveau : actualisez la page dans quelques minutes, ou écrivez à hello@taskminer.app si rien ne change."}
        </div>
      ) : null}

      <WorkspacePlanCard
        actionError={checkoutOpen ? null : actionError}
        actionPending={checkout.isPending || portal.isPending}
        canManageBilling={isOwner}
        data={subscription.data}
        error={subscription.data ? null : subscription.error}
        isActivating={isActivating}
        isPending={subscription.isLoading}
        onManageBilling={() => {
          void handleBillingAction("portal");
        }}
        onRetry={() => void subscription.refetch()}
        onUpgrade={(button) => {
          upgradeButton.current = button;
          countUpgradeClick();
          checkout.reset();
          setRedirectError(undefined);
          setCheckoutWorkspaceId(activeWorkspace.id);
        }}
        workspaceName={activeWorkspace.name}
      />

      <p className="text-muted-foreground text-sm">
        Résiliation, factures et moyen de paiement se gèrent en ligne depuis
        l’espace sécurisé Stripe.{" "}
        <Link
          className="text-foreground underline underline-offset-4"
          to="/terms#abonnement"
        >
          Conditions de l’abonnement
        </Link>
      </p>
      {contract.data ? <ContractSummary contract={contract.data} /> : null}
      {/* Subscriptions older than online contracts have no reference. */}
      {isPro && isOwner && contract.data === null ? (
        <p className="text-muted-foreground text-sm">
          Vous avez souscrit il y a moins de 14 jours en tant que
          consommateur&nbsp;?{" "}
          <a
            className="text-foreground underline underline-offset-4"
            href={getWithdrawalLink(activeWorkspace.name, currentUserEmail)}
          >
            Se rétracter par e-mail
          </a>{" "}
          ou{" "}
          <Link
            className="text-foreground underline underline-offset-4"
            to="/terms#retractation"
          >
            voir vos droits
          </Link>
          .
        </p>
      ) : null}

      {checkoutOpen ? (
        <BillingCheckoutConsentDialog
          error={redirectError ?? checkout.error}
          isPending={checkout.isPending}
          onConfirm={(request) => {
            void handleBillingAction(request);
          }}
          onOpenChange={(open) => {
            if (!open) setCheckoutWorkspaceId(null);
          }}
          onReturnFocus={() => upgradeButton.current?.focus()}
          open={checkoutOpen}
          workspaceName={activeWorkspace.name}
        />
      ) : null}
      <NoticeToast
        notice={notice}
        onDismiss={() => {
          setNotice(null);
        }}
      />
    </div>
  );
}
