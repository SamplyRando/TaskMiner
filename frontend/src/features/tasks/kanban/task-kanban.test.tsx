import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  performTaskMove,
  resolveTaskMove,
} from "@/features/tasks/kanban/task-kanban-move";
import { TaskKanban } from "@/features/tasks/kanban/task-kanban";
import type { TaskActionHandlers } from "@/features/tasks/task-actions-menu";
import { renderWithQuery } from "@/test/query-wrapper";
import { taskFixture, userId } from "@/test/resource-fixtures";
import type { Task } from "@/types/task";

const inProgressTask: Task = {
  ...taskFixture,
  id: "task-in-progress",
  status: "in_progress",
  title: "Tâche en cours",
};
const doneTask: Task = {
  ...taskFixture,
  assigned_user_id: userId,
  due_date: "2026-08-12T10:00:00Z",
  id: "task-done",
  priority: "urgent",
  status: "done",
  title: "Tâche terminée",
};
const tasks: Task[] = [taskFixture, inProgressTask, doneTask].map((task) => ({
  ...task,
  project_name: "Projet Alpha",
}));
const firstTask = tasks[0] ?? taskFixture;

const buildHandlers = (): TaskActionHandlers => ({
  onAssign: vi.fn(),
  onAttachments: vi.fn(),
  onComments: vi.fn(),
  onDelete: vi.fn(),
  onDuplicate: vi.fn(),
  onEdit: vi.fn(),
  onOpen: vi.fn(),
});

const renderKanban = (
  overrides: Partial<React.ComponentProps<typeof TaskKanban>> = {},
) =>
  renderWithQuery(
    <TaskKanban
      canManageTasks
      currentUserId={userId}
      isLoading={false}
      handlers={buildHandlers()}
      onStatusChange={vi.fn().mockResolvedValue(undefined)}
      statusFilter=""
      tasks={tasks}
      {...overrides}
    />,
  );

const desktopMatchMedia = window.matchMedia.bind(window);

