import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/api/client";
import { listTaskAttachments } from "@/api/attachments";
import { listTaskComments } from "@/api/comments";
import { listProjects } from "@/api/projects";
import { getUserPreferences } from "@/api/settings";
import {
  assignTask,
  createTask,
  duplicateTask,
  listAllTasks,
  listTasks,
  unassignTask,
  updateTask,
} from "@/api/tasks";
import { getWorkspacePermissions } from "@/api/workspace-permissions";
import {
  listAssignableWorkspaceMembers,
  listWorkspaces,
} from "@/api/workspace";
import { TasksPage } from "@/pages/tasks-page";
import { useAuthStore } from "@/store/auth-store";
import { useTaskViewStore } from "@/store/task-view-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import { renderWithQuery } from "@/test/query-wrapper";
import { settingsPreferencesFixture } from "@/test/settings-fixtures";
import {
  projectFixture,
  taskFixture,
  userId,
  workspaceFixture,
} from "@/test/resource-fixtures";

vi.mock("@/api/projects", () => ({
  createProject: vi.fn(),
  deleteProject: vi.fn(),
  listProjects: vi.fn(),
  updateProject: vi.fn(),
}));
vi.mock("@/api/attachments", () => ({
  deleteAttachment: vi.fn(),
  downloadAttachment: vi.fn(),
  listTaskAttachments: vi.fn(),
  uploadTaskAttachment: vi.fn(),
}));
vi.mock("@/api/comments", () => ({
  createTaskComment: vi.fn(),
  deleteTaskComment: vi.fn(),
  listTaskComments: vi.fn(),
  updateTaskComment: vi.fn(),
}));
vi.mock("@/api/settings", () => ({ getUserPreferences: vi.fn() }));

vi.mock("@/api/tasks", () => ({
  assignTask: vi.fn(),
  createTask: vi.fn(),
  deleteTask: vi.fn(),
  duplicateTask: vi.fn(),
  getTask: vi.fn(),
  listAllTasks: vi.fn(),
  listTasks: vi.fn(),
  unassignTask: vi.fn(),
  updateTask: vi.fn(),
}));

vi.mock("@/api/workspace", () => ({
  createWorkspace: vi.fn(),
  deleteWorkspace: vi.fn(),
  listAssignableWorkspaceMembers: vi.fn(),
  listWorkspaces: vi.fn(),
  updateWorkspace: vi.fn(),
}));

vi.mock("@/api/workspace-permissions", () => ({
  getWorkspacePermissions: vi.fn(),
}));

const mockedAssignTask = vi.mocked(assignTask);
const mockedListTaskAttachments = vi.mocked(listTaskAttachments);
const mockedListTaskComments = vi.mocked(listTaskComments);
const mockedCreateTask = vi.mocked(createTask);
const mockedDuplicateTask = vi.mocked(duplicateTask);
const mockedListAllTasks = vi.mocked(listAllTasks);
const mockedListProjects = vi.mocked(listProjects);
const mockedListTasks = vi.mocked(listTasks);
const mockedUnassignTask = vi.mocked(unassignTask);
const mockedUpdateTask = vi.mocked(updateTask);
const mockedListAssignableMembers = vi.mocked(listAssignableWorkspaceMembers);
const mockedListWorkspaces = vi.mocked(listWorkspaces);
const mockedPermissions = vi.mocked(getWorkspacePermissions);
const mockedGetPreferences = vi.mocked(getUserPreferences);

type User = ReturnType<typeof userEvent.setup>;

const renderPage = (path = "/app/tasks") =>
  renderWithQuery(
    <MemoryRouter initialEntries={[path]}>
      <TasksPage />
    </MemoryRouter>,
  );

const runAction = async (user: User, name: string) => {
  await user.click(
    await screen.findByRole("button", {
      name: `Actions pour ${taskFixture.title}`,
    }),
  );
  await user.click(screen.getByRole("menuitem", { name }));
};

