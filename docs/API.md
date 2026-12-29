# API TaskMiner

## Accès

L'API FastAPI est versionnée sous `/api/v1`. La documentation contractuelle
complète est générée par OpenAPI :

- Swagger UI : `/docs`
- Schéma OpenAPI : `/openapi.json`
- Santé : `GET /health`

Les routes protégées attendent `Authorization: Bearer <token>`. Le frontend
centralise cet en-tête dans son client Axios.

## Domaines fonctionnels

| Domaine | Préfixes principaux | Capacités |
| --- | --- | --- |
| Auth | `/api/v1/auth` | inscription, connexion |
| Utilisateur | `/api/v1/users/me` | profil, mot de passe, préférences, compte |
| Workspaces | `/api/v1/workspaces` | CRUD, permissions, membres, invitations |
| Projets | `/api/v1/projects` | CRUD, recherche, tri, pagination |
| Tâches | `/api/v1/tasks` | CRUD, filtres, assignation, Kanban |
| Commentaires | `/api/v1/comments` | lecture, modification, soft delete |
| Pièces jointes | `/api/v1/attachments` | téléchargement et soft delete |
| Dashboard | `/api/v1/dashboard` | agrégats et projets récents paginés |
| Activité | `/api/v1/workspaces/{id}/activities` | historique paginé et flux SSE |
| Audit | `/api/v1/workspaces/{id}/audit` | historique filtré et flux SSE sécurisé |
| Assistant IA | `/api/v1/ai` | plan de projet, recalcul des dates, création transactionnelle |
| Mesure | `/api/v1/product-events` | étapes du parcours, sans contenu métier |

### Parcours principal

| Route | Rôle |
| --- | --- |
| `POST /workspaces/ensure-default` | crée le premier espace si nécessaire ; idempotent et verrouillé par compte |
| `GET /dashboard/home` | données de l'accueil : retards, jour, semaine, projets récents |
| `POST /ai/project-plan` | propose un plan validé et daté par le serveur ; rien n'est enregistré |
| `POST /ai/project-plan/schedule` | recalcule les dates sans appel au fournisseur IA ni consommation de quota |
| `POST /ai/project-plan/apply` | crée projet, jalons, tâches, sous-tâches et dépendances en une transaction, avec clé d'idempotence |

Les routes imbriquées permettent également la création et la liste des tâches,
commentaires, pièces jointes, membres et invitations dans leur ressource parente.

## Conventions

- Corps JSON validés par Pydantic v2 avec champs supplémentaires interdits.
- UUID pour les identifiants publics.
- Pagination `{ items, total/count, skip/offset, limit }` selon le domaine.
- Dates ISO 8601 en UTC.
- `401` pour une session absente ou invalide, `403` pour une permission refusée,
  `404` pour une ressource absente ou masquée, `409` pour un conflit.
- Les suppressions de ressources métier sont logiques (`deleted_at`).
- Les flux SSE supportent heartbeat, reconnexion et `Last-Event-ID`.

Le schéma OpenAPI reste la source de vérité pour les payloads, codes exacts et
paramètres disponibles ; ce document fournit une carte d'orientation stable.

## Contrat Pro

| Méthode | Route | Accès |
| --- | --- | --- |
| `GET` | `/workspaces/{id}/billing/contract` | Souscripteur, `null` sinon |
| `POST` | `/billing/withdrawals` | Public, limité à 20 par heure et par IP |
| `POST` | `/billing/terminations` | Public, même limite |

Les deux `POST` reçoivent `reference`, `full_name` et `email`. Un second envoi rend le
même reçu. Erreurs : `contract_not_found` (404), `withdrawal_period_over` et
`contract_ended` (409).
