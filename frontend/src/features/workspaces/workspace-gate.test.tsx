import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/api/client";
import { acceptInvitation } from "@/api/invitations";
import {
  ensureDefaultWorkspace,
  listWorkspaces,
  restoreWorkspace,
} from "@/api/workspace";
import { WorkspaceGate } from "@/features/workspaces/workspace-gate";
import { useWorkspaceStore } from "@/store/workspace-store";
import { renderWithQuery } from "@/test/query-wrapper";
import { workspaceFixture } from "@/test/resource-fixtures";

vi.mock("@/api/invitations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/invitations")>()),
  acceptInvitation: vi.fn(),
}));
vi.mock("@/api/workspace", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/workspace")>()),
  ensureDefaultWorkspace: vi.fn(),
  listWorkspaces: vi.fn(),
  restoreWorkspace: vi.fn(),
}));

const mockedEnsure = vi.mocked(ensureDefaultWorkspace);
const mockedList = vi.mocked(listWorkspaces);

const renderGate = () =>
  renderWithQuery(
    <WorkspaceGate>
      <p>Contenu de la page</p>
    </WorkspaceGate>,
  );

describe("WorkspaceGate", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useWorkspaceStore.setState({ activeWorkspaceId: null });
  });

  it("creates nothing for an account that already has a workspace", async () => {
    mockedList.mockResolvedValue([workspaceFixture]);
    renderGate();
    expect(await screen.findByText("Contenu de la page")).toBeInTheDocument();
    expect(mockedEnsure).not.toHaveBeenCalled();
  });

  it("prepares a workspace for a new account, then opens the page", async () => {
    mockedList.mockResolvedValueOnce([]).mockResolvedValue([workspaceFixture]);
    mockedEnsure.mockResolvedValue({
      invitations: [],
      recoverable: [],
      status: "created",
      workspace: workspaceFixture,
    });
    renderGate();
    expect(await screen.findByText("Contenu de la page")).toBeInTheDocument();
    expect(mockedEnsure).toHaveBeenCalledTimes(1);
    expect(useWorkspaceStore.getState().activeWorkspaceId).toBe(
      workspaceFixture.id,
    );
  });

  it("replaces a workspace that no longer exists", async () => {
    useWorkspaceStore.setState({ activeWorkspaceId: "disparu" });
    mockedList.mockResolvedValue([workspaceFixture]);
    renderGate();
    await screen.findByText("Contenu de la page");
    await waitFor(() => {
      expect(useWorkspaceStore.getState().activeWorkspaceId).toBe(
        workspaceFixture.id,
      );
    });
  });

  it("lets an invited person join the team first", async () => {
    const user = userEvent.setup();
    mockedList.mockResolvedValue([]);
    mockedEnsure.mockResolvedValue({
      invitations: [
        {
          invited_by_name: "Grace Hopper",
          role: "member",
          token: "jeton",
          workspace_name: "Équipe Produit",
        },
      ],
      recoverable: [],
      status: "invitation_pending",
      workspace: null,
    });
    renderGate();
    expect(await screen.findByText("Une équipe vous attend")).toBeVisible();
    expect(screen.getByText("Équipe Produit")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Rejoindre" }));
    await waitFor(() => {
      expect(vi.mocked(acceptInvitation).mock.calls[0]?.[0]).toBe("jeton");
    });
  });

  it("proposes to restore a deleted workspace instead of recreating one", async () => {
    const user = userEvent.setup();
    mockedList.mockResolvedValue([]);
    mockedEnsure.mockResolvedValue({
      invitations: [],
      recoverable: [
        {
          deleted_at: "2026-12-20T10:00:00Z",
          description: null,
          id: "supprime",
          name: "Ancien espace",
          recoverable_until: "2027-01-19T10:00:00Z",
        },
      ],
      status: "workspace_deleted",
      workspace: null,
    });
    renderGate();
    await user.click(await screen.findByRole("button", { name: "Restaurer" }));
    await waitFor(() => {
      expect(vi.mocked(restoreWorkspace).mock.calls[0]?.[0]).toBe("supprime");
    });
    // Asking again is harmless, forcing a new workspace would not be.
    expect(mockedEnsure).not.toHaveBeenCalledWith(true);
  });

  it("offers a retry when the server does not answer", async () => {
    const user = userEvent.setup();
    mockedList
      .mockRejectedValueOnce(new ApiError("Serveur injoignable."))
      .mockResolvedValue([workspaceFixture]);
    renderGate();
    expect(await screen.findByText("Serveur injoignable.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByText("Contenu de la page")).toBeInTheDocument();
  });
});
