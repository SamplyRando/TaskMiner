import { TaskActionsMenu } from "@/features/tasks/task-actions-menu";
import {
  TaskAssignee,
  TaskBlockedNote,
  TaskDueDate,
} from "@/features/tasks/task-indicators";
import {
  InlineTaskPriority,
  InlineTaskStatus,
} from "@/features/tasks/task-inline-fields";
import {
  findTaskStatuses,
  type TaskRowOptions,
} from "@/features/tasks/task-row-options";
import type { Task } from "@/types/task";

export function TaskTitle({
  onOpen,
  task,
}: {
  onOpen: (task: Task) => void;
  task: Task;
}) {
  return (
    <div className="min-w-0 space-y-0.5">
      <button
        className="cursor-pointer text-left text-sm font-medium break-words underline-offset-4 hover:underline"
        onClick={() => {
          onOpen(task);
        }}
        type="button"
      >
        {task.title}
      </button>
      <TaskBlockedNote task={task} />
    </div>
  );
}

/** Phone layout: what matters first, controls at the bottom. */
export function TaskMobileRow({
  canManage,
  currentUserId,
  handlers,
  onUpdate,
  projects,
  task,
}: TaskRowOptions & { task: Task }) {
  return (
    <div className="space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <TaskTitle onOpen={handlers.onOpen} task={task} />
          <p className="text-muted-foreground truncate text-xs">
            {task.project_name}
          </p>
        </div>
        <TaskActionsMenu
          canManage={canManage}
          className="-mt-1.5 -mr-2 shrink-0"
          handlers={handlers}
          task={task}
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        <TaskDueDate hasIcon task={task} />
        <TaskAssignee currentUserId={currentUserId} task={task} />
      </div>
      <div className="-ml-2.5 flex flex-wrap items-center gap-1">
        <InlineTaskStatus
          canManage={canManage}
          onUpdate={onUpdate}
          statuses={findTaskStatuses(projects, task)}
          task={task}
        />
        <InlineTaskPriority
          canManage={canManage}
          onUpdate={onUpdate}
          task={task}
        />
      </div>
    </div>
  );
}
