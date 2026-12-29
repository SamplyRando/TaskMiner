# TaskMiner — Refonte UX / produit

Branche : `feat/ux-rework` (partie de `44f538f`, contenu identique à `origin/main`). Aucun push, aucun déploiement.
Baseline avant travaux : backend 904 tests OK, frontend 540 tests OK, lint/types/build OK.

## Causes racines identifiées

| # | Problème | Cause réelle |
|---|---|---|
| 1 | Page vide « Aucun workspace » | Rien ne crée d'espace à la première connexion |
| 2 | Chargements infinis | Requêtes `enabled: false` sans espace : React Query v5 les garde `isPending` à vie |
| 3 | Jalons et dépendances perdus | Aucune table ; `apply_service` les ignore (« advisory, not persisted ») |
| 4 | Dates IA absentes ou incohérentes | Le modèle ne reçoit pas la date du jour et le prompt interdit de dater sans échéance |
| 5 | Crédits perdus | Un échec du fournisseur consomme une unité de quota |
| 6 | Ordre du plan perdu | Toutes les tâches d'un plan ont le même `created_at` |
| 7 | « En retard » à tort | Comparaison à l'instant (12:00 UTC) au lieu du jour |
| 8 | Réordonner les statuts échoue en prod | `PUT` absent des méthodes CORS |
| 9 | Fuite entre comptes du même navigateur | La déconnexion ne vide pas le cache |
| 10 | Projet impossible à consulter | Aucune page détail |

## Décisions

- L'IA propose structure, estimations et dépendances ; **le serveur calcule les dates** (jours ouvrés, ordre topologique).
- Un jalon clôt une phase : une seule table `project_milestones` (`phase` + `name`).
- Sous-tâches = liste de contrôle (`task_subtasks`), pour ne pas fausser les compteurs de tâches.
- Espace par défaut créé par un appel idempotent verrouillé, jamais par un GET ; invitation en attente ou espace supprimé → choix laissé à l'utilisateur.
- Échec du fournisseur = quota non consommé (avec plafond anti-abus).
- L'ancien tableau de bord analytique devient « Statistiques » ; l'accueil est centré sur l'IA et le travail du jour.

## Avancement

- [x] 1. Audit, branche, environnement de test isolé
- [x] 2. Modèle de données et migration `a9b4d7e2c5f3` (testée dans les deux sens)
- [x] 3. Espace automatique, planificateur IA, persistance, filtres, entonnoir : 967 tests backend OK
- [x] 4. Interface : accueil, brief IA, relecture du plan, page projet, tâches, navigation, abonnement
- [x] 5. SEO, accessibilité, confidentialité, entonnoir produit
- [x] 6. Parcours réels dans Chrome, cycle Stripe en mode test, six largeurs, mode sombre
- [x] 7. Documentation, mise en production et retour arrière (`docs/DEPLOYMENT.md`)

## Résultats

| Contrôle | Résultat |
|---|---|
| Backend | 968 tests OK, ruff et mypy OK |
| Frontend | 571 tests OK, TypeScript, ESLint, Prettier et build OK |
| Parcours navigateur | 27 / 27 (fournisseur IA simulé) |
| Accessibilité (axe, WCAG A et AA) | aucune erreur sur les écrans testés, clair et sombre |
| Largeurs 375, 390, 768, 1024, 1440, 1920 | 14 pages, aucun débordement ni erreur console |
| Migration | montée, descente, remontée OK ; ancien code vérifié sur le nouveau schéma |

## Reste à faire

- Essayer la génération avec le vrai fournisseur OpenAI : jamais appelé pendant la refonte.
- Compléter les mentions « À COMPLÉTER » des conditions et de la page confidentialité.
- Faire valider le parcours de rétractation : il passe par e-mail, sans fonction en ligne dédiée.
- Mettre à jour le logo et la description du produit dans Stripe.
- Les jours fériés ne sont pas pris en compte dans le calcul des dates.
- Le seuil de couverture frontend (95 %) n'était pas atteint avant la refonte et ne l'est toujours pas.
