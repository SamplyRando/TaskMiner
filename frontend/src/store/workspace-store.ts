import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

const WORKSPACE_STORAGE_KEY = "taskminer-workspace";

// Search terms, project or member filters and page numbers only make sense in
// the workspace where they were chosen.
const workspaceFilterPrefixes = [
  "taskminer-activity-",
  "taskminer-audit-",
  "taskminer-dashboard-",
  "taskminer-invitations-",
  "taskminer-projects-",
  "taskminer-tasks-",
];

const clearWorkspaceFilters = (): void => {
  try {
    Object.keys(sessionStorage)
      .filter((key) =>
        workspaceFilterPrefixes.some((prefix) => key.startsWith(prefix)),
      )
      .forEach((key) => {
        sessionStorage.removeItem(key);
      });
  } catch {
    // Without storage there is nothing to clear.
  }
};

type WorkspaceState = {
  activeWorkspaceId: string | null;
  setActiveWorkspaceId: (workspaceId: string | null) => void;
};

export const useWorkspaceStore = create<WorkspaceState>()(
  persist(
    (set, get) => ({
      activeWorkspaceId: null,
      setActiveWorkspaceId: (activeWorkspaceId) => {
        const previousId = get().activeWorkspaceId;
        if (previousId !== null && previousId !== activeWorkspaceId) {
          clearWorkspaceFilters();
        }
        set({ activeWorkspaceId });
      },
    }),
    {
      name: WORKSPACE_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ activeWorkspaceId }) => ({ activeWorkspaceId }),
      version: 1,
    },
  ),
);
