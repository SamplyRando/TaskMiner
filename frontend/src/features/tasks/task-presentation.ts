import { getLocalToday, toCalendarDay } from "@/lib/format";
import { toneBadgeClasses, type Tone } from "@/lib/tones";
import type { ProjectTaskStatus } from "@/types/project";
import type {
  Task,
  TaskDependency,
  TaskPriority,
  TaskStatus,
} from "@/types/task";

export const taskStatusLabels: Record<string, string> = {
  done: "Terminée",
  in_progress: "En cours",
  todo: "À faire",
};

export const taskPriorityLabels: Record<TaskPriority, string> = {
  high: "Haute",
  low: "Basse",
  medium: "Moyenne",
  urgent: "Urgente",
};

export const taskPriorityTones: Record<TaskPriority, Tone> = {
  high: "warning",
  low: "neutral",
  medium: "info",
  urgent: "danger",
};

export const taskStatusTones: Record<string, Tone> = {
  done: "success",
  in_progress: "info",
  todo: "neutral",
};

export const taskPriorityClasses: Record<TaskPriority, string> = {
  high: toneBadgeClasses[taskPriorityTones.high],
  low: toneBadgeClasses[taskPriorityTones.low],
  medium: toneBadgeClasses[taskPriorityTones.medium],
  urgent: toneBadgeClasses[taskPriorityTones.urgent],
};

export const taskStatusClasses: Record<string, string> = Object.fromEntries(
  Object.entries(taskStatusTones).map(([status, tone]) => [
    status,
    toneBadgeClasses[tone],
  ]),
);

export const getTaskStatusLabel = (
  status: TaskStatus,
  definitions?: ProjectTaskStatus[],
): string =>
  definitions?.find((item) => item.key === status)?.label ??
  taskStatusLabels[status] ??
  status;

export const getTaskStatusTone = (
  status: TaskStatus,
  completed = false,
): Tone => taskStatusTones[status] ?? (completed ? "success" : "neutral");

export const getTaskStatusClass = (
  status: TaskStatus,
  completed = false,
): string => toneBadgeClasses[getTaskStatusTone(status, completed)];

export const isTaskCompleted = (
  task: Pick<Task, "status" | "status_is_completed">,
): boolean => task.status_is_completed ?? task.status === "done";

// A due date is a calendar day: a task is late from the following day only,
// and never once it is finished. Same rule as the API filters.
export const isTaskOverdue = (
  task: Pick<Task, "due_date" | "status" | "status_is_completed">,
  now = Date.now(),
): boolean =>
  task.due_date !== null &&
  toCalendarDay(task.due_date) < getLocalToday(new Date(now)) &&
  !isTaskCompleted(task);

/** Unfinished prerequisites; empty when the task can start. */
export const getBlockingDependencies = (
  task: Pick<Task, "dependencies" | "status" | "status_is_completed">,
): TaskDependency[] =>
  isTaskCompleted(task)
    ? []
    : (task.dependencies ?? []).filter(
        (dependency) => !dependency.status_is_completed,
      );

export const getTaskStatusLabelFromTask = (task: Task): string =>
  task.status_label ?? getTaskStatusLabel(task.status);

/** Says which tasks must be finished first, by name. */
export const describeBlocking = (task: Task): string | null => {
  const blocking = getBlockingDependencies(task);
  const first = blocking[0];
  if (!first) return null;
  const others = blocking.length - 1;
  return others === 0
    ? `En attente de «\u00a0${first.title}\u00a0»`
    : `En attente de «\u00a0${first.title}\u00a0» et de ${String(others)}\u00a0autre${others > 1 ? "s" : ""}`;
};
