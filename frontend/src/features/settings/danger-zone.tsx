import { zodResolver } from "@hookform/resolvers/zod";
import { LogOut, Trash2, TriangleAlert } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router-dom";

import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { useDeleteAccount, useLeaveWorkspace } from "@/features/settings/hooks";
import {
  dangerSchema,
  type DangerFormValues,
} from "@/features/settings/schemas";
import { SettingsSectionCard } from "@/features/settings/settings-section-card";
import { useDeleteWorkspace } from "@/features/workspaces/hooks";
import { getWorkspaceDeletionErrorMessage } from "@/features/workspaces/errors";
import { useWorkspacePermissions } from "@/features/workspaces/permissions-hooks";
import { useActiveWorkspace } from "@/hooks/use-active-workspace";
import { useAuthStore } from "@/store/auth-store";

type DangerAction = "account" | "leave" | "workspace";

type DangerZoneProps = {
  onSuccess: (message: string) => void;
};

const actionCopy: Record<
  DangerAction,
  { title: string; description: string; button: string }
> = {
  account: {
    title: "Supprimer mon compte",
    description:
      "Votre identité sera anonymisée et votre accès sera immédiatement révoqué.",
    button: "Supprimer définitivement mon accès",
  },
  leave: {
    title: "Quitter l’espace de travail",
    description:
      "Vous perdrez immédiatement l’accès à cet espace de travail, à ses projets et à ses tâches.",
    button: "Quitter l’espace de travail",
  },
  workspace: {
    title: "Supprimer l’espace de travail",
    description:
      "Ses projets, ses tâches et ses fichiers deviendront inaccessibles pour toute l’équipe. Le propriétaire peut le restaurer pendant 30 jours.",
    button: "Supprimer l’espace de travail",
  },
};

