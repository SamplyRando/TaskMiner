/**
 * The API answers in English; the product speaks French. Messages are
 * translated where they enter the application, so no screen can leak the
 * technical wording. `ApiError.details` keeps the raw payload for code that
 * branches on it.
 */
const messagesByCode: Record<string, string> = {
  ai_quota_reached:
    "Le quota mensuel de l’assistant IA est atteint pour cet espace de travail.",
  ai_unavailable:
    "L’assistant IA est momentanément indisponible. Réessayez dans un instant.",
  member_limit_reached:
    "Cet espace de travail a atteint le nombre de membres prévu par son offre.",
  project_limit_reached:
    "Cet espace de travail a atteint le nombre de projets prévu par son offre.",
  task_dates_inverted:
    "La date de début doit être antérieure ou égale à l’échéance.",
  task_dependency_cycle:
    "Ces dépendances forment une boucle : deux tâches s’attendraient l’une l’autre.",
  task_dependency_invalid:
    "Une tâche prérequise n’existe plus dans ce projet. Actualisez la page.",
  task_milestone_invalid:
    "Ce jalon n’existe plus dans ce projet. Actualisez la page.",
  workspace_limit_reached:
    "Vous avez atteint le nombre d’espaces de travail prévu par votre offre.",
};

const messagesByText: Record<string, string> = {
  "A project can have at most 10 statuses.":
    "Un projet peut avoir au maximum 10 statuts.",
  "A workspace can only have one owner.":
    "Un espace de travail ne peut avoir qu’un seul propriétaire.",
  "A workspace must keep at least one owner.":
    "Un espace de travail doit conserver un propriétaire.",
  "Accepted invitations cannot be resent.":
    "Cette invitation a déjà été acceptée.",
  "Accepted invitations cannot be revoked.":
    "Une invitation acceptée ne peut plus être révoquée.",
  "An account with this email already exists.":
    "Un compte existe déjà avec cette adresse e-mail.",
  "Assignee not found.":
    "Cette personne n’est plus membre de l’espace de travail.",
  "Attachment not found.": "Cette pièce jointe n’existe plus.",
  "Billing is not configured.":
    "La facturation n’est pas disponible pour le moment.",
  "Billing is temporarily unavailable. Please try again.":
    "La facturation est momentanément indisponible. Réessayez plus tard.",
  "Comment not found.": "Ce commentaire n’existe plus.",
  "Could not validate credentials.":
    "Votre session a expiré. Reconnectez-vous pour continuer.",
  "Current password is incorrect.": "Le mot de passe actuel est incorrect.",
  "Delete or transfer your owned workspaces before deleting your account.":
    "Supprimez d’abord les espaces de travail dont vous êtes propriétaire.",
  "File exceeds the maximum size of 10 MB.":
    "Le fichier dépasse la taille maximale de 10 Mo.",
  "File extension is not allowed.": "Ce type de fichier n’est pas accepté.",
  "Idempotency key already used with another payload.":
    "Ce plan a déjà été enregistré. Retrouvez-le dans vos projets.",
  "Insufficient permissions.":
    "Votre rôle ne permet pas cette action. Demandez l’accès au propriétaire de l’espace de travail.",
  "Invalid email or password.": "Adresse e-mail ou mot de passe incorrect.",
  "Invalid or unsupported TaskMiner project template.":
    "Ce fichier n’est pas un modèle de projet TaskMiner valide.",
  "Invitation created, but email delivery failed. You can resend it.":
    "L’invitation est créée, mais l’e-mail n’est pas parti. Vous pouvez le renvoyer.",
  "Invitation email delivery failed. Please try again later.":
    "L’e-mail d’invitation n’a pas pu être envoyé. Réessayez plus tard.",
  "Invitation has already been accepted.":
    "Cette invitation a déjà été acceptée.",
  "Invitation has been revoked.": "Cette invitation a été annulée.",
  "Invitation has expired.": "Cette invitation a expiré.",
  "Invitation not found.": "Cette invitation est introuvable.",
  "Milestone not found.": "Ce jalon n’existe plus.",
  "Notification not found.": "Cette notification n’existe plus.",
  "Only active workspace members can be mentioned.":
    "Vous ne pouvez mentionner que des membres de l’espace de travail.",
  "Please verify your email address before signing in.":
    "Vérifiez votre adresse e-mail avant de vous connecter.",
  "Please wait before resending this invitation.":
    "Patientez un instant avant de renvoyer cette invitation.",
  "Project not found.":
    "Ce projet n’existe plus ou ne vous est pas accessible.",
  "Status does not belong to this project.":
    "Ce statut n’existe pas dans ce projet.",
  "Task dependencies must not contain a cycle.":
    "Ces dépendances forment une boucle.",
  "Task not found.": "Cette tâche n’existe plus ou ne vous est pas accessible.",
  "TaskMiner AI is not configured.":
    "L’assistant IA n’est pas disponible pour le moment.",
  "TaskMiner AI is temporarily unavailable. Please try again.":
    "L’assistant IA est momentanément indisponible. Réessayez dans un instant.",
  "TaskMiner AI took too long to respond. Please try again.":
    "L’assistant IA a mis trop de temps à répondre. Réessayez.",
  "Template file is too large.": "Ce fichier de modèle est trop volumineux.",
  "The 30-day workspace recovery window has expired.":
    "Le délai de 30 jours pour restaurer cet espace est dépassé.",
  "The completed status and a minimum of two statuses are required.":
    "Un projet doit garder au moins deux statuts, dont celui de fin.",
  "The new password must be different from the current password.":
    "Le nouveau mot de passe doit être différent de l’actuel.",
  "The project must keep exactly one completed status.":
    "Un projet doit garder un seul statut de fin.",
  "The workspace owner cannot leave their workspace.":
    "Le propriétaire ne peut pas quitter son espace de travail.",
  "This invitation belongs to another email address.":
    "Cette invitation est destinée à une autre adresse e-mail.",
  "This status is in use; choose a replacement status.":
    "Ce statut est utilisé : choisissez un statut de remplacement.",
  "Too many attachment uploads. Please try again later.":
    "Trop de fichiers envoyés. Réessayez plus tard.",
  "Too many authentication attempts. Please try again later.":
    "Trop de tentatives. Patientez quelques minutes avant de réessayer.",
  "Too many milestones.": "Un projet peut contenir au maximum 50 jalons.",
  "User is already a workspace member.":
    "Cette personne fait déjà partie de l’espace de travail.",
  "Verify your email address before using TaskMiner AI.":
    "Vérifiez votre adresse e-mail avant d’utiliser l’assistant IA.",
  "Workspace attachment storage quota exceeded.":
    "L’espace de stockage des pièces jointes est plein.",
  "Workspace member not found.":
    "Cette personne n’est plus membre de l’espace de travail.",
  "Workspace not found.":
    "Cet espace de travail n’existe plus ou ne vous est pas accessible.",
  "You cannot change your own role.":
    "Vous ne pouvez pas modifier votre propre rôle.",
};

