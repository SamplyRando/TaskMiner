import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  TaskActionsMenu,
  type TaskActionHandlers,
} from "@/features/tasks/task-actions-menu";
import {
  TaskAssignee,
  TaskBlockedNote,
  TaskDueDate,
} from "@/features/tasks/task-indicators";
import {
  taskPriorityClasses,
  taskPriorityLabels,
} from "@/features/tasks/task-presentation";
import { cn } from "@/lib/utils";
import type { Task } from "@/types/task";

type TaskKanbanCardProps = {
  canManage: boolean;
  currentUserId: string;
  handlers: TaskActionHandlers;
  isOverlay?: boolean;
  /** Redundant when the whole board belongs to one project page. */
  showProject?: boolean;
  task: Task;
};

export function TaskKanbanCard({
  canManage,
  currentUserId,
  handlers,
  isOverlay = false,
  showProject = true,
  task,
}: TaskKanbanCardProps) {
  const {
    attributes,
    isDragging,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
  } = useSortable({
    data: { status: task.status, task, type: "task" },
    disabled: !canManage || isOverlay,
    id: isOverlay ? `${task.id}-overlay` : task.id,
  });

  return (
    <article
      ref={setNodeRef}
      className={cn(
        "bg-card group rounded-card border p-3 shadow-xs transition-[border-color,box-shadow,opacity,transform] duration-150",
        canManage && "hover:border-border-strong hover:shadow-sm",
        isDragging && "opacity-30",
        isOverlay && "shadow-floating w-76 rotate-1",
      )}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
    >
      <div className="flex items-start gap-1">
        {canManage ? (
          <button
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            aria-label={`Déplacer ${task.title}`}
            className="text-muted-foreground -ml-1.5 shrink-0 cursor-grab touch-none rounded-sm p-1 opacity-50 group-hover:opacity-100 focus-visible:opacity-100 active:cursor-grabbing"
            type="button"
          >
            <GripVertical aria-hidden="true" className="size-4" />
          </button>
        ) : null}
        <div className="min-w-0 flex-1">
          <h3 className="text-sm leading-5 font-semibold">
            <button
              className="line-clamp-3 cursor-pointer text-left break-words underline-offset-4 hover:underline"
              onClick={() => {
                handlers.onOpen(task);
              }}
              type="button"
            >
              {task.title}
            </button>
          </h3>
          {showProject && task.project_name ? (
            <p className="text-muted-foreground mt-0.5 truncate text-xs">
              {task.project_name}
            </p>
          ) : null}
        </div>
        {isOverlay ? null : (
          <TaskActionsMenu
            canManage={canManage}
            className="-mt-1.5 -mr-1.5 shrink-0"
            handlers={handlers}
            task={task}
          />
        )}
      </div>

      <TaskBlockedNote className="mt-2" task={task} />
      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
        <Badge className={taskPriorityClasses[task.priority]} variant="outline">
          {taskPriorityLabels[task.priority]}
        </Badge>
        <TaskDueDate hasIcon task={task} />
        <TaskAssignee currentUserId={currentUserId} task={task} />
      </div>
    </article>
  );
}
