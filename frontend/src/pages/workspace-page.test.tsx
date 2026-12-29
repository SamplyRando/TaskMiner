import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/api/client";
import {
  createWorkspace,
  deleteWorkspace,
  listRecoverableWorkspaces,
  listWorkspaces,
  restoreWorkspace,
  updateWorkspace,
} from "@/api/workspace";
import { getUserPreferences } from "@/api/settings";
import { WorkspacePage } from "@/pages/workspace-page";
import { useAuthStore } from "@/store/auth-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import { renderWithQuery } from "@/test/query-wrapper";
import { userId, workspaceFixture } from "@/test/resource-fixtures";
import { settingsPreferencesFixture } from "@/test/settings-fixtures";

vi.mock("@/api/workspace", () => ({
  createWorkspace: vi.fn(),
  deleteWorkspace: vi.fn(),
  listRecoverableWorkspaces: vi.fn(),
  listWorkspaces: vi.fn(),
  restoreWorkspace: vi.fn(),
  updateWorkspace: vi.fn(),
}));
vi.mock("@/api/settings", () => ({ getUserPreferences: vi.fn() }));

const mockedCreateWorkspace = vi.mocked(createWorkspace);
const mockedDeleteWorkspace = vi.mocked(deleteWorkspace);
const mockedListRecoverableWorkspaces = vi.mocked(listRecoverableWorkspaces);
const mockedListWorkspaces = vi.mocked(listWorkspaces);
const mockedRestoreWorkspace = vi.mocked(restoreWorkspace);
const mockedUpdateWorkspace = vi.mocked(updateWorkspace);
const mockedGetPreferences = vi.mocked(getUserPreferences);

function Address() {
  return <output data-testid="search">{useLocation().search}</output>;
}

const renderPage = (path = "/app/workspaces") =>
  renderWithQuery(
    <MemoryRouter initialEntries={[path]}>
      <WorkspacePage />
    </MemoryRouter>,
  );

