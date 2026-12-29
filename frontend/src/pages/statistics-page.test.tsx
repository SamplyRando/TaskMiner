import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/api/client";
import { getDashboard, getDashboardProjects } from "@/api/dashboard";
import { getUserPreferences } from "@/api/settings";
import { listWorkspaces } from "@/api/workspace";
import { StatisticsPage } from "@/pages/statistics-page";
import { useWorkspaceStore } from "@/store/workspace-store";
import { authenticateStore, resetAuthStore } from "@/test/auth-fixtures";
import {
  dashboardFixture,
  emptyDashboardFixture,
} from "@/test/dashboard-fixtures";
import { renderWithQuery } from "@/test/query-wrapper";
import { workspaceFixture } from "@/test/resource-fixtures";

vi.mock("@/api/dashboard", () => ({
  getDashboard: vi.fn(),
  getDashboardProjects: vi.fn(),
}));
vi.mock("@/api/settings", () => ({ getUserPreferences: vi.fn() }));
vi.mock("@/api/workspace", () => ({ listWorkspaces: vi.fn() }));

vi.mock("@/components/dashboard/dashboard-charts", () => ({
  DashboardCharts: () => <div>Graphiques analytiques</div>,
}));

const mockedGetDashboard = vi.mocked(getDashboard);
const mockedGetDashboardProjects = vi.mocked(getDashboardProjects);
const mockedGetPreferences = vi.mocked(getUserPreferences);
const mockedListWorkspaces = vi.mocked(listWorkspaces);

const renderPage = () =>
  renderWithQuery(
    <MemoryRouter>
      <StatisticsPage />
    </MemoryRouter>,
  );

