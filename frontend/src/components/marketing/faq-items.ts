// Questions answered on the landing page. Every answer reflects the current
// product and the terms of service; keep them in sync when either changes.
export const faqItems: { answer: string; question: string }[] = [
  {
    answer:
      "Non. TaskMiner AI produit un brouillon : vous le relisez, incluez ou écartez chaque tâche, et rien n’est créé tant que vous n’avez pas cliqué sur « Créer le projet ». Il en va de même pour les modifications proposées sur un projet existant.",
    question: "TaskMiner AI peut-il créer des tâches sans mon accord ?",
  },
  {
    answer:
      "Le reste de TaskMiner fonctionne normalement : seules les nouvelles demandes à TaskMiner AI sont suspendues jusqu’au mois suivant. Passer l’espace de travail à Pro porte le quota à 500 requêtes par mois.",
    question: "Que se passe-t-il quand le quota de requêtes IA est atteint ?",
  },
  {
    answer:
      "Non. L’offre gratuite n’est pas un essai : elle n’a pas de durée limite et ne demande aucune carte bancaire. Vous passez à Pro seulement si votre équipe a besoin de plus de capacité.",
    question: "L’offre gratuite est-elle limitée dans le temps ?",
  },
  {
    answer:
      "Le propriétaire de l’espace de travail passe à Pro depuis la page Abonnement de l’application, et le paiement est géré par Stripe. L’abonnement est mensuel et se résilie en ligne depuis la page Abonnement : la résiliation prend effet à la fin de la période payée.",
    question: "Comment passer à Pro, et comment résilier ?",
  },
  {
    answer:
      "Chaque membre a un rôle : propriétaire, administrateur, membre ou lecteur. Le journal d’audit, par exemple, est réservé aux propriétaires et aux administrateurs.",
    question: "Qui voit quoi dans un espace de travail ?",
  },
];
