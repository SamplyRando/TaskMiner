"""French plan catalogue used by the deterministic local provider."""

from dataclasses import dataclass

from app.models.task import TaskPriority


URGENT = TaskPriority.URGENT
HIGH = TaskPriority.HIGH
MEDIUM = TaskPriority.MEDIUM
LOW = TaskPriority.LOW


@dataclass(frozen=True)
class MockTask:
    title: str
    deliverable: str
    hours: int
    priority: TaskPriority
    depends_on: tuple[int, ...] = ()
    subtasks: tuple[str, ...] = ()


@dataclass(frozen=True)
class MockPhase:
    phase: str
    milestone: str
    tasks: tuple[MockTask, ...]


@dataclass(frozen=True)
class MockPlan:
    title: str
    keywords: tuple[str, ...]
    summary: str
    objectives: tuple[str, ...]
    phases: tuple[MockPhase, ...]


WEBSITE = MockPlan(
    title="Création du site internet",
    keywords=("site", "e-commerce", "boutique en ligne", "web", "catalogue"),
    summary=(
        "Conception, développement et mise en ligne du site, du cadrage avec le "
        "client jusqu’à la recette."
    ),
    objectives=(
        "Mettre en ligne un site conforme au besoin validé",
        "Permettre à l’équipe de gérer ses contenus en autonomie",
    ),
    phases=(
        MockPhase(
            "Cadrage",
            "Périmètre validé",
            (
                MockTask(
                    "Valider le périmètre et les pages du site",
                    "Liste des pages, des fonctions attendues et des critères de "
                    "réception, approuvée par le client.",
                    7,
                    HIGH,
                ),
                MockTask(
                    "Rassembler les textes, visuels et accès",
                    "Dossier partagé complet : logo, photos, textes et accès au nom "
                    "de domaine.",
                    5,
                    MEDIUM,
                    (1,),
                    (
                        "Récupérer le logo et la charte",
                        "Réunir les textes",
                        "Obtenir l’accès au nom de domaine",
                    ),
                ),
            ),
        ),
        MockPhase(
            "Conception",
            "Maquettes approuvées",
            (
                MockTask(
                    "Dessiner l’arborescence et les gabarits",
                    "Plan du site et schémas des écrans principaux, sur mobile et "
                    "ordinateur.",
                    7,
                    MEDIUM,
                    (1,),
                ),
                MockTask(
                    "Concevoir les maquettes des pages clés",
                    "Maquettes de l’accueil, d’une page type et du parcours "
                    "principal, approuvées par écrit.",
                    14,
                    HIGH,
                    (3,),
                    ("Page d’accueil", "Page type", "Parcours principal"),
                ),
            ),
        ),
        MockPhase(
            "Développement",
            "Site fonctionnel en préproduction",
            (
                MockTask(
                    "Intégrer les pages et la navigation",
                    "Pages adaptées au mobile, consultables sur un environnement de "
                    "test.",
                    21,
                    HIGH,
                    (4,),
                ),
                MockTask(
                    "Développer les fonctions du parcours principal",
                    "Parcours complet utilisable de bout en bout en environnement de "
                    "test.",
                    21,
                    URGENT,
                    (4,),
                    (
                        "Modéliser les données",
                        "Développer les écrans",
                        "Gérer les cas d’erreur",
                    ),
                ),
                MockTask(
                    "Saisir les contenus définitifs",
                    "Textes et images relus, en place sur chaque page.",
                    7,
                    MEDIUM,
                    (2, 5),
                ),
            ),
        ),
        MockPhase(
            "Recette et mise en ligne",
            "Site en ligne",
            (
                MockTask(
                    "Tester le site sur mobile et ordinateur",
                    "Liste des anomalies corrigées et parcours principal validé par "
                    "le client.",
                    7,
                    HIGH,
                    (6, 7),
                ),
                MockTask(
                    "Mettre le site en ligne",
                    "Site accessible sur son nom de domaine, avec une sauvegarde "
                    "vérifiée.",
                    4,
                    URGENT,
                    (8,),
                ),
                MockTask(
                    "Former le client à la gestion du site",
                    "Le client publie seul une modification, à l’aide d’un guide "
                    "court.",
                    3,
                    LOW,
                    (9,),
                ),
            ),
        ),
    ),
)

