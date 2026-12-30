import { Check, LockKeyhole } from "lucide-react";
import { useRef } from "react";

import { BrandMark } from "@/components/brand-logo";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getBillingErrorMessage } from "@/features/subscriptions/billing-errors";
import {
  checkoutConsent,
  type ImmediateAccessRequest,
} from "@/features/subscriptions/checkout-consent";
import {
  formatPlanNumber,
  planCatalog,
  VAT_NOTICE,
} from "@/features/subscriptions/plan-catalog";

type BillingCheckoutConsentDialogProps = {
  error: unknown;
  isPending: boolean;
  onConfirm: (request: ImmediateAccessRequest) => void;
  onOpenChange: (open: boolean) => void;
  onReturnFocus: () => void;
  open: boolean;
  workspaceName: string;
};

export function BillingCheckoutConsentDialog({
  error,
  isPending,
  onConfirm,
  onOpenChange,
  onReturnFocus,
  open,
  workspaceName,
}: BillingCheckoutConsentDialogProps) {
  const title = useRef<HTMLHeadingElement>(null);
  const { limits, monthlyPriceEur } = planCatalog.pro;
  const benefits = [
    `Jusqu’à ${formatPlanNumber(limits.projects)} projets`,
    `Jusqu’à ${formatPlanNumber(limits.members)} membres`,
    `${formatPlanNumber(limits.ai_requests_per_month)} requêtes IA par mois`,
  ];

  return (
    <Dialog
      onOpenChange={(next) => {
        if (!isPending) onOpenChange(next);
      }}
      open={open}
    >
      <DialogContent
        className="brand-scope max-w-md grid-cols-1"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          title.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onReturnFocus();
        }}
      >
        <DialogHeader className="flex-row items-center gap-3 space-y-0">
          <BrandMark className="text-brand-solid size-10" />
          <div className="min-w-0">
            <DialogTitle
              className="text-section-title outline-none"
              ref={title}
              tabIndex={-1}
            >
              TaskMiner Pro
            </DialogTitle>
            <DialogDescription className="wrap-anywhere">
              {workspaceName}
            </DialogDescription>
          </div>
        </DialogHeader>

        <div>
          <p className="flex flex-wrap items-baseline gap-x-2">
            <strong className="text-3xl font-semibold tracking-tight">
              {formatPlanNumber(monthlyPriceEur)}&nbsp;€
            </strong>
            <span className="text-muted-foreground text-sm">
              / mois par espace de travail
            </span>
          </p>
          <p className="text-muted-foreground text-meta mt-1">{VAT_NOTICE}</p>
          <ul className="mt-3 space-y-1.5 text-sm">
            {benefits.map((benefit) => (
              <li className="flex items-center gap-2" key={benefit}>
                <Check
                  aria-hidden="true"
                  className="text-brand size-4 shrink-0"
                />
                {benefit}
              </li>
            ))}
          </ul>
        </div>

        <div
          className="space-y-2 border-t pt-3 text-sm leading-5"
          id="pro-request"
        >
          <p>
            Renouvellement mensuel automatique. Résiliation en ligne à tout
            moment, effective en fin de période payée.
          </p>
          <p className="text-muted-foreground">{checkoutConsent.withdrawal}</p>
          <p>{checkoutConsent.request}</p>
        </div>

        {error ? (
          <p className="text-destructive text-sm" role="alert">
            {getBillingErrorMessage(error)}
          </p>
        ) : null}

        <div className="space-y-2">
          <Button
            aria-describedby="pro-request pro-payment"
            className="h-auto min-h-11 w-full px-3 py-2.5 text-balance whitespace-normal"
            isLoading={isPending}
            loadingLabel="Ouverture de Stripe"
            onClick={() => {
              onConfirm({
                immediateServiceRequested: true,
                consentTextVersion: checkoutConsent.version,
              });
            }}
            size="lg"
            type="button"
          >
            {checkoutConsent.action}
          </Button>
          <p
            className="text-muted-foreground text-meta flex items-center justify-center gap-1.5 text-center"
            id="pro-payment"
          >
            <LockKeyhole aria-hidden="true" className="size-3.5 shrink-0" />
            Paiement sécurisé par Stripe à l’étape suivante
          </p>
          <div className="text-muted-foreground text-label flex flex-wrap items-center justify-center gap-x-2">
            <a
              className="hover:text-brand inline-flex min-h-7 items-center underline underline-offset-4"
              href="/terms#abonnement"
              rel="noreferrer"
              target="_blank"
            >
              Conditions d’abonnement
              <span className="sr-only"> (nouvel onglet)</span>
            </a>
            <span aria-hidden="true">·</span>
            <a
              className="hover:text-brand inline-flex min-h-7 items-center underline underline-offset-4"
              href="/terms#retractation"
              rel="noreferrer"
              target="_blank"
            >
              Rétractation<span className="sr-only"> (nouvel onglet)</span>
            </a>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
