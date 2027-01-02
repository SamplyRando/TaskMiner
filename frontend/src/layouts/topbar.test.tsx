import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Topbar } from "@/layouts/topbar";
import {
  authenticateStore,
  fakeUser,
  resetAuthStore,
} from "@/test/auth-fixtures";
import { workspaceFixture } from "@/test/resource-fixtures";

vi.mock("@/features/notifications/notification-center", () => ({
  NotificationCenter: () => <button aria-label="Notifications" type="button" />,
}));

const renderTopbar = (topbar: React.ReactElement) =>
  render(<MemoryRouter>{topbar}</MemoryRouter>);

const defaultProps = {
  activeWorkspaceId: workspaceFixture.id,
  onMenuClick: () => undefined,
  onWorkspaceChange: () => undefined,
  workspaces: [workspaceFixture],
};

describe("Topbar", () => {
  beforeEach(() => {
    resetAuthStore();
    authenticateStore();
  });

  it("shows the authenticated user and exposes the user menu", () => {
    renderTopbar(<Topbar {...defaultProps} />);

    expect(screen.getByText(fakeUser.full_name ?? "")).toBeInTheDocument();
    expect(screen.getByText(fakeUser.email)).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Ada Lovelace : ouvrir le menu utilisateur",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Notifications" }),
    ).toBeInTheDocument();
  });

  it("keeps the account menu keyboard operable without reading the email or initials", async () => {
    const user = userEvent.setup();
    renderTopbar(<Topbar {...defaultProps} />);
    const account = screen.getByRole("button", {
      name: /ouvrir le menu utilisateur/,
    });
    expect(account).not.toHaveAccessibleName(/@|AL /);
    account.focus();
    await user.keyboard("{Enter}");
    expect(
      await screen.findByRole("menuitem", { name: "Paramètres" }),
    ).toBeVisible();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("keeps the active workspace visible and switchable from the app shell", async () => {
    const user = userEvent.setup();
    const onWorkspaceChange = vi.fn();
    const invitedWorkspace = {
      ...workspaceFixture,
      id: "00000000-0000-4000-8000-000000000099",
      name: "Workspace invité",
    };
    renderTopbar(
      <Topbar
        {...defaultProps}
        onWorkspaceChange={onWorkspaceChange}
        workspaces={[workspaceFixture, invitedWorkspace]}
      />,
    );

    const trigger = screen.getByRole("button", {
      name: new RegExp(workspaceFixture.name),
    });
    await user.click(trigger);
    await user.click(screen.getByRole("menuitem", { name: /invité/ }));
    expect(onWorkspaceChange).toHaveBeenCalledWith(invitedWorkspace.id);
  });
});
