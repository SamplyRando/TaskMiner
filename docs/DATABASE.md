# Base de données TaskMiner

## Vue d'ensemble

TaskMiner utilise PostgreSQL avec SQLAlchemy 2 pour le mapping objet-relationnel
et Alembic pour les migrations. Le premier schéma métier contient les tables
`users`, `projects` et `tasks`.

```text
users (1) --------< projects (1) --------< tasks
          owner_id             project_id
```

## Modèle `User`

Table : `users`

| Champ | Type | Règles principales |
|---|---|---|
| `id` | UUID | Clé primaire, générée automatiquement |
| `email` | VARCHAR(320) | Requis, unique, indexé, non vide |
| `hashed_password` | VARCHAR(255) | Requis, non vide |
| `full_name` | VARCHAR(255) | Requis |
| `is_active` | BOOLEAN | Requis, `true` par défaut |
| `created_at` | TIMESTAMPTZ | Requis, date courante par défaut |
| `updated_at` | TIMESTAMPTZ | Requis, date courante par défaut |

Un utilisateur possède zéro ou plusieurs projets.

## Modèle `Project`

Table : `projects`

| Champ | Type | Règles principales |
|---|---|---|
| `id` | UUID | Clé primaire, générée automatiquement |
| `name` | VARCHAR(255) | Requis, non vide |
| `description` | TEXT | Facultatif |
| `owner_id` | UUID | Clé étrangère vers `users.id`, indexée |
| `created_at` | TIMESTAMPTZ | Requis, date courante par défaut |
| `updated_at` | TIMESTAMPTZ | Requis, date courante par défaut |

Chaque projet appartient à un utilisateur et possède zéro ou plusieurs tâches.
La suppression de l'utilisateur propriétaire supprime ses projets en cascade.

## Modèle `Task`

Table : `tasks`

| Champ | Type | Règles principales |
|---|---|---|
| `id` | UUID | Clé primaire, générée automatiquement |
| `title` | VARCHAR(255) | Requis, non vide |
| `description` | TEXT | Facultatif |
| `status` | `task_status` | Requis, `todo` par défaut, indexé |
| `priority` | `task_priority` | Requis, `medium` par défaut, indexé |
| `due_date` | TIMESTAMPTZ | Facultatif, indexé |
| `project_id` | UUID | Clé étrangère vers `projects.id`, indexée |
| `created_at` | TIMESTAMPTZ | Requis, date courante par défaut |
| `updated_at` | TIMESTAMPTZ | Requis, date courante par défaut |

Chaque tâche appartient obligatoirement à un seul projet. La suppression d'un
projet supprime ses tâches en cascade.

## Structure de projet

Ajoutée par la migration `a9b4d7e2c5f3`, uniquement additive.

- `projects` : `start_date`, `objectives` (JSONB, liste vide par défaut).
- `tasks` : `start_date`, `estimated_hours`, `position`, `milestone_id`
  (`SET NULL` si le jalon est supprimé).
- `project_milestones` : un jalon clôt une phase (`phase`, `name`, `due_date`,
  `position`).
- `task_dependencies` : couple (`task_id`, `depends_on_task_id`). La base refuse
  l'auto-dépendance ; le service refuse les boucles.
- `task_subtasks` : liste de contrôle d'une tâche.

Les échéances sont des jours calendaires enregistrés à 12:00 UTC. Une tâche est en
retard à partir du lendemain de son échéance, jamais si elle est terminée.

## Mesure du parcours

`product_events` contient uniquement `id`, `name`, `user_id` (facultatif),
`dedupe_key` et `created_at`. Aucun texte saisi n'y est enregistré.

## Enums PostgreSQL

### `task_status`

- `todo`
- `in_progress`
- `done`

### `task_priority`

- `low`
- `medium`
- `high`
- `urgent`

## Contrats Pro

- `subscription_contracts` : un contrat par abonnement Stripe (référence, dates,
  prix, consentement d'accès immédiat, envoi de la confirmation).
- `contract_requests` : au plus une rétractation et une résiliation par contrat, avec
  l'heure de réception, l'application dans Stripe et l'accusé de réception.

Ces preuves survivent à la suppression du compte ou de l'espace de travail
(`ON DELETE SET NULL`).

## Conventions

- Les identifiants utilisent le type UUID natif de PostgreSQL et
  `gen_random_uuid()` comme valeur par défaut en base.
- Les dates sont stockées avec fuseau horaire.
- `created_at` est initialisé par PostgreSQL.
- `updated_at` est initialisé par PostgreSQL et mis à jour par SQLAlchemy lors
  des modifications ORM.
- Les relations ORM utilisent `back_populates` et `delete-orphan` pour exprimer
  explicitement la propriété des objets enfants.
- Les clés étrangères utilisent `ON DELETE CASCADE` afin que l'intégrité soit
  également garantie pour les opérations effectuées directement en base.
- Les champs fréquemment utilisés pour les associations et les filtres sont
  indexés.
- Les changements de schéma doivent toujours passer par une migration Alembic
  réversible. `Base.metadata.create_all()` n'est pas un mécanisme de déploiement.