APPLICATION = MockPlan(
    title="Développement de l’application",
    keywords=("application", "appli", "mobile", "logiciel", "saas"),
    summary=(
        "Première version utilisable de l’application, du besoin utilisateur à la "
        "publication, avec un cycle de tests avant l’ouverture."
    ),
    objectives=(
        "Livrer une première version centrée sur l’usage principal",
        "Vérifier l’utilité auprès de premiers utilisateurs",
    ),
    phases=(
        MockPhase(
            "Cadrage",
            "Première version définie",
            (
                MockTask(
                    "Décrire le problème et les utilisateurs visés",
                    "Une page qui décrit l’usage principal et ce qui est exclu de la "
                    "première version.",
                    7,
                    HIGH,
                ),
                MockTask(
                    "Prioriser les fonctions de la première version",
                    "Liste ordonnée des fonctions, avec un critère de réussite pour "
                    "chacune.",
                    5,
                    HIGH,
                    (1,),
                ),
            ),
        ),
        MockPhase(
            "Conception",
            "Prototype validé",
            (
                MockTask(
                    "Concevoir le prototype des écrans clés",
                    "Prototype cliquable du parcours principal.",
                    14,
                    HIGH,
                    (2,),
                ),
                MockTask(
                    "Faire tester le prototype à cinq personnes",
                    "Synthèse des difficultés observées et des ajustements retenus.",
                    6,
                    MEDIUM,
                    (3,),
                ),
                MockTask(
                    "Choisir l’architecture technique",
                    "Note courte : hébergement, données, authentification et "
                    "sauvegardes.",
                    7,
                    MEDIUM,
                    (2,),
                ),
            ),
        ),
        MockPhase(
            "Développement",
            "Version de test disponible",
            (
                MockTask(
                    "Développer le parcours principal",
                    "Parcours complet utilisable sur l’environnement de test.",
                    35,
                    URGENT,
                    (4, 5),
                    (
                        "Écrans",
                        "Enregistrement des données",
                        "Messages d’erreur",
                    ),
                ),
                MockTask(
                    "Mettre en place les comptes et la sécurité",
                    "Inscription, connexion et droits d’accès vérifiés.",
                    14,
                    HIGH,
                    (5,),
                ),
            ),
        ),
        MockPhase(
            "Lancement",
            "Application publiée",
            (
                MockTask(
                    "Organiser un test avec les premiers utilisateurs",
                    "Retours classés par gravité et anomalies bloquantes corrigées.",
                    10,
                    HIGH,
                    (6, 7),
                ),
                MockTask(
                    "Publier l’application",
                    "Application accessible au public, avec suivi des erreurs actif.",
                    5,
                    URGENT,
                    (8,),
                ),
            ),
        ),
    ),
)

