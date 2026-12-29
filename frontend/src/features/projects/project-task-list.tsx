import { Flag, Pencil, Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  TaskActionsMenu,
  type TaskActionHandlers,
} from "@/features/tasks/task-actions-menu";

import { TaskAssignee, TaskDueDate } from "@/features/tasks/task-indicators";
import { TaskTitle } from "@/features/tasks/task-row";
import {
  InlineTaskPriority,
  InlineTaskStatus,
} from "@/features/tasks/task-inline-fields";
import { isTaskCompleted } from "@/features/tasks/task-presentation";
import { formatCalendarDay } from "@/lib/format";
import { cn, firstFilled } from "@/lib/utils";
import {
  getProjectStatuses,
  type Project,
  type ProjectMilestone,
} from "@/types/project";
import type { Task, TaskUpdate } from "@/types/task";

type ProjectTaskListProps = {
  canManageProject: boolean;
  canManageTasks: boolean;
  currentUserId: string;
  handlers: TaskActionHandlers;
  onCreateTask: (milestoneId: string | null) => void;
  onDeleteMilestone: (milestone: ProjectMilestone) => void;
  onEditMilestone: (milestone: ProjectMilestone) => void;
  onUpdate: (task: Task, data: TaskUpdate) => Promise<void>;
  project: Project;
  tasks: Task[];
};

/** Tasks in the order of the plan, under the milestone they lead to. */
export function ProjectTaskList({
  canManageProject,
  canManageTasks,
  currentUserId,
  handlers,
  onCreateTask,
  onDeleteMilestone,
  onEditMilestone,
  onUpdate,
  project,
  tasks,
}: ProjectTaskListProps) {
  const milestones = project.milestones ?? [];
  const known = new Set(milestones.map(({ id }) => id));
  const loose = tasks.filter(
    (task) => !task.milestone_id || !known.has(task.milestone_id),
  );
  const statuses = getProjectStatuses(project);
  const sections: {
    id: string;
    milestone: ProjectMilestone | null;
    rows: Task[];
  }[] = [
    ...milestones.map((milestone) => ({
      id: milestone.id,
      milestone,
      rows: tasks.filter((task) => task.milestone_id === milestone.id),
    })),
    ...(loose.length > 0 ? [{ id: "none", milestone: null, rows: loose }] : []),
  ];

  return (
    <div className="space-y-6">
      {sections.map(({ id, milestone, rows }) => {
        const done = rows.filter(isTaskCompleted).length;
        const title = milestone
          ? firstFilled(milestone.phase, milestone.name)
          : milestones.length > 0
            ? "Sans jalon"
            : "Tâches";
        return (
          <section
            aria-labelledby={`milestone-title-${id}`}
            className="scroll-mt-20"
            id={`milestone-${id}`}
            key={id}
          >
            <div className="mb-2 flex flex-wrap items-end justify-between gap-x-4 gap-y-1 px-1">
              <div className="min-w-0">
                <h2
                  className="font-semibold break-words"
                  id={`milestone-title-${id}`}
                >
                  {title}{" "}
                  <span className="text-muted-foreground text-sm font-normal tabular-nums">
                    {done} / {rows.length}
                  </span>
                </h2>
                {milestone && (milestone.phase || milestone.due_date) ? (
                  <p className="text-muted-foreground flex items-start gap-1.5 text-sm">
                    <Flag
                      aria-hidden="true"
                      className="text-brand mt-0.75 size-3.5 shrink-0"
                    />
                    <span className="min-w-0 break-words">
                      {milestone.phase ? milestone.name : "Jalon"}
                      {milestone.due_date
                        ? `, le ${formatCalendarDay(milestone.due_date, "short")}`
                        : ""}
                    </span>
                  </p>
                ) : null}
                {milestone?.description ? (
                  <p className="text-muted-foreground mt-0.5 max-w-2xl text-sm break-words">
                    {milestone.description}
                  </p>
                ) : null}
              </div>
              <div className="flex shrink-0 items-center">
                {canManageTasks ? (
                  <Button
                    aria-label={`Ajouter une tâche dans ${title}`}
                    className="text-muted-foreground hover:text-foreground"
                    onClick={() => {
                      onCreateTask(milestone?.id ?? null);
                    }}
                    size="sm"
                    type="button"
                    variant="ghost"
                  >
                    <Plus aria-hidden="true" className="size-4" />
                    Tâche
                  </Button>
                ) : null}
                {canManageProject && milestone ? (
                  <>
                    <Button
                      aria-label={`Modifier le jalon ${milestone.name}`}
                      className="text-muted-foreground hover:text-foreground size-8"
                      onClick={() => {
                        onEditMilestone(milestone);
                      }}
                      size="icon"
                      type="button"
                      variant="ghost"
                    >
                      <Pencil aria-hidden="true" className="size-3.5" />
                    </Button>
                    <Button
                      aria-label={`Supprimer le jalon ${milestone.name}`}
                      className="text-muted-foreground hover:text-destructive size-8"
                      onClick={() => {
                        onDeleteMilestone(milestone);
                      }}
                      size="icon"
                      type="button"
                      variant="ghost"
                    >
                      <Trash2 aria-hidden="true" className="size-3.5" />
                    </Button>
                  </>
                ) : null}
              </div>
            </div>
            {rows.length === 0 ? (
              <p className="text-muted-foreground rounded-card border border-dashed px-4 py-3 text-sm">
                Aucune tâche pour ce jalon.
              </p>
            ) : (
              <ul className="bg-card rounded-card divide-y border shadow-xs">
                {rows.map((task) => (
                  <li
                    className={cn(
                      "grid gap-x-4 gap-y-1 px-4 py-2.5 lg:grid-cols-[minmax(0,1fr)_9rem_8rem_auto_auto_auto] lg:items-center",
                      isTaskCompleted(task) && "opacity-70",
                    )}
                    key={task.id}
                  >
                    <div className="flex min-w-0 items-start justify-between gap-2">
                      <TaskTitle onOpen={handlers.onOpen} task={task} />
                      <TaskActionsMenu
                        canManage={canManageTasks}
                        className="-mt-1.5 -mr-2 shrink-0 lg:hidden"
                        handlers={handlers}
                        task={task}
                      />
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs lg:contents">
                      <TaskAssignee currentUserId={currentUserId} task={task} />
                      <TaskDueDate task={task} />
                    </div>
                    <div className="-ml-2.5 flex flex-wrap gap-1 lg:contents">
                      <InlineTaskStatus
                        canManage={canManageTasks}
                        onUpdate={onUpdate}
                        statuses={statuses}
                        task={task}
                      />
                      <InlineTaskPriority
                        canManage={canManageTasks}
                        onUpdate={onUpdate}
                        task={task}
                      />
                    </div>
                    <TaskActionsMenu
                      canManage={canManageTasks}
                      className="max-lg:hidden"
                      handlers={handlers}
                      task={task}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
