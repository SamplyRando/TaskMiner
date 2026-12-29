import {
  AlarmClock,
  BarChart3,
  BriefcaseBusiness,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  FolderKanban,
  Gauge,
  ListTodo,
  Timer,
} from "lucide-react";
import { useEffect, useMemo, useRef } from "react";

import { ActivityList } from "@/components/dashboard/activity-list";
import { DashboardCharts } from "@/components/dashboard/dashboard-charts";
import { DashboardFilters } from "@/components/dashboard/dashboard-filters";
import { DashboardSkeleton } from "@/components/dashboard/dashboard-skeleton";
import { DistributionOverview } from "@/components/dashboard/distribution-overview";
import { KpiCard } from "@/components/dashboard/kpi-card";
import { PriorityDistribution } from "@/components/dashboard/priority-distribution";
import { QuickStats } from "@/components/dashboard/quick-stats";
import { RecentProjects } from "@/components/dashboard/recent-projects";
import { RecentTasks } from "@/components/dashboard/recent-tasks";
import { StatusDistribution } from "@/components/dashboard/status-distribution";
import { EmptyState } from "@/components/empty-state";
import { AIUsagePanel } from "@/features/ai/ai-usage-panel";
import { useAIWorkspaceUsage } from "@/features/ai/hooks";
import { useWorkspacePermissions } from "@/features/workspaces/permissions-hooks";
import { ErrorState } from "@/components/error-state";
import { useDashboard, useDashboardProjects } from "@/features/dashboard/hooks";
import { useUserPreferences } from "@/features/settings/hooks";
import { useActiveWorkspace } from "@/hooks/use-active-workspace";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useSessionState } from "@/hooks/use-session-state";
import { useAuthStore } from "@/store/auth-store";
import type {
  DashboardParams,
  DashboardProjectListParams,
  DashboardProjectSort,
} from "@/types/dashboard";

const initialFilters: DashboardParams = {
  activity_limit: 8,
  period: "30d",
};

const periodLabels = {
  "7d": "7 jours",
  "30d": "30 jours",
  "90d": "90 jours",
} as const;

