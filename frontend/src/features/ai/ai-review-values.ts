import { splitLines, type AIPlanReviewValues } from "@/features/ai/schemas";
import { resolveDependencies, type DependencyGraph } from "@/lib/dependencies";
import { fromCalendarDay, getLocalToday } from "@/lib/format";
import { firstFilled } from "@/lib/utils";
import type { AIDraft } from "@/store/ai-draft-store";
import type {
  AIApplyProjectPlanRequest,
  AIPlanScheduleRequest,
  AIPlanScheduleResponse,
} from "@/types/ai";

type ReviewTask = AIPlanReviewValues["tasks"][number];

const DEFAULT_TASK_HOURS = 7;

export const buildReviewValues = (draft: AIDraft): AIPlanReviewValues => {
  const { plan } = draft;
  return {
    createProject: draft.projectId === null,
    milestones: plan.milestones.map((milestone) => ({
      description: milestone.description ?? "",
      dueDate: milestone.suggested_due_date ?? "",
      name: milestone.name,
      phase: milestone.phase ?? "",
    })),
    objectives: (plan.objectives ?? []).join("\n"),
    projectDescription: plan.summary,
    projectName: firstFilled(
      plan.title,
      draft.prompt.split(/[.!?\n]/, 1)[0]?.slice(0, 120),
      "Nouveau projet",
    ),
    skipsHolidays: plan.schedule?.holiday_calendar === "FR",
    startDate: plan.schedule?.start_date ?? plan.start_date ?? getLocalToday(),
    targetDate: plan.schedule?.requested_target_date ?? plan.target_date ?? "",
    tasks: plan.tasks.map((task) => ({
      assignedUserId: task.suggested_assignee_id,
      dependsOn: task.depends_on,
      description: task.description ?? "",
      dueDate: task.suggested_due_date ?? "",
      estimatedHours: task.estimated_hours ? String(task.estimated_hours) : "",
      milestone: task.milestone ?? "",
      priority: task.priority,
      selected: true,
      sourceOrder: task.order,
      startDate: task.suggested_start_date ?? "",
      status: task.status,
      subtasks: (task.subtasks ?? []).join("\n"),
      title: task.title,
    })),
  };
};

export const getReviewGraph = (tasks: ReviewTask[]): DependencyGraph<number> =>
  new Map(tasks.map((task) => [task.sourceOrder, task.dependsOn]));

const getSelection = (tasks: ReviewTask[]) => {
  const graph = getReviewGraph(tasks);
  const selected = tasks.filter((task) => task.selected);
  const orders = new Set(selected.map((task) => task.sourceOrder));
  return {
    dependenciesOf: (task: ReviewTask) =>
      resolveDependencies(graph, task.sourceOrder, (order) =>
        orders.has(order),
      ),
    selected,
  };
};

const toHours = (value: string): number | null => {
  const hours = Number.parseInt(value, 10);
  return Number.isFinite(hours) && hours > 0 ? hours : null;
};

export const buildScheduleRequest = (
  values: AIPlanReviewValues,
  { plan, workspaceId }: AIDraft,
  targetDate: string,
): AIPlanScheduleRequest => {
  const { dependenciesOf, selected } = getSelection(values.tasks);
  const durations = new Map(
    plan.tasks.map((task) => [task.order, task.duration_days ?? null]),
  );
  // What happens on the delivery day (event, launch) follows that day.
  const fixedDays = new Map(
    (plan.fixed_dates ?? []).map(({ due_date: day, order }) => [
      order,
      day === plan.target_date ? targetDate || null : day,
    ]),
  );
  return {
    holiday_calendar: values.skipsHolidays ? "FR" : "none",
    ...(plan.schedule ? { team_size: plan.schedule.team_size } : {}),
    start_date: values.startDate || getLocalToday(),
    target_date: targetDate || null,
    tasks: selected.map((task) => ({
      depends_on: dependenciesOf(task),
      duration_days: durations.get(task.sourceOrder) ?? null,
      estimated_hours: toHours(task.estimatedHours) ?? DEFAULT_TASK_HOURS,
      fixed_due_date: fixedDays.get(task.sourceOrder) ?? null,
      order: task.sourceOrder,
    })),
    workspace_id: workspaceId,
  };
};

