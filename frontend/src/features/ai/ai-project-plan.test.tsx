import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { scheduleProjectPlan } from "@/api/ai";
import { ApiError } from "@/api/client";
import { AIProjectPlan } from "@/features/ai/ai-project-plan";
import { useAIDraftStore, type AIDraft } from "@/store/ai-draft-store";
import { aiPlanFixture } from "@/test/ai-fixtures";
import { renderWithQuery } from "@/test/query-wrapper";
import { projectId, workspaceId } from "@/test/resource-fixtures";
import type { AIApplyProjectPlanRequest, AIPlanSchedule } from "@/types/ai";
import type { AssignableWorkspaceMember } from "@/types/workspace";

vi.mock("@/api/ai", () => ({
  applyProjectChangePlan: vi.fn(),
  applyProjectPlan: vi.fn(),
  generateProjectChangePlan: vi.fn(),
  generateProjectPlan: vi.fn(),
  getAICapabilities: vi.fn(),
  getAIWorkspaceUsage: vi.fn(),
  scheduleProjectPlan: vi.fn(),
}));

const mockedSchedule = vi.mocked(scheduleProjectPlan);
const idempotencyKey = "30000000-0000-4000-8000-000000000001";
const adaId = "00000000-0000-4000-8000-000000000010";
const graceId = "00000000-0000-4000-8000-000000000020";
const members: AssignableWorkspaceMember[] = [
  {
    email: "ada@example.com",
    full_name: "Ada Lovelace",
    member_id: "00000000-0000-4000-8000-000000000110",
    role: "owner",
    user_id: adaId,
  },
  {
    email: "grace@example.com",
    full_name: "Grace Hopper",
    member_id: "00000000-0000-4000-8000-000000000120",
    role: "member",
    user_id: graceId,
  },
];

const draftFixture: AIDraft = {
  idempotencyKey,
  plan: {
    ...aiPlanFixture,
    milestones: [
      {
        description: null,
        name: "Planning",
        order: 1,
        phase: "Cadrage",
        suggested_due_date: "2026-08-18",
      },
      {
        description: null,
        name: "Validation",
        order: 2,
        phase: "Recette",
        suggested_due_date: "2026-08-26",
      },
    ],
    objectives: ["Ouvrir l’inscription"],
    title: "Mobile launch",
  },
  projectId: null,
  projectName: null,
  prompt: "Prepare the mobile launch.",
  reviewValues: null,
  startDate: "",
  targetDate: "",
  workspaceId,
};

const renderReview = (
  overrides: Partial<ComponentProps<typeof AIProjectPlan>> = {},
) => {
  const onApply = vi.fn<(request: AIApplyProjectPlanRequest) => Promise<void>>(
    () => Promise.resolve(),
  );
  const draft = overrides.draft ?? draftFixture;
  useAIDraftStore.setState({ draft });
  renderWithQuery(
    <AIProjectPlan
      draft={draft}
      error={null}
      isPending={false}
      members={members}
      onApply={onApply}
      onDiscard={() => undefined}
      onEditBrief={() => undefined}
      {...overrides}
    />,
  );
  return { onApply };
};

const create = () => screen.getByRole("button", { name: "Créer le projet" });
const openTask = (title: string) =>
  userEvent.click(screen.getByRole("button", { name: `Modifier ${title}` }));

const firstRequest = async (onApply: ReturnType<typeof vi.fn>) => {
  await waitFor(() => {
    expect(onApply).toHaveBeenCalledOnce();
  });
  return onApply.mock.calls[0]?.[0] as AIApplyProjectPlanRequest;
};

