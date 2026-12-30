// Keep this copy and its version in sync with backend/app/billing/consent.py.
export const checkoutConsent = {
  version: "2026-12-30-v4",
  action: "Passer à Pro",
  request:
    "En cliquant, je demande l’accès Pro dès le paiement et reconnais perdre mon droit de rétractation après exécution complète du contrat.",
  withdrawal:
    "Consommateurs : 14 jours pour se rétracter en ligne. Seul le service fourni est dû au prorata.",
} as const;

export type ImmediateAccessRequest = {
  immediateServiceRequested: true;
  consentTextVersion: typeof checkoutConsent.version;
};
