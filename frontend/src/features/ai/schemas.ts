import { z } from "zod";

import { TASK_PRIORITIES } from "@/types/task";
import type { AIChangeField } from "@/types/ai";

export const projectBriefSchema = z
  .object({
    projectId: z.string(),
    prompt: z
      .string()
      .trim()
      .min(10, "Décrivez votre projet en quelques mots de plus.")
      .max(5_000, "Le brief ne peut pas dépasser 5 000 caractères."),
    startDate: z.string(),
    targetDate: z.string(),
  })
  .refine(
    ({ startDate, targetDate }) =>
      !startDate || !targetDate || startDate <= targetDate,
    {
      message: "La livraison doit suivre le démarrage.",
      path: ["targetDate"],
    },
  );

export type ProjectBriefValues = z.infer<typeof projectBriefSchema>;

const aiReviewedTaskSchema = z.object({
  assignedUserId: z.string().nullable(),
  selected: z.boolean(),
  sourceOrder: z.number().int().positive(),
  title: z.string(),
  description: z.string(),
  priority: z.enum(TASK_PRIORITIES),
  status: z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/),
  startDate: z.string(),
  dueDate: z.string(),
  estimatedHours: z.string(),
  /** One step per line: a single field is faster to edit than a list. */
  subtasks: z.string(),
  milestone: z.string(),
  dependsOn: z.array(z.number().int().positive()),
});

const aiReviewedMilestoneSchema = z.object({
  name: z.string(),
  phase: z.string(),
  description: z.string(),
  dueDate: z.string(),
});

export const splitLines = (value: string): string[] =>
  value
    .split("\n")
    .map((line) => line.replace(/^[-•*]\s+/, "").trim())
    .filter(Boolean);

export const aiPlanReviewDraftSchema = z.object({
  createProject: z.boolean(),
  projectName: z.string(),
  projectDescription: z.string(),
  objectives: z.string(),
  skipsHolidays: z.boolean(),
  startDate: z.string(),
  targetDate: z.string(),
  milestones: z.array(aiReviewedMilestoneSchema).max(50),
  tasks: z.array(aiReviewedTaskSchema).min(1).max(50),
});

export const aiPlanReviewSchema = aiPlanReviewDraftSchema.superRefine(
  (values, context) => {
    if (values.createProject) {
      const projectName = values.projectName.trim();
      if (!projectName) {
        context.addIssue({
          code: "custom",
          message: "Le nom du projet est obligatoire.",
          path: ["projectName"],
        });
      } else if (projectName.length > 255) {
        context.addIssue({
          code: "custom",
          message: "Le nom ne peut pas dépasser 255 caractères.",
          path: ["projectName"],
        });
      }
    }

    if (
      splitLines(values.objectives).length > 10 ||
      splitLines(values.objectives).some((line) => line.length > 500)
    ) {
      context.addIssue({
        code: "custom",
        message: "10 objectifs au maximum, 500 caractères chacun.",
        path: ["objectives"],
      });
    }
    if (
      values.startDate &&
      values.targetDate &&
      values.startDate > values.targetDate
    ) {
      context.addIssue({
        code: "custom",
        message: "La livraison doit suivre le démarrage.",
        path: ["targetDate"],
      });
    }

    const selectedTasks = values.tasks.filter((task) => task.selected);
    if (selectedTasks.length === 0) {
      context.addIssue({
        code: "custom",
        message: "Sélectionnez au moins une tâche.",
        path: ["tasks"],
      });
    }
    values.tasks.forEach((task, index) => {
      if (!task.selected) return;
      const title = task.title.trim();
      if (!title) {
        context.addIssue({
          code: "custom",
          message: "Le titre est obligatoire.",
          path: ["tasks", index, "title"],
        });
      } else if (title.length > 255) {
        context.addIssue({
          code: "custom",
          message: "Le titre ne peut pas dépasser 255 caractères.",
          path: ["tasks", index, "title"],
        });
      }
      if (task.description.length > 5_000) {
        context.addIssue({
          code: "custom",
          message: "La description ne peut pas dépasser 5 000 caractères.",
          path: ["tasks", index, "description"],
        });
      }
      const hours = task.estimatedHours.trim();
      if (hours && !/^(?:[1-9]\d{0,2}|1\d{3}|2000)$/.test(hours)) {
        context.addIssue({
          code: "custom",
          message: "Indiquez un nombre d’heures entre 1 et 2 000.",
          path: ["tasks", index, "estimatedHours"],
        });
      }
      if (task.startDate && task.dueDate && task.startDate > task.dueDate) {
        context.addIssue({
          code: "custom",
          message: "L’échéance doit suivre la date de début.",
          path: ["tasks", index, "dueDate"],
        });
      }
      const steps = splitLines(task.subtasks);
      if (steps.length > 50 || steps.some((step) => step.length > 255)) {
        context.addIssue({
          code: "custom",
          message: "50 sous-tâches au maximum, 255 caractères chacune.",
          path: ["tasks", index, "subtasks"],
        });
      }
      if (task.milestone.length > 255) {
        context.addIssue({
          code: "custom",
          message: "La phase ne peut pas dépasser 255 caractères.",
          path: ["tasks", index, "milestone"],
        });
      }
    });
  },
);

