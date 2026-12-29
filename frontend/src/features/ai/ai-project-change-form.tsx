import { zodResolver } from "@hookform/resolvers/zod";
import { ScanSearch } from "lucide-react";
import { useForm, useWatch } from "react-hook-form";

import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  type AIProjectChangeFormValues,
  aiProjectChangeFormSchema,
} from "@/features/ai/schemas";
import { getAIGenerationErrorMessage } from "@/features/ai/error-message";
import type { Project } from "@/types/project";

type AIProjectChangeFormProps = {
  error: unknown;
  initialValues: AIProjectChangeFormValues;
  isPending: boolean;
  isProjectsError: boolean;
  isProjectsPending: boolean;
  isQuotaReached?: boolean;
  onSubmit: (values: AIProjectChangeFormValues) => Promise<void>;
  projects: Project[];
};

const CHANGE_PROMPT_EXAMPLES = [
  "Réorganiser ce projet pour terminer une semaine plus tôt.",
  "Décale toutes les tâches non terminées de trois jours.",
  "Passe les tâches de validation en priorité haute.",
] as const;

export function AIProjectChangeForm({
  error,
  initialValues,
  isPending,
  isProjectsError,
  isProjectsPending,
  isQuotaReached = false,
  onSubmit,
  projects,
}: AIProjectChangeFormProps) {
  const form = useForm<AIProjectChangeFormValues>({
    defaultValues: initialValues,
    mode: "onChange",
    resolver: zodResolver(aiProjectChangeFormSchema),
  });
  const instruction = useWatch({
    control: form.control,
    name: "instruction",
  });
  const submit = form.handleSubmit(onSubmit);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Modifier un projet existant</CardTitle>
        <CardDescription>
          TaskMiner lit l’état actuel du projet et prépare un brouillon de
          modifications. Rien n’est enregistré pendant l’analyse.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-5" onSubmit={submit}>
          <div>
            <div className="space-y-2">
              <label
                className="text-sm font-medium"
                htmlFor="ai-change-project"
              >
                Projet
              </label>
              <Select
                aria-invalid={Boolean(form.formState.errors.projectId)}
                disabled={isProjectsPending || isProjectsError}
                id="ai-change-project"
                {...form.register("projectId")}
              >
                <option value="">Sélectionner un projet</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </Select>
              {form.formState.errors.projectId ? (
                <p className="text-destructive text-sm">
                  {form.formState.errors.projectId.message}
                </p>
              ) : null}
              {isProjectsError ? (
                <p className="text-destructive text-sm">
                  Impossible de charger vos projets.
                </p>
              ) : null}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <label
                className="text-sm font-medium"
                htmlFor="ai-change-instruction"
              >
                Instruction
              </label>
              <span className="text-muted-foreground text-xs">
                {instruction.length}/5 000
              </span>
            </div>
            <Textarea
              aria-describedby="ai-change-instruction-help"
              aria-invalid={Boolean(form.formState.errors.instruction)}
              className="min-h-40"
              id="ai-change-instruction"
              maxLength={5_000}
              placeholder="Décale toutes les tâches non terminées d’une semaine et mets les tâches API en priorité haute."
              {...form.register("instruction")}
            />
            {form.formState.errors.instruction ? (
              <p className="text-destructive text-sm">
                {form.formState.errors.instruction.message}
              </p>
            ) : (
              <p
                className="text-muted-foreground text-sm"
                id="ai-change-instruction-help"
              >
                Les tâches sont toujours relues depuis le serveur avant
                l’analyse et avant l’application.
              </p>
            )}
          </div>

          {!instruction.trim() ? (
            <section aria-labelledby="ai-change-examples-title">
              <h3 className="text-sm font-medium" id="ai-change-examples-title">
                Exemples d’instructions
              </h3>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                {CHANGE_PROMPT_EXAMPLES.map((example) => (
                  <Button
                    className="h-auto min-h-11 justify-start px-3 py-2 text-left text-xs leading-5 whitespace-normal"
                    key={example}
                    onClick={() => {
                      form.setValue("instruction", example, {
                        shouldDirty: true,
                        shouldValidate: true,
                      });
                      form.setFocus("instruction");
                    }}
                    type="button"
                    variant="outline"
                  >
                    {example}
                  </Button>
                ))}
              </div>
            </section>
          ) : null}

          <FormError
            error={error}
            message={getAIGenerationErrorMessage(error)}
          />

          {isQuotaReached ? (
            <p className="text-destructive text-sm" role="alert">
              Vos requêtes IA du mois sont utilisées.
            </p>
          ) : null}

          <div className="flex justify-end border-t pt-5">
            <Button
              aria-label={
                isPending ? "Analyse des modifications en cours" : undefined
              }
              disabled={isPending || !form.formState.isValid || isQuotaReached}
              isLoading={isPending}
              loadingLabel="Analyse des modifications en cours"
              type="submit"
            >
              <ScanSearch aria-hidden="true" className="size-4" />
              Analyser les modifications
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
