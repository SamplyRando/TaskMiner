import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { generateProjectPlan } from "@/api/ai";
import { ApiError } from "@/api/client";
import { getHome } from "@/api/dashboard";
import { createProject } from "@/api/projects";
import { getWorkspaceSubscription } from "@/api/subscription";
import { getWorkspacePermissions } from "@/api/workspace-permissions";
import { listWorkspaces } from "@/api/workspace";
import { briefExamples } from "@/features/ai/brief-examples";
import { HomePage } from "@/pages/home-page";
import { useAIDraftStore } from "@/store/ai-draft-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import { aiPlanFixture } from "@/test/ai-fixtures";
import { authenticateStore } from "@/test/auth-fixtures";
import { renderWithQuery } from "@/test/query-wrapper";
import {
  projectFixture,
  taskFixture,
  workspaceFixture,
} from "@/test/resource-fixtures";
import { freeSubscriptionFixture } from "@/test/subscription-fixtures";
import type { HomeData } from "@/types/dashboard";

vi.mock("@/api/ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/ai")>()),
  generateProjectPlan: vi.fn(),
}));
vi.mock("@/api/dashboard", () => ({
  getDashboard: vi.fn(),
  getDashboardProjects: vi.fn(),
  getHome: vi.fn(),
}));
vi.mock("@/api/projects", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/projects")>()),
  createProject: vi.fn(),
}));
vi.mock("@/api/subscription", () => ({ getWorkspaceSubscription: vi.fn() }));
vi.mock("@/api/workspace", () => ({ listWorkspaces: vi.fn() }));
vi.mock("@/api/workspace-permissions", () => ({
  getWorkspacePermissions: vi.fn(),
}));

const mockedHome = vi.mocked(getHome);
const mockedPermissions = vi.mocked(getWorkspacePermissions);
const none = { items: [], total: 0 };
const emptyHome: HomeData = {
  overdue: none,
  project_total: 0,
  projects: [],
  today: none,
  upcoming: none,
};
const permissions = (canManage: boolean) => ({
  permissions: {
    manage_invitations: canManage,
    manage_members: canManage,
    manage_projects: canManage,
    manage_tasks: canManage,
    manage_workspace: canManage,
    read: true,
  },
  role: canManage ? ("owner" as const) : ("viewer" as const),
});

function CurrentPath() {
  return <output data-testid="path">{useLocation().pathname}</output>;
}

const renderPage = () =>
  renderWithQuery(
    <MemoryRouter initialEntries={["/app"]}>
      <HomePage />
      <CurrentPath />
    </MemoryRouter>,
  );

describe("HomePage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    authenticateStore();
    useAIDraftStore.setState({ draft: null });
    useWorkspaceStore.setState({ activeWorkspaceId: workspaceFixture.id });
    vi.mocked(listWorkspaces).mockResolvedValue([workspaceFixture]);
    vi.mocked(getWorkspaceSubscription).mockResolvedValue(
      freeSubscriptionFixture,
    );
    mockedPermissions.mockResolvedValue(permissions(true));
    mockedHome.mockResolvedValue(emptyHome);
  });

  it("asks a new user what they want to work on, without saying workspace", async () => {
    const { container } = renderPage();
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Sur quoi souhaitez-vous travailler ?",
      }),
    ).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/workspace/i);
  });

  it.each(briefExamples)("fills the brief with « $label »", async (example) => {
    const user = userEvent.setup();
    renderPage();
    await user.click(
      await screen.findByRole("button", { name: example.label }),
    );
    expect(
      screen.getByRole("textbox", {
        name: "Sur quoi souhaitez-vous travailler ?",
      }),
    ).toHaveValue(example.prompt);
  });

  it("generates from an example and opens the proposal", async () => {
    const user = userEvent.setup();
    vi.mocked(generateProjectPlan).mockResolvedValue(aiPlanFixture);
    renderPage();
    await user.click(
      await screen.findByRole("button", {
        name: briefExamples[0]?.label ?? "",
      }),
    );
    await user.click(
      screen.getByRole("button", { name: "Générer mon projet" }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("path")).toHaveTextContent("/app/ai");
    });
    expect(useAIDraftStore.getState().draft?.plan).toEqual(aiPlanFixture);
  });

  it("creates a project by hand and opens it", async () => {
    const user = userEvent.setup();
    vi.mocked(createProject).mockResolvedValue(projectFixture);
    renderPage();
    await user.click(
      await screen.findByRole("button", {
        name: "Créer un projet manuellement",
      }),
    );
    await user.type(screen.getByRole("textbox", { name: "Nom" }), "À la main");
    await user.click(screen.getByRole("button", { name: "Créer le projet" }));
    await waitFor(() => {
      expect(screen.getByTestId("path")).toHaveTextContent(
        `/app/projects/${projectFixture.id}`,
      );
    });
  });

  it("does not propose to create what a reader cannot create", async () => {
    mockedPermissions.mockResolvedValue(permissions(false));
    renderPage();
    expect(
      await screen.findByText("Aucun projet pour le moment"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows late tasks, today and projects to a regular user", async () => {
    mockedHome.mockResolvedValue({
      ...emptyHome,
      overdue: {
        items: [
          {
            ...taskFixture,
            due_date: "2026-01-05T12:00:00Z",
            title: "Relancer le client",
          },
        ],
        total: 7,
      },
      project_total: 1,
      projects: [{ ...projectFixture, completed_task_count: 1, task_count: 4 }],
    });
    renderPage();

    expect(
      await screen.findByRole("heading", { name: /^Bonjour Ada/ }),
    ).toBeInTheDocument();
    const overdue = screen.getByRole("region", { name: /En retard/ });
    expect(overdue).toHaveTextContent("7");
    expect(overdue).toHaveTextContent("Relancer le client");
    expect(
      screen.getByRole("link", { name: /Tout voir.*En retard/ }),
    ).toHaveAttribute("href", "/app/tasks?due=overdue");
    expect(
      screen.getByRole("link", { name: new RegExp(projectFixture.name) }),
    ).toHaveAttribute("href", `/app/projects/${projectFixture.id}`);
  });

  it("ends its loading on an error that can be retried", async () => {
    const user = userEvent.setup();
    mockedHome
      .mockRejectedValueOnce(new ApiError("Accueil indisponible.", 503))
      .mockResolvedValue(emptyHome);
    renderPage();
    expect(
      await screen.findByText("Accueil indisponible."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(
      await screen.findByText("Sur quoi souhaitez-vous travailler ?"),
    ).toBeInTheDocument();
  });
});
