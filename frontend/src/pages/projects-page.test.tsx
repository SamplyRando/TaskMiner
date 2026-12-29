import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  addProjectStatus,
  createProject,
  duplicateProject,
  importProjectTemplate,
  listProjects,
} from "@/api/projects";
import { getUserPreferences } from "@/api/settings";
import { getWorkspaceSubscription } from "@/api/subscription";
import { getWorkspacePermissions } from "@/api/workspace-permissions";
import { listWorkspaces } from "@/api/workspace";
import { ProjectsPage } from "@/pages/projects-page";
import { renderWithQuery } from "@/test/query-wrapper";
import { projectFixture, workspaceFixture } from "@/test/resource-fixtures";
import { settingsPreferencesFixture } from "@/test/settings-fixtures";
import {
  freeSubscriptionFixture,
  proSubscriptionFixture,
} from "@/test/subscription-fixtures";
import { useWorkspaceStore } from "@/store/workspace-store";

vi.mock("@/api/projects", () => ({
  addProjectStatus: vi.fn(),
  createProject: vi.fn(),
  deleteProject: vi.fn(),
  deleteProjectStatus: vi.fn(),
  duplicateProject: vi.fn(),
  exportProjectTemplate: vi.fn(),
  importProjectTemplate: vi.fn(),
  listProjects: vi.fn(),
  reorderProjectStatuses: vi.fn(),
  updateProject: vi.fn(),
  updateProjectStatus: vi.fn(),
}));
vi.mock("@/api/settings", () => ({ getUserPreferences: vi.fn() }));
vi.mock("@/api/subscription", () => ({ getWorkspaceSubscription: vi.fn() }));
vi.mock("@/api/workspace", () => ({ listWorkspaces: vi.fn() }));
vi.mock("@/api/workspace-permissions", () => ({
  getWorkspacePermissions: vi.fn(),
}));

const mockedCreateProject = vi.mocked(createProject);
const mockedAddProjectStatus = vi.mocked(addProjectStatus);
const mockedDuplicateProject = vi.mocked(duplicateProject);
const mockedImportProjectTemplate = vi.mocked(importProjectTemplate);
const mockedListProjects = vi.mocked(listProjects);
const mockedGetPreferences = vi.mocked(getUserPreferences);
const mockedListWorkspaces = vi.mocked(listWorkspaces);
const mockedPermissions = vi.mocked(getWorkspacePermissions);
const mockedSubscription = vi.mocked(getWorkspaceSubscription);

function CurrentPath() {
  return <output data-testid="path">{useLocation().pathname}</output>;
}

const renderPage = () =>
  renderWithQuery(
    <MemoryRouter initialEntries={["/app/projects"]}>
      <ProjectsPage />
      <CurrentPath />
    </MemoryRouter>,
  );

const openActions = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(
    await screen.findByRole("button", {
      name: `Actions pour ${projectFixture.name}`,
    }),
  );
};

