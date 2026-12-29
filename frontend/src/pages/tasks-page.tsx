import type { PaginationState, SortingState } from "@tanstack/react-table";
import { Columns3, List, Plus, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { useSearchParams } from "react-router-dom";

import { DataTable } from "@/components/data-table/data-table";
import { EmptyState } from "@/components/empty-state";
import { EmptyStateLink } from "@/components/empty-state-link";
import { EntityPageHeader } from "@/components/entity-page-header";
import { ErrorState } from "@/components/error-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useProjects } from "@/features/projects/hooks";
import { useUserPreferences } from "@/features/settings/hooks";
import { useKanbanTasks, useTasks } from "@/features/tasks/hooks";
import { TaskKanban } from "@/features/tasks/kanban/task-kanban";
import { getTaskColumns } from "@/features/tasks/task-columns";
import { TaskMobileRow } from "@/features/tasks/task-row";
import { taskPriorityLabels } from "@/features/tasks/task-presentation";
import { useTaskWorkbench } from "@/features/tasks/use-task-workbench";
import { useAssignableWorkspaceMembers } from "@/features/workspaces/hooks";
import { useWorkspacePermissions } from "@/features/workspaces/permissions-hooks";
import { getMemberPrimaryLabel } from "@/features/workspaces/workspace-member-utils";
import { useActiveWorkspace } from "@/hooks/use-active-workspace";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useSessionState } from "@/hooks/use-session-state";
import { getLocalToday } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useTaskViewStore } from "@/store/task-view-store";
import { getProjectStatuses } from "@/types/project";
import {
  TASK_PRIORITIES,
  type TaskKanbanParams,
  type TaskPriority,
  type TaskSort,
  type TaskStatus,
} from "@/types/task";

const situations = [
  { id: "open", label: "En cours" },
  { id: "overdue", label: "En retard" },
  { id: "today", label: "Aujourd’hui" },
  { id: "upcoming", label: "7 prochains jours" },
  { id: "blocked", label: "Bloquées" },
  { id: "done", label: "Terminées" },
  { id: "all", label: "Toutes" },
] as const;

type Situation = (typeof situations)[number]["id"];

const isSituation = (value: string | null): value is Situation =>
  situations.some(({ id }) => id === value);

type TaskFilters = {
  assignee: string;
  priority: TaskPriority | "";
  projectId: string;
  situation: Situation;
  status: TaskStatus;
};

const initialFilters: TaskFilters = {
  assignee: "",
  priority: "",
  projectId: "",
  situation: "open",
  status: "",
};
const initialPagination: PaginationState = { pageIndex: 0, pageSize: 20 };
const initialSorting: SortingState = [{ desc: false, id: "due_date" }];

const getSortParameter = (sorting: SortingState): TaskSort => {
  const current = sorting[0];
  const field =
    current?.id === "title" || current?.id === "priority"
      ? current.id
      : "due_date";
  return current?.desc ? `-${field}` : field;
};

const getSituationParameters = (
  situation: Situation,
): Partial<TaskKanbanParams> => {
  switch (situation) {
    case "all":
      return {};
    case "blocked":
      return { blocked: true };
    case "done":
      return { completed: true };
    case "open":
      return { completed: false };
    default:
      return { due: situation, today: getLocalToday() };
  }
};

