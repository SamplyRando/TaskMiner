import { useState, type ReactNode } from "react";

import { exportProjectTemplate } from "@/api/projects";
import { DeleteDialog } from "@/components/delete-dialog";
import { NoticeToast, type Notice } from "@/components/ui/notice-toast";
import {
  useCreateProject,
  useDeleteProject,
  useDuplicateProject,
  useUpdateProject,
} from "@/features/projects/hooks";
import type { ProjectActionHandlers } from "@/features/projects/project-actions-menu";
import { ProjectFormDialog } from "@/features/projects/project-form-dialog";
import { ProjectWorkflowDialog } from "@/features/projects/project-workflow-dialog";
import { getPlanLimitMessage } from "@/features/subscriptions/errors";
import type { Project, ProjectInput } from "@/types/project";

type ProjectDialog = "delete" | "form" | "workflow";

type ProjectWorkbenchOptions = {
  onCreated?: (project: Project) => void;
  onDeleted?: () => void;
  onDuplicated?: (project: Project) => void;
  /** Latest version of the projects on screen, by identifier. */
  projects: Project[];
  workspaceId: string | null;
};

type ProjectWorkbench = {
  createProject: () => void;
  dialogs: ReactNode;
  handlers: ProjectActionHandlers;
  notify: (notice: Notice) => void;
};

const downloadTemplate = async (project: Project): Promise<void> => {
  const template = await exportProjectTemplate(project.id);
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(template, null, 2)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `${project.name.replace(/[^a-z0-9_-]+/gi, "-").toLowerCase()}-taskminer.json`;
  link.click();
  URL.revokeObjectURL(url);
};

/** Project actions shared by the project list and the project page. */
export function useProjectWorkbench({
  onCreated,
  onDeleted,
  onDuplicated,
  projects,
  workspaceId,
}: ProjectWorkbenchOptions): ProjectWorkbench {
  const [dialog, setDialog] = useState<ProjectDialog | null>(null);
  const [selected, setSelected] = useState<Project | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const create = useCreateProject();
  const update = useUpdateProject();
  const remove = useDeleteProject();
  const duplicate = useDuplicateProject();
  const project =
    projects.find(({ id }) => id === selected?.id) ?? selected ?? null;

  const openDialog = (next: ProjectDialog, target: Project | null) => {
    [create, update, remove].forEach((mutation) => {
      mutation.reset();
    });
    setSelected(target);
    setDialog(next);
  };
  const handleOpenChange = (open: boolean) => {
    if (!open) setDialog(null);
  };

  const handleSubmit = async (data: ProjectInput) => {
    try {
      if (selected) {
        await update.mutateAsync({ data, projectId: selected.id });
        setDialog(null);
        setNotice({ message: "Projet enregistré.", type: "success" });
        return;
      }
      const created = await create.mutateAsync({
        data,
        ...(workspaceId ? { workspaceId } : {}),
      });
      setDialog(null);
      onCreated?.(created);
    } catch {
      // The mutation keeps the error, shown in the dialog.
    }
  };

  const handleDelete = async () => {
    if (!selected) return;
    try {
      await remove.mutateAsync(selected.id);
      setDialog(null);
      setSelected(null);
      onDeleted?.();
    } catch {
      // The mutation keeps the error, shown in the dialog.
    }
  };

  return {
    createProject: () => {
      openDialog("form", null);
    },
    dialogs: (
      <>
        <ProjectFormDialog
          error={selected ? update.error : create.error}
          errorMessage={
            selected ? undefined : getPlanLimitMessage(create.error)
          }
          isPending={selected ? update.isPending : create.isPending}
          onOpenChange={handleOpenChange}
          onSubmit={handleSubmit}
          open={dialog === "form"}
          project={project}
        />
        <DeleteDialog
          description={`Le projet « ${project?.name ?? ""} » et ses tâches deviendront inaccessibles à toute l’équipe.`}
          error={remove.error}
          isPending={remove.isPending}
          onConfirm={handleDelete}
          onOpenChange={handleOpenChange}
          open={dialog === "delete"}
          title="Supprimer le projet ?"
        />
        {dialog === "workflow" ? (
          <ProjectWorkflowDialog
            onOpenChange={handleOpenChange}
            open
            project={project}
          />
        ) : null}
        <NoticeToast
          notice={notice}
          onDismiss={() => {
            setNotice(null);
          }}
        />
      </>
    ),
    handlers: {
      onDelete: (target) => {
        openDialog("delete", target);
      },
      onDuplicate: (target) => {
        duplicate.mutate(target.id, {
          onError: (error) => {
            setNotice({
              message:
                getPlanLimitMessage(error) ??
                "Le projet n’a pas pu être dupliqué.",
              type: "error",
            });
          },
          onSuccess: (copy) => {
            setNotice({ message: "Projet dupliqué.", type: "success" });
            onDuplicated?.(copy);
          },
        });
      },
      onEdit: (target) => {
        openDialog("form", target);
      },
      onExport: (target) => {
        void downloadTemplate(target).catch(() => {
          setNotice({
            message: "Le modèle n’a pas pu être exporté.",
            type: "error",
          });
        });
      },
      onWorkflow: (target) => {
        openDialog("workflow", target);
      },
    },
    notify: setNotice,
  };
}
