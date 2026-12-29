import { ArrowLeft, CheckCircle2, Flag, Plus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";

import { ApiError } from "@/api/client";
import { DeleteDialog } from "@/components/delete-dialog";
import { EmptyState } from "@/components/empty-state";
import { EmptyStateLink } from "@/components/empty-state-link";
import { ErrorState } from "@/components/error-state";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Facet } from "@/components/ui/facet";
import { Skeleton } from "@/components/ui/skeleton";
import type { ProjectCreatedState } from "@/features/projects/created-state";
import {
  useDeleteProjectMilestone,
  useProject,
  useSaveProjectMilestone,
} from "@/features/projects/hooks";
import { MilestoneFormDialog } from "@/features/projects/milestone-form-dialog";
import { ProjectActionsMenu } from "@/features/projects/project-actions-menu";
import { ProjectOverview } from "@/features/projects/project-overview";
import { ProjectTaskList } from "@/features/projects/project-task-list";
import { useProjectWorkbench } from "@/features/projects/use-project-workbench";
import { useKanbanTasks } from "@/features/tasks/hooks";
import { TaskKanban } from "@/features/tasks/kanban/task-kanban";
import { useTaskWorkbench } from "@/features/tasks/use-task-workbench";
import { useWorkspacePermissions } from "@/features/workspaces/permissions-hooks";
import { useActiveWorkspace } from "@/hooks/use-active-workspace";
import { useDocumentTitle } from "@/hooks/use-document-title";
import { useSessionState } from "@/hooks/use-session-state";
import { cn } from "@/lib/utils";
import {
  getProjectStatuses,
  type Project,
  type ProjectMilestone,
  type ProjectMilestoneInput,
} from "@/types/project";

export function ProjectPage() {
  const { projectId = "" } = useParams();
  const { activeWorkspaceId, selectWorkspace, workspaces } =
    useActiveWorkspace();
  const projectQuery = useProject(projectId || null);
  const project = projectQuery.data;
  const projectWorkspaceId = project?.workspace_id;

  // A direct link may lead to a project of another workspace: follow it.
  useEffect(() => {
    if (
      projectWorkspaceId &&
      projectWorkspaceId !== activeWorkspaceId &&
      workspaces.some(({ id }) => id === projectWorkspaceId)
    ) {
      selectWorkspace(projectWorkspaceId);
    }
  }, [activeWorkspaceId, projectWorkspaceId, selectWorkspace, workspaces]);

  if (project) return <ProjectView project={project} />;
  if (
    projectQuery.error instanceof ApiError &&
    [403, 404, 422].includes(projectQuery.error.status ?? 0)
  ) {
    return (
      <div className="bg-card rounded-card border">
        <EmptyState
          action={
            <EmptyStateLink to="/app/projects">Voir mes projets</EmptyStateLink>
          }
          description="Il a été supprimé, ou vous n’avez pas accès à l’espace de travail où il se trouve."
          title="Projet introuvable"
        />
      </div>
    );
  }
  if (projectQuery.isError) {
    return (
      <ErrorState
        error={projectQuery.error}
        onRetry={() => {
          void projectQuery.refetch();
        }}
      />
    );
  }
  return <ProjectSkeleton />;
}

