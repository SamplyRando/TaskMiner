import { UserPlus } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { ApiError } from "@/api/client";
import { EmptyState } from "@/components/empty-state";
import { EntityPageHeader } from "@/components/entity-page-header";
import { ErrorState } from "@/components/error-state";
import { FormError } from "@/components/form-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { invitationRoleLabels } from "@/features/invitations/presentation";
import { useWorkspaceSubscription } from "@/features/subscriptions/hooks";
import {
  useAssignableWorkspaceMembers,
  useUpdateWorkspaceMemberRole,
} from "@/features/workspaces/hooks";
import { useWorkspacePermissions } from "@/features/workspaces/permissions-hooks";
import { getMemberPrimaryLabel } from "@/features/workspaces/workspace-member-utils";
import { useActiveWorkspace } from "@/hooks/use-active-workspace";
import { useAuthStore } from "@/store/auth-store";
import type { WorkspaceRole } from "@/types/permissions";

const roleDescriptions: Record<WorkspaceRole, string> = {
  admin: "Gère les projets, les tâches et les invitations",
  member: "Crée et met à jour les tâches",
  owner: "Gère tout, y compris l’abonnement",
  viewer: "Consulte sans modifier",
};

const editableRoles = ["admin", "member", "viewer"] as const;

export function MembersPage() {
  const navigate = useNavigate();
  const currentUserId = useAuthStore((state) => state.currentUser?.id ?? "");
  const { activeWorkspaceId } = useActiveWorkspace();
  const permissions = useWorkspacePermissions(activeWorkspaceId);
  const members = useAssignableWorkspaceMembers(activeWorkspaceId);
  const subscription = useWorkspaceSubscription(activeWorkspaceId);
  const updateRole = useUpdateWorkspaceMemberRole();
  const isOwner = permissions.data?.role === "owner";
  const canInvite = permissions.data?.permissions.manage_invitations ?? false;
  const isForbidden =
    members.error instanceof ApiError && members.error.status === 403;
  const usage = subscription.data;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <EntityPageHeader
        actions={
          canInvite ? (
            <Button
              onClick={() => {
                void navigate("/app/invitations");
              }}
              type="button"
            >
              <UserPlus aria-hidden="true" className="size-4" />
              Inviter
            </Button>
          ) : null
        }
        description={
          usage
            ? `${String(usage.usage.members)} membre${usage.usage.members > 1 ? "s" : ""} sur ${String(usage.limits.members)} possibles dans cet espace de travail.`
            : "Les personnes qui travaillent avec vous dans cet espace."
        }
        title="Membres"
      />

      <FormError error={updateRole.error} />

      {isForbidden ? (
        <div className="bg-card rounded-card border">
          <EmptyState
            description="Votre rôle Lecteur permet de consulter les projets, pas la liste des membres."
            title="Accès réservé à l’équipe"
          />
        </div>
      ) : members.isError ? (
        <ErrorState
          error={members.error}
          onRetry={() => void members.refetch()}
        />
      ) : (
        <ul
          aria-busy={members.isLoading}
          aria-label="Membres de l’espace de travail"
          className="bg-card rounded-card divide-y border shadow-xs"
        >
          {members.isLoading
            ? Array.from({ length: 3 }, (_, index) => (
                <li className="p-4" key={index}>
                  <Skeleton className="h-10 w-full" />
                </li>
              ))
            : (members.data?.items ?? []).map((member) => {
                const label = getMemberPrimaryLabel(member);
                const memberId = member.member_id;
                const canEdit =
                  isOwner &&
                  memberId !== undefined &&
                  member.role !== "owner" &&
                  member.user_id !== currentUserId;
                return (
                  <li
                    className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                    key={member.user_id}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="bg-surface-sunken text-muted-foreground flex size-9 shrink-0 items-center justify-center rounded-full border text-sm font-semibold"
                      >
                        {label.charAt(0).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-medium">
                          {label}
                          {member.user_id === currentUserId ? (
                            <span className="text-muted-foreground font-normal">
                              {" "}
                              (vous)
                            </span>
                          ) : null}
                        </p>
                        {member.full_name ? (
                          <p className="text-muted-foreground truncate text-sm">
                            {member.email}
                          </p>
                        ) : null}
                      </div>
                    </div>
                    <div className="sm:w-72 sm:text-right">
                      {canEdit ? (
                        <Select
                          aria-label={`Rôle de ${label}`}
                          disabled={updateRole.isPending}
                          onChange={(event) => {
                            if (!activeWorkspaceId) return;
                            updateRole.mutate({
                              memberId,
                              role: event.target.value as WorkspaceRole,
                              workspaceId: activeWorkspaceId,
                            });
                          }}
                          value={member.role}
                        >
                          {editableRoles.map((role) => (
                            <option key={role} value={role}>
                              {invitationRoleLabels[role]}
                            </option>
                          ))}
                        </Select>
                      ) : (
                        <Badge variant="neutral">
                          {invitationRoleLabels[member.role]}
                        </Badge>
                      )}
                      <p className="text-muted-foreground mt-1 text-xs">
                        {roleDescriptions[member.role]}
                      </p>
                    </div>
                  </li>
                );
              })}
        </ul>
      )}
    </div>
  );
}
