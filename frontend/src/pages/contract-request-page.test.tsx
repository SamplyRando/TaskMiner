import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { submitContractRequest } from "@/api/billing";
import { ApiError } from "@/api/client";
import { ContractRequestPage } from "@/pages/contract-request-page";
import { resetAuthStore } from "@/test/auth-fixtures";
import { renderWithQuery } from "@/test/query-wrapper";
import type { ContractRequestKind } from "@/types/billing";

vi.mock("@/api/billing", () => ({ submitContractRequest: vi.fn() }));

const mockedSubmit = vi.mocked(submitContractRequest);
const reference = "TM-7K3M-9PQR-2WXY";

const renderPage = (kind: ContractRequestKind) =>
  renderWithQuery(
    <MemoryRouter initialEntries={[`/page#${reference}`]}>
      <ContractRequestPage kind={kind} />
    </MemoryRouter>,
  );

const fillIn = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.type(screen.getByLabelText("Votre nom"), "Ada Lovelace");
  await user.type(
    screen.getByLabelText("E-mail où recevoir l’accusé de réception"),
    "ada@example.com",
  );
  await user.click(screen.getByRole("button", { name: "Continuer" }));
};

describe("ContractRequestPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetAuthStore();
  });

  it("withdraws in two steps, without an account", async () => {
    mockedSubmit.mockResolvedValue({
      acknowledgement_sent: true,
      effective_at: "2026-12-30T10:00:00Z",
      email: "ada@example.com",
      reference,
      submitted_at: "2026-12-30T10:00:00Z",
      workspace_name: "Studio Ada",
    });
    const user = userEvent.setup();
    renderPage("withdrawal");

    expect(
      screen.getByRole("heading", { name: "Renoncer au contrat ici" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Référence du contrat")).toHaveValue(
      reference,
    );
    await fillIn(user);

    // Nothing leaves before the explicit confirmation.
    const recap = await screen.findByRole("heading", {
      name: "Vérifiez votre demande",
    });
    await waitFor(() => {
      expect(recap).toHaveFocus();
    });
    expect(mockedSubmit).not.toHaveBeenCalled();
    await user.click(
      screen.getByRole("button", { name: "Confirmer la rétractation" }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Un accusé de réception a été envoyé à ada@example.com",
    );
    expect(mockedSubmit).toHaveBeenCalledExactlyOnceWith("withdrawal", {
      email: "ada@example.com",
      full_name: "Ada Lovelace",
      reference,
    });
  });

  it("tells when a termination takes effect, and when the e-mail is late", async () => {
    mockedSubmit.mockResolvedValue({
      acknowledgement_sent: false,
      effective_at: "2027-01-29T10:00:00Z",
      email: "ada@example.com",
      reference,
      submitted_at: "2026-12-30T10:00:00Z",
      workspace_name: "Studio Ada",
    });
    const user = userEvent.setup();
    renderPage("termination");
    await fillIn(user);
    await user.click(
      await screen.findByRole("button", { name: "Notifier la résiliation" }),
    );

    const receipt = await screen.findByRole("status");
    expect(receipt).toHaveTextContent(/jusqu’au 29 janv.* 2027/);
    expect(receipt).toHaveTextContent("conservez une copie de cette page");
  });

  it("explains a refusal and lets the person correct the request", async () => {
    mockedSubmit.mockRejectedValue(
      new ApiError("Conflict", 409, {
        detail: { code: "withdrawal_period_over" },
      }),
    );
    const user = userEvent.setup();
    renderPage("withdrawal");
    await fillIn(user);
    await user.click(
      await screen.findByRole("button", { name: "Confirmer la rétractation" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Vous pouvez toujours le résilier",
    );
    expect(
      within(screen.getByRole("main")).getByRole("link", {
        name: "Résilier votre contrat",
      }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Modifier" }));
    expect(screen.getByLabelText("Votre nom")).toHaveValue("Ada Lovelace");
  });

  it("refuses an incomplete declaration", async () => {
    const user = userEvent.setup();
    renderPage("withdrawal");
    await user.clear(screen.getByLabelText("Référence du contrat"));
    await user.click(screen.getByRole("button", { name: "Continuer" }));

    expect(await screen.findByText("Indiquez votre nom.")).toBeInTheDocument();
    expect(
      screen.getByText("La référence ressemble à TM-XXXX-XXXX-XXXX."),
    ).toBeInTheDocument();
  });
});
