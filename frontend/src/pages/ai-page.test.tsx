import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/api/client";
import {
  applyProjectChangePlan,
  applyProjectPlan,
  generateProjectChangePlan,
  generateProjectPlan,
} from "@/api/ai";
import { listProjects } from "@/api/projects";
import { getWorkspaceSubscription } from "@/api/subscription";
import {
  listAssignableWorkspaceMembers,
  listWorkspaces,
} from "@/api/workspace";
import { getWorkspacePermissions } from "@/api/workspace-permissions";
import { AIPage } from "@/pages/ai-page";
import { useAIDraftStore } from "@/store/ai-draft-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import {
  aiApplyFixture,
  aiChangeApplyFixture,
  aiChangePlanFixture,
  aiPlanFixture,
} from "@/test/ai-fixtures";
import { renderWithQuery } from "@/test/query-wrapper";
import { freeSubscriptionFixture } from "@/test/subscription-fixtures";
import { projectFixture, workspaceFixture } from "@/test/resource-fixtures";

vi.mock("@/api/ai", () => ({
  applyProjectChangePlan: vi.fn(),
  applyProjectPlan: vi.fn(),
  generateProjectChangePlan: vi.fn(),
  generateProjectPlan: vi.fn(),
  getAICapabilities: vi.fn(),
  getAIWorkspaceUsage: vi.fn(),
  scheduleProjectPlan: vi.fn(),
}));
vi.mock("@/api/projects", () => ({
  createProject: vi.fn(),
  deleteProject: vi.fn(),
  listProjects: vi.fn(),
  updateProject: vi.fn(),
}));
vi.mock("@/api/subscription", () => ({ getWorkspaceSubscription: vi.fn() }));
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

const mockedGenerate = vi.mocked(generateProjectPlan);
const mockedPermissions = vi.mocked(getWorkspacePermissions);
const mockedApply = vi.mocked(applyProjectPlan);
const mockedGenerateChanges = vi.mocked(generateProjectChangePlan);
const mockedApplyChanges = vi.mocked(applyProjectChangePlan);
const mockedListProjects = vi.mocked(listProjects);
const mockedListWorkspaces = vi.mocked(listWorkspaces);
const mockedListAssignableMembers = vi.mocked(listAssignableWorkspaceMembers);
const mockedSubscription = vi.mocked(getWorkspaceSubscription);

const BRIEF = "Prepare the mobile application launch before September.";

function CurrentPath() {
  return <output data-testid="path">{useLocation().pathname}</output>;
}

const renderPage = (path = "/app/ai") =>
  renderWithQuery(
    <MemoryRouter initialEntries={[path]}>
      <AIPage />
      <CurrentPath />
    </MemoryRouter>,
  );

const findBrief = () => screen.findByRole("textbox", { name: "Assistant IA" });

const generate = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.type(await findBrief(), BRIEF);
  await user.click(screen.getByRole("button", { name: "Générer mon projet" }));
};

