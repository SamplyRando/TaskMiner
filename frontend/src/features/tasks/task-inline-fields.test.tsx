import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ApiError } from "@/api/client";
import {
  InlineTaskPriority,
  InlineTaskStatus,
} from "@/features/tasks/task-inline-fields";
import { taskFixture } from "@/test/resource-fixtures";

describe("task inline fields", () => {
  it("updates status and priority with the fixed backend values", async () => {
    const user = userEvent.setup();
    const onUpdate = vi.fn().mockResolvedValue(undefined);
    render(
      <>
        <InlineTaskStatus canManage onUpdate={onUpdate} task={taskFixture} />
        <InlineTaskPriority canManage onUpdate={onUpdate} task={taskFixture} />
      </>,
    );

    await user.selectOptions(
      screen.getByLabelText(`Statut de ${taskFixture.title}`),
      "in_progress",
    );
    await user.selectOptions(
      screen.getByLabelText(`Priorité de ${taskFixture.title}`),
      "urgent",
    );

    expect(onUpdate).toHaveBeenNthCalledWith(1, taskFixture, {
      status: "in_progress",
    });
    expect(onUpdate).toHaveBeenNthCalledWith(2, taskFixture, {
      priority: "urgent",
    });
  });

  it("shows an API failure and leaves the control available", async () => {
    const user = userEvent.setup();
    const onUpdate = vi
      .fn()
      .mockRejectedValue(new ApiError("Modification refusée.", 403));
    render(
      <InlineTaskPriority canManage onUpdate={onUpdate} task={taskFixture} />,
    );

    const select = screen.getByLabelText(`Priorité de ${taskFixture.title}`);
    await user.selectOptions(select, "high");

    expect(
      await screen.findByText("Modification refusée."),
    ).toBeInTheDocument();
    expect(select).toBeEnabled();
  });

  it("renders values without editing controls for viewers", () => {
    const onUpdate = vi.fn();
    render(
      <>
        <InlineTaskStatus
          canManage={false}
          onUpdate={onUpdate}
          task={taskFixture}
        />
        <InlineTaskPriority
          canManage={false}
          onUpdate={onUpdate}
          task={taskFixture}
        />
      </>,
    );

    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getByText("À faire")).toBeInTheDocument();
    expect(screen.getByText("Moyenne")).toBeInTheDocument();
  });
});
