import { getLocalToday, toCalendarDay } from "@/lib/format";
import type { Project } from "@/types/project";

export const getProjectPercentage = (
  project: Pick<Project, "completed_task_count" | "task_count">,
): number => {
  const total = project.task_count ?? 0;
  return total === 0
    ? 0
    : Math.round(((project.completed_task_count ?? 0) / total) * 100);
};

/** A finished project is never late, whatever its date. */
export const isProjectLate = (project: Project): boolean => {
  const total = project.task_count ?? 0;
  const isDone = total > 0 && project.completed_task_count === total;
  return (
    !isDone &&
    project.due_date !== null &&
    toCalendarDay(project.due_date) < getLocalToday()
  );
};
