import type { PaginationState, SortingState } from "@tanstack/react-table";
import { AlertTriangle, Plus, Search, Upload } from "lucide-react";
import { useEffect, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";

import { DataTable } from "@/components/data-table/data-table";
import { EntityPageHeader } from "@/components/entity-page-header";
import { ErrorState } from "@/components/error-state";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Facet } from "@/components/ui/facet";
import { Input } from "@/components/ui/input";
import {
  useImportProjectTemplate,
  useProjects,
} from "@/features/projects/hooks";
import { getProjectColumns } from "@/features/projects/project-columns";
import { ProjectMobileRow } from "@/features/projects/project-row";
import { useProjectWorkbench } from "@/features/projects/use-project-workbench";
import { useUserPreferences } from "@/features/settings/hooks";
import { getPlanLimitMessage } from "@/features/subscriptions/errors";
import { useWorkspaceSubscription } from "@/features/subscriptions/hooks";
import { useWorkspacePermissions } from "@/features/workspaces/permissions-hooks";
import { useActiveWorkspace } from "@/hooks/use-active-workspace";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useSessionState } from "@/hooks/use-session-state";
import type { ProjectSort } from "@/types/project";

const initialPagination: PaginationState = { pageIndex: 0, pageSize: 20 };
const initialSorting: SortingState = [{ desc: true, id: "created_at" }];

function getSortParameter(sorting: SortingState): ProjectSort {
  const firstSort = sorting[0];
  const field =
    firstSort?.id === "name" ||
    firstSort?.id === "updated_at" ||
    firstSort?.id === "created_at"
      ? firstSort.id
      : "created_at";

  return `${firstSort?.desc === false ? "" : "-"}${field}` as ProjectSort;
}

