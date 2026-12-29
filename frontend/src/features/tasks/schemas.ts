import { z } from "zod";

import { TASK_PRIORITIES } from "@/types/task";

export const taskFormSchema = z
  .object({
    assignedUserId: z.string(),
    dependencyIds: z.array(z.string()).max(50),
    estimatedHours: z
      .string()
      .trim()
      .regex(
        /^(?:|[1-9]\d{0,2}|1\d{3}|2000)$/,
        "Indiquez un nombre d’heures entre 1 et 2 000.",
      ),
    milestoneId: z.string(),
    startDate: z.string(),
    subtasks: z
      .array(
        z.object({
          isDone: z.boolean(),
          title: z
            .string()
            .max(255, "255 caractères au maximum par sous-tâche."),
        }),
      )
      .max(50, "50 sous-tâches au maximum."),
    description: z
      .string()
      .max(5_000, "La description ne peut pas dépasser 5 000 caractères."),
    dueDate: z.string(),
    priority: z.enum(TASK_PRIORITIES),
    projectId: z.uuid("Sélectionnez un projet valide."),
    status: z
      .string()
      .regex(/^[a-z][a-z0-9_-]{0,63}$/, "Sélectionnez un statut valide."),
    title: z
      .string()
      .trim()
      .min(1, "Le titre est obligatoire.")
      .max(255, "Le titre ne peut pas dépasser 255 caractères."),
  })
  .refine(
    ({ dueDate, startDate }) => !dueDate || !startDate || startDate <= dueDate,
    {
      message: "L’échéance doit suivre la date de début.",
      path: ["dueDate"],
    },
  );

export const taskAssignmentSchema = z.object({
  assignedUserId: z.union([
    z.literal(""),
    z.uuid("Saisissez un identifiant utilisateur valide."),
  ]),
});

export type TaskFormValues = z.infer<typeof taskFormSchema>;
export type TaskAssignmentValues = z.infer<typeof taskAssignmentSchema>;
