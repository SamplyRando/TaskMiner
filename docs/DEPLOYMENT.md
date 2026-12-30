# Déploiement de TaskMiner

La production repose sur trois services indépendants :

- **Vercel** sert l'application React statique ;
- **Railway** construit et exécute l'image du backend avec son Dockerfile ;
- **Neon** héberge PostgreSQL.

Docker Compose reste un outil de développement local. Railway utilise le
Dockerfile du backend, mais jamais le fichier Compose.

## Prérequis

- le dépôt TaskMiner disponible sur GitHub ;
- un compte Neon, Railway et Vercel ;
- un nom définitif pour le projet Vercel, utilisé dans la politique CORS.

## 1. Déploiement Neon

1. Créer un projet PostgreSQL dans la région la plus proche du service Railway.
2. Dans **Connect**, copier les deux chaînes de connexion :
   - **Pooled connection** pour `DATABASE_URL` ;
   - **Direct connection** pour `MIGRATION_DATABASE_URL`.
3. Conserver `sslmode=require&channel_binding=require` dans les deux URL.

Les URL fournies par Neon commencent par `postgresql://`. TaskMiner les
convertit automatiquement vers le dialecte SQLAlchemy `postgresql+psycopg://` ;
elles peuvent donc être collées sans modification.

La connexion directe est réservée à Alembic. Cela évite d'exécuter des
migrations à travers PgBouncer, qui fonctionne en mode transaction sur Neon.

## 2. Déploiement Railway

1. Créer un projet avec **Deploy from GitHub repo** et sélectionner TaskMiner.
2. Configurer le service :
   - **Root Directory** : `/backend` ;
   - **Config File Path** : `/backend/railway.json`.
3. Vérifier dans le déploiement que le builder sélectionné est **Dockerfile**
   et que `backend/Dockerfile` est bien détecté depuis le Root Directory.
4. Ajouter les variables indiquées dans la section suivante.
5. Dans **Networking**, générer un domaine public Railway.
6. Si les pièces jointes sont utilisées, ajouter obligatoirement un volume
   Railway monté sur `/app/storage` et définir `STORAGE_PATH=/app/storage`.

`railway.json` exécute automatiquement `alembic upgrade head` avant chaque mise
en production et vérifie `/health` avant de valider le déploiement. Le
Dockerfile démarre Uvicorn sur le port `PORT` injecté par Railway et impose
Python 3.12. Le `Procfile` et `runtime.txt` restent des solutions de repli si le
builder Railway est volontairement changé ; ils ne pilotent pas le déploiement
Docker actuel.

### Variables Railway