/** A milestone closes its phase: it falls on the last day of its tasks. */
const milestoneDay = (tasks: ReviewTask[], name: string): string =>
  tasks
    .filter((task) => task.selected && task.milestone === name)
    .reduce((latest, { dueDate }) => (dueDate > latest ? dueDate : latest), "");

export const applySchedule = (
  values: AIPlanReviewValues,
  response: AIPlanScheduleResponse,
): AIPlanReviewValues => {
  const days = new Map(response.tasks.map((task) => [task.order, task]));
  const tasks = values.tasks.map((task) => {
    const day = days.get(task.sourceOrder);
    return day
      ? { ...task, dueDate: day.due_date, startDate: day.start_date }
      : task;
  });
  return {
    ...values,
    milestones: values.milestones.map((milestone) => ({
      ...milestone,
      dueDate: milestoneDay(tasks, milestone.name) || milestone.dueDate,
    })),
    startDate: response.schedule.start_date,
    targetDate: response.schedule.requested_target_date ?? "",
    tasks,
  };
};

export const buildApplyRequest = (
  values: AIPlanReviewValues,
  draft: AIDraft,
): AIApplyProjectPlanRequest => {
  const { dependenciesOf, selected } = getSelection(values.tasks);
  const usedMilestones = new Set(selected.map((task) => task.milestone.trim()));
  const lastDay = selected.reduce(
    (latest, { dueDate }) => (dueDate > latest ? dueDate : latest),
    "",
  );
  return {
    idempotency_key: draft.idempotencyKey,
    milestones: values.milestones
      .filter((milestone) => usedMilestones.has(milestone.name.trim()))
      .map((milestone) => ({
        description: milestone.description.trim() || null,
        due_date: fromCalendarDay(milestone.dueDate),
        name: milestone.name.trim(),
        phase: milestone.phase.trim() || null,
      })),
    project:
      draft.projectId === null
        ? {
            description: values.projectDescription.trim() || null,
            // Without a requested delivery, the plan itself sets the horizon.
            due_date: fromCalendarDay(values.targetDate || lastDay),
            name: values.projectName.trim(),
            objectives: splitLines(values.objectives),
            start_date: fromCalendarDay(values.startDate),
          }
        : null,
    project_id: draft.projectId,
    source_task_count: values.tasks.length,
    tasks: selected.map((task) => ({
      assigned_user_id: task.assignedUserId,
      depends_on: dependenciesOf(task),
      description: task.description.trim() || null,
      due_date: fromCalendarDay(task.dueDate),
      estimated_hours: toHours(task.estimatedHours),
      milestone: task.milestone.trim() || null,
      priority: task.priority,
      source_order: task.sourceOrder,
      start_date: fromCalendarDay(task.startDate),
      status: task.status,
      subtasks: splitLines(task.subtasks).map((title) => ({ title })),
      title: task.title.trim(),
    })),
    workspace_id: draft.workspaceId,
  };
};

/** Chronology slips caused by manual edits, in words. */
export const findChronologyIssues = (
  tasks: ReviewTask[],
): { message: string; taskOrder: number }[] => {
  const { dependenciesOf, selected } = getSelection(tasks);
  const byOrder = new Map(selected.map((task) => [task.sourceOrder, task]));
  return selected.flatMap((task) =>
    dependenciesOf(task).flatMap((order) => {
      const prerequisite = byOrder.get(order);
      return prerequisite?.dueDate &&
        task.startDate &&
        task.startDate < prerequisite.dueDate
        ? [
            {
              message: `« ${task.title} » commence avant la fin de « ${prerequisite.title} ».`,
              taskOrder: task.sourceOrder,
            },
          ]
        : [];
    }),
  );
};