export function TasksPage() {
  const preferences = useUserPreferences();
  const pageSizeApplied = useRef(false);
  const mode = useTaskViewStore((state) => state.mode);
  const setMode = useTaskViewStore((state) => state.setMode);
  const { activeWorkspaceId } = useActiveWorkspace();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useSessionState("taskminer-tasks-search", "");
  const debouncedSearch = useDebouncedValue(search.trim(), 300);
  const [filters, setFilters] = useSessionState<TaskFilters>(
    "taskminer-tasks-filters",
    initialFilters,
  );
  const [pagination, setPagination] = useSessionState(
    "taskminer-tasks-pagination",
    initialPagination,
  );
  const [sorting, setSorting] = useSessionState<SortingState>(
    "taskminer-tasks-sort",
    initialSorting,
  );

  const updateFilters = (next: Partial<TaskFilters>) => {
    setFilters((current) => ({ ...current, ...next }));
    setPagination((current) => ({ ...current, pageIndex: 0 }));
  };

  // Links such as /app/tasks?due=overdue set the filters, then leave a clean
  // address: the filters stay editable and a refresh keeps the later choices.
  const dueParameter = searchParams.get("due");
  const projectParameter = searchParams.get("project");
  useEffect(() => {
    if (dueParameter === null && projectParameter === null) return;
    setFilters({
      ...initialFilters,
      ...(isSituation(dueParameter) ? { situation: dueParameter } : {}),
      ...(projectParameter ? { projectId: projectParameter } : {}),
    });
    setSearch("");
    setPagination((current) => ({ ...current, pageIndex: 0 }));
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete("due");
        next.delete("project");
        return next;
      },
      { replace: true },
    );
  }, [
    dueParameter,
    projectParameter,
    setFilters,
    setPagination,
    setSearch,
    setSearchParams,
  ]);

  useEffect(() => {
    if (!preferences.data || pageSizeApplied.current) return;
    pageSizeApplied.current = true;
    setPagination((current) =>
      current.pageSize === preferences.data.items_per_page
        ? current
        : { pageIndex: 0, pageSize: preferences.data.items_per_page },
    );
  }, [preferences.data, setPagination]);

  const projectsQuery = useProjects(
    {
      limit: 100,
      skip: 0,
      sort: "name",
      ...(activeWorkspaceId ? { workspace_id: activeWorkspaceId } : {}),
    },
    activeWorkspaceId !== null,
  );
  const permissionsQuery = useWorkspacePermissions(activeWorkspaceId);
  const canManage = permissionsQuery.data?.permissions.manage_tasks ?? false;
  const canCreateProject =
    permissionsQuery.data?.permissions.manage_projects ?? false;
  const membersQuery = useAssignableWorkspaceMembers(
    activeWorkspaceId,
    canManage,
  );
  const projects = useMemo(
    () => projectsQuery.data?.items ?? [],
    [projectsQuery.data?.items],
  );
  // Columns differ between projects: the board always shows one of them.
  const projectId =
    projects.find(({ id }) => id === filters.projectId)?.id ??
    (mode === "kanban" ? (projects[0]?.id ?? "") : "");
  const selectedProject = projects.find(({ id }) => id === projectId);
  const statuses = selectedProject ? getProjectStatuses(selectedProject) : [];
  const status = statuses.some(({ key }) => key === filters.status)
    ? filters.status
    : "";
  const situationParameters = getSituationParameters(filters.situation);
  if (mode === "kanban") {
    // The board already separates finished tasks from the others.
    delete situationParameters.completed;
  }
  const parameters: TaskKanbanParams = {
    sort: getSortParameter(sorting),
    ...situationParameters,
    ...(debouncedSearch ? { search: debouncedSearch } : {}),
    ...(filters.priority ? { priority: filters.priority } : {}),
    ...(filters.assignee === "none"
      ? { unassigned: true }
      : filters.assignee
        ? { assigned_user_id: filters.assignee }
        : {}),
    ...(projectId ? { project_id: projectId } : {}),
    ...(status ? { status } : {}),
    ...(activeWorkspaceId ? { workspace_id: activeWorkspaceId } : {}),
  };
  const isReady = activeWorkspaceId !== null && projectsQuery.isSuccess;
  const tasksQuery = useTasks(
    {
      ...parameters,
      limit: pagination.pageSize,
      skip: pagination.pageIndex * pagination.pageSize,
    },
    mode === "list" && isReady,
  );
  const kanbanQuery = useKanbanTasks(
    parameters,
    mode === "kanban" && isReady && Boolean(projectId),
  );
  const workbench = useTaskWorkbench({
    canManage,
    projects,
    workspaceId: activeWorkspaceId,
  });
  const rowOptions = {
    canManage,
    currentUserId: workbench.currentUserId,
    handlers: workbench.handlers,
    onUpdate: workbench.updateTask,
    projects,
  };

  const isFiltered = Boolean(
    search ||
    filters.assignee ||
    filters.priority ||
    filters.status ||
    filters.projectId ||
    filters.situation !== "open",
  );
  const clearFilters = () => {
    setSearch("");
    updateFilters(initialFilters);
  };
  const activeQuery = mode === "list" ? tasksQuery : kanbanQuery;
  const failedQuery = [projectsQuery, permissionsQuery, activeQuery].find(
    (query) => query.isError && query.data === undefined,
  );
  const createButton =
    projects.length > 0 && canManage ? (
      <Button
        onClick={() => {
          workbench.createTask({ projectId });
        }}
        type="button"
      >
        <Plus aria-hidden="true" className="size-4" />
        Nouvelle tâche
      </Button>
    ) : undefined;
  const emptyAction = isFiltered ? (
    <Button onClick={clearFilters} type="button" variant="outline">
      Effacer les filtres
    </Button>
  ) : (
    createButton
  );

  if (projectsQuery.isSuccess && projects.length === 0) {
    return (
      <div className="space-y-6">
        <EntityPageHeader
          description="Tout ce que l’équipe a à faire, au même endroit."
          title="Mes tâches"
        />
        <div className="bg-card rounded-card border">
          <EmptyState
            action={
              canCreateProject ? (
                <EmptyStateLink to="/app">Créer un projet</EmptyStateLink>
              ) : undefined
            }
            description={
              canCreateProject
                ? "Les tâches appartiennent à un projet. Décrivez le vôtre, TaskMiner prépare les premières."
                : "Les tâches apparaîtront ici dès qu’un projet sera créé par l’équipe."
            }
            title="Pas encore de tâche"
          />
        </div>
        {workbench.dialogs}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <EntityPageHeader
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div
              aria-label="Mode d’affichage des tâches"
              className="bg-surface-sunken flex gap-1 rounded-lg border p-1"
              role="group"
            >
              {(
                [
                  { icon: List, id: "list", label: "Liste" },
                  { icon: Columns3, id: "kanban", label: "Kanban" },
                ] as const
              ).map(({ icon: Icon, id, label }) => (
                <Button
                  aria-pressed={mode === id}
                  className={cn(
                    "h-8 px-3",
                    mode === id && "bg-surface hover:bg-surface shadow-xs",
                  )}
                  key={id}
                  onClick={() => {
                    setMode(id);
                  }}
                  type="button"
                  variant="ghost"
                >
                  <Icon aria-hidden="true" className="size-4" />
                  {label}
                </Button>
              ))}
            </div>
            {createButton}
          </div>
        }
        description="Tout ce que l’équipe a à faire, au même endroit."
        title="Mes tâches"
      />

      <div className="space-y-3">
        <div
          aria-label="Situation des tâches"
          className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0"
          role="group"
        >
          {situations
            .filter(
              ({ id }) => mode === "list" || (id !== "open" && id !== "done"),
            )
            .map(({ id, label }) => {
              const isActive =
                filters.situation === id ||
                (mode === "kanban" &&
                  id === "all" &&
                  (filters.situation === "open" ||
                    filters.situation === "done"));
              return (
                <Button
                  aria-pressed={isActive}
                  className={cn(
                    "h-8 shrink-0 rounded-full px-3 font-normal",
                    isActive &&
                      "border-brand-border bg-brand-subtle text-brand hover:bg-brand-subtle font-medium",
                  )}
                  key={id}
                  onClick={() => {
                    updateFilters({ situation: id });
                  }}
                  type="button"
                  variant="outline"
                >
                  {label}
                </Button>
              );
            })}
        </div>
        <div className="grid grid-cols-2 gap-2 lg:flex">
          <div className="relative col-span-2 lg:min-w-48 lg:flex-[1.4]">
            <Search
              aria-hidden="true"
              className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2"
            />
            <Input
              aria-label="Rechercher une tâche"
              className="pl-9"
              onChange={(event) => {
                setSearch(event.target.value);
                setPagination((current) => ({ ...current, pageIndex: 0 }));
              }}
              placeholder="Rechercher…"
              type="search"
              value={search}
            />
          </div>
          <Select
            aria-label="Filtrer par projet"
            onChange={(event) => {
              updateFilters({ projectId: event.target.value, status: "" });
            }}
            value={projectId}
          >
            {mode === "list" ? (
              <option value="">Tous les projets</option>
            ) : null}
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Filtrer par responsable"
            onChange={(event) => {
              updateFilters({ assignee: event.target.value });
            }}
            value={filters.assignee}
          >
            <option value="">Tous les responsables</option>
            <option value={workbench.currentUserId}>Moi</option>
            <option value="none">Non attribuées</option>
            {(membersQuery.data?.items ?? [])
              .filter(({ user_id }) => user_id !== workbench.currentUserId)
              .map((member) => (
                <option key={member.user_id} value={member.user_id}>
                  {getMemberPrimaryLabel(member)}
                </option>
              ))}
          </Select>
          <Select
            aria-label="Filtrer par priorité"
            onChange={(event) => {
              updateFilters({
                priority: event.target.value as TaskPriority | "",
              });
            }}
            value={filters.priority}
          >
            <option value="">Toutes les priorités</option>
            {TASK_PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {taskPriorityLabels[priority]}
              </option>
            ))}
          </Select>
          {projectId ? (
            // Each project has its own statuses: there is no common list.
            <Select
              aria-label="Filtrer par statut"
              onChange={(event) => {
                updateFilters({ status: event.target.value });
              }}
              value={status}
            >
              <option value="">Tous les statuts</option>
              {statuses.map((item) => (
                <option key={item.key} value={item.key}>
                  {item.label}
                </option>
              ))}
            </Select>
          ) : null}
          {isFiltered ? (
            <Button
              className="text-muted-foreground"
              onClick={clearFilters}
              type="button"
              variant="ghost"
            >
              <X aria-hidden="true" className="size-4" />
              Effacer
            </Button>
          ) : null}
        </div>
      </div>

      {failedQuery ? (
        <ErrorState
          error={failedQuery.error}
          onRetry={() => {
            void failedQuery.refetch();
          }}
        />
      ) : mode === "kanban" ? (
        <TaskKanban
          canManageTasks={canManage}
          currentUserId={workbench.currentUserId}
          emptyAction={emptyAction}
          handlers={workbench.handlers}
          isLoading={kanbanQuery.isPending}
          onStatusChange={workbench.updateStatus}
          showProject={false}
          statusFilter={status}
          statuses={statuses}
          tasks={kanbanQuery.data?.items ?? []}
        />
      ) : (
        <DataTable
          columns={getTaskColumns(rowOptions)}
          data={tasksQuery.data?.items ?? []}
          emptyAction={emptyAction}
          emptyDescription={
            isFiltered
              ? "Aucune tâche ne correspond à ces critères."
              : "Aucune tâche en cours dans vos projets."
          }
          emptyTitle={isFiltered ? "Aucun résultat" : "Tout est à jour"}
          isLoading={tasksQuery.isPending}
          manualPagination
          manualSorting
          onPaginationChange={setPagination}
          onSortingChange={(updater) => {
            setSorting(updater);
            setPagination((current) => ({ ...current, pageIndex: 0 }));
          }}
          pageCount={Math.ceil(
            (tasksQuery.data?.total ?? 0) / pagination.pageSize,
          )}
          pagination={pagination}
          renderMobileRow={(task) => (
            <TaskMobileRow {...rowOptions} task={task} />
          )}
          sorting={sorting}
          stackedUntil={1151}
          total={tasksQuery.data?.total ?? 0}
        />
      )}
      {workbench.dialogs}
    </div>
  );
}