| Variable | Valeur attendue |
| --- | --- |
| `DATABASE_URL` | URL Neon poolée complète |
| `MIGRATION_DATABASE_URL` | URL Neon directe complète |
| `SECRET_KEY` | Secret aléatoire d'au moins 32 caractères |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `30` |
| `ALGORITHM` | `HS256` |
| `CORS_ORIGINS` | URL Vercel de production, sans `/` final |
| `CORS_ORIGIN_REGEX` | Optionnel, previews Vercel du projet |
| `GOOGLE_CLIENT_ID` | Identifiant public du client Web OAuth Google, identique à la valeur Vercel |
| `TASKMINER_GOOGLE_AUTH_ATTEMPT_EXPIRE_MINUTES` | `10` minutes par défaut pour le nonce à usage unique |
| `TASKMINER_GOOGLE_AUTH_RATE_LIMIT_REQUESTS` | `20` requêtes Google par IP/tentative et fenêtre |
| `TASKMINER_GOOGLE_AUTH_RATE_LIMIT_WINDOW_SECONDS` | `300` secondes |
| `STORAGE_PATH` | `/app/storage` avec un volume Railway |
| `TASKMINER_ATTACHMENT_WORKSPACE_QUOTA_BYTES` | `1073741824` (1 Gio par workspace) |
| `TASKMINER_ATTACHMENT_UPLOAD_RATE_LIMIT_REQUESTS` | `20` uploads par utilisateur/workspace |
| `TASKMINER_ATTACHMENT_UPLOAD_RATE_LIMIT_WINDOW_SECONDS` | `60` secondes |
| `TASKMINER_LOG_LEVEL` | `INFO` |
| `TASKMINER_AI_PROVIDER` | `openai` en production |
| `TASKMINER_OPENAI_MODEL` | `gpt-5.6-luna` ou le modèle validé pour la production |
| `OPENAI_API_KEY` | Clé API OpenAI stockée uniquement dans Railway |
| `TASKMINER_AI_MONTHLY_REQUEST_LIMIT` | Plafond d'urgence optionnel ; laisser absent pour appliquer Free=25 et Pro=500 |
| `TASKMINER_AI_RATE_LIMIT_REQUESTS` | Générations par utilisateur et fenêtre, par exemple `10` |
| `TASKMINER_AI_RATE_LIMIT_WINDOW_SECONDS` | Fenêtre glissante en secondes, par exemple `60` |
| `TASKMINER_AUTH_LOGIN_RATE_LIMIT_REQUESTS` | `10` tentatives par IP et identité |
| `TASKMINER_AUTH_LOGIN_RATE_LIMIT_WINDOW_SECONDS` | `300` secondes |
| `TASKMINER_AUTH_REGISTER_RATE_LIMIT_REQUESTS` | `5` inscriptions par IP et identité |
| `TASKMINER_AUTH_REGISTER_RATE_LIMIT_WINDOW_SECONDS` | `3600` secondes |
| `TASKMINER_AUTH_PASSWORD_RESET_RATE_LIMIT_REQUESTS` | `5` demandes par IP et identité |
| `TASKMINER_AUTH_PASSWORD_RESET_RATE_LIMIT_WINDOW_SECONDS` | `3600` secondes |
| `TASKMINER_AUTH_EMAIL_VERIFICATION_RATE_LIMIT_REQUESTS` | `5` renvois par IP et identité |
| `TASKMINER_AUTH_EMAIL_VERIFICATION_RATE_LIMIT_WINDOW_SECONDS` | `3600` secondes |
| `TASKMINER_PASSWORD_RESET_TOKEN_EXPIRE_MINUTES` | `30` minutes |
| `TASKMINER_PASSWORD_RESET_COOLDOWN_SECONDS` | `60` secondes |
| `TASKMINER_EMAIL_VERIFICATION_TOKEN_EXPIRE_HOURS` | `24` heures |
| `TASKMINER_EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS` | `60` secondes |
| `TASKMINER_TRUSTED_PROXY_HOPS` | `0` sur Railway (`X-Real-IP` est prioritaire) ; augmenter seulement pour une chaîne `X-Forwarded-For` explicitement vérifiée |
| `TASKMINER_EMAIL_PROVIDER` | `resend` en production |
| `RESEND_API_KEY` | Clé API Resend stockée uniquement dans Railway |
| `TASKMINER_EMAIL_FROM` | Expéditeur d'un domaine vérifié, ex. `TaskMiner <invitations@taskminer.app>` |
| `TASKMINER_FRONTEND_URL` | `https://www.taskminer.app`, sans `/` final |
| `STRIPE_SECRET_KEY` | Clé secrète Stripe stockée uniquement dans Railway |
| `STRIPE_WEBHOOK_SECRET` | Secret de signature du webhook Stripe de production |
| `STRIPE_PRO_PRICE_ID` | Price ID récurrent mensuel Pro, 12 EUR/workspace |
| `TASKMINER_BILLING_SUCCESS_URL` | `https://www.taskminer.app/app/workspaces?billing=success` |
| `TASKMINER_BILLING_CANCEL_URL` | `https://www.taskminer.app/app/workspaces?billing=cancelled` |

Génération locale d'un secret :

```bash
python3 -c "import secrets; print(secrets.token_urlsafe(48))"
```

La migration du cycle de vie des comptes marque les utilisateurs existants
comme vérifiés à leur date de création. Les nouveaux comptes doivent vérifier
leur adresse avant connexion ; les liens de vérification expirent après 24
heures et ceux de réinitialisation après 30 minutes avec les valeurs par défaut
ci-dessus.

### Authentification Google

