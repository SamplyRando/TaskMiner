// Keep this copy and its version in sync with backend/app/billing/consent.py.
export const checkoutConsent = {
  version: "2026-12-30-v3",
  action: "Demander l’accès immédiat et continuer",
  request:
    "Je demande l’activation de Pro dès le paiement, avant la fin des 14 jours de rétractation. Je comprends que ce droit prend fin une fois le service entièrement exécuté.",
  withdrawal:
    "Consommateurs, vous pouvez vous rétracter en ligne depuis Abonnement. Seul le service déjà fourni est dû au prorata.",
} as const;

export type ImmediateAccessRequest = {
  immediateServiceRequested: true;
  consentTextVersion: typeof checkoutConsent.version;
};
