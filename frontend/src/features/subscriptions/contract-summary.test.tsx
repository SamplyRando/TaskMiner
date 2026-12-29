import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import { ContractSummary } from "@/features/subscriptions/contract-summary";
import type { SubscriptionContract } from "@/types/billing";

const contract: SubscriptionContract = {
  can_withdraw: true,
  concluded_at: "2026-12-20T10:00:00Z",
  ended_at: null,
  reference: "TM-7K3M-9PQR-2WXY",
  termination_submitted_at: null,
  withdrawal_deadline: "2027-01-04T22:59:59Z",
  withdrawal_submitted_at: null,
};

const renderSummary = (changes: Partial<SubscriptionContract> = {}) =>
  render(
    <MemoryRouter>
      <ContractSummary contract={{ ...contract, ...changes }} />
    </MemoryRouter>,
  );

const withdraw = { name: "Renoncer au contrat ici" };
const terminate = { name: "Résilier votre contrat" };

describe("ContractSummary", () => {
  it("offers withdrawal and termination as two distinct choices", () => {
    renderSummary();
    expect(screen.getByRole("link", withdraw)).toHaveAttribute(
      "href",
      "/retractation#TM-7K3M-9PQR-2WXY",
    );
    expect(screen.getByRole("link", terminate)).toHaveAttribute(
      "href",
      "/resiliation#TM-7K3M-9PQR-2WXY",
    );
  });

  it("keeps the withdrawal open after a termination", () => {
    renderSummary({ termination_submitted_at: "2026-12-22T10:00:00Z" });
    expect(screen.getByRole("link", withdraw)).toBeInTheDocument();
    expect(screen.queryByRole("link", terminate)).not.toBeInTheDocument();
    expect(screen.getByText(/Résiliation reçue le/)).toBeInTheDocument();
  });

  it("confirms a withdrawal and disappears once a contract is simply over", () => {
    const { unmount } = renderSummary({
      can_withdraw: false,
      ended_at: "2026-12-22T10:00:00Z",
      withdrawal_submitted_at: "2026-12-22T10:00:00Z",
    });
    expect(screen.getByText(/Rétractation reçue le/)).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    unmount();

    renderSummary({ can_withdraw: false, ended_at: "2027-02-20T10:00:00Z" });
    expect(screen.queryByText("Votre contrat")).not.toBeInTheDocument();
  });
});
