import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertTriangle,
  CalendarClock,
  Flag,
  MessageCircleQuestion,
  RefreshCw,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";

import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  applySchedule,
  buildApplyRequest,
  buildReviewValues,
  buildScheduleRequest,
  findChronologyIssues,
  getReviewGraph,
} from "@/features/ai/ai-review-values";
import { AITaskReviewCard } from "@/features/ai/ai-task-review-card";
import { getAIApplyErrorMessage } from "@/features/ai/error-message";
import { useScheduleProjectPlan } from "@/features/ai/hooks";
import {
  aiPlanReviewDraftSchema,
  aiPlanReviewSchema,
  type AIPlanReviewValues,
} from "@/features/ai/schemas";
import { resolveDependencies, withoutLoops } from "@/lib/dependencies";
import { formatCalendarDay } from "@/lib/format";
import { firstFilled } from "@/lib/utils";
import { useAIDraftStore, type AIDraft } from "@/store/ai-draft-store";
import type { AIApplyProjectPlanRequest } from "@/types/ai";
import type { AssignableWorkspaceMember } from "@/types/workspace";

type AIProjectPlanProps = {
  draft: AIDraft;
  error: unknown;
  isPending: boolean;
  members?: AssignableWorkspaceMember[];
  onApply: (request: AIApplyProjectPlanRequest) => Promise<void>;
  onDiscard: () => void;
  onEditBrief: () => void;
};

const plural = (count: number, word: string): string =>
  `${String(count)} ${word}${count > 1 ? "s" : ""}`;

