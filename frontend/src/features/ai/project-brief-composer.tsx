import { zodResolver } from "@hookform/resolvers/zod";
import { CalendarDays, ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Link } from "react-router-dom";

import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Facet } from "@/components/ui/facet";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { AIGenerationStatus } from "@/features/ai/ai-generation-status";
import { BRIEF_PLACEHOLDER, briefExamples } from "@/features/ai/brief-examples";
import { getAIGenerationErrorMessage } from "@/features/ai/error-message";
import { useGenerateProjectPlan } from "@/features/ai/hooks";
import {
  projectBriefSchema,
  type ProjectBriefValues,
} from "@/features/ai/schemas";
import { useWorkspaceSubscription } from "@/features/subscriptions/hooks";
import { getLocalToday } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useAIDraftStore } from "@/store/ai-draft-store";
import type { Project } from "@/types/project";

type ProjectBriefComposerProps = {
  /** False for members who may only add tasks to an existing project. */
  canCreateProject?: boolean;
  /** Compact: an entry among others on the dashboard. */
  compact?: boolean;
  /** Existing projects the plan may extend; omitted on the home page. */
  existingProjects?: Project[];
  initialValues?: Partial<ProjectBriefValues>;
  labelledBy: string;
  onGenerated: () => void;
  secondaryAction?: ReactNode;
  workspaceId: string;
};

const getTimezone = (): string =>
  Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Paris";

