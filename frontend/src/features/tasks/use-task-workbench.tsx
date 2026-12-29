import { useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";

import { DeleteDialog } from "@/components/delete-dialog";
import { NoticeToast, type Notice } from "@/components/ui/notice-toast";
import { TaskAttachmentsDialog } from "@/features/attachments/task-attachments-dialog";
import { TaskCommentsDialog } from "@/features/comments/task-comments-dialog";
import {
  useAssignTask,
  useCreateTask,
  useDeleteTask,
  useDuplicateTask,
  useUpdateTask,
} from "@/features/tasks/hooks";
import type { TaskActionHandlers } from "@/features/tasks/task-actions-menu";
import { TaskAssignmentDialog } from "@/features/tasks/task-assignment-dialog";
import { OpenTask } from "@/features/tasks/open-task";
import {
  TaskFormDialog,
  type TaskFormSubmission,
} from "@/features/tasks/task-form-dialog";
import { useAssignableWorkspaceMembers } from "@/features/workspaces/hooks";
import { useAuthStore } from "@/store/auth-store";
import type { Project } from "@/types/project";
import type { Task, TaskStatus, TaskUpdate } from "@/types/task";

type TaskDialog = "assign" | "attachments" | "comments" | "delete" | "form";

type NewTaskDefaults = {
  milestoneId?: string | null;
  projectId?: string | null;
};

type TaskWorkbenchOptions = {
  canManage: boolean;
  projects: Project[];
  workspaceId: string | null;
};

type TaskWorkbench = {
  createTask: (defaults?: NewTaskDefaults) => void;
  currentUserId: string;
  dialogs: ReactNode;
  handlers: TaskActionHandlers;
  updateStatus: (task: Task, status: TaskStatus) => Promise<void>;
  updateTask: (task: Task, data: TaskUpdate) => Promise<void>;
};

/**
 * Everything one can do with a task, shared by the task list and the project
 * page. The open task is in the URL, so it can be linked and the browser's
 * back button closes it.
 */
export function useTaskWorkbench({
  canManage,
  projects,
  workspaceId,
}: TaskWorkbenchOptions): TaskWorkbench {
  const currentUserId = useAuthStore((state) => state.currentUser?.id ?? "");
  const [searchParams, setSearchParams] = useSearchParams();
  const openTaskId = searchParams.get("task");
  const [dialog, setDialog] = useState<TaskDialog | null>(null);
  const [task, setTask] = useState<Task | null>(null);
  const [defaults, setDefaults] = useState<NewTaskDefaults>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const create = useCreateTask();
  const update = useUpdateTask();
  const remove = useDeleteTask();
  const duplicate = useDuplicateTask();
  const assign = useAssignTask();
  const members = useAssignableWorkspaceMembers(
    workspaceId,
    canManage &&
      (dialog === "assign" || dialog === "comments" || dialog === "form"),
  );
  const memberItems = members.data?.items ?? [];

  const setOpenTask = (taskId: string | null) => {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (taskId) next.set("task", taskId);
        else next.delete("task");
        return next;
      },
      { replace: taskId === null },
    );
  };
  const openDialog = (next: TaskDialog, target: Task | null) => {
    [create, update, remove, assign].forEach((mutation) => {
      mutation.reset();
    });
    setTask(target);
    setDialog(next);
  };
  const closeOn = (name: TaskDialog) => (open: boolean) => {
    if (!open) setDialog((current) => (current === name ? null : current));
  };

  const { mutateAsync: updateAsync } = update;
  const updateTask = useMemo(
    () => async (target: Task, data: TaskUpdate) => {
      await updateAsync({ data, taskId: target.id });
    },
    [updateAsync],
  );

  const handlers: TaskActionHandlers = {
    onAssign: (target) => {
      openDialog("assign", target);
    },
    onAttachments: (target) => {
      openDialog("attachments", target);
    },
    onComments: (target) => {
      openDialog("comments", target);
    },
    onDelete: (target) => {
      openDialog("delete", target);
    },
    onDuplicate: (target) => {
      duplicate.mutate(target.id, {
        onError: () => {
          setNotice({
            message: "La tâche n’a pas pu être dupliquée.",
            type: "error",
          });
        },
        onSuccess: () => {
          setNotice({ message: "Tâche dupliquée.", type: "success" });
        },
      });
    },
    onEdit: (target) => {
      openDialog("form", target);
    },
    onOpen: (target) => {
      setOpenTask(target.id);
    },
  };

  const handleSubmit = async ({
    assignedUserId,
    data,
    projectId,
  }: TaskFormSubmission) => {
    let saved: Task;
    try {
      saved = task
        ? await update.mutateAsync({ data, taskId: task.id })
        : await create.mutateAsync({ data, projectId });
    } catch {
      // The mutation keeps the error, shown in the dialog.
      return;
    }
    setDialog(null);
    if (assignedUserId !== (task?.assigned_user_id ?? null)) {
      try {
        await assign.mutateAsync({ assignedUserId, taskId: saved.id });
      } catch {
        setNotice({
          message:
            "La tâche est enregistrée, mais son responsable n’a pas pu être modifié.",
          type: "error",
        });
        return;
      }
    }
    setNotice({
      message: task ? "Tâche enregistrée." : "Tâche créée.",
      type: "success",
    });
  };

  const handleAssign = async (assignedUserId: string | null) => {
    if (!task) return;
    try {
      await assign.mutateAsync({ assignedUserId, taskId: task.id });
      setDialog(null);
    } catch {
      // The mutation keeps the error, shown in the dialog.
    }
  };

  const handleDelete = async () => {
    if (!task) return;
    try {
      await remove.mutateAsync(task.id);
      setDialog(null);
      if (openTaskId === task.id) setOpenTask(null);
    } catch {
      // The mutation keeps the error, shown in the dialog.
    }
  };

  const openedProjectId = projects.length === 1 ? projects[0]?.id : undefined;

  return {
    createTask: (nextDefaults = {}) => {
      setDefaults(nextDefaults);
      openDialog("form", null);
    },
    currentUserId,
    dialogs: (
      <>
        <OpenTask
          canManage={canManage}
          currentUserId={currentUserId}
          handlers={handlers}
          isHidden={dialog !== null}
          onOpenTask={setOpenTask}
          onUpdate={updateTask}
          projects={projects}
          taskId={openTaskId}
        />
        <TaskFormDialog
          defaultMilestoneId={defaults.milestoneId ?? null}
          defaultProjectId={defaults.projectId ?? openedProjectId ?? null}
          error={task ? update.error : create.error}
          isPending={create.isPending || update.isPending}
          members={memberItems}
          onOpenChange={closeOn("form")}
          onSubmit={handleSubmit}
          open={dialog === "form"}
          projects={projects}
          task={task}
        />
        <TaskAttachmentsDialog
          canManage={canManage}
          onOpenChange={closeOn("attachments")}
          open={dialog === "attachments"}
          task={task}
        />
        <TaskCommentsDialog
          canManage={canManage}
          currentUserId={currentUserId}
          members={memberItems}
          membersError={members.error}
          membersLoading={members.isLoading}
          onOpenChange={closeOn("comments")}
          open={dialog === "comments"}
          task={task}
        />
        <TaskAssignmentDialog
          currentUserId={currentUserId}
          error={assign.error}
          isMembersLoading={members.isLoading}
          isPending={assign.isPending}
          members={memberItems}
          membersError={members.error}
          onOpenChange={closeOn("assign")}
          onRetryMembers={() => {
            void members.refetch();
          }}
          onSubmit={handleAssign}
          open={dialog === "assign"}
          task={task}
        />
        <DeleteDialog
          description={`« ${task?.title ?? ""} » disparaîtra du projet. Les tâches qui l’attendaient ne seront plus bloquées par elle.`}
          error={remove.error}
          isPending={remove.isPending}
          onConfirm={handleDelete}
          onOpenChange={closeOn("delete")}
          open={dialog === "delete"}
          title="Supprimer la tâche ?"
        />
        <NoticeToast
          notice={notice}
          onDismiss={() => {
            setNotice(null);
          }}
        />
      </>
    ),
    handlers,
    updateStatus: (target, status) => updateTask(target, { status }),
    updateTask,
  };
}
