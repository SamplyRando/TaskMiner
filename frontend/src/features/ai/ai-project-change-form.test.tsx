import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { AIProjectChangeForm } from "@/features/ai/ai-project-change-form";
import { projectFixture } from "@/test/resource-fixtures";

const props = {
  error: null,
  initialValues: { projectId: "", instruction: "" },
  isPending: false,
  isProjectsError: false,
  isProjectsPending: false,
  onSubmit: vi.fn(() => Promise.resolve()),
  projects: [projectFixture],
};

describe("AIProjectChangeForm", () => {
  it("prefills an instruction example without starting analysis", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(() => Promise.resolve());
    render(<AIProjectChangeForm {...props} onSubmit={onSubmit} />);

    await user.click(
      screen.getByRole("button", {
        name: "Réorganiser ce projet pour terminer une semaine plus tôt.",
      }),
    );

    expect(screen.getByLabelText("Instruction")).toHaveValue(
      "Réorganiser ce projet pour terminer une semaine plus tôt.",
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("requires an existing project and a meaningful instruction", async () => {
    const user = userEvent.setup();
    render(<AIProjectChangeForm {...props} />);
    const submit = screen.getByRole("button", {
      name: "Analyser les modifications",
    });

    expect(submit).toBeDisabled();
    await user.selectOptions(
      screen.getByLabelText("Projet"),
      projectFixture.id,
    );
    await user.type(screen.getByLabelText("Instruction"), "Court");
    expect(submit).toBeDisabled();

    await user.clear(screen.getByLabelText("Instruction"));
    await user.type(
      screen.getByLabelText("Instruction"),
      "Décale toutes les tâches API d’une semaine.",
    );
    expect(submit).toBeEnabled();
  });

  it("shows an accessible pending action", () => {
    render(
      <AIProjectChangeForm
        {...props}
        initialValues={{
          projectId: projectFixture.id,
          instruction: "Décale toutes les tâches API d’une semaine.",
        }}
        isPending
      />,
    );

    const submit = screen.getByRole("button", {
      name: "Analyse des modifications en cours",
    });
    expect(submit).toBeDisabled();
    expect(submit).toHaveAttribute("aria-busy", "true");
  });

  it("disables analysis when the monthly quota is exhausted", () => {
    render(
      <AIProjectChangeForm
        {...props}
        initialValues={{
          projectId: projectFixture.id,
          instruction: "Décale toutes les tâches API d’une semaine.",
        }}
        isQuotaReached
      />,
    );

    expect(screen.getByText(/requêtes IA du mois/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Analyser les modifications" }),
    ).toBeDisabled();
  });
});