function ProjectView({ project }: { project: Project }) {
  const navigate = useNavigate();
  const location = useLocation();
  useDocumentTitle(project.name);
  const [created, setCreated] = useState(
    (location.state as Partial<ProjectCreatedState> | null)?.created ?? null,
  );
  const [view, setView] = useSessionState<"kanban" | "plan">(
    "taskminer-project-view",
    "plan",
  );
  const [milestoneFormOpen, setMilestoneFormOpen] = useState(false);
  const [milestoneDeleteOpen, setMilestoneDeleteOpen] = useState(false);
  const [milestone, setMilestone] = useState<ProjectMilestone | null>(null);
  const permissions = useWorkspacePermissions(project.workspace_id);
  const canManageProject =
    permissions.data?.permissions.manage_projects ?? false;
  const canManageTasks = permissions.data?.permissions.manage_tasks ?? false;
  const tasksQuery = useKanbanTasks({
    project_id: project.id,
    sort: "position",
    workspace_id: project.workspace_id,
  });
  const tasks = tasksQuery.data?.items ?? [];
  const saveMilestone = useSaveProjectMilestone(project.id);
  const deleteMilestone = useDeleteProjectMilestone(project.id);
  const taskWorkbench = useTaskWorkbench({
    canManage: canManageTasks,
    projects: [project],
    workspaceId: project.workspace_id,
  });
  const projectWorkbench = useProjectWorkbench({
    onDeleted: () => {
      void navigate("/app/projects", { replace: true });
    },
    onDuplicated: (copy) => {
      void navigate(`/app/projects/${copy.id}`);
    },
    projects: [project],
    workspaceId: project.workspace_id,
  });

  // The confirmation is shown once: not again after a refresh.
  const hasCreatedState = Boolean(
    (location.state as Partial<ProjectCreatedState> | null)?.created,
  );
  useEffect(() => {
    if (!hasCreatedState) return;
    void navigate(
      { pathname: location.pathname, search: location.search },
      { replace: true, state: null },
    );
  }, [hasCreatedState, location.pathname, location.search, navigate]);

  const openMilestone = (target: ProjectMilestone | null) => {
    saveMilestone.reset();
    setMilestone(target);
    setMilestoneFormOpen(true);
  };
  const handleMilestone = async (data: ProjectMilestoneInput) => {
    try {
      await saveMilestone.mutateAsync({
        data,
        milestoneId: milestone?.id ?? null,
      });
      setMilestoneFormOpen(false);
    } catch {
      // The mutation keeps the error, shown in the dialog.
    }
  };
  const handleMilestoneDelete = async () => {
    if (!milestone) return;
    try {
      await deleteMilestone.mutateAsync(milestone.id);
      setMilestoneDeleteOpen(false);
    } catch {
      // The mutation keeps the error, shown in the dialog.
    }
  };

  const createTaskButton = canManageTasks ? (
    <Button
      onClick={() => {
        taskWorkbench.createTask({ projectId: project.id });
      }}
      type="button"
    >
      <Plus aria-hidden="true" className="size-4" />
      Nouvelle tâche
    </Button>
  ) : undefined;
  const aiLink = canManageTasks ? (
    <Link
      className={buttonVariants({ variant: "outline" })}
      to={`/app/ai?project=${project.id}`}
    >
      <Facet className="size-4" />
      <span>
        Compléter<span className="max-sm:sr-only"> avec l’IA</span>
      </span>
    </Link>
  ) : null;

  return (
    <div className="space-y-6">
      <header className="space-y-3">
        <Link
          className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-sm"
          to="/app/projects"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Mes projets
        </Link>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <h1 className="text-page-title break-words">{project.name}</h1>
            {project.description ? (
              <p className="text-muted-foreground mt-1.5 max-w-3xl leading-relaxed break-words whitespace-pre-line">
                {project.description}
              </p>
            ) : null}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {createTaskButton}
            {tasks.length > 0 ? aiLink : null}
            {canManageProject ? (
              <ProjectActionsMenu
                handlers={projectWorkbench.handlers}
                project={project}
              />
            ) : null}
          </div>
        </div>
      </header>

      {created ? (
        <div
          className="border-success-border bg-success-subtle rounded-card flex items-start gap-3 border px-4 py-3 text-sm"
          role="status"
        >
          <CheckCircle2
            aria-hidden="true"
            className="text-success mt-0.5 size-5 shrink-0"
          />
          <div className="min-w-0 flex-1 leading-6">
            <p className="font-medium">
              {created.isNew ? "Projet créé" : "Projet complété"} :{" "}
              {created.tasks} tâche{created.tasks > 1 ? "s" : ""}
              {created.milestones > 0
                ? ` et ${String(created.milestones)} jalon${created.milestones > 1 ? "s" : ""}`
                : ""}
              .
            </p>
            {created.warnings.map((warning) => (
              <p key={warning}>{warning}</p>
            ))}
          </div>
          <Button
            aria-label="Fermer le message"
            className="size-7"
            onClick={() => {
              setCreated(null);
            }}
            size="icon"
            type="button"
            variant="ghost"
          >
            <X aria-hidden="true" className="size-4" />
          </Button>
        </div>
      ) : null}

      <ProjectOverview project={project} tasks={tasks} />

      {tasksQuery.isError && !tasksQuery.data ? (
        <ErrorState
          error={tasksQuery.error}
          onRetry={() => {
            void tasksQuery.refetch();
          }}
        />
      ) : tasksQuery.isPending ? (
        <Skeleton aria-label="Chargement des tâches" className="h-64" />
      ) : (
        <>
          {tasks.length > 0 ||
          ((project.milestones?.length ?? 0) > 0 && canManageProject) ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                aria-label="Affichage des tâches"
                className="bg-surface-sunken flex gap-1 rounded-lg border p-1"
                role="group"
              >
                {(
                  [
                    { id: "plan", label: "Étapes" },
                    { id: "kanban", label: "Kanban" },
                  ] as const
                ).map(({ id, label }) => (
                  <Button
                    aria-pressed={view === id}
                    className={cn(
                      "h-8 px-3",
                      view === id && "bg-surface hover:bg-surface shadow-xs",
                    )}
                    key={id}
                    onClick={() => {
                      setView(id);
                    }}
                    type="button"
                    variant="ghost"
                  >
                    {label}
                  </Button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                <Link
                  className={buttonVariants({ size: "sm", variant: "ghost" })}
                  to={`/app/tasks?project=${project.id}&due=all`}
                >
                  Filtrer les tâches
                </Link>
                {canManageProject ? (
                  <Button
                    onClick={() => {
                      openMilestone(null);
                    }}
                    size="sm"
                    type="button"
                    variant="ghost"
                  >
                    <Flag aria-hidden="true" className="size-4" />
                    Ajouter un jalon
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}

          {tasks.length === 0 && (project.milestones?.length ?? 0) === 0 ? (
            <div className="bg-card rounded-card border">
              <EmptyState
                action={
                  canManageTasks ? (
                    <div className="flex flex-wrap justify-center gap-2">
                      {createTaskButton}
                      {aiLink}
                    </div>
                  ) : undefined
                }
                description={
                  canManageTasks
                    ? "Ajoutez une première tâche, ou décrivez le travail à faire pour obtenir une proposition."
                    : "L’équipe n’a pas encore ajouté de tâche."
                }
                title="Aucune tâche dans ce projet"
              />
            </div>
          ) : view === "kanban" ? (
            <TaskKanban
              canManageTasks={canManageTasks}
              currentUserId={taskWorkbench.currentUserId}
              emptyAction={createTaskButton}
              handlers={taskWorkbench.handlers}
              isLoading={false}
              onStatusChange={taskWorkbench.updateStatus}
              showProject={false}
              statuses={getProjectStatuses(project)}
              tasks={tasks}
            />
          ) : (
            <ProjectTaskList
              canManageProject={canManageProject}
              canManageTasks={canManageTasks}
              currentUserId={taskWorkbench.currentUserId}
              handlers={taskWorkbench.handlers}
              onCreateTask={(milestoneId) => {
                taskWorkbench.createTask({
                  milestoneId,
                  projectId: project.id,
                });
              }}
              onDeleteMilestone={(target) => {
                deleteMilestone.reset();
                setMilestone(target);
                setMilestoneDeleteOpen(true);
              }}
              onEditMilestone={openMilestone}
              onUpdate={taskWorkbench.updateTask}
              project={project}
              tasks={tasks}
            />
          )}
        </>
      )}

      <MilestoneFormDialog
        error={saveMilestone.error}
        isPending={saveMilestone.isPending}
        milestone={milestone}
        onOpenChange={setMilestoneFormOpen}
        onSubmit={handleMilestone}
        open={milestoneFormOpen}
      />
      <DeleteDialog
        description="Ses tâches restent dans le projet, sans jalon."
        error={deleteMilestone.error}
        isPending={deleteMilestone.isPending}
        onConfirm={handleMilestoneDelete}
        onOpenChange={setMilestoneDeleteOpen}
        open={milestoneDeleteOpen}
        title={`Supprimer le jalon « ${milestone?.name ?? ""} » ?`}
      />
      {taskWorkbench.dialogs}
      {projectWorkbench.dialogs}
    </div>
  );
}

function ProjectSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Chargement du projet"
      className="space-y-6"
      role="status"
    >
      <Skeleton className="h-10 w-72 max-w-full" />
      <Skeleton className="h-40" />
      <Skeleton className="h-72" />
    </div>
  );
}