export function ProjectBriefComposer({
  canCreateProject = true,
  compact = false,
  existingProjects = [],
  initialValues,
  labelledBy,
  onGenerated,
  secondaryAction,
  workspaceId,
}: ProjectBriefComposerProps) {
  const setDraft = useAIDraftStore((state) => state.setDraft);
  const generate = useGenerateProjectPlan();
  const subscription = useWorkspaceSubscription(workspaceId);
  const form = useForm<ProjectBriefValues>({
    defaultValues: {
      projectId: "",
      prompt: "",
      startDate: "",
      targetDate: "",
      ...initialValues,
    },
    resolver: zodResolver(projectBriefSchema),
  });
  const { errors } = form.formState;
  const prompt = useWatch({ control: form.control, name: "prompt" });
  const [optionsOpen, setOptionsOpen] = useState(
    !canCreateProject ||
      Boolean(initialValues?.projectId) ||
      Boolean(initialValues?.startDate) ||
      Boolean(initialValues?.targetDate),
  );
  const usage = subscription.data;
  const remaining = usage
    ? Math.max(
        0,
        usage.limits.ai_requests_per_month - usage.usage.ai_requests_this_month,
      )
    : null;

  const submit = form.handleSubmit(async (values) => {
    if (generate.isPending) return;
    if (!canCreateProject && !values.projectId) {
      setOptionsOpen(true);
      form.setError(
        "projectId",
        { message: "Choisissez le projet à compléter." },
        { shouldFocus: true },
      );
      return;
    }
    const brief = values.prompt.trim();
    try {
      const plan = await generate.mutateAsync({
        project_id: values.projectId || null,
        prompt: brief,
        start_date: values.startDate || null,
        target_date: values.targetDate || null,
        timezone: getTimezone(),
        workspace_id: workspaceId,
      });
      setDraft({
        idempotencyKey: crypto.randomUUID(),
        plan,
        projectId: values.projectId || null,
        projectName:
          existingProjects.find(({ id }) => id === values.projectId)?.name ??
          null,
        prompt: brief,
        reviewValues: null,
        startDate: values.startDate,
        targetDate: values.targetDate,
        workspaceId,
      });
      onGenerated();
    } catch {
      // The mutation keeps the error, shown under the brief.
    }
  });

  if (generate.isPending) return <AIGenerationStatus mode="plan" />;

  return (
    <form className="brand-scope space-y-4" noValidate onSubmit={submit}>
      <div
        className={cn(
          "bg-card border-border-strong focus-within:border-brand focus-within:ring-brand/20 rounded-xl border shadow-sm transition-[border-color,box-shadow] duration-150 focus-within:ring-[3px]",
          errors.prompt && "border-destructive",
        )}
      >
        <Textarea
          aria-describedby={errors.prompt ? "brief-error" : undefined}
          aria-invalid={Boolean(errors.prompt)}
          aria-labelledby={labelledBy}
          className={cn(
            "resize-none border-0 bg-transparent px-4 pt-4 text-base leading-7 shadow-none hover:border-0 focus-visible:ring-0",
            compact ? "min-h-16 pb-0" : "min-h-36",
          )}
          maxLength={5_000}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              void submit();
            }
          }}
          placeholder={BRIEF_PLACEHOLDER}
          {...form.register("prompt")}
        />
        {optionsOpen ? (
          <div className="grid gap-3 border-t px-4 py-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-label" htmlFor="brief-start">
                Démarrage souhaité
              </label>
              <Input
                id="brief-start"
                min={getLocalToday()}
                type="date"
                {...form.register("startDate")}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-label" htmlFor="brief-target">
                Livraison attendue
              </label>
              <Input
                aria-describedby={
                  errors.targetDate ? "brief-target-error" : undefined
                }
                aria-invalid={Boolean(errors.targetDate)}
                id="brief-target"
                min={getLocalToday()}
                type="date"
                {...form.register("targetDate")}
              />
              {errors.targetDate ? (
                <p className="text-destructive text-sm" id="brief-target-error">
                  {errors.targetDate.message}
                </p>
              ) : null}
            </div>
            {existingProjects.length > 0 ? (
              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-label" htmlFor="brief-project">
                  Ajouter les tâches à
                </label>
                <Select
                  aria-invalid={Boolean(errors.projectId)}
                  id="brief-project"
                  {...form.register("projectId")}
                >
                  <option value="">
                    {canCreateProject ? "Un nouveau projet" : "Choisir…"}
                  </option>
                  {existingProjects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </Select>
                {errors.projectId ? (
                  <p className="text-destructive text-sm" role="alert">
                    {errors.projectId.message}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
        <div className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between">
          <Button
            aria-expanded={optionsOpen}
            className="text-muted-foreground self-start sm:self-center"
            onClick={() => {
              setOptionsOpen((open) => !open);
            }}
            size="sm"
            type="button"
            variant="ghost"
          >
            <CalendarDays aria-hidden="true" className="size-4" />
            {existingProjects.length > 0 ? "Dates et options" : "Dates"}
            <ChevronDown
              aria-hidden="true"
              className={cn(
                "size-3.5 transition-transform duration-150 motion-reduce:transition-none",
                optionsOpen && "rotate-180",
              )}
            />
          </Button>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
            {secondaryAction}
            <Button
              disabled={remaining === 0}
              size={compact ? "default" : "lg"}
              type="submit"
            >
              <Facet className="size-4" tone="current" />
              {canCreateProject ? "Générer mon projet" : "Préparer les tâches"}
            </Button>
          </div>
        </div>
      </div>

      {errors.prompt ? (
        <p className="text-destructive text-sm" id="brief-error" role="alert">
          {errors.prompt.message}
        </p>
      ) : null}
      <FormError
        error={generate.error}
        message={getAIGenerationErrorMessage(generate.error)}
      />
      {remaining === 0 ? (
        <p
          className="border-warning-border bg-warning-subtle text-warning rounded-md border px-3 py-2 text-sm"
          role="status"
        >
          Vos requêtes IA du mois sont utilisées. Vous pouvez toujours créer un
          projet manuellement
          {usage?.plan === "free" ? (
            <>
              , ou{" "}
              <Link
                className="font-medium underline underline-offset-4"
                to="/app/subscription"
              >
                comparer avec l’offre Pro
              </Link>
            </>
          ) : null}
          .
        </p>
      ) : null}

      {!prompt.trim() && !compact ? (
        <div className="space-y-2">
          <p className="text-muted-foreground text-sm" id="brief-examples">
            Ou partez d’un exemple :
          </p>
          <ul aria-labelledby="brief-examples" className="flex flex-wrap gap-2">
            {briefExamples.map((example) => (
              <li key={example.label}>
                <Button
                  className="rounded-full font-normal"
                  onClick={() => {
                    form.setValue("prompt", example.prompt, {
                      shouldDirty: true,
                      shouldValidate: true,
                    });
                    form.setFocus("prompt");
                  }}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  {example.label}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {remaining !== null && remaining > 0 && !compact ? (
        <p className="text-muted-foreground text-xs">
          {remaining} requête{remaining > 1 ? "s" : ""} IA disponible
          {remaining > 1 ? "s" : ""} ce mois-ci. Rien n’est créé avant votre
          validation.
        </p>
      ) : null}
    </form>
  );
}
