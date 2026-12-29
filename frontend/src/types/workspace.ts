import type { WorkspaceRole } from "@/types/permissions";

export type Workspace = {
  id: string;
  name: string;
  description: string | null;
  owner_id: string;
  created_at: string;
  updated_at: string;
};

export type WorkspaceInput = {
  name: string;
  description: string | null;
};

export type RecoverableWorkspace = {
  id: string;
  name: string;
  description: string | null;
  deleted_at: string;
  recoverable_until: string;
};

export type AssignableWorkspaceMember = {
  member_id?: string;
  user_id: string;
  email: string;
  full_name: string | null;
  role: WorkspaceRole;
};

export type AssignableWorkspaceMemberList = {
  items: AssignableWorkspaceMember[];
};

export type DefaultWorkspaceInvitation = {
  token: string;
  workspace_name: string;
  role: WorkspaceRole;
  invited_by_name: string | null;
};

export type DefaultWorkspaceResult = {
  status: "ready" | "created" | "invitation_pending" | "workspace_deleted";
  workspace: Workspace | null;
  invitations: DefaultWorkspaceInvitation[];
  recoverable: RecoverableWorkspace[];
};