describe("WorkspacePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useWorkspaceStore.setState({ activeWorkspaceId: workspaceFixture.id });
    useAuthStore.setState({
      currentUser: {
        created_at: null,
        email: "ada@example.com",
        full_name: "Ada Lovelace",
        id: userId,
        is_active: true,
        updated_at: null,
      },
    });
    mockedGetPreferences.mockResolvedValue(settingsPreferencesFixture);
    mockedListWorkspaces.mockResolvedValue([workspaceFixture]);
    mockedListRecoverableWorkspaces.mockResolvedValue([]);
    mockedDeleteWorkspace.mockResolvedValue();
  });

  it("loads and searches the real workspace list", async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findAllByText(workspaceFixture.name)).not.toHaveLength(
      0,
    );
    await user.type(
      screen.getByRole("textbox", { name: "Rechercher un espace de travail" }),
      "introuvable",
    );
    expect(screen.getByText("Aucun résultat")).toBeInTheDocument();
  });

  it("creates a workspace and refreshes the list", async () => {
    const user = userEvent.setup();
    const createdWorkspace = {
      ...workspaceFixture,
      id: "00000000-0000-4000-8000-000000000010",
      name: "Workspace Beta",
    };
    mockedCreateWorkspace.mockResolvedValue(createdWorkspace);
    mockedListWorkspaces
      .mockResolvedValueOnce([workspaceFixture])
      .mockResolvedValue([workspaceFixture, createdWorkspace]);
    renderPage();

    await screen.findAllByText(workspaceFixture.name);
    await user.click(screen.getByRole("button", { name: "Nouvel espace" }));
    await user.type(
      screen.getByRole("textbox", { name: "Nom" }),
      "Workspace Beta",
    );
    await user.click(screen.getByRole("button", { name: "Créer" }));

    await waitFor(() => {
      expect(mockedCreateWorkspace).toHaveBeenCalledWith(
        {
          description: null,
          name: "Workspace Beta",
        },
        expect.anything(),
      );
    });
    expect(await screen.findAllByText("Workspace Beta")).not.toHaveLength(0);
  });

  it("optimistically updates a workspace", async () => {
    const user = userEvent.setup();
    mockedUpdateWorkspace.mockResolvedValue({
      ...workspaceFixture,
      name: "Workspace renommé",
    });
    renderPage();

    await screen.findAllByText(workspaceFixture.name);
    await user.click(
      screen.getByRole("button", {
        name: `Modifier ${workspaceFixture.name}`,
      }),
    );
    const nameInput = screen.getByRole("textbox", { name: "Nom" });
    await user.clear(nameInput);
    await user.type(nameInput, "Workspace renommé");
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));

    await waitFor(() => {
      expect(mockedUpdateWorkspace).toHaveBeenCalledWith(workspaceFixture.id, {
        description: workspaceFixture.description,
        name: "Workspace renommé",
      });
    });
  });

  it("soft-deletes a workspace through the existing endpoint", async () => {
    const user = userEvent.setup();
    mockedDeleteWorkspace.mockResolvedValue();
    mockedListWorkspaces
      .mockResolvedValueOnce([workspaceFixture])
      .mockResolvedValue([]);
    renderPage();

    await screen.findAllByText(workspaceFixture.name);
    await user.click(
      screen.getByRole("button", {
        name: `Supprimer ${workspaceFixture.name}`,
      }),
    );
    await user.click(screen.getByRole("button", { name: "Supprimer" }));

    await waitFor(() => {
      expect(mockedDeleteWorkspace).toHaveBeenCalledWith(
        workspaceFixture.id,
        expect.anything(),
      );
      expect(useWorkspaceStore.getState().activeWorkspaceId).toBeNull();
    });
  });

  it("explains why an attached subscription blocks workspace deletion", async () => {
    const user = userEvent.setup();
    mockedDeleteWorkspace.mockRejectedValue(
      new ApiError("Backend billing error", 409, {
        detail: {
          code: "workspace_subscription_attached",
          message: "Backend billing error",
        },
      }),
    );
    renderPage();

    await screen.findAllByText(workspaceFixture.name);
    await user.click(
      screen.getByRole("button", {
        name: `Supprimer ${workspaceFixture.name}`,
      }),
    );
    await user.click(screen.getByRole("button", { name: "Supprimer" }));

    expect(
      await screen.findByText(/possède encore un abonnement/),
    ).toBeInTheDocument();
    expect(mockedDeleteWorkspace).toHaveBeenCalledOnce();
  });

  it("lists and restores a recoverable workspace", async () => {
    const user = userEvent.setup();
    const deletedWorkspace = {
      deleted_at: "2026-10-01T08:00:00Z",
      description: "À récupérer",
      id: "00000000-0000-4000-8000-000000000098",
      name: "Workspace supprimé",
      recoverable_until: "2026-10-31T08:00:00Z",
    };
    mockedListRecoverableWorkspaces.mockResolvedValue([deletedWorkspace]);
    mockedRestoreWorkspace.mockResolvedValue({
      ...workspaceFixture,
      id: deletedWorkspace.id,
      name: deletedWorkspace.name,
    });
    renderPage();

    expect(await screen.findByText(deletedWorkspace.name)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Restaurer" }));

    await waitFor(() => {
      expect(mockedRestoreWorkspace).toHaveBeenCalledWith(
        deletedWorkspace.id,
        expect.anything(),
      );
    });
  });

  it("hands a Stripe return address over to the subscription page", () => {
    renderWithQuery(
      <MemoryRouter initialEntries={["/app/workspaces?billing=success"]}>
        <Routes>
          <Route element={<WorkspacePage />} path="/app/workspaces" />
          <Route element={<Address />} path="/app/subscription" />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByTestId("search")).toHaveTextContent("?billing=success");
  });
});
