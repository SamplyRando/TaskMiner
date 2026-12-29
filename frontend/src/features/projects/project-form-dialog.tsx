import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  type ProjectFormValues,
  projectFormSchema,
  splitObjectives,
} from "@/features/projects/schemas";
import { fromCalendarDay, toCalendarDay } from "@/lib/format";
import type { Project, ProjectInput } from "@/types/project";

type ProjectFormDialogProps = {
  error?: unknown;
  errorMessage?: string | undefined;
  isPending: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (data: ProjectInput) => Promise<void>;
  open: boolean;
  project?: Project | null;
};

export function ProjectFormDialog(props: ProjectFormDialogProps) {
  const { onOpenChange, open, project } = props;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {project ? "Modifier le projet" : "Nouveau projet"}
          </DialogTitle>
          <DialogDescription>
            {project
              ? "Ces informations sont visibles par toute l’équipe."
              : "Un nom suffit pour commencer. Le reste peut attendre."}
          </DialogDescription>
        </DialogHeader>
        {open ? <ProjectForm {...props} key={project?.id ?? "new"} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function ProjectForm({
  error,
  errorMessage,
  isPending,
  onOpenChange,
  onSubmit,
  project,
}: ProjectFormDialogProps) {
  const form = useForm<ProjectFormValues>({
    defaultValues: {
      description: project?.description ?? "",
      due_date: toCalendarDay(project?.due_date),
      name: project?.name ?? "",
      objectives: (project?.objectives ?? []).join("\n"),
      start_date: toCalendarDay(project?.start_date),
    },
    mode: "onTouched",
    resolver: zodResolver(projectFormSchema),
  });
  const { errors } = form.formState;
  const handleSubmit = form.handleSubmit(async (values) => {
    await onSubmit({
      description: values.description.trim() || null,
      due_date: fromCalendarDay(values.due_date),
      name: values.name.trim(),
      objectives: splitObjectives(values.objectives),
      start_date: fromCalendarDay(values.start_date),
    });
  });

  return (
    <form className="space-y-4" noValidate onSubmit={handleSubmit}>
      <div className="space-y-1.5">
        <label className="text-sm font-medium" htmlFor="project-name">
          Nom
        </label>
        <Input
          aria-describedby={errors.name ? "project-name-error" : undefined}
          aria-invalid={Boolean(errors.name)}
          autoFocus
          id="project-name"
          {...form.register("name")}
        />
        {errors.name ? (
          <p className="text-destructive text-sm" id="project-name-error">
            {errors.name.message}
          </p>
        ) : null}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label className="text-sm font-medium" htmlFor="project-start-date">
            Démarrage
          </label>
          <Input
            id="project-start-date"
            type="date"
            {...form.register("start_date")}
          />
        </div>
        <div className="space-y-1.5">
          <label className="text-sm font-medium" htmlFor="project-due-date">
            Livraison
          </label>
          <Input
            aria-describedby={errors.due_date ? "project-due-error" : undefined}
            aria-invalid={Boolean(errors.due_date)}
            id="project-due-date"
            type="date"
            {...form.register("due_date")}
          />
          {errors.due_date ? (
            <p className="text-destructive text-sm" id="project-due-error">
              {errors.due_date.message}
            </p>
          ) : null}
        </div>
      </div>
      <div className="space-y-1.5">
        <label className="text-sm font-medium" htmlFor="project-description">
          Description
        </label>
        <Textarea
          id="project-description"
          rows={3}
          {...form.register("description")}
        />
        {errors.description ? (
          <p className="text-destructive text-sm">
            {errors.description.message}
          </p>
        ) : null}
      </div>
      <div className="space-y-1.5">
        <label className="text-sm font-medium" htmlFor="project-objectives">
          Objectifs (un par ligne)
        </label>
        <Textarea
          id="project-objectives"
          rows={3}
          {...form.register("objectives")}
        />
        {errors.objectives ? (
          <p className="text-destructive text-sm">
            {errors.objectives.message}
          </p>
        ) : null}
      </div>

      <FormError error={error} message={errorMessage} />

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
          {project ? "Enregistrer" : "Créer le projet"}
        </Button>
      </DialogFooter>
    </form>
  );
}
