import { Link } from "react-router-dom";

import {
  ProjectActionsMenu,
  type ProjectActionHandlers,
} from "@/features/projects/project-actions-menu";
import { ProjectProgress } from "@/features/projects/project-progress";
import { isProjectLate } from "@/features/projects/project-stats";
import { formatCalendarDay } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Project } from "@/types/project";

export type ProjectRowOptions = {
  canManage: boolean;
  handlers: ProjectActionHandlers;
};

export function ProjectDueDate({ project }: { project: Project }) {
  const isLate = isProjectLate(project);
  return (
    <span
      className={cn(
        "text-sm whitespace-nowrap tabular-nums",
        isLate ? "text-destructive font-medium" : "text-muted-foreground",
      )}
    >
      {project.due_date
        ? `${formatCalendarDay(project.due_date)}${isLate ? " (dépassée)" : ""}`
        : "Sans échéance"}
    </span>
  );
}

export function ProjectName({ project }: { project: Project }) {
  return (
    <div className="min-w-0">
      <Link
        className="font-medium break-words underline-offset-4 hover:underline"
        to={`/app/projects/${project.id}`}
      >
        {project.name}
      </Link>
      {project.description ? (
        <p className="text-muted-foreground line-clamp-1 text-sm">
          {project.description}
        </p>
      ) : null}
    </div>
  );
}

export function ProjectMobileRow({
  canManage,
  handlers,
  project,
}: ProjectRowOptions & { project: Project }) {
  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <ProjectName project={project} />
        {canManage ? (
          <div className="-mt-2 -mr-2 shrink-0">
            <ProjectActionsMenu handlers={handlers} project={project} />
          </div>
        ) : null}
      </div>
      <ProjectProgress project={project} />
      <ProjectDueDate project={project} />
    </div>
  );
}