TaskMiner utilise Google Identity Services en mode bouton Web avec retour
JavaScript. Google remet un ID token au navigateur, qui est immédiatement
envoyé au backend : seul le backend vérifie sa signature, son audience, son
émetteur, son expiration et le nonce à usage unique. Le jeton Google n’est ni
persisté ni placé dans une URL. Après vérification, le backend émet le JWT
TaskMiner habituel ; il n’existe pas de deuxième système de session.

1. Dans Google Cloud Console, configurer l’écran de consentement OAuth avec le
   domaine autorisé `taskminer.app`, la politique de confidentialité et les
   coordonnées réelles du service.
2. Créer un identifiant OAuth de type **Application Web**.
3. Ajouter exactement les origines JavaScript nécessaires :
   `https://taskminer.app`, `https://www.taskminer.app` et, pour le
   développement local seulement, `http://localhost:3000`.
4. Ce flux n’utilise aucune URI de redirection OAuth : le bouton GIS appelle le
   callback JavaScript sur la page courante. Ne pas ajouter une URL contenant
   un jeton ou une route TaskMiner sensible comme URI de redirection.
5. Copier le même identifiant public dans `GOOGLE_CLIENT_ID` sur Railway et
   `VITE_GOOGLE_CLIENT_ID` sur Vercel. Aucun client secret Google n’est requis
   par ce flux et aucun secret ne doit être ajouté au frontend.
6. Appliquer la migration Alembic avant d’activer le bouton en production. Elle
   ajoute les identités externes et les tentatives hachées, sans modifier les
   comptes existants.

Un utilisateur Google inconnu crée un compte dont l’adresse est considérée
vérifiée seulement si Google la déclare vérifiée. Un sujet Google déjà lié
retrouve le même utilisateur TaskMiner et donc les mêmes workspaces,
permissions et abonnements. Si l’adresse appartient déjà à un compte
e-mail/mot de passe, TaskMiner refuse toute fusion automatique : l’utilisateur
doit d’abord se connecter normalement puis lier Google dans **Paramètres >
Sécurité** avec le compte Google portant la même adresse.

