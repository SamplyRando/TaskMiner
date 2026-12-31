import { ArrowRight, CreditCard, RefreshCw } from "lucide-react";

import { ApiError } from "@/api/client";
import { BrandMark } from "@/components/brand-logo";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { getBillingErrorMessage } from "@/features/subscriptions/billing-errors";
import {
  checkoutConsent,
  type ImmediateAccessRequest,
} from "@/features/subscriptions/checkout-consent";
import {
  formatPlanNumber,
  planCatalog,
  planComparison,
  VAT_NOTICE,
} from "@/features/subscriptions/plan-catalog";
import type { WorkspaceSubscription } from "@/types/subscription";

type WorkspacePlanCardProps = {
  data: WorkspaceSubscription | undefined;
  error: unknown;
  isPending: boolean;
  onRetry: () => void;
  onManageBilling: () => void;
  onUpgrade: (request: ImmediateAccessRequest) => void;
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
  const percentage = Math.min(100, (used / limit) * 100);
  // Display-only emphasis close to the limit; limits themselves are unchanged.
  const indicatorClassName =
    percentage >= 100
      ? "bg-destructive"
      : percentage >= 80
        ? "bg-warning"
        : undefined;
  return (
    <div className="min-w-0 space-y-2.5">
      <div className="flex items-center justify-between gap-3 text-sm">
        <span>{label}</span>
        <span className="font-medium whitespace-nowrap tabular-nums">
          {used} / {limit}
        </span>
      </div>
      <Progress
        aria-label={label}
        aria-valuetext={`${String(used)} sur ${String(limit)}`}
        className="bg-border h-1.5"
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
  const showOffer =
    !isActivating &&
    !shouldManageBilling &&
    data.status !== "past_due" &&
    data.status !== "incomplete";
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
    <>
      <Card>
        <CardHeader className="gap-3 space-y-0 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="min-w-0">
            <h2 className="text-card-title">
              {isPro ? "TaskMiner Pro" : "Offre gratuite"}
            </h2>
            <CardDescription className="mt-1 wrap-anywhere">
              {workspaceName}
              {isPro ||
              data.status === "past_due" ||
              data.status === "incomplete"
                ? ` · ${statusLabels[data.status]}`
                : ""}
            </CardDescription>
          </div>
          {!canManageBilling ? (
            <p className="text-muted-foreground text-sm">
              Facturation gérée par le propriétaire
            </p>
          ) : shouldManageBilling && !isActivating ? (
            <Button
              disabled={!data.billing_enabled}
              isLoading={actionPending}
              loadingLabel="Ouverture du portail"
              onClick={onManageBilling}
              type="button"
              variant="outline"
            >
              <CreditCard aria-hidden="true" className="size-4" />
              Gérer l’abonnement
            </Button>
          ) : null}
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
        <CardContent className="grid gap-4 px-5 pb-5 sm:px-6 sm:pb-6 md:grid-cols-[1fr_1fr_1.25fr] lg:gap-8">
          <UsageItem
            label="Projets"
            limit={data.limits.projects}
            used={data.usage.projects}
          />
          <UsageItem
            label="Membres"
            limit={data.limits.members}
            used={data.usage.members}
          />
          <UsageItem
            label="IA ce mois-ci"
            limit={data.limits.ai_requests_per_month}
            used={data.usage.ai_requests_this_month}
          />
        </CardContent>
      </Card>
      {showOffer ? (
        <section
          aria-labelledby="pro-offer-title"
          className="brand-scope border-brand-border bg-card rounded-card grid overflow-hidden border shadow-xs md:grid-cols-[2fr_3fr]"
        >
          <div className="bg-brand-subtle flex flex-col items-start justify-end px-5 pt-4 sm:px-6 sm:pt-6 md:col-start-1 md:row-start-1">
            <div className="flex items-center gap-2.5">
              <BrandMark className="text-brand-solid size-8" />
              <h2 className="text-section-title" id="pro-offer-title">
                TaskMiner Pro
              </h2>
            </div>
            <p
              className="mt-2 flex flex-wrap items-baseline gap-x-2 sm:mt-4"
              id="pro-price"
            >
              <strong className="text-4xl font-semibold tracking-tight tabular-nums">
                {formatPlanNumber(planCatalog.pro.monthlyPriceEur)}&nbsp;€
              </strong>{" "}
              <span className="text-muted-foreground">/ mois</span>{" "}
              <span className="text-muted-foreground mt-1 w-full text-sm">
                Par espace de travail
              </span>
            </p>
            <p className="text-meta text-muted-foreground mt-1">{VAT_NOTICE}</p>
          </div>
          <div className="text-label text-muted-foreground bg-brand-subtle space-y-1.5 px-5 pt-2 font-normal sm:px-6 md:col-start-2 md:row-start-3 md:bg-transparent md:pt-0">
            <p id="pro-renewal">
              Renouvellement mensuel automatique. Résiliez en ligne à tout
              moment pour la fin du mois payé.
            </p>
            <p id="pro-withdrawal">{checkoutConsent.withdrawal}</p>
          </div>
          <div className="bg-brand-subtle flex flex-col items-start px-5 pb-2 sm:px-6 md:col-start-1 md:row-span-3 md:row-start-2 md:pb-6">
            {canManageBilling ? (
              <>
                <p
                  className="text-label mt-3 leading-5 font-normal"
                  id="pro-request"
                >
                  {checkoutConsent.request}
                </p>
                <Button
                  aria-describedby="pro-price pro-renewal pro-withdrawal pro-request pro-payment"
                  className="mt-3 min-h-11 w-full"
                  disabled={!data.billing_enabled}
                  isLoading={actionPending}
                  loadingLabel="Ouverture de Stripe"
                  onClick={() => {
                    onUpgrade({
                      immediateServiceRequested: true,
                      consentTextVersion: checkoutConsent.version,
                    });
                  }}
                  size="lg"
                  type="button"
                >
                  {checkoutConsent.action}
                  <ArrowRight aria-hidden="true" className="size-4" />
                </Button>
                <p
                  className="text-muted-foreground text-meta mt-2 self-center"
                  id="pro-payment"
                >
                  Paiement sécurisé par Stripe
                </p>
              </>
            ) : null}
          </div>
          <div className="text-label bg-brand-subtle flex flex-wrap items-center justify-center gap-x-2 px-4 pb-4 md:col-start-2 md:row-start-4 md:justify-start md:bg-transparent md:px-6 md:pt-2 md:pb-6">
            <a
              className="hover:text-brand inline-flex min-h-7 items-center underline underline-offset-4"
              href="/terms#abonnement"
              target="_blank"
              rel="noreferrer"
            >
              Conditions d’abonnement
              <span className="sr-only"> (nouvel onglet)</span>
            </a>
            <span aria-hidden="true">·</span>
            <a
              className="hover:text-brand inline-flex min-h-7 items-center underline underline-offset-4"
              href="/terms#retractation"
              target="_blank"
              rel="noreferrer"
            >
              Rétractation<span className="sr-only"> (nouvel onglet)</span>
            </a>
          </div>
          <div className="min-w-0 self-end p-5 sm:p-6 md:col-start-2 md:row-span-2 md:row-start-1 md:pb-2">
            <p className="font-semibold">
              Plus de place pour vos projets et votre équipe
            </p>
            <table className="mt-3 w-full text-sm">
              <caption className="sr-only">
                Limites de l’offre gratuite et de TaskMiner Pro
              </caption>
              <thead className="text-muted-foreground">
                <tr>
                  <th className="py-2 text-left font-medium" scope="col">
                    Limites
                  </th>
                  <th className="px-2 py-2 text-right font-medium" scope="col">
                    Gratuit
                  </th>
                  <th
                    className="text-brand w-1/5 py-2 text-right font-semibold"
                    scope="col"
                  >
                    Pro
                  </th>
                </tr>
              </thead>
              <tbody>
                {planComparison.map((row) => (
                  <tr className="border-t" key={row.label}>
                    <th className="py-2.5 text-left font-normal" scope="row">
                      {row.label}
                    </th>
                    <td className="text-muted-foreground px-2 py-2.5 text-right tabular-nums">
                      {row.free}
                    </td>
                    <td className="text-brand py-2.5 text-right font-semibold tabular-nums">
                      {row.pro}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </>
  );
}