export function StatisticsPage() {
  const currentUser = useAuthStore((state) => state.currentUser);
  const workspace = useActiveWorkspace();
  const preferences = useUserPreferences();
  const defaultPeriodApplied = useRef(false);
  const [filters, setFilters] = useSessionState<DashboardParams>(
    "taskminer-dashboard-filters",
    initialFilters,
  );
  const [projectSearch, setProjectSearch] = useSessionState(
    "taskminer-dashboard-project-search",
    "",
  );
  const [projectSort, setProjectSort] = useSessionState<DashboardProjectSort>(
    "taskminer-dashboard-project-sort",
    "-created_at",
  );
  const [projectOffset, setProjectOffset] = useSessionState(
    "taskminer-dashboard-project-offset",
    0,
  );

  const scopedFilters = useMemo<DashboardParams>(() => {
    const workspaceChanged =
      filters.workspace_id !== workspace.activeWorkspaceId;
    return {
      activity_limit: filters.activity_limit,
      period: filters.period,
      ...(workspace.activeWorkspaceId
        ? { workspace_id: workspace.activeWorkspaceId }
        : {}),
      ...(!workspaceChanged && filters.project_id
        ? { project_id: filters.project_id }
        : {}),
      ...(!workspaceChanged && filters.user_id
        ? { user_id: filters.user_id }
        : {}),
    };
  }, [filters, workspace.activeWorkspaceId]);

  useEffect(() => {
    const activeWorkspaceId = workspace.activeWorkspaceId;
    if (
      activeWorkspaceId === null ||
      filters.workspace_id === activeWorkspaceId
    ) {
      return;
    }
    setFilters((current) => ({
      activity_limit: current.activity_limit,
      period: current.period,
      workspace_id: activeWorkspaceId,
    }));
    setProjectOffset(0);
  }, [
    filters.workspace_id,
    setFilters,
    setProjectOffset,
    workspace.activeWorkspaceId,
  ]);

  useEffect(() => {
    if (!preferences.data || defaultPeriodApplied.current) return;
    defaultPeriodApplied.current = true;
    const preferredPeriod = `${String(
      preferences.data.dashboard_period,
    )}d` as DashboardParams["period"];
    setFilters((current) =>
      current.period === preferredPeriod
        ? current
        : { ...current, period: preferredPeriod },
    );
  }, [preferences.data, setFilters]);
  const debouncedProjectSearch = useDebouncedValue(projectSearch);
  const dashboardQuery = useDashboard(
    scopedFilters,
    workspace.activeWorkspaceId !== null,
  );
  const dashboard = dashboardQuery.data;
  const permissions = useWorkspacePermissions(workspace.activeWorkspaceId);
  // Costs and latency are for the people who administer the workspace.
  const canSeeAIUsage = permissions.data?.permissions.manage_projects ?? false;
  const aiUsage = useAIWorkspaceUsage(
    workspace.activeWorkspaceId,
    canSeeAIUsage,
  );
  const projectParams = useMemo<DashboardProjectListParams>(
    () => ({
      limit: 5,
      offset: projectOffset,
      period: scopedFilters.period,
      sort: projectSort,
      ...(scopedFilters.workspace_id
        ? { workspace_id: scopedFilters.workspace_id }
        : {}),
      ...(scopedFilters.project_id
        ? { project_id: scopedFilters.project_id }
        : {}),
      ...(scopedFilters.user_id ? { user_id: scopedFilters.user_id } : {}),
      ...(debouncedProjectSearch ? { search: debouncedProjectSearch } : {}),
    }),
    [
      debouncedProjectSearch,
      scopedFilters.period,
      scopedFilters.project_id,
      scopedFilters.user_id,
      scopedFilters.workspace_id,
      projectOffset,
      projectSort,
    ],
  );
  const projectsQuery = useDashboardProjects(
    projectParams,
    workspace.activeWorkspaceId !== null,
  );

  const kpis = useMemo(() => {
    if (!dashboard) {
      return [];
    }

    return [
      {
        color: "neutral" as const,
        icon: BriefcaseBusiness,
        size: "compact" as const,
        title: "Espaces de travail",
        value: dashboard.kpis.workspaces,
        variation: dashboard.kpis.variations.workspaces,
      },
      {
        color: "neutral" as const,
        icon: FolderKanban,
        size: "compact" as const,
        title: "Projets",
        value: dashboard.kpis.projects,
        variation: dashboard.kpis.variations.projects,
      },
      {
        color: "violet" as const,
        icon: ListTodo,
        size: "primary" as const,
        title: "Tâches",
        value: dashboard.kpis.tasks,
        variation: dashboard.kpis.variations.tasks,
      },
      {
        color: "emerald" as const,
        icon: CheckCircle2,
        size: "primary" as const,
        title: "Tâches terminées",
        value: dashboard.kpis.completed,
        variation: dashboard.kpis.variations.completed,
      },
      {
        color: "rose" as const,
        icon: AlarmClock,
        size: "primary" as const,
        title: "Tâches en retard",
        tooltip: "Tâches non terminées dont l’échéance est dépassée.",
        value: dashboard.kpis.overdue,
        variation: null,
      },
      {
        color: "amber" as const,
        icon: CalendarClock,
        size: "compact" as const,
        title: "À échéance aujourd’hui",
        tooltip: "Tâches non terminées arrivant à échéance aujourd’hui.",
        value: dashboard.kpis.due_today,
        variation: null,
      },
      {
        color: "neutral" as const,
        icon: CalendarCheck2,
        size: "compact" as const,
        title: "À échéance cette semaine",
        tooltip: "Tâches non terminées dues avant la fin de la semaine.",
        value: dashboard.kpis.due_this_week,
        variation: null,
      },
      {
        color: "blue" as const,
        icon: Gauge,
        size: "primary" as const,
        title: "Taux de complétion",
        tooltip: "Part des tâches actives actuellement terminées.",
        value: `${dashboard.kpis.completion_rate.toLocaleString("fr-FR")}%`,
        variation: dashboard.kpis.variations.completion_rate,
      },
      {
        color: "neutral" as const,
        icon: Timer,
        size: "compact" as const,
        title: "Temps moyen de clôture",
        tooltip:
          "Durée moyenne entre création et dernière clôture des tâches terminées.",
        value: `${dashboard.kpis.average_completion_hours.toLocaleString("fr-FR")} h`,
        variation: dashboard.kpis.variations.average_completion_hours,
      },
      {
        color: "neutral" as const,
        icon: BarChart3,
        size: "compact" as const,
        title: "Tâches par projet",
        tooltip: "Nombre moyen de tâches actives par projet actif.",
        value: dashboard.kpis.average_tasks_per_project.toLocaleString("fr-FR"),
        variation: dashboard.kpis.variations.average_tasks_per_project,
      },
    ];
  }, [dashboard]);

  if (dashboardQuery.isError || workspace.isError) {
    return (
      <ErrorState
        error={dashboardQuery.error ?? workspace.error}
        onRetry={() => {
          void dashboardQuery.refetch();
          void workspace.refetch();
        }}
      />
    );
  }

  if (!workspace.isPending && workspace.workspaces.length === 0) {
    return (
      <EmptyState
        description="Les statistiques apparaîtront dès que vous aurez un espace de travail."
        title="Aucun espace de travail"
      />
    );
  }

  if (!dashboard) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="min-w-0 space-y-8">
      <header className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-page-title">Statistiques</h1>
          <p className="text-muted-foreground mt-1">
            Volumes, tendances et répartition du travail, actualisés toutes les
            30 secondes.
          </p>
        </div>
        {dashboardQuery.isFetching ? (
          <p aria-live="polite" className="text-muted-foreground text-xs">
            Actualisation…
          </p>
        ) : null}
      </header>

      <DashboardFilters
        filters={scopedFilters}
        onChange={(nextFilters) => {
          setProjectOffset(0);
          if (
            nextFilters.workspace_id &&
            nextFilters.workspace_id !== workspace.activeWorkspaceId
          ) {
            workspace.selectWorkspace(nextFilters.workspace_id);
          }
          setFilters(nextFilters);
        }}
        options={dashboard.filter_options}
      />

      <section
        aria-label="Indicateurs clés"
        className="bg-border rounded-card grid gap-px overflow-hidden border shadow-xs"
      >
        <div className="bg-border grid gap-px sm:grid-cols-2 xl:grid-cols-4">
          {kpis
            .filter((kpi) => kpi.size === "primary")
            .map((kpi) => (
              <KpiCard {...kpi} key={kpi.title} />
            ))}
        </div>
        <div className="bg-border grid grid-cols-2 gap-px md:grid-cols-3 xl:grid-cols-6">
          {kpis
            .filter((kpi) => kpi.size === "compact")
            .map((kpi) => (
              <KpiCard {...kpi} key={kpi.title} />
            ))}
        </div>
      </section>

      <section className="grid min-w-0 gap-4 lg:grid-cols-2">
        <StatusDistribution items={dashboard.status_distribution} />
        <PriorityDistribution items={dashboard.priority_distribution} />
      </section>

      <DashboardCharts
        periodLabel={periodLabels[scopedFilters.period]}
        priorities={dashboard.priority_distribution}
        statuses={dashboard.status_distribution}
        trends={dashboard.trends}
      />

      <DistributionOverview
        assignees={dashboard.assignee_distribution}
        events={dashboard.event_distribution}
        projects={dashboard.project_distribution}
      />

      <QuickStats stats={dashboard.quick_stats} />

      {canSeeAIUsage ? (
        <AIUsagePanel
          data={aiUsage.data}
          error={aiUsage.error}
          isPending={aiUsage.isPending}
          onRetry={() => void aiUsage.refetch()}
        />
      ) : null}

      <section className="grid min-w-0 gap-4 xl:grid-cols-2">
        <ActivityList
          items={dashboard.recent_activities}
          limit={scopedFilters.activity_limit}
          onLimitChange={(activityLimit) => {
            setFilters((current) => ({
              ...current,
              activity_limit: activityLimit,
            }));
          }}
        />
        {projectsQuery.isError ? (
          <ErrorState
            error={projectsQuery.error}
            onRetry={() => void projectsQuery.refetch()}
          />
        ) : (
          <RecentProjects
            items={projectsQuery.data?.items ?? []}
            loading={projectsQuery.isPending}
            serverControls={{
              limit: projectParams.limit,
              offset: projectParams.offset,
              onPageChange: setProjectOffset,
              onSearchChange: (search) => {
                setProjectOffset(0);
                setProjectSearch(search);
              },
              onSortChange: (sort) => {
                setProjectOffset(0);
                setProjectSort(sort);
              },
              search: projectSearch,
              sort: projectSort,
              total: projectsQuery.data?.total ?? 0,
            }}
          />
        )}
      </section>

      <RecentTasks
        description={`Tâches créées sur la période sélectionnée (${periodLabels[scopedFilters.period]}).`}
        emptyDescription="Créez une tâche depuis un projet pour la retrouver ici."
        emptyTitle="Aucune tâche récente"
        items={dashboard.recent_tasks}
        title="Tâches récentes"
      />

      {currentUser ? (
        <RecentTasks
          description="Vos tâches actives assignées, triées par urgence puis par échéance."
          emptyDescription="Aucune tâche active ne vous est assignée."
          emptyTitle="Vous êtes à jour"
          items={dashboard.my_tasks}
          title="Mes tâches"
        />
      ) : null}
    </div>
  );
}