describe("AIProjectPlan review", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    sessionStorage.clear();
  });

  it("keeps tasks compact and opens one with the keyboard", async () => {
    const user = userEvent.setup();
    renderReview();

    expect(screen.queryByLabelText("Titre")).toBeNull();
    expect(screen.getByText("Rien n’est encore créé.", { exact: false }));
    const toggle = screen.getByRole("button", {
      name: "Modifier Define launch scope",
    });
    toggle.focus();
    await user.keyboard("{Enter}");
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByLabelText("Titre")).toHaveValue("Define launch scope");
    await user.keyboard("{Enter}");
    expect(screen.queryByLabelText("Titre")).toBeNull();
  });

  it("groups tasks under their phase and milestone", () => {
    renderReview();

    const phase = screen.getByRole("region", { name: "Cadrage" });
    expect(within(phase).getByText("Define launch scope")).toBeInTheDocument();
    expect(within(phase).queryByText("Run QA validation")).toBeNull();
    expect(
      within(screen.getByRole("region", { name: "Recette" })).getByText(
        "Run QA validation",
      ),
    ).toBeInTheDocument();
  });

  it("follows renamed prerequisites and drops excluded ones", async () => {
    const user = userEvent.setup();
    const { onApply } = renderReview();

    expect(screen.getByText("Après Define launch scope")).toBeInTheDocument();
    await openTask("Define launch scope");
    await user.clear(screen.getByLabelText("Titre"));
    await user.type(screen.getByLabelText("Titre"), "Cadrer le lancement");
    expect(screen.getByText("Après Cadrer le lancement")).toBeInTheDocument();

    await user.click(
      screen.getByLabelText("Garder la tâche Cadrer le lancement"),
    );
    expect(screen.queryByText(/^Après/)).toBeNull();
    await user.click(create());

    const request = await firstRequest(onApply);
    expect(request.tasks).toHaveLength(1);
    expect(request.tasks[0]?.depends_on).toEqual([]);
  });

  it("sends milestones, dependencies, objectives and subtasks as reviewed", async () => {
    const user = userEvent.setup();
    const { onApply } = renderReview();

    await openTask("Define launch scope");
    await user.type(
      screen.getByLabelText("Sous-tâches (une par ligne)"),
      "Lister les écrans{Enter}Valider le périmètre",
    );
    await user.click(create());

    const request = await firstRequest(onApply);
    expect(request.project).toMatchObject({
      name: "Mobile launch",
      objectives: ["Ouvrir l’inscription"],
    });
    expect(request.milestones?.map(({ name, phase }) => [name, phase])).toEqual(
      [
        ["Planning", "Cadrage"],
        ["Validation", "Recette"],
      ],
    );
    expect(request.tasks[0]?.subtasks).toEqual([
      { title: "Lister les écrans" },
      { title: "Valider le périmètre" },
    ]);
    expect(request.tasks[1]).toMatchObject({
      depends_on: [1],
      milestone: "Validation",
    });
  });

  it("changes the suggested assignee by name, never showing an identifier", async () => {
    const user = userEvent.setup();
    const { onApply } = renderReview({
      draft: {
        ...draftFixture,
        plan: {
          ...draftFixture.plan,
          tasks: draftFixture.plan.tasks.map((task, index) => ({
            ...task,
            suggested_assignee_id: index === 0 ? adaId : null,
          })),
        },
      },
    });

    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    await openTask("Define launch scope");
    await user.selectOptions(screen.getByLabelText("Responsable"), graceId);
    expect(screen.queryByText(graceId)).toBeNull();
    await user.click(create());

    const request = await firstRequest(onApply);
    expect(request.tasks[0]?.assigned_user_id).toBe(graceId);
  });

  it("edits the priority and the dates of a task", async () => {
    const user = userEvent.setup();
    const { onApply } = renderReview();

    // Open first: the card then shows a second priority select, for phones.
    await openTask("Define launch scope");
    await user.selectOptions(
      screen.getByLabelText("Priorité de Define launch scope"),
      "low",
    );
    expect(screen.getByLabelText("Priorité")).toHaveValue("low");
    const due = screen.getByLabelText("Échéance");
    await user.clear(due);
    await user.type(due, "2026-08-25");
    await user.click(create());

    const request = await firstRequest(onApply);
    expect(request.tasks[0]).toMatchObject({
      due_date: "2026-08-25T12:00:00.000Z",
      priority: "low",
    });
  });

  it("requires a project name and at least one task", async () => {
    const user = userEvent.setup();
    const { onApply } = renderReview();

    await user.clear(screen.getByLabelText("Nom du projet"));
    await user.click(create());
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(onApply).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("Nom du projet"), "Approved project");
    await user.click(
      screen.getByLabelText("Garder la tâche Define launch scope"),
    );
    await user.click(
      screen.getByLabelText("Garder la tâche Run QA validation"),
    );
    expect(create()).toBeDisabled();
    expect(screen.getByText("Gardez au moins une tâche.")).toBeInTheDocument();
  });

  it("adds tasks to an existing project without recreating it", async () => {
    const user = userEvent.setup();
    const { onApply } = renderReview({
      draft: { ...draftFixture, projectId, projectName: "Existing project" },
    });

    expect(
      screen.getByRole("heading", {
        name: "Nouvelles tâches pour « Existing project »",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Nom du projet")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Ajouter au projet" }));

    const request = await firstRequest(onApply);
    expect(request.project_id).toBe(projectId);
    expect(request.project).toBeNull();
  });

  it("submits once with a stable idempotency key", async () => {
    const user = userEvent.setup();
    let finish: () => void = () => undefined;
    const onApply = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    renderReview({ onApply });

    await user.dblClick(create());
    const request = await firstRequest(onApply);
    finish();
    expect(request.idempotency_key).toBe(idempotencyKey);
    expect(request.source_task_count).toBe(2);
    expect(request.workspace_id).toBe(workspaceId);
  });

  it("keeps the edits and the same key after a failed creation", async () => {
    const user = userEvent.setup();
    const onApply = vi.fn<
      (request: AIApplyProjectPlanRequest) => Promise<void>
    >(() => Promise.reject(new Error("Network unavailable")));
    renderReview({ onApply });
    await openTask("Define launch scope");
    await user.clear(screen.getByLabelText("Titre"));
    await user.type(screen.getByLabelText("Titre"), "Retry-safe task");

    await user.click(create());
    await waitFor(() => {
      expect(onApply).toHaveBeenCalledTimes(1);
      expect(create()).toBeEnabled();
    });
    await user.click(create());
    await waitFor(() => {
      expect(onApply).toHaveBeenCalledTimes(2);
    });

    expect(
      onApply.mock.calls.map(([request]) => request.idempotency_key),
    ).toEqual([idempotencyKey, idempotencyKey]);
    expect(screen.getByDisplayValue("Retry-safe task")).toBeInTheDocument();
  });

  it("explains when a suggested assignee is no longer available", () => {
    renderReview({
      error: new ApiError("Introuvable.", 404, {
        detail: "Assignee not found.",
      }),
    });
    expect(
      screen.getByText(/membre assigné n’est plus disponible/i),
    ).toBeInTheDocument();
  });

  it("points out a task planned before its prerequisite ends", async () => {
    const user = userEvent.setup();
    renderReview({
      draft: {
        ...draftFixture,
        plan: {
          ...draftFixture.plan,
          tasks: draftFixture.plan.tasks.map((task) => ({
            ...task,
            suggested_start_date: "2026-08-17",
          })),
        },
      },
    });

    expect(
      screen.getByText(
        "« Run QA validation » commence avant la fin de « Define launch scope ».",
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Corriger" }));
    expect(screen.getByLabelText("Titre")).toHaveValue("Run QA validation");
  });

  it("says when the deadline is too short and applies the alternative", async () => {
    const user = userEvent.setup();
    const schedule: AIPlanSchedule = {
      end_date: "2026-08-28",
      feasible: false,
      requested_target_date: "2026-08-19",
      start_date: "2026-08-17",
      suggested_target_date: "2026-08-28",
      team_size: 1,
      total_estimated_hours: 63,
      working_days_available: 3,
      working_days_needed: 9,
    };
    mockedSchedule.mockResolvedValue({
      schedule: {
        ...schedule,
        feasible: true,
        requested_target_date: "2026-08-28",
        suggested_target_date: null,
      },
      tasks: [
        { due_date: "2026-08-20", order: 1, start_date: "2026-08-17" },
        { due_date: "2026-08-28", order: 2, start_date: "2026-08-21" },
      ],
    });
    renderReview({
      draft: { ...draftFixture, plan: { ...draftFixture.plan, schedule } },
    });

    expect(
      screen.getByText("Le délai demandé paraît trop court"),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Livrer le 28 août 2026" }),
    );

    await waitFor(() => {
      expect(screen.getByLabelText("Livraison attendue")).toHaveValue(
        "2026-08-28",
      );
    });
    expect(mockedSchedule.mock.calls[0]?.[0]).toMatchObject({
      target_date: "2026-08-28",
      tasks: [
        { depends_on: [], order: 1 },
        { depends_on: [1], order: 2 },
      ],
    });
  });

  it("recomputes around holidays and keeps the event on the delivery day", async () => {
    const user = userEvent.setup();
    const schedule: AIPlanSchedule = {
      end_date: "2026-08-14",
      feasible: true,
      holiday_calendar: "FR",
      holidays: ["2026-07-14"],
      requested_target_date: "2026-08-14",
      start_date: "2026-07-13",
      suggested_target_date: null,
      team_size: 3,
      total_estimated_hours: 63,
      working_days_available: 24,
      working_days_needed: 9,
    };
    mockedSchedule.mockResolvedValue({
      schedule: { ...schedule, holiday_calendar: "none", holidays: [] },
      tasks: [],
    });
    renderReview({
      draft: {
        ...draftFixture,
        plan: {
          ...draftFixture.plan,
          fixed_dates: [
            { due_date: "2026-07-20", order: 1 },
            { due_date: "2026-08-14", order: 2 },
          ],
          schedule,
          target_date: "2026-08-14",
          tasks: draftFixture.plan.tasks.map((task) => ({
            ...task,
            duration_days: task.order === 1 ? 5 : null,
          })),
        },
      },
    });

    const holidays = screen.getByRole("checkbox", {
      name: /éviter les jours fériés français \(14 juil/i,
    });
    expect(holidays).toBeChecked();
    fireEvent.change(screen.getByLabelText("Livraison attendue"), {
      target: { value: "2026-08-21" },
    });
    await user.click(holidays);

    await waitFor(() => {
      expect(mockedSchedule).toHaveBeenCalled();
    });
    expect(mockedSchedule.mock.lastCall?.[0]).toMatchObject({
      holiday_calendar: "none",
      target_date: "2026-08-21",
      tasks: [
        { duration_days: 5, fixed_due_date: "2026-07-20", order: 1 },
        // The event follows the new delivery day.
        { duration_days: null, fixed_due_date: "2026-08-21", order: 2 },
      ],
      team_size: 3,
    });
  });

  it("offers to complete the brief when information is missing", async () => {
    const user = userEvent.setup();
    const onEditBrief = vi.fn();
    renderReview({
      draft: {
        ...draftFixture,
        plan: { ...draftFixture.plan, questions: ["Quel est le budget ?"] },
      },
      onEditBrief,
    });

    expect(screen.getByText("Quel est le budget ?")).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Compléter mon brief" }),
    );
    expect(onEditBrief).toHaveBeenCalledOnce();
  });
});