const messagesByStatus: Record<number, string> = {
  401: "Votre session a expiré. Reconnectez-vous.",
  403: "Votre rôle ne permet pas cette action.",
  404: "Cet élément n’existe plus ou ne vous est pas accessible.",
  413: "Le fichier envoyé est trop volumineux.",
  422: "Certaines informations sont invalides. Vérifiez votre saisie.",
  429: "Trop de demandes en peu de temps. Patientez un instant avant de réessayer.",
  500: "Une erreur est survenue de notre côté. Réessayez dans un instant.",
  502: "Le service est momentanément indisponible. Réessayez dans un instant.",
  503: "Le service est momentanément indisponible. Réessayez dans un instant.",
  504: "Le service met trop de temps à répondre. Réessayez dans un instant.",
};

export const GENERIC_ERROR_MESSAGE =
  "Une erreur inattendue est survenue. Réessayez dans un instant.";

export const messageForStatus = (status: number | undefined): string =>
  (status === undefined ? undefined : messagesByStatus[status]) ??
  GENERIC_ERROR_MESSAGE;

/** Messages written in French by the API pass through unchanged. */
const isFrench = (text: string): boolean =>
  /[àâçéèêëîïôûùüÿœ’«»]/i.test(text) ||
  /\b(le|la|les|une?|des|votre|vous|cette?|est|pas)\b/i.test(text);

export const translateApiMessage = (
  text: string | null,
  code: string | null,
  status: number | undefined,
): string => {
  const known =
    (code ? messagesByCode[code] : undefined) ??
    (text ? messagesByText[text] : undefined);
  if (known) return known;
  return text && isFrench(text) ? text : messageForStatus(status);
};
