import type { PaginationState, SortingState } from "@tanstack/react-table";
import { Plus, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";

import { DataTable } from "@/components/data-table/data-table";
import { DeleteDialog } from "@/components/delete-dialog";
import { EntityPageHeader } from "@/components/entity-page-header";
import { ErrorState } from "@/components/error-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useUserPreferences } from "@/features/settings/hooks";
import { useActiveWorkspace } from "@/hooks/use-active-workspace";
import { useSessionState } from "@/hooks/use-session-state";
import { useAuthStore } from "@/store/auth-store";
import { getPlanLimitMessage } from "@/features/subscriptions/errors";
import {
  useCreateWorkspace,
  useDeleteWorkspace,
  useRecoverableWorkspaces,
  useRestoreWorkspace,
  useUpdateWorkspace,
} from "@/features/workspaces/hooks";
import { getWorkspaceDeletionErrorMessage } from "@/features/workspaces/errors";
import { getWorkspaceColumns } from "@/features/workspaces/workspace-columns";
import { WorkspaceFormDialog } from "@/features/workspaces/workspace-form-dialog";
import type { Workspace, WorkspaceInput } from "@/types/workspace";
import { formatDate } from "@/lib/format";

const initialPagination: PaginationState = { pageIndex: 0, pageSize: 20 };

export function WorkspacePage() {
  const { search: locationSearch } = useLocation();
  // Checkout sessions already open, and their configured return address, come
  // back here: hand the result over to the subscription page.
  if (new URLSearchParams(locationSearch).has("billing")) {
    return <Navigate replace to={`/app/subscription${locationSearch}`} />;
  }
  return <WorkspaceList />;
}

function WorkspaceList() {
  const currentUserId = useAuthStore((state) => state.currentUser?.id ?? "");
  const workspace = useActiveWorkspace();
  const preferences = useUserPreferences();
  const pageSizeApplied = useRef(false);
  const [search, setSearch] = useSessionState(
    "taskminer-workspaces-search",
    "",
  );
  const [pagination, setPagination] = useSessionState(
    "taskminer-workspaces-pagination",
    initialPagination,
  );
  const [sorting, setSorting] = useSessionState<SortingState>(
    "taskminer-workspaces-sorting",
    [],
  );
  const [formOpen, setFormOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [selectedWorkspace, setSelectedWorkspace] = useState<Workspace | null>(
    null,
  );

  useEffect(() => {
    if (!preferences.data || pageSizeApplied.current) return;
    pageSizeApplied.current = true;
    setPagination((current) =>
      current.pageSize === preferences.data.items_per_page
        ? current
        : { pageIndex: 0, pageSize: preferences.data.items_per_page },
    );
  }, [preferences.data, setPagination]);

  const createWorkspace = useCreateWorkspace();
  const updateWorkspace = useUpdateWorkspace();
  const deleteWorkspace = useDeleteWorkspace();
  const recoverableWorkspaces = useRecoverableWorkspaces();
  const restoreWorkspace = useRestoreWorkspace();

  const filteredWorkspaces = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase("fr");
    if (!normalizedSearch) {
      return workspace.workspaces;
    }

    return workspace.workspaces.filter(
      (workspace) =>
        workspace.name.toLocaleLowerCase("fr").includes(normalizedSearch) ||
        workspace.description
          ?.toLocaleLowerCase("fr")
          .includes(normalizedSearch),
    );
  }, [search, workspace.workspaces]);

  const columns = useMemo(
    () =>
      getWorkspaceColumns({
        currentUserId,
        onDelete: (workspace) => {
          deleteWorkspace.reset();
          setSelectedWorkspace(workspace);
          setDeleteOpen(true);
        },
        onEdit: (workspace) => {
          updateWorkspace.reset();
          setSelectedWorkspace(workspace);
          setFormOpen(true);
        },
      }),
    [currentUserId, deleteWorkspace, updateWorkspace],
  );

  const handleSubmit = async (data: WorkspaceInput) => {
    try {
      if (selectedWorkspace) {
        await updateWorkspace.mutateAsync({
          data,
          workspaceId: selectedWorkspace.id,
        });
      } else {
        await createWorkspace.mutateAsync(data);
      }
      setFormOpen(false);
    } catch {
      // L'erreur de mutation reste affichée dans la boîte de dialogue.
    }
  };

  const handleDelete = async () => {
    if (!selectedWorkspace) {
      return;
    }

    try {
      await deleteWorkspace.mutateAsync(selectedWorkspace.id);
      setDeleteOpen(false);
      setSelectedWorkspace(null);
    } catch {
      // L'erreur de mutation reste affichée dans la boîte de dialogue.
    }
  };

  return (
    <div className="space-y-6">
      <EntityPageHeader
        actions={
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Button
              onClick={() => {
                createWorkspace.reset();
                setSelectedWorkspace(null);
                setFormOpen(true);
              }}
              type="button"
            >
              <Plus aria-hidden="true" className="size-4" />
              Nouvel espace
            </Button>
          </div>
        }
        description="Un espace regroupe des projets, des membres et un abonnement. Un seul suffit pour commencer."
        title="Espaces de travail"
      />

      <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-section-title">Vos espaces</h2>
          <p className="text-muted-foreground text-sm">
            Tous les espaces auxquels vous avez accès.
          </p>
        </div>
        <div className="relative w-full max-w-md">
          <Search
            aria-hidden="true"
            className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2"
          />
          <Input
            aria-label="Rechercher un espace de travail"
            className="pl-9"
            onChange={(event) => {
              setSearch(event.target.value);
              setPagination((current) => ({ ...current, pageIndex: 0 }));
            }}
            placeholder="Rechercher un espace…"
            value={search}
          />
        </div>
      </div>

      {workspace.isError ? (
        <ErrorState
          error={workspace.error}
          onRetry={() => void workspace.refetch()}
        />
      ) : (
        <DataTable
          columns={columns}
          data={filteredWorkspaces}
          emptyAction={
            search ? undefined : (
              <Button
                onClick={() => {
                  createWorkspace.reset();
                  setSelectedWorkspace(null);
                  setFormOpen(true);
                }}
                type="button"
              >
                <Plus aria-hidden="true" className="size-4" />
                Créer un espace
              </Button>
            )
          }
          emptyDescription="Créez un espace pour regrouper vos projets."
          emptyTitle={search ? "Aucun résultat" : "Aucun espace de travail"}
          isLoading={workspace.isPending}
          manualPagination={false}
          manualSorting={false}
          mobileLabels={{
            created_at: "Créé le",
            description: "Description",
            name: "Espace",
          }}
          onPaginationChange={setPagination}
          onSortingChange={setSorting}
          pageCount={Math.ceil(filteredWorkspaces.length / pagination.pageSize)}
          pagination={pagination}
          sorting={sorting}
          total={filteredWorkspaces.length}
        />
      )}

      {recoverableWorkspaces.data?.length ? (
        <section
          className="space-y-3 border-t pt-6"
          aria-labelledby="recoverable-workspaces"
        >
          <div>
            <h2 className="font-semibold" id="recoverable-workspaces">
              Espaces supprimés
            </h2>
            <p className="text-muted-foreground text-sm">
              Vous pouvez les restaurer, avec leurs projets, pendant 30 jours.
            </p>
          </div>
          <div className="space-y-2">
            {recoverableWorkspaces.data.map((item) => (
              <div
                className="bg-card rounded-card flex flex-wrap items-center justify-between gap-3 border px-4 py-3 shadow-xs"
                key={item.id}
              >
                <div>
                  <p className="font-medium">{item.name}</p>
                  <p className="text-muted-foreground text-sm">
                    Récupérable jusqu’au {formatDate(item.recoverable_until)}
                  </p>
                </div>
                <Button
                  disabled={restoreWorkspace.isPending}
                  onClick={() => {
                    restoreWorkspace.mutate(item.id);
                  }}
                  type="button"
                  variant="outline"
                >
                  Restaurer
                </Button>
              </div>
            ))}
          </div>
          {restoreWorkspace.isError ? (
            <p className="text-destructive text-sm" role="alert">
              {getPlanLimitMessage(restoreWorkspace.error) ??
                "L’espace de travail n’a pas pu être restauré."}
            </p>
          ) : null}
        </section>
      ) : null}

      <WorkspaceFormDialog
        error={
          selectedWorkspace ? updateWorkspace.error : createWorkspace.error
        }
        errorMessage={
          selectedWorkspace
            ? undefined
            : getPlanLimitMessage(createWorkspace.error)
        }
        isPending={
          selectedWorkspace
            ? updateWorkspace.isPending
            : createWorkspace.isPending
        }
        onOpenChange={setFormOpen}
        onSubmit={handleSubmit}
        open={formOpen}
        workspace={selectedWorkspace}
      />

      <DeleteDialog
        description={`L’espace « ${selectedWorkspace?.name ?? ""} » et ses projets deviendront inaccessibles. Vous pourrez le restaurer pendant 30 jours.`}
        error={deleteWorkspace.error}
        errorMessage={getWorkspaceDeletionErrorMessage(deleteWorkspace.error)}
        isPending={deleteWorkspace.isPending}
        onConfirm={handleDelete}
        onOpenChange={setDeleteOpen}
        open={deleteOpen}
        title="Supprimer cet espace de travail ?"
      />
    </div>
  );
}
