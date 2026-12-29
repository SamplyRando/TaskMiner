import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  createWorkspace,
  deleteWorkspace,
  ensureDefaultWorkspace,
  listAssignableWorkspaceMembers,
  listRecoverableWorkspaces,
  listWorkspaces,
  restoreWorkspace,
  updateWorkspace,
  updateWorkspaceMemberRole,
} from "@/api/workspace";
import { subscriptionKeys } from "@/features/subscriptions/hooks";
import { useWorkspaceStore } from "@/store/workspace-store";
import type { WorkspaceRole } from "@/types/permissions";
import type { Workspace, WorkspaceInput } from "@/types/workspace";

export const workspaceKeys = {
  all: ["workspaces"] as const,
  list: () => [...workspaceKeys.all, "list"] as const,
  assignableMembers: (workspaceId: string) =>
    [...workspaceKeys.all, workspaceId, "assignable-members"] as const,
  defaultWorkspace: () => [...workspaceKeys.all, "ensure-default"] as const,
  recoverable: () => [...workspaceKeys.all, "recoverable"] as const,
};

export const useWorkspaces = () =>
  useQuery({
    queryKey: workspaceKeys.list(),
    queryFn: listWorkspaces,
  });

export const useRecoverableWorkspaces = () =>
  useQuery({
    queryKey: workspaceKeys.recoverable(),
    queryFn: listRecoverableWorkspaces,
  });

/**
 * First-run bootstrap. Modelled as a query because the endpoint is idempotent:
 * React Query then deduplicates remounts and StrictMode double effects.
 */
export const useDefaultWorkspace = (enabled: boolean) => {
  const queryClient = useQueryClient();
  return useQuery({
    enabled,
    gcTime: 0,
    queryFn: async () => {
      const result = await ensureDefaultWorkspace();
      if (result.workspace) {
        await queryClient.invalidateQueries({ queryKey: workspaceKeys.list() });
      }
      return result;
    },
    queryKey: workspaceKeys.defaultWorkspace(),
    staleTime: Infinity,
  });
};

export const useForceDefaultWorkspace = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => ensureDefaultWorkspace(true),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: workspaceKeys.list() });
    },
  });
};

export const useUpdateWorkspaceMemberRole = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      memberId,
      role,
      workspaceId,
    }: {
      memberId: string;
      role: WorkspaceRole;
      workspaceId: string;
    }) => updateWorkspaceMemberRole(workspaceId, memberId, role),
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: workspaceKeys.all });
    },
  });
};

export const useAssignableWorkspaceMembers = (
  workspaceId: string | null,
  enabled = true,
) =>
  useQuery({
    enabled: enabled && workspaceId !== null,
    queryFn: () => listAssignableWorkspaceMembers(workspaceId ?? ""),
    queryKey: workspaceKeys.assignableMembers(workspaceId ?? ""),
  });

export const useCreateWorkspace = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createWorkspace,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: workspaceKeys.all }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
        queryClient.invalidateQueries({ queryKey: subscriptionKeys.all }),
      ]);
    },
  });
};

type UpdateWorkspaceVariables = {
  workspaceId: string;
  data: WorkspaceInput;
};

export const useUpdateWorkspace = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ data, workspaceId }: UpdateWorkspaceVariables) =>
      updateWorkspace(workspaceId, data),
    onMutate: async ({ data, workspaceId }) => {
      await queryClient.cancelQueries({ queryKey: workspaceKeys.list() });
      const previous = queryClient.getQueryData<Workspace[]>(
        workspaceKeys.list(),
      );
      queryClient.setQueryData<Workspace[]>(workspaceKeys.list(), (current) =>
        current?.map((workspace) =>
          workspace.id === workspaceId ? { ...workspace, ...data } : workspace,
        ),
      );
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(workspaceKeys.list(), context.previous);
      }
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: workspaceKeys.all }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
        queryClient.invalidateQueries({ queryKey: subscriptionKeys.all }),
      ]);
    },
  });
};

export const useDeleteWorkspace = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteWorkspace,
    onSuccess: (_data, workspaceId) => {
      const remainingWorkspaces = (
        queryClient.getQueryData<Workspace[]>(workspaceKeys.list()) ?? []
      ).filter((workspace) => workspace.id !== workspaceId);
      queryClient.setQueryData(workspaceKeys.list(), remainingWorkspaces);
      const workspaceState = useWorkspaceStore.getState();
      if (workspaceState.activeWorkspaceId === workspaceId) {
        workspaceState.setActiveWorkspaceId(remainingWorkspaces[0]?.id ?? null);
      }
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: workspaceKeys.all }),
        queryClient.invalidateQueries({ queryKey: ["projects"] }),
        queryClient.invalidateQueries({ queryKey: ["tasks"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
        queryClient.invalidateQueries({ queryKey: subscriptionKeys.all }),
      ]);
    },
  });
};

export const useRestoreWorkspace = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: restoreWorkspace,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: workspaceKeys.all }),
        queryClient.invalidateQueries({ queryKey: ["projects"] }),
        queryClient.invalidateQueries({ queryKey: ["tasks"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
        queryClient.invalidateQueries({ queryKey: subscriptionKeys.all }),
      ]);
    },
  });
};
