import { CalendarDays, Lock, UserRound } from "lucide-react";

import {
  describeBlocking,
  isTaskCompleted,
  isTaskOverdue,
} from "@/features/tasks/task-presentation";
import {
  describeDueDay,
  formatCalendarDay,
  getLocalToday,
  toCalendarDay,
} from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Task } from "@/types/task";

export function TaskBlockedNote({
  className,
  task,
}: {
  className?: string;
  task: Task;
}) {
  const explanation = describeBlocking(task);
  if (!explanation) return null;
  // Waiting is normal for a later step. It becomes a problem on the day the
  // task was meant to start.
  const startDay = toCalendarDay(task.start_date ?? task.due_date);
  const shouldHaveStarted = !startDay || startDay <= getLocalToday();
  return (
    <span
      className={cn(
        "flex min-w-0 items-start gap-1 text-xs leading-5",
        shouldHaveStarted ? "text-warning" : "text-muted-foreground",
        className,
      )}
    >
      <Lock aria-hidden="true" className="mt-0.75 size-3.5 shrink-0" />
      <span className="min-w-0 break-words">
        <span className="font-medium">Bloquée.</span> {explanation}
      </span>
    </span>
  );
}

export function TaskDueDate({
  className,
  hasIcon = false,
  task,
}: {
  className?: string;
  hasIcon?: boolean;
  task: Task;
}) {
  const isOverdue = isTaskOverdue(task);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap tabular-nums",
        isOverdue ? "text-destructive font-medium" : "text-muted-foreground",
        className,
      )}
      {...(task.due_date
        ? { title: formatCalendarDay(task.due_date, "long") }
        : {})}
    >
      {hasIcon ? (
        <CalendarDays aria-hidden="true" className="size-3.5" />
      ) : null}
      {!task.due_date
        ? "Sans échéance"
        : isTaskCompleted(task)
          ? formatCalendarDay(task.due_date, "short")
          : describeDueDay(task.due_date)}
    </span>
  );
}

export function TaskAssignee({
  className,
  currentUserId,
  task,
}: {
  className?: string;
  currentUserId?: string;
  task: Task;
}) {
  const label = !task.assigned_user_id
    ? "Non attribuée"
    : task.assigned_user_id === currentUserId
      ? "Vous"
      : (task.assigned_user_name ?? "Ancien membre");
  return (
    <span
      className={cn(
        "text-muted-foreground inline-flex min-w-0 items-center gap-1",
        className,
      )}
    >
      <UserRound aria-hidden="true" className="size-3.5 shrink-0" />
      <span className="truncate">{label}</span>
    </span>
  );
}
