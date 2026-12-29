import { ArrowRight, Check } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";

import { ErrorState } from "@/components/error-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ProjectBriefComposer } from "@/features/ai/project-brief-composer";
import { useHome } from "@/features/dashboard/hooks";
import { useCreateProject } from "@/features/projects/hooks";
import { ProjectFormDialog } from "@/features/projects/project-form-dialog";
import { ProjectProgress } from "@/features/projects/project-progress";
import { getPlanLimitMessage } from "@/features/subscriptions/errors";
import { TaskSummaryRow } from "@/features/tasks/task-summary-row";
import { useWorkspacePermissions } from "@/features/workspaces/permissions-hooks";
import { useActiveWorkspace } from "@/hooks/use-active-workspace";
import { formatCalendarDay } from "@/lib/format";
import { useAIDraftStore } from "@/store/ai-draft-store";
import { useAuthStore } from "@/store/auth-store";
import type { HomeData, HomeTaskGroup } from "@/types/dashboard";
import type { ProjectInput } from "@/types/project";

export function HomePage() {
  const navigate = useNavigate();
  const { activeWorkspaceId } = useActiveWorkspace();
  const home = useHome(activeWorkspaceId);
  const permissions = useWorkspacePermissions(activeWorkspaceId);
  const createProject = useCreateProject();
  const [formOpen, setFormOpen] = useState(false);
  const canCreate = permissions.data?.permissions.manage_projects ?? false;

  if (!activeWorkspaceId || home.isLoading || permissions.isLoading) {
    return <HomeSkeleton />;
  }
  if (!home.data) {
    return (
      <ErrorState error={home.error} onRetry={() => void home.refetch()} />
    );
  }

  const openManual = () => {
    createProject.reset();
    setFormOpen(true);
  };
  const handleCreate = async (data: ProjectInput) => {
    try {
      const project = await createProject.mutateAsync({
        data,
        workspaceId: activeWorkspaceId,
      });
      await navigate(`/app/projects/${project.id}`);
    } catch {
      // The mutation keeps the error, shown in the dialog.
    }
  };
  const composer = {
    onGenerated: () => {
      void navigate("/app/ai");
    },
    workspaceId: activeWorkspaceId,
  };
  const isFirstVisit = home.data.project_total === 0;
  const manualButton = (
    <Button
      onClick={openManual}
      size={isFirstVisit ? "lg" : "default"}
      type="button"
      variant="outline"
    >
      Créer un projet manuellement
    </Button>
  );

  return (
    <>
      {isFirstVisit ? (
        <FirstProject
          canCreate={canCreate}
          composer={
            <ProjectBriefComposer
              {...composer}
              labelledBy="home-title"
              secondaryAction={manualButton}
            />
          }
        />
      ) : (
        <Today
          composer={
            canCreate ? (
              <ProjectBriefComposer
                {...composer}
                compact
                labelledBy="home-new-project"
                secondaryAction={manualButton}
              />
            ) : null
          }
          data={home.data}
        />
      )}
      <ProjectFormDialog
        error={createProject.error}
        errorMessage={getPlanLimitMessage(createProject.error)}
        isPending={createProject.isPending}
        onOpenChange={setFormOpen}
        onSubmit={handleCreate}
        open={formOpen}
      />
    </>
  );
}

function DraftReminder() {
  const { activeWorkspaceId } = useActiveWorkspace();
  const draft = useAIDraftStore((state) => state.draft);
  if (draft?.workspaceId !== activeWorkspaceId) return null;
  const name =
    draft.reviewValues?.projectName ?? draft.plan.title ?? "Sans titre";
  return (
    <Link
      className="border-brand-border bg-brand-subtle hover:border-brand rounded-card flex items-center justify-between gap-3 border px-4 py-3 text-sm transition-colors duration-150"
      to="/app/ai"
    >
      <span className="min-w-0">
        <span className="font-medium">Proposition en attente : </span>
        <span className="break-words">{name}</span>
      </span>
      <span className="text-brand flex shrink-0 items-center gap-1 font-medium">
        Reprendre <ArrowRight aria-hidden="true" className="size-4" />
      </span>
    </Link>
  );
}

function FirstProject({
  canCreate,
  composer,
}: {
  canCreate: boolean;
  composer: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-3xl space-y-6 pt-4 sm:pt-12">
      <header className="space-y-2 sm:text-center">
        <h1
          className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl"
          id="home-title"
        >
          {canCreate
            ? "Sur quoi souhaitez-vous travailler ?"
            : "Aucun projet pour le moment"}
        </h1>
        <p className="text-muted-foreground text-base text-pretty sm:text-lg">
          {canCreate
            ? "Décrivez votre projet, TaskMiner vous propose un premier plan de travail."
            : "Les projets de l’équipe apparaîtront ici. Seuls les administrateurs et le propriétaire peuvent en créer."}
        </p>
      </header>
      {canCreate ? (
        <>
          <DraftReminder />
          {composer}
        </>
      ) : null}
    </div>
  );
}