/** Editable proposal: nothing exists in TaskMiner until it is submitted. */
export function AIProjectPlan({
  draft,
  error,
  isPending,
  members = [],
  onApply,
  onDiscard,
  onEditBrief,
}: AIProjectPlanProps) {
  const { plan } = draft;
  const saveReview = useAIDraftStore((state) => state.saveReview);
  const saveSchedule = useAIDraftStore((state) => state.saveSchedule);
  const submissionLock = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [keepsDeadline, setKeepsDeadline] = useState(false);
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set());
  const schedulePlan = useScheduleProjectPlan();
  const form = useForm<AIPlanReviewValues>({
    defaultValues: draft.reviewValues ?? buildReviewValues(draft),
    mode: "onChange",
    resolver: zodResolver(aiPlanReviewSchema),
  });
  const { errors } = form.formState;
  const values = useWatch({ control: form.control });
  const tasks = useWatch({ control: form.control, name: "tasks" });
  const milestones = useWatch({ control: form.control, name: "milestones" });
  const targetDate = useWatch({ control: form.control, name: "targetDate" });
  const lastSaved = useRef<string | null>(null);

  useEffect(() => {
    const parsed = aiPlanReviewDraftSchema.safeParse(values);
    if (!parsed.success) return;
    const serialized = JSON.stringify(parsed.data);
    if (serialized === lastSaved.current) return;
    lastSaved.current = serialized;
    saveReview(parsed.data);
  }, [saveReview, values]);

  const graph = useMemo(() => getReviewGraph(tasks), [tasks]);
  const selected = tasks.filter((task) => task.selected);
  const selectedOrders = new Set(selected.map((task) => task.sourceOrder));
  const titles = new Map(
    tasks.map((task) => [task.sourceOrder, task.title.trim() || "Sans titre"]),
  );
  const issues = findChronologyIssues(tasks);
  const totalHours = selected.reduce(
    (total, task) => total + (Number.parseInt(task.estimatedHours, 10) || 0),
    0,
  );
  const lastDay = selected.reduce(
    (latest, { dueDate }) => (dueDate > latest ? dueDate : latest),
    "",
  );
  const { schedule } = plan;
  const skippedHolidays = schedule?.holidays ?? [];
  const alternative = schedule?.suggested_target_date ?? null;
  const isTooTight =
    schedule !== null &&
    schedule !== undefined &&
    !schedule.feasible &&
    targetDate === (schedule.requested_target_date ?? "");
  const isApplying = isPending || isSubmitting;
  const milestoneNames = milestones.map(({ name }) => name);
  const sections = [
    ...milestones.map((milestone) => ({
      key: milestone.name,
      milestone,
      rows: tasks
        .map((task, index) => ({ index, task }))
        .filter(({ task }) => task.milestone === milestone.name),
    })),
    {
      key: "none",
      milestone: null,
      rows: tasks
        .map((task, index) => ({ index, task }))
        .filter(({ task }) => !milestoneNames.includes(task.milestone)),
    },
  ].filter(({ rows }) => rows.length > 0);

  const reschedule = async (nextTarget: string) => {
    const current = form.getValues();
    try {
      const response = await schedulePlan.mutateAsync(
        buildScheduleRequest(current, draft, nextTarget),
      );
      form.reset(applySchedule(current, response), { keepDefaultValues: true });
      saveSchedule(response.schedule);
      setKeepsDeadline(false);
    } catch {
      // The mutation keeps the error, shown next to the dates.
    }
  };

  const openTask = (order: number) => {
    setExpanded((current) => new Set(current).add(order));
    window.requestAnimationFrame(() => {
      document
        .getElementById(`ai-review-task-${String(order)}`)
        ?.scrollIntoView({ block: "center" });
    });
  };

  const submit = form.handleSubmit(
    async (reviewed) => {
      setIsSubmitting(true);
      try {
        await onApply(buildApplyRequest(reviewed, draft));
      } catch {
        // The mutation keeps the error, shown above the action.
      } finally {
        setIsSubmitting(false);
      }
    },
    (invalid) => {
      const index = invalid.tasks?.findIndex?.(Boolean) ?? -1;
      const task = index >= 0 ? form.getValues("tasks")[index] : undefined;
      if (task) openTask(task.sourceOrder);
    },
  );

  return (
    <form
      aria-labelledby="ai-plan-title"
      className="brand-scope space-y-6"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        // Validation is asynchronous: a double click must not send twice.
        if (submissionLock.current) return;
        submissionLock.current = true;
        void submit().finally(() => {
          submissionLock.current = false;
        });
      }}
    >
      <header>
        <p className="text-label text-brand">
          Proposition à relire. Rien n’est encore créé.
        </p>
        <h1 className="text-page-title mt-1" id="ai-plan-title">
          {draft.projectName
            ? `Nouvelles tâches pour « ${draft.projectName} »`
            : "Relisez votre plan de travail"}
        </h1>
      </header>

      {draft.projectId === null ? (
        <section
          aria-label="Présentation du projet"
          className="bg-card rounded-card grid gap-4 border p-4 shadow-xs sm:p-5 lg:grid-cols-2"
        >
          <div className="space-y-1.5 lg:col-span-2">
            <label className="text-label" htmlFor="ai-project-name">
              Nom du projet
            </label>
            <Input
              aria-invalid={Boolean(errors.projectName)}
              className="h-11 text-base font-semibold"
              id="ai-project-name"
              {...form.register("projectName")}
            />
            {errors.projectName ? (
              <p className="text-destructive text-sm" role="alert">
                {errors.projectName.message}
              </p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <label className="text-label" htmlFor="ai-project-description">
              Description
            </label>
            <Textarea
              id="ai-project-description"
              rows={4}
              {...form.register("projectDescription")}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-label" htmlFor="ai-project-objectives">
              Objectifs (un par ligne)
            </label>
            <Textarea
              aria-invalid={Boolean(errors.objectives)}
              id="ai-project-objectives"
              rows={4}
              {...form.register("objectives")}
            />
            {errors.objectives ? (
              <p className="text-destructive text-sm" role="alert">
                {errors.objectives.message}
              </p>
            ) : null}
          </div>
        </section>
      ) : null}

      {isTooTight && !keepsDeadline ? (
        <section
          aria-label="Délai à vérifier"
          className="border-warning-border bg-warning-subtle rounded-card border p-4"
          role="status"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              aria-hidden="true"
              className="text-warning mt-0.5 size-5 shrink-0"
            />
            <div className="min-w-0 space-y-3">
              <div>
                <h2 className="font-semibold">
                  Le délai demandé paraît trop court
                </h2>
                <p className="mt-1 text-sm leading-6">
                  Ce plan représente environ{" "}
                  {plural(schedule.total_estimated_hours, "heure")} de travail,
                  soit {plural(schedule.working_days_needed, "jour")} ouvré
                  {schedule.working_days_needed > 1 ? "s" : ""}
                  {schedule.team_size > 1
                    ? ` pour ${String(schedule.team_size)} personnes`
                    : " pour une personne"}
                  .{" "}
                  {schedule.working_days_available !== null
                    ? `Il en reste ${String(schedule.working_days_available)} avant le ${formatCalendarDay(targetDate, "long")}.`
                    : ""}
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                {alternative ? (
                  <Button
                    isLoading={schedulePlan.isPending}
                    onClick={() => void reschedule(alternative)}
                    size="sm"
                    type="button"
                  >
                    Livrer le {formatCalendarDay(alternative, "long")}
                  </Button>
                ) : null}
                <Button
                  onClick={() => {
                    setKeepsDeadline(true);
                  }}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  Garder ma date
                </Button>
              </div>
              <p className="text-muted-foreground text-xs">
                Vous pouvez aussi décocher des tâches, puis recalculer les
                dates.
              </p>
            </div>
          </div>
        </section>
      ) : null}

      {(plan.questions?.length ?? 0) > 0 ? (
        <section
          aria-labelledby="ai-questions-title"
          className="border-info-border bg-info-subtle rounded-card border p-4"
        >
          <div className="flex items-start gap-3">
            <MessageCircleQuestion
              aria-hidden="true"
              className="text-info mt-0.5 size-5 shrink-0"
            />
            <div>
              <h2 className="font-semibold" id="ai-questions-title">
                Pour un plan plus précis
              </h2>
              <ul className="mt-1 list-disc space-y-1 pl-4 text-sm leading-6">
                {plan.questions?.map((question) => (
                  <li key={question}>{question}</li>
                ))}
              </ul>
              <Button
                className="mt-2 px-0"
                onClick={onEditBrief}
                size="sm"
                type="button"
                variant="link"
              >
                Compléter mon brief
              </Button>
            </div>
          </div>
        </section>
      ) : null}

      <section
        aria-labelledby="ai-schedule-title"
        className="bg-card rounded-card border p-4 shadow-xs sm:p-5"
      >
        <h2 className="sr-only" id="ai-schedule-title">
          Calendrier
        </h2>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <div className="space-y-1.5">
            <label className="text-label" htmlFor="ai-start-date">
              Démarrage
            </label>
            <Input
              id="ai-start-date"
              type="date"
              {...form.register("startDate")}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-label" htmlFor="ai-target-date">
              Livraison attendue
            </label>
            <Input
              aria-invalid={Boolean(errors.targetDate)}
              id="ai-target-date"
              type="date"
              {...form.register("targetDate")}
            />
          </div>
          <Button
            disabled={selected.length === 0 || Boolean(errors.targetDate)}
            isLoading={schedulePlan.isPending}
            onClick={() => void reschedule(form.getValues("targetDate"))}
            type="button"
            variant="outline"
          >
            <RefreshCw aria-hidden="true" className="size-4" />
            Recalculer les dates
          </Button>
          <p className="text-muted-foreground text-sm sm:ml-auto sm:text-right">
            {totalHours > 0 ? `≈ ${String(totalHours)} h de travail` : null}
            {lastDay ? (
              <span className="text-foreground block font-medium">
                Fin prévue le {formatCalendarDay(lastDay, "long")}
              </span>
            ) : null}
          </p>
        </div>
        {errors.targetDate ? (
          <p className="text-destructive mt-2 text-sm" role="alert">
            {errors.targetDate.message}
          </p>
        ) : null}
        <label className="text-muted-foreground mt-3 flex w-fit cursor-pointer items-start gap-2.5 text-sm leading-6">
          <Checkbox
            className="mt-1"
            {...form.register("skipsHolidays", {
              onChange: () => void reschedule(form.getValues("targetDate")),
            })}
          />
          <span>
            Éviter les jours fériés français
            {skippedHolidays.length > 0
              ? ` (${skippedHolidays.map((day) => formatCalendarDay(day, "short")).join(", ")})`
              : ""}
          </span>
        </label>
        <div className="mt-3 empty:hidden">
          <FormError error={schedulePlan.error} />
        </div>
      </section>

      {issues.length > 0 || plan.warnings.length > 0 ? (
        <section aria-labelledby="ai-checks-title" className="space-y-2">
          <h2 className="text-sm font-semibold" id="ai-checks-title">
            À vérifier
          </h2>
          <ul className="text-muted-foreground space-y-1 text-sm leading-6">
            {issues.map((issue) => (
              <li className="flex items-start gap-2" key={issue.message}>
                <CalendarClock
                  aria-hidden="true"
                  className="text-warning mt-1 size-4 shrink-0"
                />
                <span>
                  {issue.message}{" "}
                  <button
                    className="text-brand cursor-pointer font-medium underline-offset-4 hover:underline"
                    onClick={() => {
                      openTask(issue.taskOrder);
                    }}
                    type="button"
                  >
                    Corriger
                  </button>
                </span>
              </li>
            ))}
            {plan.warnings.map((warning) => (
              <li className="flex items-start gap-2" key={warning}>
                <AlertTriangle
                  aria-hidden="true"
                  className="text-warning mt-1 size-4 shrink-0"
                />
                {warning}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="space-y-5">
        {sections.map(({ key, milestone, rows }) => (
          <section aria-label={firstFilled(milestone?.phase, key)} key={key}>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-1">
              <h2 className="font-semibold">
                {firstFilled(milestone?.phase, milestone?.name, "Sans jalon")}
              </h2>
              {milestone ? (
                <p className="text-muted-foreground flex items-center gap-1.5 text-sm">
                  <Flag aria-hidden="true" className="text-brand size-3.5" />
                  {milestone.name}
                  {milestone.dueDate
                    ? `, le ${formatCalendarDay(milestone.dueDate, "short")}`
                    : ""}
                </p>
              ) : null}
            </div>
            <ol className="rounded-card divide-y overflow-hidden border shadow-xs">
              {rows.map(({ index, task }) => (
                <AITaskReviewCard
                  dependencyOptions={withoutLoops(
                    graph,
                    task.sourceOrder,
                    [...selectedOrders].concat(
                      task.dependsOn.filter(
                        (order) => !selectedOrders.has(order),
                      ),
                    ),
                  ).map((order) => ({
                    id: String(order),
                    title: titles.get(order) ?? "",
                  }))}
                  errors={errors.tasks?.[index]}
                  expanded={expanded.has(task.sourceOrder)}
                  index={index}
                  key={task.sourceOrder}
                  members={members}
                  milestoneNames={milestoneNames}
                  onAssigneeChange={(userId) => {
                    form.setValue(
                      `tasks.${String(index) as `${number}`}.assignedUserId`,
                      userId,
                      {
                        shouldDirty: true,
                      },
                    );
                  }}
                  onDependenciesChange={(orders) => {
                    form.setValue(
                      `tasks.${String(index) as `${number}`}.dependsOn`,
                      orders,
                      {
                        shouldDirty: true,
                      },
                    );
                  }}
                  onPriorityChange={(priority) => {
                    form.setValue(
                      `tasks.${String(index) as `${number}`}.priority`,
                      priority,
                      { shouldDirty: true },
                    );
                  }}
                  onToggle={() => {
                    setExpanded((current) => {
                      const next = new Set(current);
                      if (!next.delete(task.sourceOrder)) {
                        next.add(task.sourceOrder);
                      }
                      return next;
                    });
                  }}
                  prerequisites={resolveDependencies(
                    graph,
                    task.sourceOrder,
                    (order) => selectedOrders.has(order),
                  ).map((order) => titles.get(order) ?? "")}
                  register={form.register}
                  task={task}
                />
              ))}
            </ol>
          </section>
        ))}
      </div>

      <div className="bg-card/95 rounded-card shadow-floating sticky bottom-3 z-10 space-y-3 border p-3 backdrop-blur sm:p-4">
        <FormError error={error} message={getAIApplyErrorMessage(error)} />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p aria-live="polite" className="text-sm">
            {selected.length === 0
              ? "Gardez au moins une tâche."
              : `${plural(selected.length, "tâche")} sur ${String(tasks.length)}, toutes modifiables ensuite.`}
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
            <Button
              disabled={isApplying}
              onClick={onDiscard}
              size="lg"
              type="button"
              variant="ghost"
            >
              Abandonner
            </Button>
            <Button
              disabled={selected.length === 0}
              isLoading={isApplying}
              loadingLabel="Création en cours"
              size="lg"
              type="submit"
            >
              {draft.projectId ? "Ajouter au projet" : "Créer le projet"}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
