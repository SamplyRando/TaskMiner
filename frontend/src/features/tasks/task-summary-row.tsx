import { Lock } from "lucide-react";
import { Link } from "react-router-dom";

import {
  getBlockingDependencies,
  isTaskOverdue,
  taskPriorityLabels,
  taskPriorityTones,
} from "@/features/tasks/task-presentation";
import { describeDueDay } from "@/lib/format";
import { toneDotClasses } from "@/lib/tones";
import { cn } from "@/lib/utils";
import type { Task } from "@/types/task";

/** One line per task on the home page; opens the task itself. */
export function TaskSummaryRow({ task }: { task: Task }) {
  const isBlocked = getBlockingDependencies(task).length > 0;
  return (
    <li>
      <Link
        className="hover:bg-accent/50 flex items-center gap-3 px-4 py-2.5 transition-colors duration-150"
        to={`/app/tasks?task=${task.id}`}
      >
        <span
          className={cn(
            "size-2 shrink-0 rounded-full",
            toneDotClasses[taskPriorityTones[task.priority]],
          )}
        >
          <span className="sr-only">
            Priorité {taskPriorityLabels[task.priority].toLowerCase()}
          </span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">
            {task.title}
          </span>
          <span className="text-muted-foreground block truncate text-xs">
            {task.project_name}
            {" · "}
            {task.assigned_user_name ?? "Non attribuée"}
          </span>
        </span>
        {isBlocked ? (
          <span className="text-warning flex shrink-0 items-center gap-1 text-xs font-medium">
            <Lock aria-hidden="true" className="size-3.5" /> Bloquée
          </span>
        ) : null}
        {task.due_date ? (
          <span
            className={cn(
              "shrink-0 text-xs tabular-nums",
              isTaskOverdue(task)
                ? "text-destructive font-medium"
                : "text-muted-foreground",
            )}
          >
            {describeDueDay(task.due_date)}
          </span>
        ) : null}
      </Link>
    </li>
  );
}