describe("StatisticsPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    resetAuthStore();
    useWorkspaceStore.setState({ activeWorkspaceId: workspaceFixture.id });
    mockedListWorkspaces.mockResolvedValue([workspaceFixture]);
    mockedGetPreferences.mockResolvedValue({
      accent: "violet",
      dashboard_period: 30,
      items_per_page: 20,
      motion: "full",
      notify_activity_feed: true,
      notify_assignments: true,
      notify_audit: true,
      notify_comments: true,
      notify_invitations: true,
      notify_project_reminders: true,
      notify_task_reminders: true,
      reminder_lead_days: 2,
      theme: "system",
    });
    mockedGetDashboardProjects.mockResolvedValue({
      items: dashboardFixture.recent_projects,
      limit: 5,
      offset: 0,
      total: dashboardFixture.recent_projects.length,
    });
  });

  it("renders the complete authenticated dashboard", async () => {
    authenticateStore();
    mockedGetDashboard.mockResolvedValue(dashboardFixture);

    renderPage();

    expect(
      await screen.findByRole("heading", { name: "Statistiques" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/actualisés toutes les 30 secondes/),
    ).toBeInTheDocument();
    expect(screen.getByText("Espaces de travail")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", {
        name: "Information sur Espaces de travail",
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Information sur Temps moyen de clôture",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Taux de complétion")).toBeInTheDocument();
    expect(screen.getByText("Graphiques analytiques")).toBeInTheDocument();
    expect(screen.getByText("Dernières activités")).toBeInTheDocument();
    expect(screen.getByText("Projets récents")).toBeInTheDocument();
    expect(screen.getByText("Tâches récentes")).toBeInTheDocument();
    expect(screen.getByText("Mes tâches")).toBeInTheDocument();
    expect(
      screen.getByText("Tâches créées sur la période sélectionnée (30 jours)."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Vos tâches actives assignées, triées par urgence puis par échéance.",
      ),
    ).toBeInTheDocument();
  });

  it("shows a skeleton while the dashboard is loading", () => {
    mockedGetDashboard.mockReturnValue(new Promise(() => undefined));

    renderPage();

    expect(
      screen.getByRole("status", { name: "Chargement du dashboard" }),
    ).toBeInTheDocument();
  });

  it("shows an empty state instead of aggregating data without a workspace", async () => {
    useWorkspaceStore.setState({ activeWorkspaceId: null });
    mockedListWorkspaces.mockResolvedValue([]);

    renderPage();

    expect(
      await screen.findByText("Aucun espace de travail"),
    ).toBeInTheDocument();
    expect(mockedGetDashboard).not.toHaveBeenCalled();
  });

  it("shows the API error and retries the request", async () => {
    mockedGetDashboard
      .mockRejectedValueOnce(new ApiError("Dashboard indisponible", 503))
      .mockResolvedValueOnce(dashboardFixture);

    renderPage();

    expect(
      await screen.findByText("Dashboard indisponible"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));

    expect(
      await screen.findByRole("heading", { name: "Statistiques" }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(mockedGetDashboard).toHaveBeenCalledTimes(2);
    });
  });

  it("renders empty states when no dashboard resources exist", async () => {
    authenticateStore();
    mockedGetDashboard.mockResolvedValue(emptyDashboardFixture);
    mockedGetDashboardProjects.mockResolvedValue({
      items: [],
      limit: 5,
      offset: 0,
      total: 0,
    });

    renderPage();

    expect(await screen.findByText("Aucune activité")).toBeInTheDocument();
    expect(screen.getByText("Aucun projet")).toBeInTheDocument();
    expect(screen.getByText("Aucune tâche récente")).toBeInTheDocument();
    expect(screen.getByText("Vous êtes à jour")).toBeInTheDocument();
  });

  it("hides the assigned tasks section without a current profile", async () => {
    mockedGetDashboard.mockResolvedValue(dashboardFixture);

    renderPage();

    expect(
      await screen.findByRole("heading", { name: "Statistiques" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Mes tâches")).not.toBeInTheDocument();
  });

  it("reloads every widget when a global period filter changes", async () => {
    const user = userEvent.setup();
    authenticateStore();
    mockedGetDashboard.mockResolvedValue(dashboardFixture);

    renderPage();
    await screen.findByRole("heading", { name: "Statistiques" });
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Filtrer par période" }),
      "7d",
    );

    await waitFor(() => {
      expect(mockedGetDashboard).toHaveBeenLastCalledWith({
        activity_limit: 8,
        period: "7d",
        workspace_id: workspaceFixture.id,
      });
    });
    expect(
      screen.getByText("Tâches créées sur la période sélectionnée (7 jours)."),
    ).toBeInTheDocument();
  });

  it("keeps the dashboard scoped to the canonical active workspace", async () => {
    const user = userEvent.setup();
    const invitedWorkspace = {
      ...workspaceFixture,
      id: "00000000-0000-4000-8000-000000000012",
      name: "Workspace invité",
      owner_id: "00000000-0000-4000-8000-000000000099",
    };
    const dashboardWithBothWorkspaces = {
      ...dashboardFixture,
      filter_options: {
        ...dashboardFixture.filter_options,
        workspaces: [
          { id: workspaceFixture.id, name: workspaceFixture.name },
          { id: invitedWorkspace.id, name: invitedWorkspace.name },
        ],
      },
    };
    mockedListWorkspaces.mockResolvedValue([
      workspaceFixture,
      invitedWorkspace,
    ]);
    mockedGetDashboard.mockImplementation((params) =>
      Promise.resolve(
        params.workspace_id === invitedWorkspace.id
          ? {
              ...dashboardWithBothWorkspaces,
              kpis: {
                ...dashboardWithBothWorkspaces.kpis,
                projects: 99,
              },
            }
          : dashboardWithBothWorkspaces,
      ),
    );

    renderPage();

    const selector = await screen.findByRole("combobox", {
      name: "Filtrer par espace de travail",
    });
    expect(selector).toHaveValue(workspaceFixture.id);
    expect(mockedGetDashboard).toHaveBeenCalledWith(
      expect.objectContaining({ workspace_id: workspaceFixture.id }),
    );

    await user.selectOptions(selector, invitedWorkspace.id);
    await waitFor(() => {
      expect(useWorkspaceStore.getState().activeWorkspaceId).toBe(
        invitedWorkspace.id,
      );
      expect(mockedGetDashboard).toHaveBeenCalledWith(
        expect.objectContaining({ workspace_id: invitedWorkspace.id }),
      );
    });
    expect(await screen.findByText("99")).toBeInTheDocument();

    await user.selectOptions(
      screen.getByRole("combobox", { name: "Filtrer par espace de travail" }),
      workspaceFixture.id,
    );
    await waitFor(() => {
      expect(useWorkspaceStore.getState().activeWorkspaceId).toBe(
        workspaceFixture.id,
      );
      expect(screen.queryByText("99")).not.toBeInTheDocument();
    });
  });
});
