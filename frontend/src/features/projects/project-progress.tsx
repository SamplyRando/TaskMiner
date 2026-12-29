import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { getProjectPercentage } from "@/features/projects/project-stats";
import type { Project } from "@/types/project";

type ProjectProgressProps = {
  className?: string;
  project: Pick<Project, "completed_task_count" | "name" | "task_count">;
};

export function ProjectProgress({ className, project }: ProjectProgressProps) {
  const total = project.task_count ?? 0;
  const done = project.completed_task_count ?? 0;
  if (total === 0) {
    return (
      <span className={cn("text-muted-foreground block text-xs", className)}>
        Aucune tâche
      </span>
    );
  }
  const percentage = getProjectPercentage(project);
  return (
    <span className={cn("flex items-center gap-3", className)}>
      <Progress
        aria-label={`Progression de ${project.name}`}
        className="h-1.5 flex-1"
        {...(done === total ? { indicatorClassName: "bg-success" } : {})}
        value={percentage}
      />
      <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
        {done} / {total} tâche{total > 1 ? "s" : ""}
      </span>
    </span>
  );
}