export function ProjectsPage() {
  const navigate = useNavigate();
  const { activeWorkspaceId } = useActiveWorkspace();
  const permissionsQuery = useWorkspacePermissions(activeWorkspaceId);
  const subscriptionQuery = useWorkspaceSubscription(activeWorkspaceId);
  const canManage = permissionsQuery.data?.permissions.manage_projects ?? false;
  const preferences = useUserPreferences();
  const pageSizeApplied = useRef(false);
  const importInput = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useSessionState("taskminer-projects-search", "");
  const debouncedSearch = useDebouncedValue(search.trim(), 300);
  const [pagination, setPagination] = useSessionState(
    "taskminer-projects-pagination",
    initialPagination,
  );
  const [sorting, setSorting] = useSessionState<SortingState>(
    "taskminer-projects-sorting",
    initialSorting,
  );
  const usage = subscriptionQuery.data;
  const isLimitReached = Boolean(
    usage && usage.usage.projects >= usage.limits.projects,
  );
  const canCreate = canManage && !isLimitReached;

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
      limit: pagination.pageSize,
      skip: pagination.pageIndex * pagination.pageSize,
      sort: getSortParameter(sorting),
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
      ...(activeWorkspaceId ? { workspace_id: activeWorkspaceId } : {}),
    },
    activeWorkspaceId !== null,
  );
  const importTemplate = useImportProjectTemplate();
  const projects = projectsQuery.data?.items ?? [];
  const workbench = useProjectWorkbench({
    onCreated: (project) => {
      void navigate(`/app/projects/${project.id}`);
    },
    projects,
    workspaceId: activeWorkspaceId,
  });
  const rowOptions = { canManage, handlers: workbench.handlers };

  const handleImport = async (file: File) => {
    if (!activeWorkspaceId) return;
    try {
      const project = await importTemplate.mutateAsync({
        file,
        workspaceId: activeWorkspaceId,
      });
      await navigate(`/app/projects/${project.id}`);
    } catch (error) {
      workbench.notify({
        message:
          getPlanLimitMessage(error) ??
          "Ce fichier n’est pas un modèle TaskMiner valide.",
        type: "error",
      });
    }
  };

  return (
    <div className="space-y-5">
      <EntityPageHeader
        actions={
          canManage ? (
            <div className="flex flex-wrap gap-2">
              <input
                accept="application/json,.json"
                aria-label="Fichier de modèle de projet"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void handleImport(file);
                  event.target.value = "";
                }}
                ref={importInput}
                type="file"
              />
              <Button
                disabled={!canCreate}
                isLoading={importTemplate.isPending}
                onClick={() => {
                  importInput.current?.click();
                }}
                type="button"
                variant="outline"
              >
                <Upload aria-hidden="true" className="size-4" />
                Importer un modèle
              </Button>
              <Button
                disabled={!canCreate}
                onClick={workbench.createProject}
                type="button"
                variant="outline"
              >
                <Plus aria-hidden="true" className="size-4" />
                Nouveau projet
              </Button>
              {canCreate ? (
                <Link className={buttonVariants()} to="/app/ai">
                  <Facet className="size-4" tone="current" />
                  Générer avec l’IA
                </Link>
              ) : null}
            </div>
          ) : null
        }
        description="L’avancement et les échéances de chaque projet."
        title="Mes projets"
      />

      {isLimitReached && canManage ? (
        <p
          className="border-warning-border bg-warning-subtle text-warning flex items-start gap-2 rounded-md border px-4 py-3 text-sm"
          role="status"
        >
          <AlertTriangle
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0"
          />
          <span>
            Les {usage?.limits.projects} projets de cette offre sont utilisés.
            Supprimez un projet terminé
            {usage?.plan === "free" ? (
              <>
                {" "}
                ou{" "}
                <Link
                  className="font-medium underline underline-offset-4"
                  to="/app/subscription"
                >
                  comparez avec l’offre Pro
                </Link>
              </>
            ) : null}{" "}
            pour en créer un autre.
          </span>
        </p>
      ) : null}

      <div className="relative max-w-md">
        <Search
          aria-hidden="true"
          className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2"
        />
        <Input
          aria-label="Rechercher un projet"
          className="pl-9"
          onChange={(event) => {
            setSearch(event.target.value);
            setPagination((current) => ({ ...current, pageIndex: 0 }));
          }}
          placeholder="Rechercher un projet…"
          type="search"
          value={search}
        />
      </div>

      {projectsQuery.isError && !projectsQuery.data ? (
        <ErrorState
          error={projectsQuery.error}
          onRetry={() => {
            void projectsQuery.refetch();
          }}
        />
      ) : (
        <DataTable
          columns={getProjectColumns(rowOptions)}
          data={projects}
          emptyAction={
            search ? (
              <Button
                onClick={() => {
                  setSearch("");
                }}
                type="button"
                variant="outline"
              >
                Effacer la recherche
              </Button>
            ) : canCreate ? (
              <Link className={buttonVariants()} to="/app/ai">
                <Facet className="size-4" tone="current" />
                Générer un projet avec l’IA
              </Link>
            ) : undefined
          }
          emptyDescription={
            search
              ? "Aucun projet ne porte ce nom."
              : canManage
                ? "Décrivez votre idée, TaskMiner prépare les étapes et les tâches."
                : "Les projets créés par l’équipe apparaîtront ici."
          }
          emptyTitle={search ? "Aucun résultat" : "Aucun projet"}
          isLoading={projectsQuery.isPending}
          manualPagination
          manualSorting
          onPaginationChange={setPagination}
          onSortingChange={(updater) => {
            setSorting(updater);
            setPagination((current) => ({ ...current, pageIndex: 0 }));
          }}
          pageCount={Math.ceil(
            (projectsQuery.data?.total ?? 0) / pagination.pageSize,
          )}
          pagination={pagination}
          renderMobileRow={(project) => (
            <ProjectMobileRow {...rowOptions} project={project} />
          )}
          sorting={sorting}
          total={projectsQuery.data?.total ?? 0}
        />
      )}
      {workbench.dialogs}
    </div>
  );
}
