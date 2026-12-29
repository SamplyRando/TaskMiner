import { Check, Flag } from "lucide-react";

import { ProjectProgress } from "@/features/projects/project-progress";
import { getProjectPercentage } from "@/features/projects/project-stats";
import { isTaskCompleted } from "@/features/tasks/task-presentation";
import { formatCalendarDay, getLocalToday, toCalendarDay } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Project, ProjectMilestone } from "@/types/project";
import type { Task } from "@/types/task";

type ProjectOverviewProps = {
  project: Project;
  tasks: Task[];
};

export function ProjectOverview({ project, tasks }: ProjectOverviewProps) {
  const objectives = project.objectives ?? [];
  const milestones = project.milestones ?? [];

  return (
    <section
      aria-label="Vue d’ensemble du projet"
      className="bg-card rounded-card space-y-5 border p-4 shadow-xs sm:p-5"
    >
      <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:gap-8">
        <div className="space-y-2">
          <p className="text-muted-foreground text-xs font-medium">
            Avancement
          </p>
          <p className="text-2xl leading-none font-semibold tabular-nums">
            {getProjectPercentage(project)} %
          </p>
          <ProjectProgress className="max-w-md" project={project} />
        </div>
        <dl className="flex gap-8 text-sm sm:contents">
          <div>
            <dt className="text-muted-foreground text-xs font-medium">
              Démarrage
            </dt>
            <dd className="mt-1.5 font-medium whitespace-nowrap">
              {formatCalendarDay(project.start_date)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs font-medium">
              Livraison
            </dt>
            <dd className="mt-1.5 font-medium whitespace-nowrap">
              {formatCalendarDay(project.due_date)}
            </dd>
          </div>
        </dl>
      </div>
      {objectives.length > 0 ? (
        <div>
          <h2 className="text-muted-foreground text-xs font-medium">
            Objectifs
          </h2>
          <ul className="mt-1.5 grid gap-x-8 gap-y-1 text-sm leading-6 lg:grid-cols-2">
            {objectives.map((objective) => (
              <li className="flex items-start gap-2" key={objective}>
                <span
                  aria-hidden="true"
                  className="bg-brand mt-2.5 size-1.5 shrink-0 rounded-full"
                />
                <span className="min-w-0 break-words">{objective}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {milestones.length > 0 ? (
        <MilestoneTrack milestones={milestones} tasks={tasks} />
      ) : null}
    </section>
  );
}

/** The road to delivery: one stop per milestone, in order. */
function MilestoneTrack({
  milestones,
  tasks,
}: {
  milestones: ProjectMilestone[];
  tasks: Task[];
}) {
  const today = getLocalToday();
  return (
    <div>
      <h2 className="text-muted-foreground text-xs font-medium">Jalons</h2>
      <ol className="mt-2.5 grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]">
        {milestones.map((milestone) => {
          const own = tasks.filter(
            (task) => task.milestone_id === milestone.id,
          );
          const done = own.filter(isTaskCompleted).length;
          const isReached = own.length > 0 && done === own.length;
          const isLate =
            !isReached &&
            milestone.due_date !== null &&
            toCalendarDay(milestone.due_date) < today;
          const Icon = isReached ? Check : Flag;
          return (
            <li key={milestone.id}>
              <a
                className="group flex gap-2.5 sm:flex-col sm:gap-2"
                href={`#milestone-${milestone.id}`}
              >
                <span
                  className={cn(
                    "flex items-center gap-2",
                    "sm:after:bg-border sm:after:h-px sm:after:flex-1",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-6 shrink-0 items-center justify-center rounded-full border",
                      isReached
                        ? "border-success-border bg-success-subtle text-success"
                        : done > 0
                          ? "border-brand-border bg-brand-subtle text-brand"
                          : "bg-surface text-muted-foreground",
                    )}
                  >
                    <Icon aria-hidden="true" className="size-3.5" />
                  </span>
                </span>
                <span className="min-w-0 text-sm">
                  <span className="block font-medium break-words underline-offset-4 group-hover:underline">
                    {milestone.name}
                  </span>
                  <span
                    className={cn(
                      "block text-xs leading-5 tabular-nums",
                      isLate
                        ? "text-destructive font-medium"
                        : "text-muted-foreground",
                    )}
                  >
                    {isReached
                      ? "Atteint"
                      : `${formatCalendarDay(milestone.due_date, "short")}${isLate ? " (dépassé)" : ""}`}
                    {own.length > 0 && !isReached
                      ? ` · ${String(done)} / ${String(own.length)}`
                      : ""}
                  </span>
                </span>
              </a>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