export type AIPlanReviewValues = z.infer<typeof aiPlanReviewSchema>;

export const aiProjectChangeFormSchema = z.object({
  projectId: z.string().min(1, "Sélectionnez un projet."),
  instruction: z
    .string()
    .trim()
    .min(10, "Décrivez la modification en au moins 10 caractères.")
    .max(5_000, "L’instruction ne peut pas dépasser 5 000 caractères."),
});

export type AIProjectChangeFormValues = z.infer<
  typeof aiProjectChangeFormSchema
>;

const aiChangeStateSchema = z.object({
  title: z.string().max(255),
  description: z.string().max(5_000),
  status: z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/),
  priority: z.enum(TASK_PRIORITIES),
  dueDate: z.string(),
});

const aiTaskChangeReviewSchema = z.object({
  selected: z.boolean(),
  changeId: z.string(),
  taskId: z.string(),
  taskTitle: z.string(),
  reason: z.string(),
  changedFields: z.array(
    z.enum(["title", "description", "status", "priority", "due_date"]),
  ),
  before: aiChangeStateSchema,
  after: aiChangeStateSchema,
});

export const aiProjectChangeReviewDraftSchema = z.object({
  changes: z.array(aiTaskChangeReviewSchema).max(50),
});

const hasActualChange = (
  change: z.infer<typeof aiTaskChangeReviewSchema>,
): boolean =>
  change.changedFields.some((field: AIChangeField) => {
    const key = field === "due_date" ? "dueDate" : field;
    if (field === "due_date") {
      return change.before.dueDate.slice(0, 10) !== change.after.dueDate;
    }
    return change.before[key] !== change.after[key];
  });

export const aiProjectChangeReviewSchema =
  aiProjectChangeReviewDraftSchema.superRefine((values, context) => {
    const selected = values.changes.filter((change) => change.selected);
    if (selected.length === 0) {
      context.addIssue({
        code: "custom",
        message: "Sélectionnez au moins une modification.",
        path: ["changes"],
      });
    }
    values.changes.forEach((change, index) => {
      if (!change.selected) return;
      if (!change.after.title.trim()) {
        context.addIssue({
          code: "custom",
          message: "Le titre est obligatoire.",
          path: ["changes", index, "after", "title"],
        });
      }
      if (!hasActualChange(change)) {
        context.addIssue({
          code: "custom",
          message: "Conservez au moins une différence pour cette tâche.",
          path: ["changes", index, "after"],
        });
      }
    });
  });

export type AIProjectChangeReviewValues = z.infer<
  typeof aiProjectChangeReviewSchema
>;
