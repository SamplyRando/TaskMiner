import { useCallback, useState } from "react";

import { AIChangeApplySuccess } from "@/features/ai/ai-change-apply-success";
import { AIProjectChangeForm } from "@/features/ai/ai-project-change-form";
import { AIProjectChangeReview } from "@/features/ai/ai-project-change-review";
import { AIGenerationStatus } from "@/features/ai/ai-generation-status";
import {
  useApplyProjectChangePlan,
  useGenerateProjectChangePlan,
} from "@/features/ai/hooks";
import type {
  AIProjectChangeFormValues,
  AIProjectChangeReviewValues,
} from "@/features/ai/schemas";
import { useProjects } from "@/features/projects/hooks";
import { useWorkspaceSubscription } from "@/features/subscriptions/hooks";
import { useSessionState } from "@/hooks/use-session-state";
import { getProjectStatuses } from "@/types/project";
import type {
  AIApplyProjectChangePlanRequest,
  AIApplyProjectChangePlanResponse,
  AIProjectChangePlanResponse,
} from "@/types/ai";

type AIChangeDraft = {
  idempotencyKey: string;
  instruction: string;
  plan: AIProjectChangePlanResponse;
  projectId: string;
  projectName: string;
  reviewValues: AIProjectChangeReviewValues | null;
  workspaceId: string;
};

type AppliedChanges = {
  projectName: string;
  result: AIApplyProjectChangePlanResponse;
};

type AIProjectChangeWorkflowProps = {
  workspaceId: string;
};

const CHANGE_DRAFT_STORAGE_KEY = "taskminer-ai-change-draft-v1";

export function AIProjectChangeWorkflow({
  workspaceId,
}: AIProjectChangeWorkflowProps) {
  const generatePlan = useGenerateProjectChangePlan();
  const applyPlan = useApplyProjectChangePlan();
  const resetApplyPlan = applyPlan.reset;
  const [storedDraft, setDraft] = useSessionState<AIChangeDraft | null>(
    CHANGE_DRAFT_STORAGE_KEY,
    null,
  );
  const [appliedChanges, setAppliedChanges] = useState<AppliedChanges | null>(
    null,
  );
  const [formCycle, setFormCycle] = useState(0);
  // A draft belongs to the workspace it was generated for.
  const draft = storedDraft?.workspaceId === workspaceId ? storedDraft : null;
  const subscription = useWorkspaceSubscription(workspaceId);
  const isQuotaReached =
    subscription.data !== undefined &&
    subscription.data.usage.ai_requests_this_month >=
      subscription.data.limits.ai_requests_per_month;
  const projectsQuery = useProjects({
    limit: 100,
    skip: 0,
    sort: "name",
    workspace_id: workspaceId,
  });

  const handleGenerate = async (values: AIProjectChangeFormValues) => {
    try {
      const plan = await generatePlan.mutateAsync({
        workspace_id: workspaceId,
        project_id: values.projectId,
        instruction: values.instruction.trim(),
      });
      const project = projectsQuery.data?.items.find(
        (item) => item.id === values.projectId,
      );
      resetApplyPlan();
      setAppliedChanges(null);
      setDraft({
        idempotencyKey: crypto.randomUUID(),
        instruction: values.instruction.trim(),
        plan,
        projectId: values.projectId,
        projectName: project?.name ?? "Projet sélectionné",
        reviewValues: null,
        workspaceId,
      });
    } catch {
      // React Query exposes the generation error to the form.
    }
  };

  const handleReviewChange = useCallback(
    (values: AIProjectChangeReviewValues) => {
      setDraft((current) =>
        current ? { ...current, reviewValues: values } : null,
      );
    },
    [setDraft],
  );

  const handleApply = async (request: AIApplyProjectChangePlanRequest) => {
    const result = await applyPlan.mutateAsync(request);
    setAppliedChanges({
      projectName: draft?.projectName ?? "Projet sélectionné",
      result,
    });
    setDraft(null);
  };

  const handleCancelDraft = useCallback(() => {
    setDraft(null);
    setAppliedChanges(null);
    generatePlan.reset();
    applyPlan.reset();
  }, [applyPlan, generatePlan, setDraft]);

  const handleNewInstruction = useCallback(() => {
    setDraft(null);
    setAppliedChanges(null);
    generatePlan.reset();
    applyPlan.reset();
    setFormCycle((cycle) => cycle + 1);
  }, [applyPlan, generatePlan, setDraft]);

  const initialValues: AIProjectChangeFormValues = {
    projectId: draft?.projectId ?? "",
    instruction: draft?.instruction ?? "",
  };
  const draftProject = projectsQuery.data?.items.find(
    (project) => project.id === draft?.projectId,
  );

  return (
    <div className="space-y-6">
      <AIProjectChangeForm
        error={generatePlan.error}
        initialValues={initialValues}
        isPending={generatePlan.isPending}
        isProjectsError={projectsQuery.isError}
        isProjectsPending={projectsQuery.isLoading}
        isQuotaReached={isQuotaReached}
        key={formCycle}
        onSubmit={handleGenerate}
        projects={projectsQuery.data?.items ?? []}
      />

      {generatePlan.isPending ? <AIGenerationStatus mode="change" /> : null}

      {draft && !applyPlan.data ? (
        <AIProjectChangeReview
          error={applyPlan.error}
          idempotencyKey={draft.idempotencyKey}
          initialReviewValues={draft.reviewValues}
          isPending={applyPlan.isPending}
          key={draft.idempotencyKey}
          onApply={handleApply}
          onCancel={handleCancelDraft}
          onReviewChange={handleReviewChange}
          plan={draft.plan}
          projectName={draft.projectName}
          statuses={getProjectStatuses(draftProject)}
          workspaceId={draft.workspaceId}
        />
      ) : null}

      {appliedChanges ? (
        <AIChangeApplySuccess
          onNewInstruction={handleNewInstruction}
          projectName={appliedChanges.projectName}
          result={appliedChanges.result}
        />
      ) : null}
    </div>
  );
}
