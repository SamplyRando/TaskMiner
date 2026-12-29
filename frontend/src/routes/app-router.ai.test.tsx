import { screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { listProjects } from "@/api/projects";
import { getSettingsProfile, getUserPreferences } from "@/api/settings";
import { getWorkspaceSubscription } from "@/api/subscription";
import { getWorkspacePermissions } from "@/api/workspace-permissions";
import { listWorkspaces } from "@/api/workspace";
import { AppRouter } from "@/routes/app-router";
import { authenticateStore, fakeUser } from "@/test/auth-fixtures";
import { renderWithQuery } from "@/test/query-wrapper";
import { projectFixture, workspaceFixture } from "@/test/resource-fixtures";
import {
  settingsPreferencesFixture,
  settingsProfileFixture,
} from "@/test/settings-fixtures";
import { freeSubscriptionFixture } from "@/test/subscription-fixtures";

vi.mock("@/api/projects", () => ({
  createProject: vi.fn(),
  deleteProject: vi.fn(),
  listProjects: vi.fn(),
  updateProject: vi.fn(),
}));
vi.mock("@/api/settings", () => ({
  getSettingsProfile: vi.fn(),
  getUserPreferences: vi.fn(),
}));
vi.mock("@/api/subscription", () => ({ getWorkspaceSubscription: vi.fn() }));
vi.mock("@/api/workspace-permissions", () => ({
  getWorkspacePermissions: vi.fn(),
}));
vi.mock("@/features/notifications/notification-center", () => ({
  NotificationCenter: () => null,
}));
vi.mock("@/api/workspace", () => ({
  createWorkspace: vi.fn(),
  deleteWorkspace: vi.fn(),
  listWorkspaces: vi.fn(),
  updateWorkspace: vi.fn(),
}));

describe("TaskMiner AI application route", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    authenticateStore(fakeUser);
    vi.mocked(getUserPreferences).mockResolvedValue(settingsPreferencesFixture);
    vi.mocked(getSettingsProfile).mockResolvedValue(settingsProfileFixture);
    vi.mocked(listWorkspaces).mockResolvedValue([workspaceFixture]);
    vi.mocked(getWorkspaceSubscription).mockResolvedValue(
      freeSubscriptionFixture,
    );
    vi.mocked(getWorkspacePermissions).mockResolvedValue({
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
    vi.mocked(listProjects).mockResolvedValue({
      items: [projectFixture],
      limit: 100,
      skip: 0,
      total: 1,
    });
  });

  it("renders the protected /app/ai route", async () => {
    renderWithQuery(
      <MemoryRouter initialEntries={["/app/ai"]}>
        <AppRouter />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "Assistant IA" }),
    ).toBeInTheDocument();
  });
});