describe("TasksPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedGetPreferences.mockResolvedValue(settingsPreferencesFixture);
    mockedListTaskAttachments.mockResolvedValue([]);
    mockedListTaskComments.mockResolvedValue([]);
    localStorage.clear();
    useTaskViewStore.setState({ mode: "list" });
    useWorkspaceStore.setState({ activeWorkspaceId: null });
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
    mockedListProjects.mockResolvedValue({
      items: [projectFixture],
      limit: 100,
      skip: 0,
      total: 1,
    });
    mockedListTasks.mockResolvedValue({
      items: [taskFixture],
      limit: 20,
      skip: 0,
      total: 1,
    });
    mockedListAllTasks.mockResolvedValue({
      items: [taskFixture],
      limit: 100,
      skip: 0,
      total: 1,
    });
    mockedListWorkspaces.mockResolvedValue([workspaceFixture]);
    mockedListAssignableMembers.mockResolvedValue({
      items: [
        {
          email: "ada@example.com",
          full_name: "Ada Lovelace",
          role: "owner",
          user_id: userId,
        },
        {
          email: "grace@example.com",
          full_name: "Grace Hopper",
          role: "member",
          user_id: "00000000-0000-4000-8000-000000000020",
        },
      ],
    });
    mockedPermissions.mockResolvedValue({
      permissions: {
        manage_members: true,
        manage_invitations: true,
        manage_projects: true,
        manage_tasks: true,
        manage_workspace: true,
        read: true,
      },
      role: "owner",
    });
  });

  it("loads tasks and applies server filters", async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText(taskFixture.title)).toBeInTheDocument();
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Filtrer par projet" }),
      projectFixture.id,
    );
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Filtrer par statut" }),
      "todo",
    );

    await waitFor(() => {
      expect(mockedListTasks).toHaveBeenLastCalledWith({
        completed: false,
        limit: 20,
        project_id: projectFixture.id,
        skip: 0,
        sort: "due_date",
        status: "todo",
        workspace_id: workspaceFixture.id,
      });
    });
  });

  it("keeps the view selector available when there are no tasks", async () => {
    const user = userEvent.setup();
    mockedListTasks.mockResolvedValue({
      items: [],
      limit: 20,
      skip: 0,
      total: 0,
    });
    mockedListAllTasks.mockResolvedValue({
      items: [],
      limit: 100,
      skip: 0,
      total: 0,
    });
    renderPage();

    expect(
      await screen.findByRole("group", {
        name: "Mode d’affichage des tâches",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Kanban" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Kanban" }));

    expect(
      await screen.findByText("Aucune tâche à afficher"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Liste" })).toBeEnabled();
  });

  it("creates a task in the selected project", async () => {
    const user = userEvent.setup();
    const createdTask = {
      ...taskFixture,
      id: "00000000-0000-4000-8000-000000000012",
      title: "Tâche Beta",
    };
    mockedCreateTask.mockResolvedValue(createdTask);
    renderPage();

    await screen.findByText(taskFixture.title);
    await user.click(screen.getByRole("button", { name: "Nouvelle tâche" }));
    await user.type(
      screen.getByRole("textbox", { name: "Titre" }),
      "Tâche Beta",
    );
    await user.click(screen.getByRole("button", { name: "Créer la tâche" }));

    await waitFor(() => {
      expect(mockedCreateTask).toHaveBeenCalledWith(projectFixture.id, {
        dependency_ids: [],
        description: null,
        due_date: null,
        estimated_hours: null,
        milestone_id: null,
        priority: "medium",
        start_date: null,
        status: "todo",
        subtasks: [],
        title: "Tâche Beta",
      });
    });
  });

  it("keeps shared tasks readable without exposing mutations to viewers", async () => {
    const user = userEvent.setup();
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

    expect(await screen.findByText(taskFixture.title)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nouvelle tâche" })).toBeNull();
    expect(
      screen.queryByRole("combobox", {
        name: `Statut de ${taskFixture.title}`,
      }),
    ).toBeNull();
    await user.click(
      screen.getByRole("button", { name: `Actions pour ${taskFixture.title}` }),
    );
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent.trim()),
    ).toEqual(["Commentaires", "Pièces jointes"]);
  });

  it("opens task attachments from the task list", async () => {
    const user = userEvent.setup();
    renderPage();

    await runAction(user, "Pièces jointes");

    expect(
      await screen.findByRole("dialog", { name: "Pièces jointes" }),
    ).toBeInTheDocument();
    expect(mockedListTaskAttachments).toHaveBeenCalledWith(taskFixture.id);
  });

  it("opens task comments from the task list", async () => {
    const user = userEvent.setup();
    mockedListTaskComments.mockResolvedValue([
      {
        author_id: userId,
        author_name: "Ada Lovelace",
        content: "Commentaire visible",
        created_at: "2026-10-03T10:00:00Z",
        id: "comment-1",
        mentions: [],
        task_id: taskFixture.id,
        updated_at: "2026-10-03T10:00:00Z",
      },
    ]);
    renderPage();

    await runAction(user, "Commentaires");

    expect(
      await screen.findByRole("dialog", { name: "Commentaires" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Commentaire visible")).toBeInTheDocument();
    expect(mockedListTaskComments).toHaveBeenCalledWith(taskFixture.id);
  });

  it("updates a task status inline through the existing mutation", async () => {
    const user = userEvent.setup();
    mockedUpdateTask.mockResolvedValue({
      ...taskFixture,
      status: "in_progress",
    });
    renderPage();

    await user.selectOptions(
      await screen.findByRole("combobox", {
        name: `Statut de ${taskFixture.title}`,
      }),
      "in_progress",
    );

    await waitFor(() => {
      expect(mockedUpdateTask).toHaveBeenCalledWith(taskFixture.id, {
        status: "in_progress",
      });
    });
  });

  it("assigns a task to the authenticated user", async () => {
    const user = userEvent.setup();
    mockedAssignTask.mockResolvedValue({
      ...taskFixture,
      assigned_user_id: userId,
    });
    renderPage();

    await runAction(user, "Changer le responsable");
    await user.click(
      await screen.findByRole("button", { name: "M’assigner cette tâche" }),
    );
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));

    await waitFor(() => {
      expect(mockedAssignTask).toHaveBeenCalledWith(taskFixture.id, userId);
    });
  });

  it("assigns the selected workspace member by email", async () => {
    const user = userEvent.setup();
    const graceId = "00000000-0000-4000-8000-000000000020";
    mockedAssignTask.mockResolvedValue({
      ...taskFixture,
      assigned_user_id: graceId,
    });
    renderPage();

    await runAction(user, "Changer le responsable");
    const search = await screen.findByRole("combobox", { name: "Membre" });
    await user.type(search, "grace@example.com");
    await user.click(
      screen.getByRole("option", {
        name: "Grace Hopper — grace@example.com",
      }),
    );
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));

    await waitFor(() => {
      expect(mockedAssignTask).toHaveBeenCalledWith(taskFixture.id, graceId);
    });
  });

  it("removes the current assignment", async () => {
    const user = userEvent.setup();
    mockedListTasks.mockResolvedValue({
      items: [{ ...taskFixture, assigned_user_id: userId }],
      limit: 20,
      skip: 0,
      total: 1,
    });
    mockedUnassignTask.mockResolvedValue();
    renderPage();

    await runAction(user, "Changer le responsable");
    await user.click(
      await screen.findByRole("button", { name: "Retirer l’assignation" }),
    );
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));

    await waitFor(() => {
      expect(mockedUnassignTask).toHaveBeenCalledWith(taskFixture.id);
    });
  });

  it("switches to the Kanban while preserving backend filters", async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByText(taskFixture.title);
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Filtrer par priorité" }),
      "medium",
    );
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Filtrer par projet" }),
      projectFixture.id,
    );
    await user.click(screen.getByRole("button", { name: "Kanban" }));

    expect(
      await screen.findByRole("region", { name: /À faire, 1 tâche/ }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(mockedListAllTasks).toHaveBeenLastCalledWith({
        priority: "medium",
        project_id: projectFixture.id,
        sort: "due_date",
        workspace_id: workspaceFixture.id,
      });
    });
    expect(useTaskViewStore.getState().mode).toBe("kanban");
  });

  it("opens the existing edit, assignment and delete dialogs from Kanban", async () => {
    const user = userEvent.setup();
    useTaskViewStore.setState({ mode: "kanban" });
    renderPage();

    await screen.findByRole("option", { name: projectFixture.name });
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Filtrer par projet" }),
      projectFixture.id,
    );
    await screen.findByRole("region", { name: /À faire, 1 tâche/ });
    await runAction(user, "Modifier");
    expect(
      screen.getByRole("dialog", { name: "Modifier la tâche" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Fermer" }));

    await runAction(user, "Changer le responsable");
    expect(
      await screen.findByRole("dialog", { name: "Responsable de la tâche" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Fermer" }));

    await runAction(user, "Supprimer");
    expect(
      screen.getByRole("dialog", { name: "Supprimer la tâche ?" }),
    ).toBeInTheDocument();
  });

  it("reloads Kanban projects and tasks when the workspace changes", async () => {
    const user = userEvent.setup();
    const secondWorkspace = {
      ...workspaceFixture,
      id: "00000000-0000-4000-8000-000000000099",
      name: "Workspace Beta",
    };
    mockedListWorkspaces.mockResolvedValue([workspaceFixture, secondWorkspace]);
    useTaskViewStore.setState({ mode: "kanban" });
    renderPage();

    await screen.findByRole("option", { name: projectFixture.name });
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Filtrer par projet" }),
      projectFixture.id,
    );
    await screen.findByRole("region", { name: /À faire, 1 tâche/ });
    act(() => {
      useWorkspaceStore.setState({ activeWorkspaceId: secondWorkspace.id });
    });

    await waitFor(() => {
      expect(mockedListProjects).toHaveBeenLastCalledWith({
        limit: 100,
        skip: 0,
        sort: "name",
        workspace_id: secondWorkspace.id,
      });
    });
  });

  it("applies search, project, status and priority to the Kanban query", async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByText(taskFixture.title);
    await user.type(
      screen.getByRole("searchbox", { name: "Rechercher une tâche" }),
      "Alpha",
    );
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Filtrer par projet" }),
      projectFixture.id,
    );
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Filtrer par statut" }),
      "done",
    );
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Filtrer par priorité" }),
      "urgent",
    );
    await user.click(screen.getByRole("button", { name: "Kanban" }));

    await waitFor(() => {
      expect(mockedListAllTasks).toHaveBeenLastCalledWith({
        priority: "urgent",
        project_id: projectFixture.id,
        search: "Alpha",
        sort: "due_date",
        status: "done",
        workspace_id: workspaceFixture.id,
      });
    });
  });

  it("shows a Kanban API error and retries", async () => {
    const user = userEvent.setup();
    useTaskViewStore.setState({ mode: "kanban" });
    mockedListAllTasks
      .mockRejectedValueOnce(new ApiError("Kanban indisponible", 503))
      .mockResolvedValueOnce({
        items: [taskFixture],
        limit: 100,
        skip: 0,
        total: 1,
      });
    renderPage();

    await screen.findByRole("option", { name: projectFixture.name });
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Filtrer par projet" }),
      projectFixture.id,
    );
    expect(await screen.findByText("Kanban indisponible")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Réessayer" }));

    expect(
      await screen.findByRole("region", { name: /À faire, 1 tâche/ }),
    ).toBeInTheDocument();
    expect(mockedListAllTasks).toHaveBeenCalledTimes(2);
  });

  it("uses the selected project's custom workflow in List and Kanban", async () => {
    const user = userEvent.setup();
    const customProject = {
      ...projectFixture,
      task_statuses: [
        { key: "backlog", label: "Backlog", position: 0, is_completed: false },
        { key: "review", label: "À valider", position: 1, is_completed: false },
        { key: "shipped", label: "Livrée", position: 2, is_completed: true },
      ],
    };
    const customTask = { ...taskFixture, status: "review" };
    mockedListProjects.mockResolvedValue({
      items: [customProject],
      limit: 100,
      skip: 0,
      total: 1,
    });
    mockedListTasks.mockResolvedValue({
      items: [customTask],
      limit: 20,
      skip: 0,
      total: 1,
    });
    mockedListAllTasks.mockResolvedValue({
      items: [customTask],
      limit: 100,
      skip: 0,
      total: 1,
    });
    renderPage();

    await screen.findByText(customTask.title);
    expect(
      screen.getByRole("combobox", {
        name: `Statut de ${customTask.title}`,
      }),
    ).toHaveValue("review");
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Filtrer par projet" }),
      customProject.id,
    );
    await user.click(screen.getByRole("button", { name: "Kanban" }));

    expect(
      await screen.findByRole("region", { name: /À valider, 1 tâche/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: /Backlog, 0 tâche/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: /Livrée, 0 tâche/ }),
    ).toBeInTheDocument();
  });

  it("duplicates a task from the existing List action", async () => {
    const user = userEvent.setup();
    mockedDuplicateTask.mockResolvedValue({
      ...taskFixture,
      id: "00000000-0000-4000-8000-000000000099",
      title: `${taskFixture.title} (copie)`,
    });
    renderPage();

    await runAction(user, "Dupliquer");

    await waitFor(() => {
      expect(mockedDuplicateTask).toHaveBeenCalledWith(
        taskFixture.id,
        expect.anything(),
      );
    });
  });

  it("opens on the tasks left to do, then filters by situation", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(taskFixture.title);
    expect(mockedListTasks).toHaveBeenLastCalledWith(
      expect.objectContaining({ completed: false, sort: "due_date" }),
    );

    await user.click(screen.getByRole("button", { name: "En retard" }));
    await waitFor(() => {
      expect(mockedListTasks).toHaveBeenLastCalledWith(
        expect.objectContaining({
          due: "overdue",
          today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) as string,
        }),
      );
    });

    await user.click(screen.getByRole("button", { name: "Bloquées" }));
    await waitFor(() => {
      expect(mockedListTasks).toHaveBeenLastCalledWith(
        expect.objectContaining({ blocked: true }),
      );
    });
  });

  it("filters by person, including tasks without anyone", async () => {
    const user = userEvent.setup();
    renderPage();
    const people = await screen.findByRole("combobox", {
      name: "Filtrer par responsable",
    });
    await user.selectOptions(people, "Non attribuées");
    await waitFor(() => {
      expect(mockedListTasks).toHaveBeenLastCalledWith(
        expect.objectContaining({ unassigned: true }),
      );
    });
    await user.selectOptions(people, "Moi");
    await waitFor(() => {
      expect(mockedListTasks).toHaveBeenLastCalledWith(
        expect.objectContaining({ assigned_user_id: userId }),
      );
    });
  });

  it("applies the filter carried by a link from the home page", async () => {
    renderPage("/app/tasks?due=overdue");
    expect(
      await screen.findByRole("button", { name: "En retard", pressed: true }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(mockedListTasks).toHaveBeenLastCalledWith(
        expect.objectContaining({ due: "overdue" }),
      );
    });
  });

  it("explains what blocks a task", async () => {
    mockedListTasks.mockResolvedValue({
      items: [
        {
          ...taskFixture,
          dependencies: [
            {
              due_date: null,
              id: "prerequisite",
              status_is_completed: false,
              status_label: "En cours",
              title: "Valider le périmètre",
            },
          ],
          is_blocked: true,
        },
      ],
      limit: 20,
      skip: 0,
      total: 1,
    });
    renderPage();
    expect(await screen.findByText(/Valider le périmètre/)).toBeInTheDocument();
  });

  it("points to the home page when there is no project yet", async () => {
    mockedListProjects.mockResolvedValue({
      items: [],
      limit: 100,
      skip: 0,
      total: 0,
    });
    renderPage();
    expect(
      await screen.findByRole("link", { name: "Créer un projet" }),
    ).toHaveAttribute("href", "/app");
  });
});
