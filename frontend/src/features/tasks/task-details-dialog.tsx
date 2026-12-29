import {
  CheckCircle2,
  Circle,
  MessageSquareText,
  Paperclip,
  Pencil,
} from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import { ApiError } from "@/api/client";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useTask } from "@/features/tasks/hooks";
import type { TaskActionHandlers } from "@/features/tasks/task-actions-menu";
import { describeBlocking } from "@/features/tasks/task-presentation";
import { TaskAssignee, TaskDueDate } from "@/features/tasks/task-indicators";
import {
  InlineTaskPriority,
  InlineTaskStatus,
} from "@/features/tasks/task-inline-fields";
import { formatCalendarDay } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ProjectTaskStatus } from "@/types/project";
import type { Task, TaskUpdate } from "@/types/task";

type TaskDetailsDialogProps = {
  canManage: boolean;
  currentUserId: string;
  handlers: TaskActionHandlers;
  onClose: () => void;
  onOpenTask: (taskId: string) => void;
  onUpdate: (task: Task, data: TaskUpdate) => Promise<void>;
  statuses: ProjectTaskStatus[];
  taskId: string | null;
};

export function TaskDetailsDialog({
  onClose,
  taskId,
  ...props
}: TaskDetailsDialogProps) {
  const query = useTask(taskId);
  const isMissing =
    query.error instanceof ApiError && query.error.status === 404;

  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      open={taskId !== null}
    >
      <DialogContent
        className="max-w-2xl focus-visible:outline-none"
        onOpenAutoFocus={(event) => {
          // Reading comes first: focus the sheet, not its close button.
          event.preventDefault();
          (event.currentTarget as HTMLElement).focus();
        }}
        {...(query.data ? {} : { "aria-describedby": undefined })}
      >
        {query.data ? (
          <TaskDetails {...props} task={query.data} />
        ) : (
          <>
            <DialogTitle className="sr-only">Détail de la tâche</DialogTitle>
            {isMissing ? (
              <EmptyState
                description="Elle a été supprimée, ou vous n’avez plus accès à son projet."
                title="Tâche introuvable"
              />
            ) : query.isError ? (
              <ErrorState
                error={query.error}
                onRetry={() => void query.refetch()}
              />
            ) : (
              <div
                aria-label="Chargement de la tâche"
                className="space-y-4"
                role="status"
              >
                <Skeleton className="h-7 w-2/3" />
                <Skeleton className="h-24" />
                <Skeleton className="h-32" />
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function TaskDetails({
  canManage,
  currentUserId,
  handlers,
  onOpenTask,
  onUpdate,
  statuses,
  task,
}: Omit<TaskDetailsDialogProps, "onClose" | "taskId"> & { task: Task }) {
  const blocking = describeBlocking(task);
  const subtasks = task.subtasks ?? [];
  const dependencies = task.dependencies ?? [];
  const doneCount = subtasks.filter((subtask) => subtask.is_done).length;

  return (
    <>
      <div className="space-y-1 pr-8">
        <DialogDescription>
          <Link
            className="hover:text-foreground underline-offset-4 hover:underline"
            to={`/app/projects/${task.project_id}`}
          >
            {task.project_name ?? "Projet"}
          </Link>
          {task.milestone_name ? ` · ${task.milestone_name}` : ""}
        </DialogDescription>
        <DialogTitle className="text-xl leading-snug font-semibold break-words">
          {task.title}
        </DialogTitle>
      </div>

      {blocking ? (
        <p className="border-warning-border bg-warning-subtle text-warning rounded-md border px-3 py-2 text-sm">
          <span className="font-semibold">Tâche bloquée.</span> {blocking}. Elle
          pourra démarrer dès que ce travail sera terminé.
        </p>
      ) : null}

      <dl className="grid grid-cols-2 gap-x-4 gap-y-4 rounded-md border p-4 text-sm sm:grid-cols-3">
        <Detail label="Statut">
          <InlineTaskStatus
            canManage={canManage}
            onUpdate={onUpdate}
            statuses={statuses}
            task={task}
          />
        </Detail>
        <Detail label="Priorité">
          <InlineTaskPriority
            canManage={canManage}
            onUpdate={onUpdate}
            task={task}
          />
        </Detail>
        <Detail label="Responsable">
          {canManage ? (
            <button
              aria-label="Changer le responsable"
              className="hover:text-foreground max-w-full cursor-pointer underline-offset-4 hover:underline"
              onClick={() => {
                handlers.onAssign(task);
              }}
              type="button"
            >
              <TaskAssignee currentUserId={currentUserId} task={task} />
            </button>
          ) : (
            <TaskAssignee currentUserId={currentUserId} task={task} />
          )}
        </Detail>
        <Detail label="Début">
          {formatCalendarDay(task.start_date, "medium")}
        </Detail>
        <Detail label="Échéance">
          {task.due_date ? (
            <span className="flex flex-col">
              {formatCalendarDay(task.due_date, "medium")}
              <TaskDueDate className="text-xs" task={task} />
            </span>
          ) : (
            "—"
          )}
        </Detail>
        <Detail label="Durée estimée">
          {task.estimated_hours ? `${String(task.estimated_hours)} h` : "—"}
        </Detail>
      </dl>

      {task.description ? (
        <p className="text-sm leading-6 break-words whitespace-pre-wrap">
          {task.description}
        </p>
      ) : null}

      {subtasks.length > 0 ? (
        <section aria-labelledby="task-subtasks">
          <h3 className="text-sm font-semibold" id="task-subtasks">
            Sous-tâches{" "}
            <span className="text-muted-foreground font-normal tabular-nums">
              {doneCount} / {subtasks.length}
            </span>
          </h3>
          <ul className="mt-2 space-y-1">
            {subtasks.map((subtask) => (
              <li key={subtask.id}>
                <label className="hover:bg-accent/50 -mx-2 flex cursor-pointer items-start gap-2.5 rounded-md px-2 py-1.5 text-sm">
                  <Checkbox
                    checked={subtask.is_done}
                    className="mt-0.5"
                    disabled={!canManage}
                    onChange={() => {
                      void onUpdate(task, {
                        subtasks: subtasks.map((item) => ({
                          is_done:
                            item.id === subtask.id
                              ? !item.is_done
                              : item.is_done,
                          title: item.title,
                        })),
                      }).catch(() => undefined);
                    }}
                  />
                  <span
                    className={cn(
                      "min-w-0 break-words",
                      subtask.is_done && "text-muted-foreground line-through",
                    )}
                  >
                    {subtask.title}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {dependencies.length > 0 ? (
        <section aria-labelledby="task-prerequisites">
          <h3 className="text-sm font-semibold" id="task-prerequisites">
            À terminer avant
          </h3>
          <ul className="mt-2 space-y-1">
            {dependencies.map((dependency) => {
              const Icon = dependency.status_is_completed
                ? CheckCircle2
                : Circle;
              return (
                <li key={dependency.id}>
                  <button
                    className="hover:bg-accent/50 -mx-2 flex w-[calc(100%+1rem)] cursor-pointer items-start gap-2.5 rounded-md px-2 py-1.5 text-left text-sm"
                    onClick={() => {
                      onOpenTask(dependency.id);
                    }}
                    type="button"
                  >
                    <Icon
                      aria-hidden="true"
                      className={cn(
                        "mt-0.5 size-4 shrink-0",
                        dependency.status_is_completed
                          ? "text-success"
                          : "text-warning",
                      )}
                    />
                    <span className="min-w-0 flex-1 break-words">
                      {dependency.title}
                    </span>
                    <span className="text-muted-foreground shrink-0 text-xs leading-5">
                      {dependency.status_label}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <div className="flex flex-wrap gap-2 border-t pt-4">
        {canManage ? (
          <Button
            onClick={() => {
              handlers.onEdit(task);
            }}
            size="sm"
            type="button"
          >
            <Pencil aria-hidden="true" className="size-4" />
            Modifier
          </Button>
        ) : null}
        <Button
          onClick={() => {
            handlers.onComments(task);
          }}
          size="sm"
          type="button"
          variant="outline"
        >
          <MessageSquareText aria-hidden="true" className="size-4" />
          Commentaires
        </Button>
        <Button
          onClick={() => {
            handlers.onAttachments(task);
          }}
          size="sm"
          type="button"
          variant="outline"
        >
          <Paperclip aria-hidden="true" className="size-4" />
          Pièces jointes
        </Button>
      </div>
    </>
  );
}

function Detail({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground mb-1 text-xs font-medium">
        {label}
      </dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}
