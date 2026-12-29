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
  milestoneFormSchema,
  type MilestoneFormValues,
} from "@/features/projects/schemas";
import { fromCalendarDay, toCalendarDay } from "@/lib/format";
import type { ProjectMilestone, ProjectMilestoneInput } from "@/types/project";

type MilestoneFormDialogProps = {
  error: unknown;
  isPending: boolean;
  milestone: ProjectMilestone | null;
  onOpenChange: (open: boolean) => void;
  onSubmit: (data: ProjectMilestoneInput) => Promise<void>;
  open: boolean;
};

export function MilestoneFormDialog(props: MilestoneFormDialogProps) {
  const { milestone, onOpenChange, open } = props;
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {milestone ? "Modifier le jalon" : "Nouveau jalon"}
          </DialogTitle>
          <DialogDescription>
            Un jalon marque la fin d’une étape : il regroupe les tâches qui y
            mènent.
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <MilestoneForm {...props} key={milestone?.id ?? "new"} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function MilestoneForm({
  error,
  isPending,
  milestone,
  onOpenChange,
  onSubmit,
}: MilestoneFormDialogProps) {
  const form = useForm<MilestoneFormValues>({
    defaultValues: {
      description: milestone?.description ?? "",
      due_date: toCalendarDay(milestone?.due_date),
      name: milestone?.name ?? "",
      phase: milestone?.phase ?? "",
    },
    mode: "onTouched",
    resolver: zodResolver(milestoneFormSchema),
  });
  const { errors } = form.formState;

  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={form.handleSubmit((values) =>
        onSubmit({
          description: values.description.trim() || null,
          due_date: fromCalendarDay(values.due_date),
          name: values.name.trim(),
          phase: values.phase.trim() || null,
        }),
      )}
    >
      <div className="space-y-1.5">
        <label className="text-sm font-medium" htmlFor="milestone-name">
          Nom
        </label>
        <Input
          aria-invalid={Boolean(errors.name)}
          autoFocus
          id="milestone-name"
          placeholder="Maquettes validées"
          {...form.register("name")}
        />
        {errors.name ? (
          <p className="text-destructive text-sm">{errors.name.message}</p>
        ) : null}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label className="text-sm font-medium" htmlFor="milestone-phase">
            Phase
          </label>
          <Input
            id="milestone-phase"
            placeholder="Conception"
            {...form.register("phase")}
          />
        </div>
        <div className="space-y-1.5">
          <label className="text-sm font-medium" htmlFor="milestone-due-date">
            Date
          </label>
          <Input
            id="milestone-due-date"
            type="date"
            {...form.register("due_date")}
          />
        </div>
      </div>
      <div className="space-y-1.5">
        <label className="text-sm font-medium" htmlFor="milestone-description">
          Description
        </label>
        <Textarea
          id="milestone-description"
          rows={3}
          {...form.register("description")}
        />
      </div>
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
          {milestone ? "Enregistrer" : "Créer le jalon"}
        </Button>
      </DialogFooter>
    </form>
  );
}
