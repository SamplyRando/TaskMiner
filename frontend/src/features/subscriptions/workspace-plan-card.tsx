import { CreditCard, Crown, RefreshCw } from "lucide-react";

import { ApiError } from "@/api/client";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import type { WorkspaceSubscription } from "@/types/subscription";
import { getBillingErrorMessage } from "@/features/subscriptions/billing-errors";

type WorkspacePlanCardProps = {
  data: WorkspaceSubscription | undefined;
  error: unknown;
  isPending: boolean;
  onRetry: () => void;
  onManageBilling: () => void;
  onUpgrade: () => void;
  actionError: unknown;
  actionPending: boolean;
  canManageBilling: boolean;
  /** Paid, not confirmed yet: no action that could charge a second time. */
  isActivating?: boolean;
  workspaceName: string;
};

const statusLabels: Record<WorkspaceSubscription["status"], string> = {
  active: "Actif",
  canceled: "Annulé",
  incomplete: "Incomplet",
  inactive: "Inactif",
  past_due: "Paiement en retard",
  trialing: "Période d’essai",
};

const formatBillingDate = (value: string): string =>
  new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" }).format(
    new Date(value),
  );

type UsageItemProps = {
  label: string;
  limit: number;
  used: number;
};

function UsageItem({ label, limit, used }: UsageItemProps) {
  const percentage = Math.min(100, Math.round((used / limit) * 100));
  // Display-only emphasis close to the limit; limits themselves are unchanged.
  const indicatorClassName =
    percentage >= 100
      ? "bg-destructive"
      : percentage >= 80
        ? "bg-warning"
        : undefined;
  return (
    <div className="bg-surface-sunken space-y-2.5 rounded-md border px-3.5 py-3">
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium tabular-nums">
          {used} / {limit}
        </span>
      </div>
      <Progress
        aria-label={`${label} utilisés`}
        className="h-1.5"
        {...(indicatorClassName ? { indicatorClassName } : {})}
        value={percentage}
      />
    </div>
  );
}

export function WorkspacePlanCard({
  actionError,
  actionPending,
  canManageBilling,
  data,
  error,
  isActivating = false,
  isPending,
  onManageBilling,
  onRetry,
  onUpgrade,
  workspaceName,
}: WorkspacePlanCardProps) {
  if (isPending) {
    return (
      <Card aria-busy="true" aria-label="Chargement de l’abonnement">
        <CardContent className="grid gap-4 p-6 sm:grid-cols-3">
          <div className="bg-muted h-16 animate-pulse rounded-lg" />
          <div className="bg-muted h-16 animate-pulse rounded-lg" />
          <div className="bg-muted h-16 animate-pulse rounded-lg" />
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className="border-destructive/30">
        <CardContent className="flex flex-col gap-3 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-medium">Abonnement indisponible</p>
            <p className="text-muted-foreground mt-1 text-sm">
              {error instanceof ApiError
                ? error.message
                : "Impossible de charger les limites de votre offre."}
            </p>
          </div>
          <Button onClick={onRetry} type="button" variant="outline">
            <RefreshCw aria-hidden="true" className="size-4" />
            Réessayer
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!data) return null;

  const billingError = getBillingErrorMessage(actionError);
  const isPro = data.plan === "pro";
  const shouldManageBilling = isPro || data.billing_portal_available;
  const renewalDate = data.current_period_end
    ? formatBillingDate(data.current_period_end)
    : null;
  const scheduledCancellationDate = data.scheduled_cancellation_at
    ? formatBillingDate(data.scheduled_cancellation_at)
    : null;
  const billingPeriodMessage = scheduledCancellationDate
    ? `Résiliation enregistrée : l’accès Pro reste ouvert jusqu’au ${scheduledCancellationDate}.`
    : renewalDate
      ? `Renouvellement automatique le ${renewalDate}.`
      : null;

  return (
    <Card>
      <CardHeader className="gap-4 sm:flex-row sm:items-start sm:justify-between sm:space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2 text-lg font-semibold">
            <Crown aria-hidden="true" className="text-brand size-5" />
            {isPro ? "TaskMiner Pro" : "Offre gratuite"}
          </CardTitle>
          <CardDescription className="mt-1">
            {workspaceName}
            {isPro || data.status === "past_due" || data.status === "incomplete"
              ? ` · ${statusLabels[data.status]}`
              : ""}
          </CardDescription>
        </div>
        {isActivating ? null : canManageBilling ? (
          <Button
            disabled={!data.billing_enabled}
            isLoading={actionPending}
            loadingLabel={
              shouldManageBilling
                ? "Ouverture du portail"
                : "Ouverture de Stripe"
            }
            onClick={shouldManageBilling ? onManageBilling : onUpgrade}
            type="button"
            variant={shouldManageBilling ? "outline" : "default"}
          >
            <CreditCard aria-hidden="true" className="size-4" />
            {shouldManageBilling ? "Gérer l’abonnement" : "Passer à Pro"}
          </Button>
        ) : (
          <p className="text-muted-foreground text-sm">
            Facturation gérée par le propriétaire
          </p>
        )}
      </CardHeader>
      {isPro && billingPeriodMessage ? (
        <p className="text-muted-foreground -mt-3 mb-4 px-6 text-sm">
          {billingPeriodMessage}
        </p>
      ) : null}
      {data.status === "past_due" ? (
        <p
          className="border-warning-border bg-warning-subtle text-warning mx-6 -mt-1 mb-4 rounded-md border px-3 py-2 text-sm"
          role="alert"
        >
          Le dernier paiement a échoué. Les limites de l’offre gratuite
          s’appliquent jusqu’à sa régularisation.{" "}
          {canManageBilling
            ? "Mettez à jour votre moyen de paiement depuis « Gérer l’abonnement »."
            : "Prévenez le propriétaire de l’espace de travail."}
        </p>
      ) : null}
      {!data.billing_enabled && canManageBilling ? (
        <p className="text-muted-foreground -mt-3 mb-4 px-6 text-sm">
          Le paiement en ligne est momentanément indisponible.
        </p>
      ) : null}
      {billingError ? (
        <p className="text-destructive -mt-3 mb-4 px-6 text-sm" role="alert">
          {billingError}
        </p>
      ) : null}
      <CardContent className="grid gap-3 sm:grid-cols-3">
        <UsageItem
          label="Membres"
          limit={data.limits.members}
          used={data.usage.members}
        />
        <UsageItem
          label="Projets"
          limit={data.limits.projects}
          used={data.usage.projects}
        />
        <UsageItem
          label="Requêtes IA ce mois-ci"
          limit={data.limits.ai_requests_per_month}
          used={data.usage.ai_requests_this_month}
        />
      </CardContent>
    </Card>
  );
}
