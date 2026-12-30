import { ApiError } from "@/api/client";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

export const getBillingErrorMessage = (error: unknown): string | null => {
  if (!error) return null;
  if (!(error instanceof ApiError)) {
    return "La facturation est temporairement indisponible. Réessayez plus tard.";
  }
  if (error.status === 403) {
    return "Seul le propriétaire de l’espace de travail peut gérer l’abonnement.";
  }
  if (error.status === 409) {
    return "Un abonnement ou un paiement est déjà en cours pour cet espace. Actualisez la page pour voir son état.";
  }
  if (error.status === 422 && isRecord(error.details)) {
    const detail = error.details.detail;
    if (
      isRecord(detail) &&
      detail.code === "billing_immediate_service_consent_required"
    ) {
      return "Votre demande d’accès immédiat n’a pas été enregistrée. Réessayez pour continuer.";
    }
  }
  if (error.status === 503) {
    return "Le paiement en ligne est momentanément indisponible. Aucun montant n’a été débité.";
  }
  return "La facturation est temporairement indisponible. Réessayez plus tard.";
};