EVENT = MockPlan(
    title="Organisation de l’événement",
    keywords=("evenement", "conference", "seminaire", "salon", "soiree", "mariage"),
    summary=(
        "Organisation complète de l’événement, du format à l’après, avec une "
        "répétition avant le jour J."
    ),
    objectives=(
        "Accueillir les participants dans de bonnes conditions",
        "Tenir le budget et le programme annoncés",
    ),
    phases=(
        MockPhase(
            "Préparation",
            "Format et budget validés",
            (
                MockTask(
                    "Définir le format, la jauge et le budget",
                    "Fiche de cadrage : objectif, public, nombre de participants et "
                    "enveloppe à confirmer.",
                    6,
                    HIGH,
                ),
                MockTask(
                    "Réserver le lieu",
                    "Lieu réservé, capacité et contraintes techniques vérifiées.",
                    8,
                    URGENT,
                    (1,),
                    ("Comparer trois lieux", "Visiter", "Confirmer la réservation"),
                ),
            ),
        ),
        MockPhase(
            "Programme",
            "Programme publié",
            (
                MockTask(
                    "Construire le programme et confirmer les intervenants",
                    "Déroulé horaire avec un intervenant confirmé par séquence.",
                    12,
                    HIGH,
                    (1,),
                ),
                MockTask(
                    "Ouvrir les inscriptions",
                    "Formulaire testé et confirmation envoyée aux inscrits.",
                    5,
                    MEDIUM,
                    (2, 3),
                ),
                MockTask(
                    "Annoncer l’événement",
                    "Calendrier d’annonces recommandé, à adapter à vos canaux "
                    "habituels.",
                    8,
                    MEDIUM,
                    (4,),
                ),
            ),
        ),
        MockPhase(
            "Jour J",
            "Événement tenu",
            (
                MockTask(
                    "Préparer la logistique sur place",
                    "Liste du matériel, de la restauration et des rôles de chacun.",
                    10,
                    HIGH,
                    (2, 3),
                    ("Matériel", "Restauration", "Signalétique", "Accueil"),
                ),
                MockTask(
                    "Répéter le déroulé",
                    "Répétition complète, points faibles corrigés.",
                    4,
                    HIGH,
                    (6,),
                ),
                MockTask(
                    "Accueillir les participants et piloter la journée",
                    "Programme tenu, incidents notés.",
                    8,
                    URGENT,
                    (5, 7),
                ),
            ),
        ),
        MockPhase(
            "Après l’événement",
            "Bilan partagé",
            (
                MockTask(
                    "Remercier les participants et dresser le bilan",
                    "Bilan d’une page : participation, budget et améliorations.",
                    5,
                    LOW,
                    (8,),
                ),
            ),
        ),
    ),
)

CAMPAIGN = MockPlan(
    title="Campagne marketing",
    keywords=("campagne", "marketing", "communication", "publicite"),
    summary=(
        "Préparation, diffusion et mesure de la campagne, avec un message unique et "
        "des indicateurs définis avant le lancement."
    ),
    objectives=(
        "Atteindre le public visé avec un message clair",
        "Mesurer ce qui fonctionne pour la suite",
    ),
    phases=(
        MockPhase(
            "Stratégie",
            "Stratégie validée",
            (
                MockTask(
                    "Fixer l’objectif et le public visé",
                    "Objectif mesurable et description du public prioritaire.",
                    5,
                    HIGH,
                ),
                MockTask(
                    "Formuler le message principal",
                    "Une promesse, trois arguments et l’action attendue.",
                    5,
                    HIGH,
                    (1,),
                ),
                MockTask(
                    "Choisir les canaux et répartir le budget",
                    "Tableau des canaux recommandés, avec le budget à confirmer.",
                    5,
                    MEDIUM,
                    (1,),
                ),
            ),
        ),
        MockPhase(
            "Production",
            "Contenus prêts",
            (
                MockTask(
                    "Produire les visuels et les textes",
                    "Contenus déclinés pour chaque canal et relus.",
                    21,
                    HIGH,
                    (2, 3),
                    ("Textes", "Visuels", "Relecture"),
                ),
                MockTask(
                    "Préparer la page de destination",
                    "Page cohérente avec le message, testée sur mobile.",
                    10,
                    HIGH,
                    (2,),
                ),
                MockTask(
                    "Installer la mesure des résultats",
                    "Indicateurs suivis dans le respect du consentement.",
                    4,
                    MEDIUM,
                    (5,),
                ),
            ),
        ),
        MockPhase(
            "Diffusion",
            "Campagne lancée",
            (
                MockTask(
                    "Lancer la campagne",
                    "Contenus publiés selon le calendrier validé.",
                    4,
                    URGENT,
                    (4, 6),
                ),
                MockTask(
                    "Ajuster la diffusion selon les premiers résultats",
                    "Décisions d’ajustement notées chaque semaine.",
                    8,
                    MEDIUM,
                    (7,),
                ),
                MockTask(
                    "Rédiger le bilan de campagne",
                    "Résultats comparés à l’objectif et recommandations.",
                    5,
                    LOW,
                    (8,),
                ),
            ),
        ),
    ),
)

