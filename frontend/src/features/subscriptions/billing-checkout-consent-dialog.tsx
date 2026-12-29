import { Check, ExternalLink, LockKeyhole } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getBillingErrorMessage } from "@/features/subscriptions/billing-errors";
import {
  formatPlanNumber,
  planCatalog,
  planComparison,
  VAT_NOTICE,
} from "@/features/subscriptions/plan-catalog";

type BillingCheckoutConsentDialogProps = {
  error: unknown;
  isPending: boolean;
  onConfirm: () => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  workspaceName: string;
};

/**
 * Last step before Stripe. The consent label is recorded server-side under
 * IMMEDIATE_SERVICE_CONSENT_TEXT_VERSION (backend/app/billing/consent.py):
 * change both together. The box is never pre-checked, and the cost of an early
 * withdrawal stays visible next to it rather than behind a link.
 */
export function BillingCheckoutConsentDialog({
  error,
  isPending,
  onConfirm,
  onOpenChange,
  open,
  workspaceName,
}: BillingCheckoutConsentDialogProps) {
  const [immediateServiceRequested, setImmediateServiceRequested] =
    useState(false);
  const { pro } = planCatalog;

  const handleOpenChange = (nextOpen: boolean) => {
    if (isPending && !nextOpen) return;
    onOpenChange(nextOpen);
  };

  return (
    <Dialog onOpenChange={handleOpenChange} open={open}>
      <DialogContent className="brand-scope max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-section-title">
            TaskMiner Pro
          </DialogTitle>
          <DialogDescription>
            Plus de projets, de membres et d’assistance IA pour l’espace de
            travail{" "}
            <span className="text-foreground font-medium">
              «&nbsp;{workspaceName}&nbsp;»
            </span>
            .
          </DialogDescription>
        </DialogHeader>

        <form
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            if (!immediateServiceRequested || isPending) return;
            onConfirm();
          }}
        >
          <div className="border-b pb-5">
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-4xl font-semibold tracking-tight tabular-nums">
                {formatPlanNumber(pro.monthlyPriceEur)}&nbsp;€
              </span>
              <span className="text-muted-foreground">
                par mois, pour cet espace de travail
              </span>
            </p>
            <p className="text-muted-foreground mt-1.5 text-sm">
              Prix total, sans frais supplémentaires. {VAT_NOTICE}
            </p>
          </div>

          <table className="w-full text-sm">
            <caption className="sr-only">
              Comparaison de l’offre gratuite et de TaskMiner Pro
            </caption>
            <thead>
              <tr className="text-muted-foreground text-xs">
                <th className="pb-2 text-left font-medium" scope="col">
                  Limites
                </th>
                <th className="w-24 pb-2 text-right font-medium" scope="col">
                  Gratuit
                </th>
                <th
                  className="text-brand w-24 pb-2 text-right font-semibold"
                  scope="col"
                >
                  Pro
                </th>
              </tr>
            </thead>
            <tbody>
              {planComparison.map((row) => (
                <tr className="border-t" key={row.label}>
                  <th className="py-2 text-left font-normal" scope="row">
                    {row.label}
                  </th>
                  <td className="text-muted-foreground text-right tabular-nums">
                    {row.free}
                  </td>
                  <td className="text-right font-semibold tabular-nums">
                    {row.pro}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <ul className="text-muted-foreground space-y-1.5 text-sm">
            <li className="flex gap-2">
              <Check
                aria-hidden="true"
                className="text-brand mt-0.5 size-4 shrink-0"
              />
              Renouvellement automatique chaque mois au même tarif, jusqu’à
              résiliation.
            </li>
            <li className="flex gap-2">
              <Check
                aria-hidden="true"
                className="text-brand mt-0.5 size-4 shrink-0"
              />
              Résiliation en ligne à tout moment, effective à la fin du mois
              payé.
            </li>
          </ul>

          <div className="bg-surface-sunken rounded-card border p-4">
            <label className="flex cursor-pointer items-start gap-3 text-sm leading-6">
              <Checkbox
                aria-describedby="billing-withdrawal-cost"
                checked={immediateServiceRequested}
                className="mt-1"
                disabled={isPending}
                onChange={(event) => {
                  setImmediateServiceRequested(event.target.checked);
                }}
              />
              <span>
                Je demande à bénéficier de l’accès Pro dès la validation de mon
                paiement, avant la fin du délai de rétractation de 14 jours.
              </span>
            </label>
            <p
              className="text-muted-foreground mt-2 pl-7 text-sm leading-6"
              id="billing-withdrawal-cost"
            >
              Vous gardez votre droit de rétractation. Si vous l’exercez, vous
              êtes remboursé, moins la part correspondant aux jours d’accès déjà
              fournis.
            </p>
            <details className="mt-2 pl-7 text-sm">
              <summary className="text-brand cursor-pointer font-medium">
                Comment fonctionne la rétractation ?
              </summary>
              <div className="text-muted-foreground mt-2 space-y-2 leading-6">
                <p>
                  Si vous êtes un particulier, vous disposez de 14 jours après
                  la souscription pour changer d’avis, sans avoir à vous
                  justifier.
                </p>
                <p>
                  Vous le faites en ligne, depuis la page Abonnement ou le lien
                  de votre e-mail de confirmation. Vous pouvez aussi écrire à
                  hello@taskminer.app. Le remboursement intervient au plus tard
                  14 jours après votre demande.
                </p>
              </div>
            </details>
            <a
              className="text-brand mt-2 ml-7 inline-flex items-center gap-1 text-sm font-medium underline-offset-4 hover:underline"
              href="/terms#retractation"
              rel="noreferrer"
              target="_blank"
            >
              En savoir plus sur le droit de rétractation
              <ExternalLink aria-hidden="true" className="size-3.5" />
              <span className="sr-only">(nouvel onglet)</span>
            </a>
          </div>

          {error ? (
            <p className="text-destructive text-sm" role="alert">
              {getBillingErrorMessage(error)}
            </p>
          ) : null}

          <div className="space-y-3">
            <DialogFooter>
              <Button
                disabled={isPending}
                onClick={() => {
                  handleOpenChange(false);
                }}
                type="button"
                size="lg"
                variant="ghost"
              >
                Rester sur l’offre gratuite
              </Button>
              <Button
                aria-describedby="billing-next-step"
                disabled={!immediateServiceRequested}
                isLoading={isPending}
                loadingLabel="Ouverture de Stripe"
                size="lg"
                type="submit"
              >
                Continuer vers le paiement
              </Button>
            </DialogFooter>
            <p
              className="text-muted-foreground flex items-start gap-1.5 text-xs leading-5 sm:justify-end"
              id="billing-next-step"
            >
              <LockKeyhole
                aria-hidden="true"
                className="mt-0.5 size-3.5 shrink-0"
              />
              {immediateServiceRequested
                ? "Paiement sécurisé par Stripe. Vous validerez le montant à l’étape suivante."
                : "TaskMiner Pro s’active dès le paiement : cochez la demande ci-dessus pour continuer."}
            </p>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
