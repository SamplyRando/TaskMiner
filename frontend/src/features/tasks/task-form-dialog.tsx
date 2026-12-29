import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, X } from "lucide-react";
import { useEffect, useMemo, type ReactNode } from "react";
import {
  useFieldArray,
  useForm,
  useWatch,
  type Control,
  type UseFormRegister,
} from "react-hook-form";

import { DependencyPicker } from "@/components/dependency-picker";
import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useKanbanTasks } from "@/features/tasks/hooks";
import { type TaskFormValues, taskFormSchema } from "@/features/tasks/schemas";
import { taskPriorityLabels } from "@/features/tasks/task-presentation";
import { getMemberPrimaryLabel } from "@/features/workspaces/workspace-member-utils";
import { withoutLoops } from "@/lib/dependencies";
import { fromCalendarDay, toCalendarDay } from "@/lib/format";
import { firstFilled } from "@/lib/utils";
import { getProjectStatuses, type Project } from "@/types/project";
import { TASK_PRIORITIES, type Task, type TaskInput } from "@/types/task";
import type { AssignableWorkspaceMember } from "@/types/workspace";

export type TaskFormSubmission = {
  assignedUserId: string | null;
  data: TaskInput;
  projectId: string;
};

type TaskFormDialogProps = {
  defaultMilestoneId?: string | null;
  defaultProjectId?: string | null;
  error?: unknown;
  isPending: boolean;
  members: AssignableWorkspaceMember[];
  onOpenChange: (open: boolean) => void;
  onSubmit: (submission: TaskFormSubmission) => Promise<void>;
  open: boolean;
  projects: Project[];
  task?: Task | null;
};

const buildValues = (
  task: Task | null | undefined,
  projectId: string,
  milestoneId: string,
): TaskFormValues => ({
  assignedUserId: task?.assigned_user_id ?? "",
  dependencyIds: task?.dependency_ids ?? [],
  description: task?.description ?? "",
  dueDate: toCalendarDay(task?.due_date),
  estimatedHours: task?.estimated_hours ? String(task.estimated_hours) : "",
  milestoneId: task ? (task.milestone_id ?? "") : milestoneId,
  priority: task?.priority ?? "medium",
  projectId: task?.project_id ?? projectId,
  startDate: toCalendarDay(task?.start_date),
  status: task?.status ?? "todo",
  subtasks: (task?.subtasks ?? []).map((subtask) => ({
    isDone: subtask.is_done,
    title: subtask.title,
  })),
  title: task?.title ?? "",
});

