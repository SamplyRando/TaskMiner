import { ArchiveRestore, MailOpen, Plus } from "lucide-react";
import type { ReactNode } from "react";

import { ErrorState } from "@/components/error-state";
import { FormError } from "@/components/form-error";
import { BrandMark } from "@/components/brand-logo";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { useAcceptInvitation } from "@/features/invitations/hooks";
import { invitationRoleLabels } from "@/features/invitations/presentation";
import {
  useDefaultWorkspace,
  useForceDefaultWorkspace,
  useRestoreWorkspace,
} from "@/features/workspaces/hooks";
import { useActiveWorkspace } from "@/hooks/use-active-workspace";
import { formatDate } from "@/lib/format";
import type { DefaultWorkspaceResult } from "@/types/workspace";

function PageSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Chargement de votre espace"
      className="space-y-6"
      role="status"
    >
      <div className="space-y-2">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

/**
 * Pages below this gate can rely on an active workspace: they never run with
 * a disabled query, so a missing or stale workspace cannot leave them loading.
 */
export function WorkspaceGate({ children }: { children: ReactNode }) {
  const workspace = useActiveWorkspace();

  if (workspace.isPending) return <PageSkeleton />;
  if (workspace.isError) {
    return (
      <ErrorState
        error={workspace.error}
        onRetry={() => void workspace.refetch()}
      />
    );
  }
  return workspace.activeWorkspaceId === null ? (
    <WorkspaceBootstrap />
  ) : (
    children
  );
}

function WorkspaceBootstrap() {
  const bootstrap = useDefaultWorkspace(true);

  if (bootstrap.isFetching || bootstrap.isPending) {
    return (
      <div
        className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center"
        role="status"
      >
        <BrandMark className="text-brand-solid size-10" />
        <p className="text-muted-foreground flex items-center gap-2 text-sm">
          <Spinner className="size-4" /> Préparation de votre espace…
        </p>
      </div>
    );
  }
  // The list was refreshed before the query settled: being here with a
  // workspace means it could not be read back, so offer a retry.
  if (bootstrap.isError || bootstrap.data.workspace) {
    return (
      <ErrorState
        error={bootstrap.error}
        onRetry={() => void bootstrap.refetch()}
      />
    );
  }
  return <WorkspaceChoice result={bootstrap.data} />;
}

function WorkspaceChoice({ result }: { result: DefaultWorkspaceResult }) {
  const accept = useAcceptInvitation();
  const restore = useRestoreWorkspace();
  const create = useForceDefaultWorkspace();
  const isInvited = result.status === "invitation_pending";
  const isBusy = accept.isPending || restore.isPending || create.isPending;

  return (
    <section
      aria-labelledby="workspace-choice-title"
      className="mx-auto max-w-xl py-8 sm:py-14"
    >
      <BrandMark className="text-brand-solid size-10" />
      <h1 className="text-page-title mt-5" id="workspace-choice-title">
        {isInvited
          ? "Une équipe vous attend"
          : "Vous n’avez plus d’espace de travail"}
      </h1>
      <p className="text-muted-foreground mt-2">
        {isInvited
          ? "Rejoignez-la maintenant, ou commencez avec un espace personnel. L’invitation restera valable."
          : "Restaurez un espace supprimé avec ses projets, ou repartez d’un espace vide."}
      </p>

      <ul className="bg-card rounded-card mt-6 divide-y border shadow-xs">
        {isInvited
          ? result.invitations.map((invitation) => (
              <li
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                key={invitation.token}
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {invitation.workspace_name}
                  </p>
                  <p className="text-muted-foreground text-sm">
                    {invitation.invited_by_name
                      ? `Invitation de ${invitation.invited_by_name} · `
                      : ""}
                    Rôle : {invitationRoleLabels[invitation.role]}
                  </p>
                </div>
                <Button
                  disabled={isBusy}
                  isLoading={
                    accept.isPending && accept.variables === invitation.token
                  }
                  onClick={() => {
                    accept.mutate(invitation.token);
                  }}
                  type="button"
                >
                  <MailOpen aria-hidden="true" className="size-4" />
                  Rejoindre
                </Button>
              </li>
            ))
          : result.recoverable.map((workspace) => (
              <li
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                key={workspace.id}
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{workspace.name}</p>
                  <p className="text-muted-foreground text-sm">
                    Récupérable jusqu’au{" "}
                    {formatDate(workspace.recoverable_until)}
                  </p>
                </div>
                <Button
                  disabled={isBusy}
                  isLoading={
                    restore.isPending && restore.variables === workspace.id
                  }
                  onClick={() => {
                    restore.mutate(workspace.id);
                  }}
                  type="button"
                  variant="outline"
                >
                  <ArchiveRestore aria-hidden="true" className="size-4" />
                  Restaurer
                </Button>
              </li>
            ))}
      </ul>

      <div className="mt-4 space-y-4">
        <FormError error={accept.error ?? restore.error ?? create.error} />
        <Button
          disabled={isBusy}
          isLoading={create.isPending}
          onClick={() => {
            create.mutate();
          }}
          type="button"
          variant={isInvited ? "outline" : "default"}
        >
          <Plus aria-hidden="true" className="size-4" />
          {isInvited
            ? "Commencer avec mon propre espace"
            : "Créer un nouvel espace"}
        </Button>
      </div>
    </section>
  );
}
