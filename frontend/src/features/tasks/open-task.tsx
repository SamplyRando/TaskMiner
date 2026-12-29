import { useTask } from "@/features/tasks/hooks";
import type { TaskActionHandlers } from "@/features/tasks/task-actions-menu";
import { TaskDetailsDialog } from "@/features/tasks/task-details-dialog";
import { getProjectStatuses, type Project } from "@/types/project";
import type { Task, TaskUpdate } from "@/types/task";

/** The task named in the URL, hidden while one of its own dialogs is open. */
export function OpenTask({
  isHidden,
  onOpenTask,
  projects,
  taskId,
  ...props
}: {
  canManage: boolean;
  currentUserId: string;
  handlers: TaskActionHandlers;
  isHidden: boolean;
  onOpenTask: (taskId: string | null) => void;
  onUpdate: (task: Task, data: TaskUpdate) => Promise<void>;
  projects: Project[];
  taskId: string | null;
}) {
  const { data } = useTask(taskId);
  const project = projects.find((item) => item.id === data?.project_id);
  return (
    <TaskDetailsDialog
      {...props}
      // A task from a project outside this list is shown read-only.
      canManage={props.canManage && project !== undefined}
      onClose={() => {
        onOpenTask(null);
      }}
      onOpenTask={onOpenTask}
      statuses={getProjectStatuses(project)}
      taskId={isHidden ? null : taskId}
    />
  );
}
