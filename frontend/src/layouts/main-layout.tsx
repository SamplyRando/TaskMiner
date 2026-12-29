import { useEffect, useRef, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";

import { AppearanceSync } from "@/components/providers/appearance-sync";
import { SkipLink } from "@/components/skip-link";
import { useWorkspacePermissions } from "@/features/workspaces/permissions-hooks";
import { WorkspaceGate } from "@/features/workspaces/workspace-gate";
import { useActiveWorkspace } from "@/hooks/use-active-workspace";
import { useDocumentTitle } from "@/hooks/use-document-title";
import { useProfileSync } from "@/hooks/use-profile-sync";
import { Sidebar } from "@/layouts/sidebar";
import { Topbar } from "@/layouts/topbar";

const pageTitles: Record<string, string> = {
  "/app": "Accueil",
  "/app/activity": "Activité",
  "/app/ai": "Assistant IA",
  "/app/audit": "Journal d’audit",
  "/app/invitations": "Invitations",
  "/app/members": "Membres",
  "/app/projects": "Mes projets",
  "/app/settings": "Paramètres",
  "/app/statistics": "Statistiques",
  "/app/subscription": "Abonnement",
  "/app/tasks": "Mes tâches",
  "/app/workspace": "Espaces de travail",
  "/app/workspaces": "Espaces de travail",
};

/** Account pages and invitation links stay usable without any workspace. */
const pathsWithoutWorkspace = new Set(["/app/settings", "/app/invitations"]);

export function MainLayout() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  useProfileSync();
  const workspace = useActiveWorkspace();
  const permissions = useWorkspacePermissions(workspace.activeWorkspaceId);
  useDocumentTitle(
    pageTitles[pathname] ??
      (pathname.startsWith("/app/projects/") ? "Projet" : "TaskMiner"),
  );

  const pendingWorkspaceId = useRef<string | null>(null);
  const isOnProject = pathname.startsWith("/app/projects/");
  const { selectWorkspace } = workspace;

  // An open project belongs to the workspace being left, and its page selects
  // that workspace: leave the page first, then switch.
  useEffect(() => {
    if (pendingWorkspaceId.current === null || isOnProject) return;
    selectWorkspace(pendingWorkspaceId.current);
    pendingWorkspaceId.current = null;
  }, [isOnProject, selectWorkspace]);

  const handleWorkspaceChange = (workspaceId: string) => {
    if (!isOnProject) {
      selectWorkspace(workspaceId);
      return;
    }
    pendingWorkspaceId.current = workspaceId;
    void navigate("/app/projects");
  };

  // Remounting on a workspace change guarantees that no selection, open dialog
  // or page number of the previous one is applied to the next.
  const page = <Outlet key={workspace.activeWorkspaceId ?? "none"} />;

  return (
    <div className="bg-background min-h-screen min-w-0">
      <AppearanceSync />
      <SkipLink />
      <Sidebar
        canManageInvitations={
          permissions.data?.permissions.manage_invitations ?? false
        }
        isOpen={isSidebarOpen}
        onClose={() => {
          setIsSidebarOpen(false);
        }}
      />
      <div className="lg:pl-64">
        <Topbar
          activeWorkspaceId={workspace.activeWorkspaceId}
          onMenuClick={() => {
            setIsSidebarOpen(true);
          }}
          onWorkspaceChange={handleWorkspaceChange}
          workspaces={workspace.workspaces}
        />
        <main className="min-w-0 p-4 sm:p-6 lg:p-8" id="main-content">
          <div className="mx-auto max-w-[80rem] min-w-0">
            {pathsWithoutWorkspace.has(pathname) ? (
              page
            ) : (
              <WorkspaceGate>{page}</WorkspaceGate>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
