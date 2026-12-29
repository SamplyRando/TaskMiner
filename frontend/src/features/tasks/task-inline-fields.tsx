import { useState, type ReactNode } from "react";

import { ApiError } from "@/api/client";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import {
  getTaskStatusLabelFromTask,
  getTaskStatusTone,
  taskPriorityLabels,
  taskPriorityTones,
} from "@/features/tasks/task-presentation";
import { toneBadgeClasses, toneDotClasses } from "@/lib/tones";
import { cn } from "@/lib/utils";
import {
  DEFAULT_PROJECT_STATUSES,
  type ProjectTaskStatus,
} from "@/types/project";
import type { Task, TaskPriority, TaskStatus, TaskUpdate } from "@/types/task";

type InlineUpdate = (task: Task, data: TaskUpdate) => Promise<void>;

const getInlineErrorMessage = (error: unknown): string =>
  error instanceof ApiError
    ? error.message
    : "La modification n’a pas pu être enregistrée.";

// Inline status / priority stay native <select>s: only the frame changes. The
// tone dot makes the value scannable; the border appears on hover and focus.
const inlineSelectClassName =
  "h-8 border-transparent bg-transparent pl-7 font-medium shadow-none hover:border-input hover:bg-surface focus-visible:bg-surface";

function InlineSelectFrame({
  children,
  tone,
}: {
  children: ReactNode;
  tone: keyof typeof toneDotClasses;
}) {
  return (
    <div className="relative">
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute top-1/2 left-2.5 size-2 -translate-y-1/2 rounded-full",
          toneDotClasses[tone],
        )}
      />
      {children}
    </div>
  );
}

type InlineSelectProps = {
  canManage: boolean;
  onUpdate: InlineUpdate;
  task: Task;
};

type InlineTaskStatusProps = InlineSelectProps & {
  statuses?: ProjectTaskStatus[];
};

export function InlineTaskStatus({
  canManage,
  onUpdate,
  statuses = DEFAULT_PROJECT_STATUSES,
  task,
}: InlineTaskStatusProps) {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!canManage) {
    return (
      <Badge
        className={
          toneBadgeClasses[
            getTaskStatusTone(task.status, task.status_is_completed)
          ]
        }
        variant="outline"
      >
        {getTaskStatusLabelFromTask(task)}
      </Badge>
    );
  }

  const update = async (status: TaskStatus) => {
    if (status === task.status || isPending) return;
    setError(null);
    setIsPending(true);
    try {
      await onUpdate(task, { status });
    } catch (caught) {
      setError(getInlineErrorMessage(caught));
    } finally {
      setIsPending(false);
    }
  };

  return (
    <div className="min-w-32 space-y-1">
      <InlineSelectFrame
        tone={getTaskStatusTone(task.status, task.status_is_completed)}
      >
        <Select
          aria-label={`Statut de ${task.title}`}
          className={inlineSelectClassName}
          disabled={isPending}
          onChange={(event) => void update(event.target.value)}
          value={task.status}
        >
          {statuses.some((status) => status.key === task.status) ? null : (
            <option value={task.status}>
              {getTaskStatusLabelFromTask(task)}
            </option>
          )}
          {statuses.map((status) => (
            <option key={status.key} value={status.key}>
              {status.label}
            </option>
          ))}
        </Select>
      </InlineSelectFrame>
      {error ? (
        <p className="text-destructive text-xs" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function InlineTaskPriority({
  canManage,
  onUpdate,
  task,
}: InlineSelectProps) {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!canManage) {
    return (
      <Badge
        className={toneBadgeClasses[taskPriorityTones[task.priority]]}
        variant="outline"
      >
        {taskPriorityLabels[task.priority]}
      </Badge>
    );
  }

  const update = async (priority: TaskPriority) => {
    if (priority === task.priority || isPending) return;
    setError(null);
    setIsPending(true);
    try {
      await onUpdate(task, { priority });
    } catch (caught) {
      setError(getInlineErrorMessage(caught));
    } finally {
      setIsPending(false);
    }
  };

  return (
    <div className="min-w-34 space-y-1">
      <InlineSelectFrame tone={taskPriorityTones[task.priority]}>
        <Select
          aria-label={`Priorité de ${task.title}`}
          className={inlineSelectClassName}
          disabled={isPending}
          onChange={(event) => void update(event.target.value as TaskPriority)}
          value={task.priority}
        >
          <option value="low">Basse</option>
          <option value="medium">Moyenne</option>
          <option value="high">Haute</option>
          <option value="urgent">Urgente</option>
        </Select>
      </InlineSelectFrame>
      {error ? (
        <p className="text-destructive text-xs" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
