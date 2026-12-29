import {
  CalendarDays,
  ChevronDown,
  Clock3,
  Link2,
  ListChecks,
  UserRound,
} from "lucide-react";
import type { ChangeEvent } from "react";
import type { FieldErrors, UseFormRegister } from "react-hook-form";

import {
  DependencyPicker,
  type DependencyOption,
} from "@/components/dependency-picker";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { splitLines, type AIPlanReviewValues } from "@/features/ai/schemas";
import { taskPriorityLabels } from "@/features/tasks/task-presentation";
import { getMemberPrimaryLabel } from "@/features/workspaces/workspace-member-utils";
import { formatCalendarDay } from "@/lib/format";
import { cn } from "@/lib/utils";
import { TASK_PRIORITIES, type TaskPriority } from "@/types/task";
import type { AssignableWorkspaceMember } from "@/types/workspace";

type ReviewTask = AIPlanReviewValues["tasks"][number];

type AITaskReviewCardProps = {
  dependencyOptions: DependencyOption[];
  errors: FieldErrors<ReviewTask> | undefined;
  expanded: boolean;
  index: number;
  members: AssignableWorkspaceMember[];
  milestoneNames: string[];
  onAssigneeChange: (userId: string | null) => void;
  onDependenciesChange: (orders: number[]) => void;
  onPriorityChange: (priority: TaskPriority) => void;
  onToggle: () => void;
  /** Prerequisites still selected, in words. */
  prerequisites: string[];
  register: UseFormRegister<AIPlanReviewValues>;
  task: ReviewTask;
};

const formatRange = (task: ReviewTask): string => {
  if (!task.dueDate) return "Sans date";
  return task.startDate && task.startDate !== task.dueDate
    ? `${formatCalendarDay(task.startDate, "short")} → ${formatCalendarDay(task.dueDate, "short")}`
    : formatCalendarDay(task.dueDate, "short");
};

