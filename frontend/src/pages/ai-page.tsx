import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AIProjectChangeWorkflow } from "@/features/ai/ai-project-change-workflow";
import { AIProjectPlan } from "@/features/ai/ai-project-plan";
import { useApplyProjectPlan } from "@/features/ai/hooks";
import { ProjectBriefComposer } from "@/features/ai/project-brief-composer";
import type { ProjectBriefValues } from "@/features/ai/schemas";
import { useProjects } from "@/features/projects/hooks";
import type { ProjectCreatedState } from "@/features/projects/created-state";
import { useAssignableWorkspaceMembers } from "@/features/workspaces/hooks";
import { useWorkspacePermissions } from "@/features/workspaces/permissions-hooks";
import { useActiveWorkspace } from "@/hooks/use-active-workspace";
import { useSessionState } from "@/hooks/use-session-state";
import { cn } from "@/lib/utils";
import { useAIDraftStore } from "@/store/ai-draft-store";
import type { AIApplyProjectPlanRequest } from "@/types/ai";

const modes = [
  { id: "plan", label: "Planifier un projet" },
  { id: "change", label: "Faire évoluer un projet" },
] as const;

export function AIPage() {
  const navigate = useNavigate();
  const { activeWorkspaceId } = useActiveWorkspace();
  const permissions = useWorkspacePermissions(activeWorkspaceId);
  const [searchParams] = useSearchParams();
  const projectId = searchParams.get("project") ?? "";
  const storedDraft = useAIDraftStore((state) => state.draft);
  const setDraft = useAIDraftStore((state) => state.setDraft);
  // A draft belongs to the workspace it was generated for.
  const draft =
    storedDraft?.workspaceId === activeWorkspaceId ? storedDraft : null;
  const [briefToEdit, setBriefToEdit] =
    useState<Partial<ProjectBriefValues> | null>(null);
  const [mode, setMode] = useSessionState<"change" | "plan">(
    "taskminer-ai-mode-v1",
    "plan",
  );
  const projects = useProjects(
    {
      limit: 100,
      skip: 0,
      sort: "name",
      ...(activeWorkspaceId ? { workspace_id: activeWorkspaceId } : {}),
    },
    activeWorkspaceId !== null,
  );
  const members = useAssignableWorkspaceMembers(
    activeWorkspaceId,
    draft !== null,
  );
  const applyPlan = useApplyProjectPlan();
  const canUseAI = permissions.data?.permissions.manage_tasks ?? true;

  const canCreateProject =
    permissions.data?.permissions.manage_projects ?? true;

  if (!activeWorkspaceId) return null;

  const handleApply = async (request: AIApplyProjectPlanRequest) => {
    const result = await applyPlan.mutateAsync(request);
    setDraft(null);
    const state: ProjectCreatedState = {
      created: {
        isNew: result.created_project,
        milestones: result.created_milestone_count ?? 0,
        tasks: result.created_task_count,
        warnings: result.warnings,
      },
    };
    await navigate(`/app/projects/${result.project_id}`, { state });
  };

  if (draft && !briefToEdit && mode === "plan") {
    return (
      <div className="mx-auto max-w-4xl">
        <AIProjectPlan
          draft={draft}
          error={applyPlan.error}
          isPending={applyPlan.isPending}
          key={draft.idempotencyKey}
          members={members.data?.items ?? []}
          onApply={handleApply}
          onDiscard={() => {
            applyPlan.reset();
            setDraft(null);
          }}
          onEditBrief={() => {
            setBriefToEdit({
              prompt: draft.prompt,
              startDate: draft.startDate,
              projectId: draft.projectId ?? "",
              targetDate: draft.targetDate,
            });
          }}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <h1 className="text-page-title" id="ai-page-title">
          Assistant IA
        </h1>
        <p className="text-muted-foreground mt-1">
          Décrivez le résultat attendu. Vous relisez et ajustez tout avant
          l’enregistrement.
        </p>
      </header>

      {!canUseAI ? (
        <p className="bg-card rounded-card text-muted-foreground border p-5 text-sm">
          Votre rôle Lecteur permet de consulter les projets, pas d’en préparer.
          Le propriétaire de l’espace de travail peut modifier votre rôle.
        </p>
      ) : (
        <>
          <div
            aria-label="Que voulez-vous faire ?"
            className="bg-surface-sunken inline-flex w-full gap-1 rounded-lg border p-1 sm:w-auto"
            role="group"
          >
            {modes.map(({ id, label }) => (
              <Button
                aria-pressed={mode === id}
                className={cn(
                  "h-8 flex-1 sm:flex-none",
                  mode === id && "bg-surface hover:bg-surface shadow-xs",
                )}
                key={id}
                onClick={() => {
                  setMode(id);
                }}
                type="button"
                variant="ghost"
              >
                {label}
              </Button>
            ))}
          </div>

          {mode === "plan" && projects.isLoading ? (
            <Skeleton aria-label="Chargement des projets" className="h-56" />
          ) : mode === "plan" ? (
            <ProjectBriefComposer
              canCreateProject={canCreateProject}
              existingProjects={projects.data?.items ?? []}
              initialValues={briefToEdit ?? { projectId }}
              labelledBy="ai-page-title"
              onGenerated={() => {
                applyPlan.reset();
                setBriefToEdit(null);
              }}
              secondaryAction={
                briefToEdit ? (
                  <Button
                    onClick={() => {
                      setBriefToEdit(null);
                    }}
                    type="button"
                    variant="ghost"
                  >
                    Revenir à la proposition
                  </Button>
                ) : null
              }
              workspaceId={activeWorkspaceId}
            />
          ) : (
            <AIProjectChangeWorkflow workspaceId={activeWorkspaceId} />
          )}
        </>
      )}
    </div>
  );
}