PRODUCT = MockPlan(
    title="Lancement du nouveau produit",
    keywords=("produit", "lancement", "lancer", "commercialis"),
    summary=(
        "Du positionnement à la mise en vente, avec une validation auprès de "
        "premiers clients avant l’annonce."
    ),
    objectives=(
        "Mettre le produit en vente avec une offre claire",
        "Obtenir les premiers retours clients",
    ),
    phases=(
        MockPhase(
            "Positionnement",
            "Offre définie",
            (
                MockTask(
                    "Préciser le client visé et le besoin couvert",
                    "Profil du client prioritaire et problème résolu.",
                    6,
                    HIGH,
                ),
                MockTask(
                    "Comparer les solutions concurrentes",
                    "Tableau comparatif et différence retenue.",
                    7,
                    MEDIUM,
                    (1,),
                ),
                MockTask(
                    "Définir l’offre et le prix",
                    "Offre rédigée ; prix à confirmer par l’équipe.",
                    5,
                    HIGH,
                    (2,),
                ),
            ),
        ),
        MockPhase(
            "Validation",
            "Produit validé par de premiers clients",
            (
                MockTask(
                    "Faire essayer le produit à de premiers clients",
                    "Retours de cinq à dix personnes, classés par importance.",
                    14,
                    HIGH,
                    (1,),
                ),
                MockTask(
                    "Corriger les points bloquants",
                    "Chaque point bloquant est corrigé et vérifié.",
                    14,
                    URGENT,
                    (4,),
                ),
            ),
        ),
        MockPhase(
            "Lancement",
            "Produit en vente",
            (
                MockTask(
                    "Préparer la page de présentation et les supports",
                    "Page, visuels et argumentaire relus.",
                    12,
                    MEDIUM,
                    (3,),
                    ("Argumentaire", "Visuels", "Questions fréquentes"),
                ),
                MockTask(
                    "Organiser la vente et l’assistance",
                    "Parcours d’achat testé et réponses aux questions courantes "
                    "prêtes.",
                    8,
                    MEDIUM,
                    (3,),
                ),
                MockTask(
                    "Annoncer le lancement",
                    "Annonce publiée et premières demandes traitées.",
                    5,
                    URGENT,
                    (5, 6, 7),
                ),
                MockTask(
                    "Faire le point après deux semaines",
                    "Ventes, retours et trois améliorations prioritaires.",
                    4,
                    LOW,
                    (8,),
                ),
            ),
        ),
    ),
)

GENERAL = MockPlan(
    title="Nouveau projet",
    keywords=(),
    summary=(
        "Premier plan de travail construit à partir de votre description, du cadrage "
        "à la livraison."
    ),
    objectives=("Livrer un résultat conforme au besoin validé",),
    phases=(
        MockPhase(
            "Cadrage",
            "Besoin validé",
            (
                MockTask(
                    "Clarifier l’objectif et les contraintes",
                    "Une page : résultat attendu, contraintes et personnes concernées.",
                    5,
                    HIGH,
                ),
                MockTask(
                    "Lister les livrables attendus",
                    "Liste des livrables, avec un critère de réussite pour chacun.",
                    5,
                    HIGH,
                    (1,),
                ),
            ),
        ),
        MockPhase(
            "Réalisation",
            "Livrables prêts à être vérifiés",
            (
                MockTask(
                    "Réaliser le livrable principal",
                    "Première version complète du livrable principal.",
                    21,
                    HIGH,
                    (2,),
                ),
                MockTask(
                    "Préparer les éléments complémentaires",
                    "Éléments secondaires prêts et rattachés au livrable principal.",
                    10,
                    MEDIUM,
                    (2,),
                ),
            ),
        ),
        MockPhase(
            "Livraison",
            "Projet livré",
            (
                MockTask(
                    "Vérifier le résultat avec les personnes concernées",
                    "Remarques traitées et validation obtenue.",
                    6,
                    MEDIUM,
                    (3, 4),
                ),
                MockTask(
                    "Livrer le projet et noter les suites",
                    "Livraison confirmée et prochaines actions listées.",
                    3,
                    MEDIUM,
                    (5,),
                ),
            ),
        ),
    ),
)

# Most specific first: "campagne pour un nouveau produit" is a campaign.
FRENCH_PLANS = (CAMPAIGN, EVENT, WEBSITE, APPLICATION, PRODUCT)