Références de configuration : [bouton Google Identity Services](https://developers.google.com/identity/gsi/web/guides/display-button)
et [validation serveur des ID tokens](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token).

Pour autoriser plusieurs domaines, les séparer par des virgules :

```text
CORS_ORIGINS=https://taskminer.app,https://www.taskminer.app
```

Une expression régulière peut autoriser uniquement les previews rattachées au
nom du projet :

```text
CORS_ORIGIN_REGEX=^https://task-miner(?:-[a-z0-9-]+)*\.vercel\.app$
```

### TaskMiner AI en production

Définir explicitement `TASKMINER_AI_PROVIDER=openai`, puis enregistrer
`OPENAI_API_KEY` et `TASKMINER_OPENAI_MODEL` uniquement dans Railway. Le mode
`mock` reste volontairement la valeur sûre pour le développement local et les
tests ; il ne doit pas être utilisé par le service de production. La clé OpenAI
ne doit jamais être dupliquée dans une variable `VITE_*` ni dans Vercel.

Le quota IA suit le plan actif du workspace (Free : 25, Pro : 500) et le mois
calendaire UTC. `TASKMINER_AI_MONTHLY_REQUEST_LIMIT` est uniquement un plafond
d'urgence optionnel : s'il est défini, la plus petite valeur entre le quota du
plan et ce plafond est utilisée. Une génération réussie consomme une unité ;
un échec du provider n'en consomme pas, mais les échecs répétés d'un même compte
sont plafonnés. Le rate limit est appliqué par
utilisateur et workspace
dans une fenêtre glissante, avec PostgreSQL comme source de vérité
multi-instance. Le coût est estimé côté backend à partir des tokens réellement
retournés par OpenAI et d'un registre lié à l'identifiant exact du modèle. Le
registre couvre actuellement `gpt-5.6-luna` en traitement Standard/global,
avec les tarifs officiels vérifiés le 28 août 2026. Un modèle absent du registre
reste utilisable : TaskMiner conserve ses tokens et affiche le coût comme non
configuré au lieu d'inventer un montant. Les traitements régionaux, Batch, Flex
ou Fast nécessitent leur propre grille vérifiée avant activation. Sources :
[tarifs API OpenAI](https://developers.openai.com/api/docs/pricing) et
[fiche GPT-5.6 Luna](https://developers.openai.com/api/docs/models/gpt-5.6-luna).

### E-mails transactionnels Resend

1. Ajouter puis vérifier `taskminer.app` dans Resend.
2. Créer une clé limitée à l'envoi d'e-mails et l'enregistrer dans Railway sous
   `RESEND_API_KEY`.
3. Définir `TASKMINER_EMAIL_PROVIDER=resend`, un expéditeur vérifié dans
   `TASKMINER_EMAIL_FROM` et `TASKMINER_FRONTEND_URL=https://www.taskminer.app`.
4. Redéployer le backend, puis envoyer une invitation de test. Le lien généré
   suit le format
   `https://www.taskminer.app/app/invitations?token=<TOKEN>`.

Le provider `noop` reste la valeur sûre en local et dans les tests : aucune
requête externe n'est effectuée et la livraison apparaît comme désactivée.
Une erreur Resend conserve l'invitation en attente, marque la livraison en
échec et permet à un propriétaire ou administrateur de la renvoyer. Un délai
de 60 secondes entre deux tentatives est imposé côté base de données.

### Stripe Billing

1. Créer dans Stripe un produit TaskMiner Pro avec un prix récurrent mensuel
   de 12 EUR par workspace, puis copier son Price ID dans
   `STRIPE_PRO_PRICE_ID` sur Railway.
2. Stocker la clé secrète Stripe dans `STRIPE_SECRET_KEY`. Elle ne doit jamais
   être ajoutée à Vercel ou à une variable `VITE_*`.
3. Créer un endpoint webhook Stripe pointant vers :
   `https://taskminer-production.up.railway.app/api/v1/billing/stripe/webhook`.
4. Abonner cet endpoint aux événements suivants :
   `checkout.session.completed`, `checkout.session.expired`,
   `customer.subscription.created`,
   `customer.subscription.updated`, `customer.subscription.deleted` et
   `invoice.payment_failed`.
5. Copier le secret de signature de cet endpoint dans
   `STRIPE_WEBHOOK_SECRET`, puis configurer les deux URL de retour production
   indiquées dans le tableau Railway.

Le backend démarre même si Stripe n'est pas configuré. Dans ce cas, l'API de
subscription expose `billing_enabled=false` et les endpoints Checkout/Portal/
webhook répondent avec une erreur TaskMiner stable. Stripe reste la source de
vérité : le retour navigateur ne modifie jamais le plan localement, seul un
webhook signé peut le faire. Les IDs d'événements traités sont persistés afin
que les retries Stripe soient idempotents.
Les tentatives Checkout ouvertes sont conservées pendant 31 minutes : deux
requêtes concurrentes partagent la même tentative et la même clé d'idempotence
Stripe, tandis qu'une session expirée libère une nouvelle tentative. Si deux
événements Stripe ont le même timestamp, le backend réconcilie une seule fois
l'état courant de la subscription auprès de Stripe avant de persister.

Pour le Checkout direct depuis la carte Pro (`2026-12-30-v4`), mettre à jour
l’API **et** le service `process_contract_requests` avant le frontend. L’API
v3 refuse la version v4 (422). La nouvelle accepte aussi les clients à case
à cocher et à dialogue. Une tentative ouverte conserve sa preuve et ses
paramètres Stripe initiaux. En cas de retour arrière du frontend, conserver
les lecteurs de preuves v4 pour les confirmations en attente.
Tester le paiement en Preview uniquement avec une API de test isolée,
Stripe en mode test et des URL de retour pointant vers cette Preview.

Sur les nouvelles sessions v4, Stripe affiche l’icône publique
`https://www.taskminer.app/icon-512.png` et le violet `#6D3BCD`. La description
reste celle du **produit** associé au tarif. Dans Stripe → Catalogue de
produits → TaskMiner Pro → Modifier le produit, renseigner dans chaque
environnement autorisé, sans changer le tarif ni son identifiant :

> Jusqu’à 50 projets, 15 membres et 500 requêtes IA par mois pour organiser et piloter vos projets.

Si un ancien doublon de subscription est détecté pour le même
`metadata.workspace_id`, ne jamais corriger directement les IDs en base ni
résilier automatiquement. Identifier la subscription canonique dans Stripe,
annuler explicitement le doublon après vérification des paiements, puis laisser
les webhooks signés resynchroniser TaskMiner. Les contraintes d'identité locales
font échouer toute association ambiguë au lieu d'écraser un autre workspace.

## 3. Déploiement Vercel

1. Importer le même dépôt GitHub dans Vercel.
2. Définir **Root Directory** sur `frontend`.
3. Vercel détecte automatiquement Vite. Vérifier les valeurs suivantes :
   - **Install Command** : `npm ci` ;
   - **Build Command** : `npm run build` ;
   - **Output Directory** : `dist`.
4. Ajouter la variable de build :

```text
VITE_API_URL=https://your-api.up.railway.app/api/v1
VITE_GOOGLE_CLIENT_ID=replace-with-the-public-google-web-client-id
VITE_LINKEDIN_PARTNER_ID=10035210
```

5. Déployer, puis reporter l'URL finale dans `CORS_ORIGINS` sur Railway et
   redéployer le backend si l'URL diffère de celle anticipée.

`frontend/vercel.json` renvoie toutes les routes applicatives vers
`index.html`, ce qui rend les accès directs à `/app/tasks`, `/app/settings` et
aux autres routes React Router fonctionnels. Il ajoute également les en-têtes
de sécurité statiques sans proxyfier l'API.

`VITE_API_URL` est injectée pendant le build Vercel. Toute modification de cette
variable nécessite un nouveau déploiement du frontend.

`VITE_GOOGLE_CLIENT_ID` est public et doit être strictement identique à
`GOOGLE_CLIENT_ID` sur Railway. Son absence masque le bouton Google. Après
configuration, vérifier les deux origines de production, le parcours mobile,
la liaison d’un compte existant et le refus d’un ID token destiné à un autre
client avant d’ouvrir le flux au public.

`VITE_LINKEDIN_PARTNER_ID` est un identifiant public. La balise LinkedIn reste
désactivée si cette variable est absente ou invalide ; elle n’est chargée sur
les domaines TaskMiner de production qu’après consentement publicitaire.

## 4. Migrations Alembic

Les migrations sont exécutées automatiquement par le pre-deploy Railway. Pour
une exécution manuelle depuis le service lié :

```bash
cd backend
railway run alembic upgrade head
railway run alembic current
```

Depuis une machine locale, définir au minimum `DATABASE_URL` et, de préférence,
`MIGRATION_DATABASE_URL` avec la connexion directe Neon :

```bash
cd backend
alembic upgrade head
alembic current
```

Ne jamais lancer `alembic downgrade` en production sans sauvegarde et procédure
de retour arrière validée.

### Rappels d’échéance planifiés

Créer dans Railway un service Cron utilisant la même image backend et les mêmes
variables de base de données et d’e-mail que l’API. Programmer une exécution
horaire avec la commande suivante depuis le répertoire backend :

```bash
python -m app.commands.send_due_reminders
```

Le scan est idempotent et peut être relancé : la base déduplique chaque rappel
par destinataire, entité, échéance et délai configuré. Aucun endpoint public ni
secret supplémentaire n’est nécessaire.

### Contrats, rétractations et résiliations

Une demande est toujours enregistrée, même si Stripe ou l'e-mail est indisponible.
Pour relancer ce qui n'est pas passé, planifier toutes les heures :

```bash
python -m app.commands.process_contract_requests
```

`TASKMINER_BILLING_CONTACT_EMAIL` (par défaut `hello@taskminer.app`) reçoit chaque
demande avec le montant à rembourser. Le remboursement se fait à la main dans Stripe,
sous 14 jours. Vérifier la réception depuis une adresse externe. Un MX sur
`send.taskminer.app` sert aux retours du fournisseur d’envoi, pas à la
réception de `hello@taskminer.app`. Configurer une boîte ou une redirection
sur le domaine racine et vérifier la destination des réponses à l’expéditeur.

Vérifier sur l’API et le cron les mêmes variables Resend et la même adresse
opérateur. Une réponse positive de l’API Resend ne garantit pas la livraison.
En cas de rebond, vérifier les événements et les suppressions dans Resend,
puis rapprocher les demandes enregistrées des remboursements Stripe déjà
effectués. Le cron ne renvoie pas automatiquement une notification acceptée
par le fournisseur puis rejetée par le destinataire.

### Mesure du parcours

Les étapes Visiteur → Inscription → Génération → Projet → Usage → Pro sont
enregistrées dans la base TaskMiner, sans outil tiers. Depuis le service backend :

```bash
python -m app.commands.product_funnel --days 30
```

La colonne « Événements » compte les actions, « Comptes » les utilisateurs
distincts. Les visites sont anonymes : elles n'ont pas de compte. Pour supprimer les
mesures de plus de 13 mois, ajouter `--purge-older-than-days 390` (à planifier une
fois par mois dans un service Cron).

### Mise en production de la refonte (migrations `a9b4d7e2c5f3` et `b7e1c4a9d2f6`)

1. Créer une branche ou une sauvegarde Neon avant de commencer.
2. Déployer le backend. `alembic upgrade head` s'exécute en pre-deploy.
3. Vérifier `/health`, puis déployer le frontend. L'inverse casserait l'accueil, qui
   dépend de nouvelles routes. L'ancien frontend fonctionne avec le nouveau backend.
4. Créer le service Cron des contrats décrit plus haut.

Retour arrière, sans perte de données :

```bash
git checkout -b rollback/ux-rework 44f538f
git checkout feat/ux-rework -- \
  backend/alembic/versions/a9b4d7e2c5f3_add_project_structure_and_product_events.py \
  backend/alembic/versions/b7e1c4a9d2f6_add_subscription_contracts.py
git commit -m "chore: roll back the UX rework, keep the migration files"
```

Déployer cette branche, frontend puis backend. Les deux fichiers de migration doivent
rester présents : sans eux, `alembic upgrade head` ne reconnaît pas la révision de la base et
le pre-deploy échoue. Pour la même raison, le bouton de retour arrière de Railway ne
convient pas ici. L'ancien code a été vérifié sur le nouveau schéma.

Ne lancer `alembic downgrade f8c2d4a6b9e1` (depuis le nouveau code) qu'en dernier
recours, après sauvegarde : cette commande supprime les jalons, dépendances,
sous-tâches, estimations, mesures, ainsi que les preuves de contrat, de rétractation et
de résiliation enregistrés depuis. Exporter d'abord `subscription_contracts` et
`contract_requests`.

## 5. URLs de production

Remplacer les valeurs après la création des services :

| Ressource | URL |
| --- | --- |
| Frontend | `https://your-taskminer-project.vercel.app` |
| API | `https://your-api.up.railway.app/api/v1` |
| Santé | `https://your-api.up.railway.app/health` |
| Swagger | `https://your-api.up.railway.app/docs` |

## 6. Vérification après déploiement

1. Ouvrir `/health` et vérifier une réponse HTTP 200.
2. Ouvrir `/docs` et contrôler la présence des routes TaskMiner.
3. Ouvrir directement une route frontend profonde, par exemple
   `/app/settings`, et vérifier qu'elle est servie par Vercel.
4. Créer un compte, se connecter et recharger la page.
5. Contrôler l'Activity Feed et l'Audit Log afin de valider les flux SSE CORS.
6. Envoyer une pièce jointe, redéployer Railway puis vérifier sa persistance sur
   le volume configuré.
7. Vérifier que le quota cumulé de 1 Gio par workspace et le rate limit d'upload
   correspondent à la capacité du volume. La suppression directe d'une pièce
   jointe conserve son soft delete en base et supprime son fichier du volume.

Une erreur CORS signifie généralement que l'origine configurée contient un `/`
final ou que l'URL Vercel réelle n'a pas été ajoutée à `CORS_ORIGINS`.