const longToday = (): string => {
  const label = new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "long",
    weekday: "long",
  }).format(new Date());
  return label.charAt(0).toUpperCase() + label.slice(1);
};

function Today({ composer, data }: { composer: ReactNode; data: HomeData }) {
  const fullName = useAuthStore((state) => state.currentUser?.full_name);
  const firstName = fullName?.trim().split(/\s+/)[0];
  const nothingUrgent = data.overdue.total === 0 && data.today.total === 0;

  return (
    <div className="space-y-8">
      <header>
        <p className="text-muted-foreground text-sm">{longToday()}</p>
        <h1 className="text-page-title">
          Bonjour{firstName ? ` ${firstName}` : ""}
        </h1>
      </header>

      <DraftReminder />
      {composer ? (
        <section aria-labelledby="home-new-project">
          <h2 className="sr-only" id="home-new-project">
            Décrire un nouveau projet
          </h2>
          {composer}
        </section>
      ) : null}

      <div className="grid min-w-0 items-start gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          {nothingUrgent ? (
            <p className="bg-card rounded-card flex items-center gap-3 border p-4 text-sm shadow-xs">
              <Check aria-hidden="true" className="text-success size-5" />
              Rien d’urgent aujourd’hui.
              {data.upcoming.total > 0
                ? " Voici la suite."
                : " Aucune échéance dans les 7 prochains jours."}
            </p>
          ) : null}
          <TaskGroup
            group={data.overdue}
            tone="danger"
            title="En retard"
            to="/app/tasks?due=overdue"
          />
          <TaskGroup
            group={data.today}
            title="Aujourd’hui"
            to="/app/tasks?due=today"
          />
          <TaskGroup
            group={data.upcoming}
            title="7 prochains jours"
            to="/app/tasks?due=upcoming"
          />
        </div>

        <section aria-labelledby="home-projects" className="min-w-0">
          <SectionHeader
            id="home-projects"
            title="Projets récents"
            to="/app/projects"
            total={data.project_total}
          />
          <ul className="bg-card rounded-card divide-y border shadow-xs">
            {data.projects.map((project) => (
              <li key={project.id}>
                <Link
                  className="hover:bg-accent/50 block space-y-2.5 px-4 py-3.5 transition-colors duration-150"
                  to={`/app/projects/${project.id}`}
                >
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="truncate font-medium">{project.name}</span>
                    {project.due_date ? (
                      <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                        {formatCalendarDay(project.due_date, "short")}
                      </span>
                    ) : null}
                  </span>
                  <ProjectProgress project={project} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

function SectionHeader({
  id,
  title,
  to,
  total,
}: {
  id: string;
  title: string;
  to: string;
  total: number;
}) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-3">
      <h2 className="font-semibold" id={id}>
        {title}{" "}
        <span className="text-muted-foreground font-normal tabular-nums">
          {total}
        </span>
      </h2>
      <Link
        className="text-muted-foreground hover:text-foreground text-sm underline-offset-4 hover:underline"
        to={to}
      >
        Tout voir<span className="sr-only"> : {title}</span>
      </Link>
    </div>
  );
}

function TaskGroup({
  group,
  title,
  to,
  tone,
}: {
  group: HomeTaskGroup;
  title: string;
  to: string;
  tone?: "danger";
}) {
  if (group.total === 0) return null;
  const id = `home-tasks-${to.split("=")[1] ?? ""}`;
  return (
    <section aria-labelledby={id} className="min-w-0">
      <SectionHeader id={id} title={title} to={to} total={group.total} />
      <ul
        className={
          tone === "danger"
            ? "bg-card border-destructive-border rounded-card divide-y border shadow-xs"
            : "bg-card rounded-card divide-y border shadow-xs"
        }
      >
        {group.items.map((task) => (
          <TaskSummaryRow key={task.id} task={task} />
        ))}
      </ul>
    </section>
  );
}

function HomeSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Chargement de l’accueil"
      className="space-y-8"
      role="status"
    >
      <Skeleton className="h-10 w-64" />
      <div className="grid gap-8 lg:grid-cols-[1.6fr_1fr]">
        <Skeleton className="h-64" />
        <Skeleton className="h-64" />
      </div>
    </div>
  );
}
