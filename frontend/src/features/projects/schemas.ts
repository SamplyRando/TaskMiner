import { z } from "zod";

export const splitObjectives = (value: string): string[] =>
  value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

export const projectFormSchema = z
  .object({
    due_date: z.string(),
    objectives: z
      .string()
      .refine((value) => splitObjectives(value).length <= 10, {
        message: "10 objectifs au maximum.",
      })
      .refine(
        (value) => splitObjectives(value).every((line) => line.length <= 500),
        { message: "500 caractères au maximum par objectif." },
      ),
    start_date: z.string(),
    name: z
      .string()
      .trim()
      .min(1, "Le nom est obligatoire.")
      .max(255, "Le nom ne peut pas dépasser 255 caractères."),
    description: z
      .string()
      .max(5_000, "La description ne peut pas dépasser 5 000 caractères."),
  })
  .refine(
    ({ due_date, start_date }) =>
      !due_date || !start_date || start_date <= due_date,
    {
      message: "La livraison doit suivre le démarrage.",
      path: ["due_date"],
    },
  );

export type ProjectFormValues = z.infer<typeof projectFormSchema>;

export const milestoneFormSchema = z.object({
  description: z
    .string()
    .max(2_000, "La description ne peut pas dépasser 2 000 caractères."),
  due_date: z.string(),
  name: z
    .string()
    .trim()
    .min(1, "Le nom est obligatoire.")
    .max(255, "Le nom ne peut pas dépasser 255 caractères."),
  phase: z
    .string()
    .trim()
    .max(255, "La phase ne peut pas dépasser 255 caractères."),
});

export type MilestoneFormValues = z.infer<typeof milestoneFormSchema>;