export function DangerZone({ onSuccess }: DangerZoneProps) {
  const [action, setAction] = useState<DangerAction | null>(null);
  const workspace = useActiveWorkspace();
  const permissions = useWorkspacePermissions(workspace.activeWorkspaceId);
  const deleteAccount = useDeleteAccount();
  const leaveWorkspace = useLeaveWorkspace();
  const deleteWorkspace = useDeleteWorkspace();
  const logout = useAuthStore((state) => state.logout);
  const navigate = useNavigate();
  const {
    formState: { errors },
    handleSubmit,
    register,
    reset,
  } = useForm<DangerFormValues>({
    resolver: zodResolver(dangerSchema),
    defaultValues: { confirmation: "", currentPassword: "" },
    mode: "onChange",
  });
  const mutationError =
    action === "account"
      ? deleteAccount.error
      : action === "leave"
        ? leaveWorkspace.error
        : deleteWorkspace.error;
  const mutationPending =
    action === "account"
      ? deleteAccount.isPending
      : action === "leave"
        ? leaveWorkspace.isPending
        : deleteWorkspace.isPending;
  const openAction = (next: DangerAction) => {
    deleteAccount.reset();
    leaveWorkspace.reset();
    deleteWorkspace.reset();
    reset({
      confirmation: "",
      currentPassword: next === "workspace" ? "confirmed-client-side" : "",
    });
    setAction(next);
  };
  const close = () => {
    setAction(null);
    reset();
  };
  const submit = handleSubmit(async (values) => {
    try {
      if (!action) return;
      const activeWorkspaceId = workspace.activeWorkspaceId;
      if (action === "account") {
        await deleteAccount.mutateAsync({
          confirmation: values.confirmation as "DELETE" | "SUPPRIMER",
          current_password: values.currentPassword,
        });
        logout();
        await navigate("/login", { replace: true });
        return;
      }
      if (!activeWorkspaceId) return;
      if (action === "leave") {
        await leaveWorkspace.mutateAsync({
          data: {
            confirmation: values.confirmation as "DELETE" | "SUPPRIMER",
            current_password: values.currentPassword,
          },
          workspaceId: activeWorkspaceId,
        });
      } else {
        const deletedWorkspaceName = workspace.activeWorkspace?.name;
        const nextWorkspace = workspace.workspaces.find(
          (item) => item.id !== activeWorkspaceId,
        );
        await deleteWorkspace.mutateAsync(activeWorkspaceId);
        onSuccess(
          nextWorkspace
            ? `Espace de travail « ${deletedWorkspaceName ?? "actif"} » supprimé. « ${nextWorkspace.name} » est maintenant actif.`
            : `Espace de travail « ${deletedWorkspaceName ?? "actif"} » supprimé. Vous pouvez le restaurer ou en créer un autre.`,
        );
      }
      close();
    } catch {
      // React Query exposes the backend error in the confirmation dialog.
    }
  });
  const isOwner = permissions.data?.role === "owner";

  return (
    <SettingsSectionCard
      description="Ces actions ont des conséquences immédiates. Vérifiez l’espace de travail concerné avant de confirmer."
      destructive
      icon={
        <TriangleAlert aria-hidden="true" className="text-destructive size-5" />
      }
      title="Actions sensibles"
    >
      <div className="space-y-1">
        <DangerRow
          action="Quitter"
          description={
            workspace.activeWorkspace
              ? `Retirer votre accès à « ${workspace.activeWorkspace.name} ».`
              : "Aucun espace de travail ouvert."
          }
          disabled={!workspace.activeWorkspaceId || isOwner}
          icon={<LogOut aria-hidden="true" className="size-4" />}
          onClick={() => {
            openAction("leave");
          }}
          title="Quitter l’espace de travail actuel"
        />
        <Separator />
        <DangerRow
          action="Supprimer"
          description="Rendre ses projets et ses tâches inaccessibles à toute l’équipe."
          disabled={!workspace.activeWorkspaceId || !isOwner}
          icon={<Trash2 aria-hidden="true" className="size-4" />}
          onClick={() => {
            openAction("workspace");
          }}
          title="Supprimer l’espace de travail actuel"
        />
        <Separator />
        <DangerRow
          action="Supprimer le compte"
          description="Anonymiser votre identité et révoquer toutes vos sessions."
          icon={<Trash2 aria-hidden="true" className="size-4" />}
          onClick={() => {
            openAction("account");
          }}
          title="Supprimer mon compte"
        />
      </div>

      <Dialog
        open={action !== null}
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <DialogContent>
          {action ? (
            <form onSubmit={submit}>
              <DialogHeader>
                <DialogTitle className="text-destructive">
                  {actionCopy[action].title}
                </DialogTitle>
                <DialogDescription>
                  {actionCopy[action].description}
                </DialogDescription>
              </DialogHeader>
              <div className="my-6 space-y-4">
                <label className="block space-y-2 text-sm font-medium">
                  Saisissez SUPPRIMER ou DELETE pour confirmer
                  <Input autoComplete="off" {...register("confirmation")} />
                  {errors.confirmation ? (
                    <span className="text-destructive block text-xs">
                      {errors.confirmation.message}
                    </span>
                  ) : null}
                </label>
                {action !== "workspace" ? (
                  <label className="block space-y-2 text-sm font-medium">
                    Mot de passe actuel
                    <Input
                      autoComplete="current-password"
                      type="password"
                      {...register("currentPassword")}
                    />
                    {errors.currentPassword ? (
                      <span className="text-destructive block text-xs">
                        {errors.currentPassword.message}
                      </span>
                    ) : null}
                  </label>
                ) : (
                  <input type="hidden" {...register("currentPassword")} />
                )}
                <FormError
                  error={mutationError}
                  message={
                    action === "workspace"
                      ? getWorkspaceDeletionErrorMessage(mutationError)
                      : undefined
                  }
                />
              </div>
              <DialogFooter>
                <Button onClick={close} type="button" variant="outline">
                  Annuler
                </Button>
                <Button
                  disabled={mutationPending}
                  type="submit"
                  variant="destructive"
                >
                  {mutationPending ? <Spinner label="Traitement" /> : null}
                  {actionCopy[action].button}
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </SettingsSectionCard>
  );
}

type DangerRowProps = {
  title: string;
  description: string;
  action: string;
  icon: ReactNode;
  disabled?: boolean;
  onClick: () => void;
};

function DangerRow({
  action,
  description,
  disabled = false,
  icon,
  onClick,
  title,
}: DangerRowProps) {
  return (
    <div className="flex flex-col justify-between gap-4 py-4 sm:flex-row sm:items-center">
      <div className="min-w-0">
        <p className="font-medium">{title}</p>
        <p className="text-muted-foreground text-sm">{description}</p>
      </div>
      <Button
        className="w-full sm:w-auto"
        disabled={disabled}
        onClick={onClick}
        type="button"
        variant="destructive"
      >
        {icon}
        {action}
      </Button>
    </div>
  );
}
