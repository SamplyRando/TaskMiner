import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/api/client";
import { listWorkspaces } from "@/api/workspace";
import {
  createBillingCheckout,
  createBillingPortal,
  redirectToBillingUrl,
} from "@/api/billing";
import { getWorkspaceSubscription } from "@/api/subscription";
import { metaPixel } from "@/lib/meta-pixel";
import { SubscriptionPage } from "@/pages/subscription-page";
import { useAuthStore } from "@/store/auth-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import { renderWithQuery } from "@/test/query-wrapper";
import { userId, workspaceFixture } from "@/test/resource-fixtures";
import {
  freeSubscriptionFixture,
  proSubscriptionFixture,
} from "@/test/subscription-fixtures";

vi.mock("@/api/workspace", () => ({ listWorkspaces: vi.fn() }));
vi.mock("@/api/billing", () => ({
  createBillingCheckout: vi.fn(),
  createBillingPortal: vi.fn(),
  getSubscriptionContract: vi.fn().mockResolvedValue(null),
  redirectToBillingUrl: vi.fn(),
}));
vi.mock("@/api/subscription", () => ({ getWorkspaceSubscription: vi.fn() }));
vi.mock("@/lib/meta-pixel", () => ({
  metaPixel: { track: vi.fn(), trackPageView: vi.fn(), update: vi.fn() },
}));

const mockedListWorkspaces = vi.mocked(listWorkspaces);
const mockedSubscription = vi.mocked(getWorkspaceSubscription);
const mockedCheckout = vi.mocked(createBillingCheckout);
const mockedPortal = vi.mocked(createBillingPortal);
const mockedRedirect = vi.mocked(redirectToBillingUrl);
const mockedTrack = vi.mocked(metaPixel.track);

const renderPage = (path = "/app/subscription") =>
  renderWithQuery(
    <MemoryRouter initialEntries={[path]}>
      <SubscriptionPage />
    </MemoryRouter>,
  );

