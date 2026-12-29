export type BriefExample = { label: string; prompt: string };

export const BRIEF_PLACEHOLDER =
  "Je dois créer un site e-commerce pour un client, avec un catalogue, un système de paiement et une livraison prévue dans trois semaines…";

/** Complete briefs: each one can be generated as is, or adapted first. */
export const briefExamples: BriefExample[] = [
  {
    label: "Créer un site internet",
    prompt:
      "Je dois créer un site internet pour un cabinet d’architectes : une page d’accueil, un portfolio de réalisations, une page équipe et un formulaire de contact. Les textes et les photos sont fournis par le client. Mise en ligne souhaitée dans six semaines.",
  },
  {
    label: "Lancer un nouveau produit",
    prompt:
      "Nous lançons un nouveau produit dans deux mois. Il faut valider l’offre auprès de quelques clients, fixer le positionnement, préparer la page de vente et les supports commerciaux, puis organiser le lancement et suivre les premiers retours.",
  },
  {
    label: "Organiser un événement",
    prompt:
      "Je dois organiser une journée professionnelle pour 80 personnes dans trois mois : trouver un lieu, réserver les intervenants, gérer les inscriptions, le traiteur et la communication, puis envoyer un bilan aux participants.",
  },
  {
    label: "Développer une application",
    prompt:
      "Je veux développer une application mobile de réservation de cours de sport : compte utilisateur, calendrier des cours, réservation et rappels. Première version à tester avec un petit groupe dans dix semaines.",
  },
  {
    label: "Préparer une campagne marketing",
    prompt:
      "Je prépare une campagne marketing de six semaines pour faire connaître notre service auprès des petites entreprises : définir la cible et le message, produire les contenus, planifier les publications, puis mesurer les résultats.",
  },
];