describe("TaskKanban", () => {
  afterEach(() => {
    window.matchMedia = desktopMatchMedia;
  });

  it("generates one column for every backend task status", () => {
    renderKanban();

    expect(
      screen.getByRole("region", { name: /À faire, 1 tâche/ }),
    ).toBeVisible();
    expect(
      screen.getByRole("region", { name: /En cours, 1 tâche/ }),
    ).toBeVisible();
    expect(
      screen.getByRole("region", { name: /Terminée, 1 tâche/ }),
    ).toBeVisible();
    expect(screen.getAllByText("Projet Alpha")).toHaveLength(3);
    expect(screen.getByText("Urgente")).toBeInTheDocument();
    expect(screen.getByText("Vous")).toBeInTheDocument();
  });

  it("shows a loading skeleton", () => {
    renderKanban({ isLoading: true });

    expect(
      screen.getByRole("status", { name: "Chargement du Kanban" }),
    ).toBeInTheDocument();
  });

  it("shows an empty state", () => {
    renderKanban({ tasks: [] });

    expect(screen.getByText("Aucune tâche à afficher")).toBeInTheDocument();
  });

  it("applies the same status filter as the list", () => {
    renderKanban({ statusFilter: "done", tasks: [doneTask] });

    expect(screen.getByRole("region", { name: /Terminée/ })).toBeVisible();
    expect(screen.queryByRole("region", { name: /À faire/ })).toBeNull();
  });

  it("prevents dragging without task management permission", () => {
    renderKanban({
      canManageTasks: false,
      currentUserId: "00000000-0000-4000-8000-000000000099",
    });

    expect(screen.queryByRole("button", { name: /Déplacer/ })).toBeNull();
    expect(
      resolveTaskMove(tasks, taskFixture.id, { status: "done" }, false),
    ).toBeNull();
    expect(screen.getByText("Ancien membre")).toBeInTheDocument();
    expect(
      screen.queryByText(`${userId.slice(0, 8)}…`),
    ).not.toBeInTheDocument();
  });

  it("keeps a dedicated keyboard-accessible drag handle", () => {
    renderKanban();

    expect(
      screen.getByRole("button", { name: `Déplacer ${taskFixture.title}` }),
    ).toBeEnabled();
  });

  it.each([
    ["Modifier", "onEdit"],
    ["Changer le responsable", "onAssign"],
    ["Supprimer", "onDelete"],
    ["Commentaires", "onComments"],
    ["Pièces jointes", "onAttachments"],
    ["Dupliquer", "onDuplicate"],
  ] as const)("runs « %s » without moving the task", async (label, key) => {
    const user = userEvent.setup();
    const handlers = buildHandlers();
    const onStatusChange = vi.fn().mockResolvedValue(undefined);
    renderKanban({ handlers, onStatusChange });

    await user.click(
      screen.getByRole("button", { name: `Actions pour ${firstTask.title}` }),
    );
    await user.click(screen.getByRole("menuitem", { name: label }));

    expect(handlers[key]).toHaveBeenCalledWith(firstTask);
    expect(onStatusChange).not.toHaveBeenCalled();
  });

  it("opens the task from its title", async () => {
    const user = userEvent.setup();
    const handlers = buildHandlers();
    renderKanban({ handlers });

    await user.click(screen.getByRole("button", { name: firstTask.title }));
    expect(handlers.onOpen).toHaveBeenCalledWith(firstTask);
  });

  it("only offers comments and attachments to viewers", async () => {
    const user = userEvent.setup();
    renderKanban({ canManageTasks: false });

    await user.click(
      screen.getByRole("button", { name: `Actions pour ${firstTask.title}` }),
    );
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent.trim()),
    ).toEqual(["Commentaires", "Pièces jointes"]);
  });

  it("says which task a blocked one is waiting for", () => {
    renderKanban({
      tasks: [
        {
          ...firstTask,
          dependencies: [
            {
              due_date: null,
              id: "prerequisite",
              status_is_completed: false,
              status_label: "En cours",
              title: "Valider le périmètre",
            },
          ],
        },
      ],
    });
    expect(screen.getByText(/Valider le périmètre/)).toBeVisible();
    expect(screen.getByText("Bloquée.")).toBeVisible();
  });

  it("supports a one-column mobile navigation", async () => {
    const user = userEvent.setup();
    window.matchMedia = vi
      .fn()
      .mockImplementation((query: string): MediaQueryList => ({
        addEventListener: () => undefined,
        addListener: () => undefined,
        dispatchEvent: () => false,
        matches: query === "(max-width: 639px)",
        media: query,
        onchange: null,
        removeEventListener: () => undefined,
        removeListener: () => undefined,
      }));
    renderKanban();

    expect(
      screen.getByRole("navigation", {
        name: "Navigation entre les colonnes Kanban",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("À faire · 1/3")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Colonne suivante" }));
    expect(screen.getByText("En cours · 2/3")).toBeInTheDocument();
  });

  it("commits a valid drag and returns a success toast", async () => {
    const onStatusChange = vi.fn().mockResolvedValue(undefined);
    const move = resolveTaskMove(tasks, firstTask.id, { status: "done" }, true);
    expect(move).not.toBeNull();
    if (!move) {
      throw new Error("Expected a valid task move");
    }

    const notice = await performTaskMove(move, onStatusChange);

    expect(onStatusChange).toHaveBeenCalledWith(firstTask, "done");
    expect(notice.kind).toBe("success");
    expect(notice.message).toContain("Terminée");
  });

  it("reports a failed drag so React Query can roll it back", async () => {
    const onStatusChange = vi.fn().mockRejectedValue(new Error("Forbidden"));
    const move = resolveTaskMove(tasks, firstTask.id, { status: "done" }, true);
    expect(move).not.toBeNull();
    if (!move) {
      throw new Error("Expected a valid task move");
    }

    const notice = await performTaskMove(move, onStatusChange);

    expect(notice.kind).toBe("error");
    expect(notice.message).toContain("données ont été restaurées");
  });
});