export function AITaskReviewCard({
  dependencyOptions,
  errors,
  expanded,
  index,
  members,
  milestoneNames,
  onAssigneeChange,
  onDependenciesChange,
  onPriorityChange,
  onToggle,
  prerequisites,
  register,
  task,
}: AITaskReviewCardProps) {
  const id = `ai-review-task-${String(task.sourceOrder)}`;
  const path = <Field extends keyof ReviewTask>(
    field: Field,
  ): `tasks.${number}.${Field}` =>
    `tasks.${String(index)}.${field}` as `tasks.${number}.${Field}`;
  // Two selects, one per layout: registering both would let the hidden one
  // overwrite the choice made in the other.
  const changePriority = (event: ChangeEvent<HTMLSelectElement>) => {
    onPriorityChange(event.target.value as TaskPriority);
  };
  const title = task.title.trim() || "Tâche sans titre";
  const stepCount = splitLines(task.subtasks).length;
  const assignee = members.find(
    (member) => member.user_id === task.assignedUserId,
  );

  return (
    <li className={cn("bg-card", !task.selected && "opacity-60")} id={id}>
      <div className="flex min-w-0 items-start gap-3 px-4 py-3">
        <Checkbox
          aria-label={`Garder la tâche ${title}`}
          className="mt-1"
          {...register(path("selected"))}
        />
        <div className="min-w-0 flex-1">
          <p
            className={cn(
              "text-sm leading-6 font-medium break-words",
              !task.selected && "line-through",
            )}
          >
            {title}
          </p>
          <div className="text-muted-foreground mt-0.5 flex flex-wrap gap-x-3.5 gap-y-1 text-xs leading-5">
            <span className="flex items-center gap-1 tabular-nums">
              <CalendarDays aria-hidden="true" className="size-3.5" />
              {formatRange(task)}
            </span>
            {task.estimatedHours ? (
              <span className="flex items-center gap-1 tabular-nums">
                <Clock3 aria-hidden="true" className="size-3.5" />
                {task.estimatedHours} h
              </span>
            ) : null}
            {stepCount > 0 ? (
              <span className="flex items-center gap-1">
                <ListChecks aria-hidden="true" className="size-3.5" />
                {stepCount} sous-tâche{stepCount > 1 ? "s" : ""}
              </span>
            ) : null}
            {task.assignedUserId ? (
              <span className="flex items-center gap-1">
                <UserRound aria-hidden="true" className="size-3.5" />
                {assignee ? getMemberPrimaryLabel(assignee) : "Membre"}
              </span>
            ) : null}
            {prerequisites.length > 0 ? (
              <span className="flex min-w-0 items-start gap-1">
                <Link2
                  aria-hidden="true"
                  className="mt-0.5 size-3.5 shrink-0"
                />
                <span className="min-w-0 break-words">
                  Après {prerequisites.join(", ")}
                </span>
              </span>
            ) : null}
          </div>
        </div>
        <Select
          aria-label={`Priorité de ${title}`}
          className="h-8 w-28 shrink-0 max-sm:hidden"
          disabled={!task.selected}
          onChange={changePriority}
          value={task.priority}
        >
          {TASK_PRIORITIES.map((priority) => (
            <option key={priority} value={priority}>
              {taskPriorityLabels[priority]}
            </option>
          ))}
        </Select>
        <button
          aria-controls={`${id}-details`}
          aria-expanded={expanded}
          aria-label={`Modifier ${title}`}
          className="text-muted-foreground hover:bg-accent hover:text-foreground flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors duration-150"
          onClick={onToggle}
          type="button"
        >
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "size-4 transition-transform duration-150 motion-reduce:transition-none",
              expanded && "rotate-180",
            )}
          />
        </button>
      </div>

      {expanded ? (
        <fieldset
          className="bg-surface-sunken/60 grid gap-4 border-t px-4 py-4 sm:grid-cols-6"
          disabled={!task.selected}
          id={`${id}-details`}
        >
          <legend className="sr-only">Modifier la tâche {title}</legend>
          <div className="space-y-1.5 sm:col-span-6">
            <label className="text-label" htmlFor={`${id}-title`}>
              Titre
            </label>
            <Input
              aria-invalid={Boolean(errors?.title)}
              id={`${id}-title`}
              {...register(path("title"))}
            />
            <FieldMessage message={errors?.title?.message} />
          </div>
          <div className="space-y-1.5 sm:col-span-3">
            <label className="text-label" htmlFor={`${id}-description`}>
              Description
            </label>
            <Textarea
              id={`${id}-description`}
              rows={5}
              {...register(path("description"))}
            />
            <FieldMessage message={errors?.description?.message} />
          </div>
          <div className="space-y-1.5 sm:col-span-3">
            <label className="text-label" htmlFor={`${id}-subtasks`}>
              Sous-tâches (une par ligne)
            </label>
            <Textarea
              id={`${id}-subtasks`}
              rows={5}
              {...register(path("subtasks"))}
            />
            <FieldMessage message={errors?.subtasks?.message} />
          </div>
          <div className="space-y-1.5 sm:hidden">
            <label className="text-label" htmlFor={`${id}-priority`}>
              Priorité
            </label>
            <Select
              id={`${id}-priority`}
              onChange={changePriority}
              value={task.priority}
            >
              {TASK_PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  {taskPriorityLabels[priority]}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <label className="text-label" htmlFor={`${id}-start`}>
              Début
            </label>
            <Input
              id={`${id}-start`}
              type="date"
              {...register(path("startDate"))}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <label className="text-label" htmlFor={`${id}-due`}>
              Échéance
            </label>
            <Input
              aria-invalid={Boolean(errors?.dueDate)}
              id={`${id}-due`}
              type="date"
              {...register(path("dueDate"))}
            />
            <FieldMessage message={errors?.dueDate?.message} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <label className="text-label" htmlFor={`${id}-hours`}>
              Durée estimée (heures)
            </label>
            <Input
              aria-invalid={Boolean(errors?.estimatedHours)}
              id={`${id}-hours`}
              inputMode="numeric"
              {...register(path("estimatedHours"))}
            />
            <FieldMessage message={errors?.estimatedHours?.message} />
          </div>
          <div className="space-y-1.5 sm:col-span-3">
            <label className="text-label" htmlFor={`${id}-milestone`}>
              Jalon
            </label>
            <Select id={`${id}-milestone`} {...register(path("milestone"))}>
              <option value="">Aucun</option>
              {milestoneNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-3">
            <label className="text-label" htmlFor={`${id}-assignee`}>
              Responsable
            </label>
            <Select
              id={`${id}-assignee`}
              onChange={(event) => {
                onAssigneeChange(event.target.value || null);
              }}
              value={task.assignedUserId ?? ""}
            >
              <option value="">Non attribuée</option>
              {members.map((member) => (
                <option key={member.user_id} value={member.user_id}>
                  {getMemberPrimaryLabel(member)}
                </option>
              ))}
            </Select>
          </div>
          <div className="sm:col-span-6">
            <DependencyPicker
              id={`${id}-dependencies`}
              label="À terminer avant"
              onChange={(ids) => {
                onDependenciesChange(ids.map(Number));
              }}
              options={dependencyOptions}
              value={task.dependsOn.map(String)}
            />
          </div>
        </fieldset>
      ) : null}
    </li>
  );
}

function FieldMessage({ message }: { message: string | undefined }) {
  return message ? (
    <p className="text-destructive text-sm" role="alert">
      {message}
    </p>
  ) : null;
}