describe("SubscriptionPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useWorkspaceStore.setState({ activeWorkspaceId: workspaceFixture.id });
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
    mockedListWorkspaces.mockResolvedValue([workspaceFixture]);
    mockedSubscription.mockResolvedValue(freeSubscriptionFixture);
    mockedCheckout.mockResolvedValue({
      checkout_url: "https://checkout.stripe.com/c/pay/test",
    });
    mockedPortal.mockResolvedValue({
      portal_url: "https://billing.stripe.com/p/test",
    });
  });

  it("follows the plan of the active workspace, billing left to its owner", async () => {
    const invitedWorkspace = {
      ...workspaceFixture,
      id: "00000000-0000-4000-8000-000000000012",
      name: "Workspace invité",
      owner_id: "00000000-0000-4000-8000-000000000099",
    };
    mockedListWorkspaces.mockResolvedValue([
      workspaceFixture,
      invitedWorkspace,
    ]);
    mockedSubscription.mockImplementation((workspaceId) =>
      Promise.resolve(
        workspaceId === invitedWorkspace.id
          ? proSubscriptionFixture
          : freeSubscriptionFixture,
      ),
    );
    renderPage();

    expect(await screen.findByText("Offre gratuite")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Passer à Pro" })).toBeEnabled();

    act(() => {
      useWorkspaceStore.setState({ activeWorkspaceId: invitedWorkspace.id });
    });
    expect(await screen.findByText("TaskMiner Pro")).toBeInTheDocument();
    expect(
      screen.getByText("Facturation gérée par le propriétaire"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Gérer l’abonnement" }),
    ).toBeNull();
    expect(
      screen.queryByRole("link", { name: "Se rétracter par e-mail" }),
    ).toBeNull();
  });

  it("requires explicit consent and starts only one hosted checkout", async () => {
    const user = userEvent.setup();
    let resolveCheckout:
      ((value: { checkout_url: string }) => void) | undefined;
    mockedCheckout.mockReturnValue(
      new Promise((resolve) => {
        resolveCheckout = resolve;
      }),
    );
    renderPage();

    const button = await screen.findByRole("button", { name: "Passer à Pro" });
    await user.click(button);

    expect(
      screen.getByRole("dialog", {
        name: "TaskMiner Pro",
      }),
    ).toBeInTheDocument();
    const consent = screen.getByRole("checkbox", {
      name: /Je demande à bénéficier de l’accès Pro dès la validation de mon\s+paiement/,
    });
    const continueButton = screen.getByRole("button", {
      name: "Continuer vers le paiement",
    });
    expect(consent).not.toBeChecked();
    expect(continueButton).toBeDisabled();
    expect(
      screen.getByText(/avant la fin du délai de rétractation de 14 jours/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /moins la part correspondant aux jours d’accès déjà fournis/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Prix total, sans frais supplémentaires/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Renouvellement automatique chaque mois/),
    ).toBeInTheDocument();
    expect(mockedCheckout).not.toHaveBeenCalled();

    await user.click(consent);
    fireEvent.click(continueButton);
    fireEvent.click(continueButton);

    await waitFor(() => {
      expect(mockedCheckout).toHaveBeenCalledTimes(1);
    });
    expect(mockedTrack).not.toHaveBeenCalled();
    expect(mockedCheckout).toHaveBeenCalledWith(
      {
        immediateServiceRequested: true,
        workspaceId: workspaceFixture.id,
      },
      expect.anything(),
    );
    resolveCheckout?.({
      checkout_url: "https://checkout.stripe.com/c/pay/test",
    });
    await waitFor(() => {
      expect(mockedRedirect).toHaveBeenCalledTimes(1);
    });
    expect(mockedRedirect).toHaveBeenCalledWith(
      "https://checkout.stripe.com/c/pay/test",
    );
    // Reported once the Checkout Session exists, just before leaving for Stripe.
    expect(mockedTrack.mock.calls).toEqual([
      [
        "InitiateCheckout",
        { content_name: "TaskMiner Pro", currency: "EUR", value: 12 },
      ],
    ]);
    expect(mockedTrack.mock.invocationCallOrder[0]).toBeLessThan(
      mockedRedirect.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("shows a stable consent error returned by the backend", async () => {
    const user = userEvent.setup();
    mockedCheckout.mockRejectedValue(
      new ApiError("Internal backend wording", 422, {
        detail: {
          code: "billing_immediate_service_consent_required",
          message: "Internal backend wording",
        },
      }),
    );
    renderPage();

    await user.click(
      await screen.findByRole("button", { name: "Passer à Pro" }),
    );
    await user.click(
      screen.getByRole("checkbox", {
        name: /Je demande à bénéficier de l’accès Pro dès la validation de mon\s+paiement/,
      }),
    );
    await user.click(
      screen.getByRole("button", { name: "Continuer vers le paiement" }),
    );

    expect(
      await screen.findByText(
        "Cochez la demande d’accès immédiat pour continuer vers le paiement.",
      ),
    ).toBeInTheDocument();
    expect(mockedRedirect).not.toHaveBeenCalled();
    expect(mockedTrack).not.toHaveBeenCalled();
  });

  it("opens the Stripe customer portal for a Pro workspace", async () => {
    const user = userEvent.setup();
    mockedSubscription.mockResolvedValue(proSubscriptionFixture);
    renderPage();

    await user.click(
      await screen.findByRole("button", { name: "Gérer l’abonnement" }),
    );

    await waitFor(() => {
      expect(mockedPortal).toHaveBeenCalledOnce();
    });
    expect(mockedPortal).toHaveBeenCalledWith(
      workspaceFixture.id,
      expect.anything(),
    );
    expect(mockedRedirect).toHaveBeenCalledWith(
      "https://billing.stripe.com/p/test",
    );
    expect(mockedCheckout).not.toHaveBeenCalled();
    // Managing an existing subscription is not a new checkout.
    expect(mockedTrack).not.toHaveBeenCalled();
  });

  it("says that a cancelled payment changed nothing", async () => {
    renderPage("/app/subscription?billing=cancelled");

    expect(
      await screen.findByText(
        "Paiement annulé : rien n’a été débité et votre offre reste inchangée.",
      ),
    ).toBeInTheDocument();
    expect(mockedCheckout).not.toHaveBeenCalled();
  });

  it("gives up nothing when the owner stays on the free plan", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(
      await screen.findByRole("button", { name: "Passer à Pro" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Rester sur l’offre gratuite" }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mockedCheckout).not.toHaveBeenCalled();
  });

  it("waits for the activation after a successful payment", async () => {
    mockedSubscription
      .mockResolvedValueOnce(freeSubscriptionFixture)
      .mockResolvedValue(proSubscriptionFixture);
    renderPage("/app/subscription?billing=success");

    expect(
      await screen.findByText(/Activation de TaskMiner Pro en cours/),
    ).toBeInTheDocument();
    // Nobody must be invited to pay again meanwhile.
    expect(await screen.findByText("Offre gratuite")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Passer à Pro" })).toBeNull();
    expect(
      await screen.findByText(/TaskMiner Pro est actif/, undefined, {
        timeout: 4_000,
      }),
    ).toBeInTheDocument();
    expect(mockedSubscription).toHaveBeenCalledTimes(2);
  });
});