describe("AIPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    useAIDraftStore.setState({ draft: null });
    useWorkspaceStore.setState({ activeWorkspaceId: workspaceFixture.id });
    mockedListWorkspaces.mockResolvedValue([workspaceFixture]);
    mockedListAssignableMembers.mockResolvedValue({ items: [] });
    mockedListProjects.mockResolvedValue({
      items: [projectFixture],
      limit: 100,
      skip: 0,
      total: 1,
    });
    mockedGenerate.mockResolvedValue(aiPlanFixture);
    mockedSubscription.mockResolvedValue(freeSubscriptionFixture);
    mockedPermissions.mockResolvedValue({
      role: "owner",
      permissions: {
        manage_invitations: true,
        manage_members: true,
        manage_projects: true,
        manage_tasks: true,
        manage_workspace: true,
        read: true,
      },
    });
    mockedApply.mockResolvedValue(aiApplyFixture);
    mockedGenerateChanges.mockResolvedValue(aiChangePlanFixture);
    mockedApplyChanges.mockResolvedValue(aiChangeApplyFixture);
  });

  it("only proposes the projects of the active workspace", async () => {
    renderPage();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Assistant IA" }),
    ).toBeInTheDocument();
    expect(await findBrief()).toBeEnabled();
    expect(mockedListProjects).toHaveBeenCalledWith({
      limit: 100,
      skip: 0,
      sort: "name",
      workspace_id: workspaceFixture.id,
    });
  });

  it("stops generation and links to the offer once the quota is used", async () => {
    mockedSubscription.mockResolvedValue({
      ...freeSubscriptionFixture,
      usage: {
        ...freeSubscriptionFixture.usage,
        ai_requests_this_month:
          freeSubscriptionFixture.limits.ai_requests_per_month,
      },
    });
    renderPage();

    expect(
      await screen.findByText(/Vos requêtes IA du mois sont utilisées/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Générer mon projet" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("link", { name: "comparer avec l’offre Pro" }),
    ).toHaveAttribute("href", "/app/subscription");
    expect(mockedGenerate).not.toHaveBeenCalled();
  });

  it("explains provider failures and keeps the brief for another try", async () => {
    const user = userEvent.setup();
    mockedGenerate
      .mockRejectedValueOnce(
        new ApiError("Indisponible.", 503, { detail: "private upstream" }),
      )
      .mockResolvedValueOnce(aiPlanFixture);
    renderPage();
    await generate(user);

    expect(
      await screen.findByText(
        "TaskMiner AI est temporairement indisponible. Réessayez dans quelques instants.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/private upstream/)).toBeNull();
    expect(await findBrief()).toHaveValue(BRIEF);

    await user.click(
      screen.getByRole("button", { name: "Générer mon projet" }),
    );
    expect(
      await screen.findByDisplayValue(aiPlanFixture.summary),
    ).toBeInTheDocument();
  });

  it("refuses an empty brief without calling the AI", async () => {
    const user = userEvent.setup();
    renderPage();
    await findBrief();
    await user.click(
      screen.getByRole("button", { name: "Générer mon projet" }),
    );

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(mockedGenerate).not.toHaveBeenCalled();
  });

  it("generates an editable proposal without saving anything", async () => {
    const user = userEvent.setup();
    renderPage();
    await generate(user);

    expect(
      await screen.findByDisplayValue(aiPlanFixture.summary),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Nom du projet")).toHaveValue(
      "Prepare the mobile application launch before September",
    );
    expect(mockedApply).not.toHaveBeenCalled();
    expect(mockedGenerate.mock.calls[0]?.[0]).toEqual({
      project_id: null,
      prompt: BRIEF,
      start_date: null,
      target_date: null,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      workspace_id: workspaceFixture.id,
    });
  });

  it("replaces the form with a progress status while generating", async () => {
    const user = userEvent.setup();
    mockedGenerate.mockReturnValue(new Promise(() => undefined));
    renderPage();
    await generate(user);

    expect(
      await screen.findByText("Votre plan de travail se prépare"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Générer mon projet" }),
    ).toBeNull();
    expect(mockedGenerate).toHaveBeenCalledTimes(1);
  });

  it("creates the project and opens it", async () => {
    const user = userEvent.setup();
    renderPage();
    await generate(user);
    await user.click(
      await screen.findByRole("button", { name: "Créer le projet" }),
    );

    await waitFor(() => {
      expect(screen.getByTestId("path")).toHaveTextContent(
        `/app/projects/${aiApplyFixture.project_id}`,
      );
    });
    expect(mockedApply).toHaveBeenCalledTimes(1);
    expect(useAIDraftStore.getState().draft).toBeNull();
  });

  it("prepares tasks for the project given in the address", async () => {
    const user = userEvent.setup();
    renderPage(`/app/ai?project=${projectFixture.id}`);
    await generate(user);
    await user.click(
      await screen.findByRole("button", { name: "Ajouter au projet" }),
    );

    await waitFor(() => {
      expect(mockedApply).toHaveBeenCalledTimes(1);
    });
    expect(mockedApply.mock.calls[0]?.[0]).toMatchObject({
      project: null,
      project_id: projectFixture.id,
    });
  });

  it("asks members who cannot create projects to choose an existing one", async () => {
    const user = userEvent.setup();
    mockedPermissions.mockResolvedValue({
      role: "member",
      permissions: {
        manage_invitations: false,
        manage_members: false,
        manage_projects: false,
        manage_tasks: true,
        manage_workspace: false,
        read: true,
      },
    });
    renderPage();
    const button = await screen.findByRole("button", {
      name: "Préparer les tâches",
    });
    await user.type(await findBrief(), BRIEF);
    await user.click(button);

    expect(
      await screen.findByText("Choisissez le projet à compléter."),
    ).toBeInTheDocument();
    expect(mockedGenerate).not.toHaveBeenCalled();
  });

  it("discards a proposal without creating it", async () => {
    const user = userEvent.setup();
    renderPage();
    await generate(user);
    await user.click(await screen.findByRole("button", { name: "Abandonner" }));

    expect(await findBrief()).toHaveValue("");
    expect(mockedApply).not.toHaveBeenCalled();
  });

  it("finds an edited proposal again after leaving the page", async () => {
    const user = userEvent.setup();
    const firstRender = renderPage();
    await generate(user);
    const name = await screen.findByLabelText("Nom du projet");
    await user.clear(name);
    await user.type(name, "Lancement relu");
    await waitFor(() => {
      expect(sessionStorage.getItem("taskminer-ai-draft")).toContain(
        "Lancement relu",
      );
    });
    firstRender.unmount();

    renderPage();
    expect(await screen.findByLabelText("Nom du projet")).toHaveValue(
      "Lancement relu",
    );
    expect(mockedGenerate).toHaveBeenCalledTimes(1);
  });

  it("does not show a proposal prepared for another workspace", async () => {
    const user = userEvent.setup();
    const firstRender = renderPage();
    await generate(user);
    await screen.findByLabelText("Nom du projet");
    firstRender.unmount();

    const other = {
      ...workspaceFixture,
      id: "00000000-0000-4000-8000-000000000099",
    };
    mockedListWorkspaces.mockResolvedValue([workspaceFixture, other]);
    useWorkspaceStore.setState({ activeWorkspaceId: other.id });
    renderPage();

    expect(await findBrief()).toBeInTheDocument();
    expect(screen.queryByLabelText("Nom du projet")).toBeNull();
  });

  it("reviews and applies selected natural-language project changes", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(
      await screen.findByRole("button", { name: "Faire évoluer un projet" }),
    );
    const projectSelect = await screen.findByLabelText("Projet");
    await waitFor(() => {
      expect(projectSelect).toBeEnabled();
    });
    await user.selectOptions(projectSelect, projectFixture.id);
    await user.type(
      screen.getByLabelText("Instruction"),
      "Décale toutes les tâches API d’une semaine et change leur priorité.",
    );
    await user.click(
      screen.getByRole("button", { name: "Analyser les modifications" }),
    );

    expect(
      await screen.findByText("3 sur 3 sélectionnées"),
    ).toBeInTheDocument();
    await user.click(
      screen.getByLabelText("Inclure les modifications de API payments"),
    );
    await user.click(
      screen.getByRole("button", { name: "Appliquer les modifications" }),
    );
    expect(mockedApplyChanges).not.toHaveBeenCalled();
    await user.click(
      screen.getByRole("button", { name: "Confirmer et modifier" }),
    );

    expect(
      await screen.findByText("Modifications appliquées avec succès"),
    ).toBeInTheDocument();
    expect(mockedGenerateChanges).toHaveBeenCalledWith(
      {
        workspace_id: workspaceFixture.id,
        project_id: projectFixture.id,
        instruction:
          "Décale toutes les tâches API d’une semaine et change leur priorité.",
      },
      expect.anything(),
    );
    const request = mockedApplyChanges.mock.calls[0]?.[0];
    expect(request?.changes).toHaveLength(2);
    expect(
      request?.changes.some(
        (change) => change.task_id === "50000000-0000-4000-8000-000000000002",
      ),
    ).toBe(false);
    expect(sessionStorage.getItem("taskminer-ai-change-draft-v1")).toBe("null");

    await user.click(
      screen.getByRole("button", { name: "Nouvelle instruction" }),
    );
    expect(
      screen.getByRole("button", { name: "Analyser les modifications" }),
    ).toBeInTheDocument();
  });

  it("ignores a change draft without mutation and allows a new analysis", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(
      await screen.findByRole("button", { name: "Faire évoluer un projet" }),
    );
    const projectSelect = await screen.findByLabelText("Projet");
    await waitFor(() => {
      expect(projectSelect).toBeEnabled();
    });
    await user.selectOptions(projectSelect, projectFixture.id);
    await user.type(
      screen.getByLabelText("Instruction"),
      "Décale les tâches API d’une semaine.",
    );
    await user.click(
      screen.getByRole("button", { name: "Analyser les modifications" }),
    );

    expect(
      await screen.findByText("3 sur 3 sélectionnées"),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Ignorer le brouillon" }),
    );

    expect(mockedApplyChanges).not.toHaveBeenCalled();
    expect(screen.queryByText("3 sur 3 sélectionnées")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Analyser les modifications" }),
    ).toBeInTheDocument();
    expect(sessionStorage.getItem("taskminer-ai-change-draft-v1")).toBe("null");

    await user.click(
      screen.getByRole("button", { name: "Analyser les modifications" }),
    );
    await waitFor(() => {
      expect(mockedGenerateChanges).toHaveBeenCalledTimes(2);
    });
    expect(
      await screen.findByText("3 sur 3 sélectionnées"),
    ).toBeInTheDocument();
  });

  it("restores an edited project-change draft within the browser tab", async () => {
    const user = userEvent.setup();
    const firstRender = renderPage();
    await user.click(
      await screen.findByRole("button", { name: "Faire évoluer un projet" }),
    );
    const projectSelect = await screen.findByLabelText("Projet");
    await waitFor(() => {
      expect(projectSelect).toBeEnabled();
    });
    await user.selectOptions(projectSelect, projectFixture.id);
    await user.type(
      screen.getByLabelText("Instruction"),
      "Décale toutes les tâches API d’une semaine et change leur priorité.",
    );
    await user.click(
      screen.getByRole("button", { name: "Analyser les modifications" }),
    );
    await user.click(
      await screen.findByLabelText("Inclure les modifications de API payments"),
    );
    await user.click(
      screen.getByRole("button", {
        name: "Modifier les modifications de API authentication",
      }),
    );
    await user.selectOptions(
      screen.getByLabelText("Nouvelle valeur priorité pour API authentication"),
      "urgent",
    );
    await waitFor(() => {
      expect(sessionStorage.getItem("taskminer-ai-change-draft-v1")).toContain(
        '"priority":"urgent"',
      );
    });
    firstRender.unmount();

    renderPage();

    expect(
      await screen.findByText("2 sur 3 sélectionnées"),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", {
        name: "Modifier les modifications de API authentication",
      }),
    );
    expect(
      screen.getByLabelText("Nouvelle valeur priorité pour API authentication"),
    ).toHaveValue("urgent");
    expect(mockedGenerateChanges).toHaveBeenCalledTimes(1);
    expect(mockedApplyChanges).not.toHaveBeenCalled();
  });

  it("preserves the reviewed draft and exposes a stale-data conflict", async () => {
    const user = userEvent.setup();
    mockedApplyChanges.mockRejectedValue(
      new ApiError("Une erreur inattendue est survenue.", 409, {
        detail: {
          code: "AI_CHANGE_CONFLICT",
          conflicts: [
            {
              task_id: "50000000-0000-4000-8000-000000000001",
            },
          ],
        },
      }),
    );
    renderPage();
    await user.click(
      await screen.findByRole("button", { name: "Faire évoluer un projet" }),
    );
    const projectSelect = await screen.findByLabelText("Projet");
    await waitFor(() => {
      expect(projectSelect).toBeEnabled();
    });
    await user.selectOptions(projectSelect, projectFixture.id);
    await user.type(
      screen.getByLabelText("Instruction"),
      "Décale toutes les tâches API d’une semaine et change leur priorité.",
    );
    await user.click(
      screen.getByRole("button", { name: "Analyser les modifications" }),
    );
    await user.click(
      await screen.findByRole("button", {
        name: "Appliquer les modifications",
      }),
    );
    await user.click(
      screen.getByRole("button", { name: "Confirmer et modifier" }),
    );

    expect(
      await screen.findByText(/Une tâche a changé depuis l’analyse/),
    ).toBeInTheDocument();
    expect(screen.getByText("3 sur 3 sélectionnées")).toBeInTheDocument();
    expect(sessionStorage.getItem("taskminer-ai-change-draft-v1")).toContain(
      aiChangePlanFixture.summary,
    );
  });
});
