import { describe, expect, it } from "vitest";

import { projectFormSchema } from "@/features/projects/schemas";
import { taskAssignmentSchema, taskFormSchema } from "@/features/tasks/schemas";
import { workspaceFormSchema } from "@/features/workspaces/schemas";
import { projectId, userId } from "@/test/resource-fixtures";

const taskValues = {
  assignedUserId: "",
  dependencyIds: [],
  description: "",
  dueDate: "",
  estimatedHours: "",
  milestoneId: "",
  priority: "urgent",
  projectId,
  startDate: "",
  status: "in_progress",
  subtasks: [],
  title: "Publier la version",
};

describe("resource form schemas", () => {
  it("validates workspace and project names", () => {
    expect(
      workspaceFormSchema.safeParse({ description: "", name: " " }).success,
    ).toBe(false);
    expect(
      projectFormSchema.safeParse({
        description: "",
        due_date: "",
        name: "Projet",
        objectives: "",
        start_date: "",
      }).success,
    ).toBe(true);
    expect(
      projectFormSchema.safeParse({
        description: "",
        due_date: "2026-01-01",
        name: "Projet",
        objectives: "",
        start_date: "2026-01-02",
      }).success,
    ).toBe(false);
  });

  it("validates task values and project identifiers", () => {
    expect(
      taskFormSchema.safeParse({
        ...taskValues,
        dueDate: "2026-01-02",
        estimatedHours: "7",
        startDate: "2026-01-01",
      }).success,
    ).toBe(true);
    for (const invalid of [
      { dueDate: "2026-01-01", startDate: "2026-01-02" },
      { estimatedHours: "0" },
      { estimatedHours: "une journée" },
      { title: " " },
    ]) {
      expect(
        taskFormSchema.safeParse({ ...taskValues, ...invalid }).success,
      ).toBe(false);
    }
    expect(
      taskFormSchema.safeParse({
        ...taskValues,
        priority: "unknown",
        projectId: "invalid",
        status: "todo",
        title: "",
      }).success,
    ).toBe(false);
  });

  it("accepts an empty or valid assignment and rejects malformed UUIDs", () => {
    expect(taskAssignmentSchema.safeParse({ assignedUserId: "" }).success).toBe(
      true,
    );
    expect(
      taskAssignmentSchema.safeParse({ assignedUserId: userId }).success,
    ).toBe(true);
    expect(
      taskAssignmentSchema.safeParse({ assignedUserId: "not-a-uuid" }).success,
    ).toBe(false);
  });
});
