import { Link } from "react-router-dom";

import { formatDate } from "@/lib/format";
import type { SubscriptionContract } from "@/types/billing";

const linkClass = "text-foreground font-medium underline underline-offset-4";

/**
 * The withdrawal link keeps its legal wording and stays visible for the whole
 * period: it must not move behind a menu or a support page.
 */
export function ContractSummary({
  contract,
}: {
  contract: SubscriptionContract;
}) {
  const { reference } = contract;
  const canTerminate =
    contract.ended_at === null &&
    contract.termination_submitted_at === null &&
    contract.withdrawal_submitted_at === null;
  if (
    contract.ended_at !== null &&
    !contract.can_withdraw &&
    contract.withdrawal_submitted_at === null
  ) {
    return null;
  }

  return (
    <section
      aria-labelledby="contract-title"
      className="bg-card rounded-card space-y-3 border p-4 text-sm shadow-xs sm:p-5"
    >
      <div>
        <h2 className="font-semibold" id="contract-title">
          Votre contrat
        </h2>
        <p className="text-muted-foreground mt-1">
          Référence{" "}
          <span className="text-foreground tabular-nums">{reference}</span>,
          conclu le {formatDate(contract.concluded_at)}
        </p>
      </div>
      {contract.withdrawal_submitted_at !== null ? (
        <p>
          Rétractation reçue le {formatDate(contract.withdrawal_submitted_at)}.
          Votre remboursement intervient au plus tard 14 jours après cette date.
        </p>
      ) : null}
      {contract.termination_submitted_at !== null &&
      contract.ended_at === null ? (
        <p>
          Résiliation reçue le {formatDate(contract.termination_submitted_at)}.
          L’accès Pro reste ouvert jusqu’à la fin du mois payé.
        </p>
      ) : null}
      {contract.can_withdraw ? (
        <p className="text-muted-foreground">
          Consommateur, vous pouvez changer d’avis et être remboursé jusqu’au{" "}
          {formatDate(contract.withdrawal_deadline)} inclus :{" "}
          <Link className={linkClass} to={`/retractation#${reference}`}>
            Renoncer au contrat ici
          </Link>
        </p>
      ) : null}
      {canTerminate ? (
        <p className="text-muted-foreground">
          Pour arrêter à la fin du mois payé, sans remboursement :{" "}
          <Link className={linkClass} to={`/resiliation#${reference}`}>
            Résilier votre contrat
          </Link>
        </p>
      ) : null}
    </section>
  );
}
