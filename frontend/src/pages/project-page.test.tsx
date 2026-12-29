import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/api/client";
import { createProjectMilestone, getProject } from "@/api/projects";
import { listAllTasks, updateTask } from "@/api/tasks";
import { getWorkspacePermissions } from "@/api/workspace-permissions";
import {
  listAssignableWorkspaceMembers,
  listWorkspaces,
} from "@/api/workspace";
import { ProjectPage } from "@/pages/project-page";
import { useWorkspaceStore } from "@/store/workspace-store";
import { authenticateStore } from "@/test/auth-fixtures";
import { renderWithQuery } from "@/test/query-wrapper";
import {
  projectFixture,
  taskFixture,
  workspaceFixture,
} from "@/test/resource-fixtures";
import type { Project } from "@/types/project";
import type { Task } from "@/types/task";

vi.mock("@/api/projects", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/projects")>()),
  createProjectMilestone: vi.fn(),
  getProject: vi.fn(),
}));
vi.mock("@/api/tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/tasks")>()),
  listAllTasks: vi.fn(),
  updateTask: vi.fn(),
}));
vi.mock("@/api/workspace", () => ({
  listAssignableWorkspaceMembers: vi.fn(),
  listWorkspaces: vi.fn(),
}));
vi.mock("@/api/workspace-permissions", () => ({
  getWorkspacePermissions: vi.fn(),
}));

const mockedProject = vi.mocked(getProject);
const mockedPermissions = vi.mocked(getWorkspacePermissions);
const project: Project = {
  ...projectFixture,
  completed_task_count: 0,
  milestones: [
    {
      description: null,
      due_date: "2030-02-10T12:00:00Z",
      id: "jalon-1",
      name: "Périmètre validé",
      phase: "Cadrage",
      position: 0,
    },
  ],
  objectives: ["Vendre en ligne avant l’été"],
  task_count: 2,
};
const first: Task = {
  ...taskFixture,
  id: "tache-1",
  milestone_id: "jalon-1",
  title: "Rédiger le cahier des charges",
};
const second: Task = {
  ...taskFixture,
  dependencies: [
    {
      due_date: null,
      id: first.id,
      status_is_completed: false,
      status_label: "À faire",
      title: first.title,
    },
  ],
  dependency_ids: [first.id],
  id: "tache-2",
  is_blocked: true,
  title: "Choisir le prestataire",
};

const renderPage = (state?: object) =>
  renderWithQuery(
    <MemoryRouter
      initialEntries={[{ pathname: `/app/projects/${project.id}`, state }]}
    >
      <Routes>
        <Route element={<ProjectPage />} path="/app/projects/:projectId" />
      </Routes>
    </MemoryRouter>,
  );

const allow = (canManage: boolean) => {
  mockedPermissions.mockResolvedValue({
    permissions: {
      manage_invitations: canManage,
      manage_members: canManage,
      manage_projects: canManage,
      manage_tasks: canManage,
      manage_workspace: canManage,
      read: true,
    },
    role: canManage ? "owner" : "viewer",
  });
};

describe("ProjectPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    authenticateStore();
    useWorkspaceStore.setState({ activeWorkspaceId: workspaceFixture.id });
    vi.mocked(listWorkspaces).mockResolvedValue([workspaceFixture]);
    vi.mocked(listAssignableWorkspaceMembers).mockResolvedValue({ items: [] });
    mockedProject.mockResolvedValue(project);
    vi.mocked(listAllTasks).mockResolvedValue({
      items: [first, second],
      limit: 100,
      skip: 0,
      total: 2,
    });
    allow(true);
  });

  it("shows the saved objectives, milestones and prerequisites", async () => {
    renderPage();
    expect(
      await screen.findByRole("heading", { level: 1, name: project.name }),
    ).toBeInTheDocument();
    expect(screen.getByText("Vendre en ligne avant l’été")).toBeInTheDocument();
    expect(
      (await screen.findAllByText(/Périmètre validé/)).length,
    ).toBeGreaterThan(0);
    // The prerequisite is named on the task it blocks.
    expect(
      (await screen.findAllByText(new RegExp(first.title))).length,
    ).toBeGreaterThan(1);
  });

  it("confirms a creation once", async () => {
    const user = userEvent.setup();
    renderPage({
      created: { isNew: true, milestones: 1, tasks: 2, warnings: [] },
    });
    const message = await screen.findByText(
      "Projet créé : 2 tâches et 1 jalon.",
    );
    await user.click(screen.getByRole("button", { name: "Fermer le message" }));
    expect(message).not.toBeInTheDocument();
  });

  it("finishes a task from the list", async () => {
    const user = userEvent.setup();
    vi.mocked(updateTask).mockResolvedValue({ ...first, status: "done" });
    renderPage();
    await user.selectOptions(
      await screen.findByRole("combobox", { name: `Statut de ${first.title}` }),
      "done",
    );
    await waitFor(() => {
      expect(updateTask).toHaveBeenCalledWith(first.id, { status: "done" });
    });
  });

  it("adds a milestone", async () => {
    const user = userEvent.setup();
    vi.mocked(createProjectMilestone).mockResolvedValue({
      description: null,
      due_date: null,
      id: "jalon-2",
      name: "Mise en ligne",
      phase: null,
      position: 1,
    });
    renderPage();
    await user.click(
      await screen.findByRole("button", { name: "Ajouter un jalon" }),
    );
    const dialog = screen.getByRole("dialog");
    await user.type(
      within(dialog).getByRole("textbox", { name: /Nom/ }),
      "Mise en ligne",
    );
    await user.click(
      within(dialog).getByRole("button", { name: /Ajouter|Créer/ }),
    );
    await waitFor(() => {
      expect(createProjectMilestone).toHaveBeenCalledWith(
        project.id,
        expect.objectContaining({ name: "Mise en ligne" }),
      );
    });
  });

  it("lets a reader look without changing anything", async () => {
    allow(false);
    renderPage();
    await screen.findByText(first.title);
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Nouvelle tâche" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Ajouter un jalon" }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: `Actions pour ${project.name}` }),
    ).toBeNull();
  });

  it("follows a direct link to a project of another workspace", async () => {
    const other = {
      ...workspaceFixture,
      id: "00000000-0000-4000-8000-000000000099",
    };
    vi.mocked(listWorkspaces).mockResolvedValue([other, workspaceFixture]);
    useWorkspaceStore.setState({ activeWorkspaceId: other.id });
    renderPage();
    await screen.findByRole("heading", { level: 1, name: project.name });
    await waitFor(() => {
      expect(useWorkspaceStore.getState().activeWorkspaceId).toBe(
        workspaceFixture.id,
      );
    });
  });

  it("explains a project that cannot be opened", async () => {
    mockedProject.mockRejectedValue(new ApiError("Introuvable", 404));
    renderPage();
    expect(await screen.findByText("Projet introuvable")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Voir mes projets" }),
    ).toHaveAttribute("href", "/app/projects");
  });
});
