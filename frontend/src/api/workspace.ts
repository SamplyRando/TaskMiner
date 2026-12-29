import { apiClient } from "@/api/client";
import type {
  AssignableWorkspaceMemberList,
  DefaultWorkspaceResult,
  Workspace,
  WorkspaceInput,
  RecoverableWorkspace,
} from "@/types/workspace";
import type { WorkspaceRole } from "@/types/permissions";

export const listWorkspaces = async (): Promise<Workspace[]> => {
  const response = await apiClient.get<Workspace[]>("/workspaces");
  return response.data;
};

export const listAssignableWorkspaceMembers = async (
  workspaceId: string,
): Promise<AssignableWorkspaceMemberList> => {
  const response = await apiClient.get<AssignableWorkspaceMemberList>(
    `/workspaces/${workspaceId}/assignable-members`,
  );
  return response.data;
};

export const createWorkspace = async (
  data: WorkspaceInput,
): Promise<Workspace> => {
  const response = await apiClient.post<Workspace>("/workspaces", data);
  return response.data;
};

export const updateWorkspace = async (
  workspaceId: string,
  data: WorkspaceInput,
): Promise<Workspace> => {
  const response = await apiClient.patch<Workspace>(
    `/workspaces/${workspaceId}`,
    data,
  );
  return response.data;
};

export const deleteWorkspace = async (workspaceId: string): Promise<void> => {
  await apiClient.delete(`/workspaces/${workspaceId}`);
};

export const listRecoverableWorkspaces = async (): Promise<
  RecoverableWorkspace[]
> => {
  const response = await apiClient.get<RecoverableWorkspace[]>(
    "/workspaces/recoverable",
  );
  return response.data;
};

export const restoreWorkspace = async (
  workspaceId: string,
): Promise<Workspace> => {
  const response = await apiClient.post<Workspace>(
    `/workspaces/${workspaceId}/restore`,
  );
  return response.data;
};

/**
 * Guarantees that the user has a workspace to start in. Idempotent on the
 * server: refreshes and parallel tabs never create a second one. `force`
 * creates it despite a pending invitation or a deleted workspace.
 */
export const ensureDefaultWorkspace = async (
  force = false,
): Promise<DefaultWorkspaceResult> => {
  const response = await apiClient.post<DefaultWorkspaceResult>(
    "/workspaces/ensure-default",
    { force },
  );
  return response.data;
};

export const updateWorkspaceMemberRole = async (
  workspaceId: string,
  memberId: string,
  role: WorkspaceRole,
): Promise<void> => {
  await apiClient.patch(`/workspaces/${workspaceId}/members/${memberId}/role`, {
    role,
  });
};
