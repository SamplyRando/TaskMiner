import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { Sidebar } from "@/layouts/sidebar";
import { useConsentStore } from "@/store/consent-store";

describe("Sidebar TaskMiner AI navigation", () => {
  it("keeps the cookie choices reachable from every app page", async () => {
    const user = userEvent.setup();
    useConsentStore.setState({ isPanelOpen: false });
    render(
      <MemoryRouter>
        <Sidebar isOpen onClose={vi.fn()} />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole("button", { name: "Cookies" }));

    expect(useConsentStore.getState().isPanelOpen).toBe(true);
  });

  it("exposes the authenticated TaskMiner AI entry point", () => {
    render(
      <MemoryRouter>
        <Sidebar isOpen onClose={vi.fn()} />
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: "Assistant IA" })).toHaveAttribute(
      "href",
      "/app/ai",
    );
  });

  it("skips the whole closed drawer, including its backdrop and footer", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Sidebar isOpen={false} onClose={vi.fn()} />
        <button>Suite</button>
      </MemoryRouter>,
    );
    await user.tab();
    expect(screen.getByRole("button", { name: "Suite" })).toHaveFocus();
    expect(screen.queryByText("Cookies")).toBeNull();
  });

  it("locks background scroll and restores focus for the mobile drawer", async () => {
    const user = userEvent.setup();
    const trigger = document.createElement("button");
    document.body.append(trigger);
    trigger.focus();
    const onClose = vi.fn();

    const { rerender } = render(
      <MemoryRouter>
        <Sidebar isOpen onClose={onClose} />
      </MemoryRouter>,
    );

    expect(document.body).toHaveAttribute("data-scroll-locked");
    expect(
      screen.getByRole("dialog", { name: "Menu principal" }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Fermer le menu" }),
    ).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();

    rerender(
      <MemoryRouter>
        <Sidebar isOpen={false} onClose={onClose} />
      </MemoryRouter>,
    );

    expect(document.body).not.toHaveAttribute("data-scroll-locked");
    expect(screen.queryByRole("navigation", { hidden: true })).toBeNull();
    await waitFor(() => {
      expect(trigger).toHaveFocus();
    });
    trigger.remove();
  });
});