export function TaskFormDialog(props: TaskFormDialogProps) {
  const { onOpenChange, open, task } = props;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {task ? "Modifier la tâche" : "Nouvelle tâche"}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {task
              ? "Mettez à jour les informations de cette tâche."
              : "Ajoutez une tâche à l’un de vos projets."}
          </DialogDescription>
        </DialogHeader>
        {open ? <TaskForm {...props} key={task?.id ?? "new"} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function TaskForm({
  defaultMilestoneId,
  defaultProjectId,
  error,
  isPending,
  members,
  onOpenChange,
  onSubmit,
  projects,
  task,
}: TaskFormDialogProps) {
  const form = useForm<TaskFormValues>({
    // Values are read once: a background refresh must not undo typing.
    defaultValues: buildValues(
      task,
      // Guessing among several projects would file the task in the wrong one.
      firstFilled(
        defaultProjectId,
        projects.length === 1 ? projects[0]?.id : null,
      ),
      defaultMilestoneId ?? "",
    ),
    mode: "onTouched",
    resolver: zodResolver(taskFormSchema),
  });
  const { errors } = form.formState;
  const projectId = useWatch({ control: form.control, name: "projectId" });
  const dependencyIds = useWatch({
    control: form.control,
    name: "dependencyIds",
  });
  const project = projects.find((item) => item.id === projectId);
  const statuses = getProjectStatuses(project);
  const milestones = project?.milestones ?? [];
  const projectTasks = useKanbanTasks(
    { project_id: projectId, sort: "position" },
    Boolean(projectId),
  );
  const dependencyOptions = useMemo(() => {
    const items = projectTasks.data?.items ?? [];
    const graph = new Map(
      items.map((item) => [item.id, item.dependency_ids ?? []]),
    );
    const allowed = new Set(
      withoutLoops(
        graph,
        task?.id ?? "new-task",
        items.map((item) => item.id),
      ),
    );
    return items.filter((item) => allowed.has(item.id));
  }, [projectTasks.data?.items, task?.id]);

  useEffect(() => {
    if (statuses.some((status) => status.key === form.getValues("status"))) {
      return;
    }
    form.setValue("status", statuses[0]?.key ?? "todo");
  }, [form, statuses]);

  const handleSubmit = form.handleSubmit(async (values) => {
    await onSubmit({
      assignedUserId: values.assignedUserId || null,
      data: {
        dependency_ids: values.dependencyIds,
        description: values.description.trim() || null,
        due_date: fromCalendarDay(values.dueDate),
        estimated_hours: values.estimatedHours
          ? Number(values.estimatedHours)
          : null,
        milestone_id: values.milestoneId || null,
        priority: values.priority,
        start_date: fromCalendarDay(values.startDate),
        status: values.status,
        subtasks: values.subtasks
          .map((subtask) => ({
            is_done: subtask.isDone,
            title: subtask.title.trim(),
          }))
          .filter((subtask) => subtask.title),
        title: values.title.trim(),
      },
      projectId: values.projectId,
    });
  });
  const projectField = form.register("projectId", {
    onChange: () => {
      // Milestones and prerequisites belong to one project.
      form.setValue("milestoneId", "");
      form.setValue("dependencyIds", []);
    },
  });

  return (
    <form className="space-y-4" noValidate onSubmit={handleSubmit}>
      <Field error={errors.title?.message} id="task-title" label="Titre">
        <Input
          aria-describedby={errors.title ? "task-title-error" : undefined}
          aria-invalid={Boolean(errors.title)}
          autoFocus
          id="task-title"
          {...form.register("title")}
        />
      </Field>
      <Field
        error={errors.description?.message}
        id="task-description"
        label="Description"
      >
        <Textarea
          id="task-description"
          rows={3}
          {...form.register("description")}
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        {task ? null : (
          <Field
            error={errors.projectId?.message}
            id="task-project"
            label="Projet"
          >
            <Select
              aria-invalid={Boolean(errors.projectId)}
              id="task-project"
              {...projectField}
            >
              <option value="">Sélectionner un projet</option>
              {projects.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field id="task-assigned" label="Responsable">
          <Select id="task-assigned" {...form.register("assignedUserId")}>
            <option value="">Non attribuée</option>
            {members.map((member) => (
              <option key={member.user_id} value={member.user_id}>
                {getMemberPrimaryLabel(member)}
              </option>
            ))}
            {task?.assigned_user_id &&
            !members.some(
              (member) => member.user_id === task.assigned_user_id,
            ) ? (
              <option value={task.assigned_user_id}>
                {task.assigned_user_name ?? "Responsable actuel"}
              </option>
            ) : null}
          </Select>
        </Field>
        <Field id="task-status" label="Statut">
          <Select id="task-status" {...form.register("status")}>
            {statuses.map((status) => (
              <option key={status.key} value={status.key}>
                {status.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="task-priority" label="Priorité">
          <Select id="task-priority" {...form.register("priority")}>
            {TASK_PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {taskPriorityLabels[priority]}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="task-start-date" label="Début">
          <Input
            id="task-start-date"
            type="date"
            {...form.register("startDate")}
          />
        </Field>
        <Field
          error={errors.dueDate?.message}
          id="task-due-date"
          label="Échéance"
        >
          <Input
            aria-describedby={
              errors.dueDate ? "task-due-date-error" : undefined
            }
            aria-invalid={Boolean(errors.dueDate)}
            id="task-due-date"
            type="date"
            {...form.register("dueDate")}
          />
        </Field>
        <Field
          error={errors.estimatedHours?.message}
          id="task-hours"
          label="Durée estimée (heures)"
        >
          <Input
            aria-invalid={Boolean(errors.estimatedHours)}
            id="task-hours"
            inputMode="numeric"
            {...form.register("estimatedHours")}
          />
        </Field>
        {milestones.length > 0 ? (
          <Field id="task-milestone" label="Jalon">
            <Select id="task-milestone" {...form.register("milestoneId")}>
              <option value="">Aucun</option>
              {milestones.map((milestone) => (
                <option key={milestone.id} value={milestone.id}>
                  {milestone.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
      </div>

      <SubtaskFields control={form.control} register={form.register} />

      {(projectTasks.data?.items.length ?? 0) > (task ? 1 : 0) ? (
        <DependencyPicker
          id="task-dependencies"
          label="À terminer avant cette tâche"
          onChange={(ids) => {
            form.setValue("dependencyIds", ids, { shouldDirty: true });
          }}
          options={dependencyOptions}
          value={dependencyIds}
        />
      ) : null}

      <FormError error={error} />

      <DialogFooter>
        <Button
          onClick={() => {
            onOpenChange(false);
          }}
          type="button"
          variant="outline"
        >
          Annuler
        </Button>
        <Button isLoading={isPending} type="submit">
          {task ? "Enregistrer" : "Créer la tâche"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function Field({
  children,
  error,
  id,
  label,
}: {
  children: ReactNode;
  error?: string | undefined;
  id: string;
  label: string;
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-sm font-medium" htmlFor={id}>
        {label}
      </label>
      {children}
      {error ? (
        <p className="text-destructive text-sm" id={`${id}-error`}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

function SubtaskFields({
  control,
  register,
}: {
  control: Control<TaskFormValues>;
  register: UseFormRegister<TaskFormValues>;
}) {
  const { append, fields, remove } = useFieldArray({
    control,
    name: "subtasks",
  });
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">Sous-tâches</legend>
      {fields.map((field, index) => (
        <div className="flex items-center gap-2" key={field.id}>
          <Checkbox
            aria-label={`Sous-tâche ${String(index + 1)} terminée`}
            {...register(`subtasks.${String(index) as `${number}`}.isDone`)}
          />
          <Input
            aria-label={`Sous-tâche ${String(index + 1)}`}
            className="flex-1"
            maxLength={255}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              append({ isDone: false, title: "" });
            }}
            {...register(`subtasks.${String(index) as `${number}`}.title`)}
          />
          <Button
            aria-label={`Retirer la sous-tâche ${String(index + 1)}`}
            className="text-muted-foreground"
            onClick={() => {
              remove(index);
            }}
            size="icon"
            type="button"
            variant="ghost"
          >
            <X aria-hidden="true" className="size-4" />
          </Button>
        </div>
      ))}
      <Button
        disabled={fields.length >= 50}
        onClick={() => {
          append({ isDone: false, title: "" });
        }}
        size="sm"
        type="button"
        variant="outline"
      >
        <Plus aria-hidden="true" className="size-4" />
        Ajouter une sous-tâche
      </Button>
    </fieldset>
  );
}