describe("ProjectsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useWorkspaceStore.setState({ activeWorkspaceId: null });
    mockedGetPreferences.mockResolvedValue(settingsPreferencesFixture);
    mockedListWorkspaces.mockResolvedValue([workspaceFixture]);
    mockedSubscription.mockResolvedValue(freeSubscriptionFixture);
    mockedPermissions.mockResolvedValue({
      permissions: {
        manage_invitations: true,
        manage_members: true,
        manage_projects: true,
        manage_tasks: true,
        manage_workspace: true,
        read: true,
      },
      role: "owner",
    });
    mockedListProjects.mockResolvedValue({
      items: [projectFixture],
      limit: 20,
      skip: 0,
      total: 1,
    });
  });

  it("loads projects with server pagination and sorting", async () => {
    renderPage();

    expect(await screen.findByText(projectFixture.name)).toBeInTheDocument();
    expect(mockedListProjects).toHaveBeenCalledWith({
      limit: 20,
      skip: 0,
      sort: "-created_at",
      workspace_id: workspaceFixture.id,
    });
  });

  it("follows the projects and permissions of the active workspace", async () => {
    const invitedWorkspace = {
      ...workspaceFixture,
      id: "00000000-0000-4000-8000-000000000012",
      name: "Workspace invité",
      owner_id: "00000000-0000-4000-8000-000000000099",
    };
    const invitedProject = {
      ...projectFixture,
      id: "00000000-0000-4000-8000-000000000013",
      name: "Projet partagé",
      workspace_id: invitedWorkspace.id,
    };
    useWorkspaceStore.setState({ activeWorkspaceId: workspaceFixture.id });
    mockedListWorkspaces.mockResolvedValue([
      workspaceFixture,
      invitedWorkspace,
    ]);
    mockedListProjects.mockImplementation((params) =>
      Promise.resolve({
        items:
          params.workspace_id === invitedWorkspace.id
            ? [invitedProject]
            : [projectFixture],
        limit: 20,
        skip: 0,
        total: 1,
      }),
    );
    mockedPermissions.mockImplementation((workspaceId) =>
      Promise.resolve(
        workspaceId === invitedWorkspace.id
          ? {
              permissions: {
                manage_invitations: false,
                manage_members: false,
                manage_projects: false,
                manage_tasks: true,
                manage_workspace: false,
                read: true,
              },
              role: "member",
            }
          : {
              permissions: {
                manage_invitations: true,
                manage_members: true,
                manage_projects: true,
                manage_tasks: true,
                manage_workspace: true,
                read: true,
              },
              role: "owner",
            },
      ),
    );
    mockedSubscription.mockImplementation((workspaceId) =>
      Promise.resolve(
        workspaceId === invitedWorkspace.id
          ? {
              ...proSubscriptionFixture,
              usage: { ...proSubscriptionFixture.usage, projects: 50 },
            }
          : freeSubscriptionFixture,
      ),
    );

    renderPage();

    expect(await screen.findByText(projectFixture.name)).toBeInTheDocument();
    expect(
      await screen.findByRole("button", { name: "Nouveau projet" }),
    ).toBeEnabled();

    act(() => {
      useWorkspaceStore.setState({ activeWorkspaceId: invitedWorkspace.id });
    });
    expect(await screen.findByText(invitedProject.name)).toBeInTheDocument();
    expect(screen.queryByText(projectFixture.name)).not.toBeInTheDocument();
    await waitFor(() => {
      expect(
        screen.queryByRole("button", { name: "Nouveau projet" }),
      ).toBeNull();
    });

    act(() => {
      useWorkspaceStore.setState({ activeWorkspaceId: workspaceFixture.id });
    });
    expect(await screen.findByText(projectFixture.name)).toBeInTheDocument();
    expect(screen.queryByText(invitedProject.name)).not.toBeInTheDocument();
    expect(
      await screen.findByRole("button", { name: "Nouveau projet" }),
    ).toBeEnabled();
    expect(mockedPermissions).toHaveBeenCalledWith(invitedWorkspace.id);
    expect(mockedSubscription).toHaveBeenCalledWith(invitedWorkspace.id);
  });

  it("creates a project and opens it", async () => {
    const user = userEvent.setup();
    mockedCreateProject.mockResolvedValue({
      ...projectFixture,
      id: "00000000-0000-4000-8000-000000000011",
      name: "Projet Beta",
    });
    renderPage();

    await screen.findByText(projectFixture.name);
    await user.click(screen.getByRole("button", { name: "Nouveau projet" }));
    await user.type(
      screen.getByRole("textbox", { name: "Nom" }),
      "Projet Beta",
    );
    await user.type(screen.getByLabelText("Livraison"), "2030-12-31");
    await user.click(screen.getByRole("button", { name: "Créer le projet" }));

    await waitFor(() => {
      expect(mockedCreateProject).toHaveBeenCalledWith(
        {
          description: null,
          due_date: "2030-12-31T12:00:00.000Z",
          name: "Projet Beta",
          objectives: [],
          start_date: null,
        },
        workspaceFixture.id,
      );
      expect(screen.getByTestId("path")).toHaveTextContent(
        "/app/projects/00000000-0000-4000-8000-000000000011",
      );
    });
  });

  it("keeps shared projects readable without exposing mutations to viewers", async () => {
    mockedPermissions.mockResolvedValue({
      permissions: {
        manage_invitations: false,
        manage_members: false,
        manage_projects: false,
        manage_tasks: false,
        manage_workspace: false,
        read: true,
      },
      role: "viewer",
    });

    renderPage();

    expect(await screen.findByText(projectFixture.name)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nouveau projet" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Actions pour/ })).toBeNull();
  });

  it("disables project creation when the backend summary reports the limit", async () => {
    mockedSubscription.mockResolvedValue({
      ...freeSubscriptionFixture,
      usage: { ...freeSubscriptionFixture.usage, projects: 5 },
    });

    renderPage();

    expect(
      await screen.findByText(/Les 5 projets de cette offre sont utilisés/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Nouveau projet" }),
    ).toBeDisabled();
  });

  it("opens workflow management and adds a project status", async () => {
    const user = userEvent.setup();
    mockedAddProjectStatus.mockResolvedValue({
      is_completed: false,
      key: "status_review",
      label: "Validation",
      position: 3,
    });
    renderPage();

    await openActions(user);
    await user.click(
      screen.getByRole("menuitem", { name: "Statuts des tâches" }),
    );
    await user.type(
      screen.getByRole("textbox", { name: "Nouveau statut" }),
      "Validation",
    );
    await user.click(screen.getByRole("button", { name: "Ajouter" }));

    await waitFor(() => {
      expect(mockedAddProjectStatus).toHaveBeenCalledWith(projectFixture.id, {
        label: "Validation",
      });
    });
  });

  it("duplicates and imports projects through the existing project actions", async () => {
    const user = userEvent.setup();
    mockedDuplicateProject.mockResolvedValue({
      ...projectFixture,
      id: "00000000-0000-4000-8000-000000000099",
      name: "Projet Alpha (copie)",
    });
    mockedImportProjectTemplate.mockResolvedValue(projectFixture);
    renderPage();

    await openActions(user);
    await user.click(screen.getByRole("menuitem", { name: "Dupliquer" }));
    await waitFor(() => {
      expect(mockedDuplicateProject).toHaveBeenCalledWith(
        projectFixture.id,
        expect.anything(),
      );
    });

    const fileInput =
      document.querySelector<HTMLInputElement>('input[type="file"]');
    expect(fileInput).not.toBeNull();
    if (fileInput === null) {
      throw new Error("Template file input is missing");
    }
    const file = new File(["{}"], "template.json", {
      type: "application/json",
    });
    await user.upload(fileInput, file);
    await waitFor(() => {
      expect(mockedImportProjectTemplate).toHaveBeenCalledWith(
        workspaceFixture.id,
        file,
      );
    });
  });
});
