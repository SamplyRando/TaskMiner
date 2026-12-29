import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ActivityList } from "@/components/dashboard/activity-list";
import { DashboardFilters } from "@/components/dashboard/dashboard-filters";
import { DistributionOverview } from "@/components/dashboard/distribution-overview";
import { RecentProjects } from "@/components/dashboard/recent-projects";
import { RecentTasks } from "@/components/dashboard/recent-tasks";
import { dashboardFixture } from "@/test/dashboard-fixtures";
import type {
  DashboardParams,
  DashboardRecentProject,
  DashboardRecentTask,
} from "@/types/dashboard";

const viewport = vi.spyOn(window, "matchMedia");
const setMobile = (isMobile: boolean) => {
  viewport.mockImplementation(
    (query) =>
      ({
        addEventListener: vi.fn(),
        matches: isMobile && query.includes("max-width"),
        media: query,
        removeEventListener: vi.fn(),
      }) as unknown as MediaQueryList,
  );
};

const first = <T,>(items: T[]): T => {
  const [item] = items;
  if (item === undefined) throw new Error("Missing fixture.");
  return item;
};
const task: DashboardRecentTask = first(dashboardFixture.recent_tasks);
const project: DashboardRecentProject = first(dashboardFixture.recent_projects);

const renderTasks = (items: DashboardRecentTask[]) =>
  render(
    <MemoryRouter>
      <RecentTasks
        description="Description"
        emptyDescription="Vide"
        emptyTitle="Vide"
        items={items}
        title="Tâches récentes"
      />
    </MemoryRouter>,
  );

const controls = {
  limit: 5,
  offset: 5,
  onPageChange: vi.fn(),
  onSearchChange: vi.fn(),
  onSortChange: vi.fn(),
  search: "",
  sort: "-created_at" as const,
  total: 12,
};

describe("dashboard tables", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setMobile(false);
  });

  it("opens the task and the project named by each row", () => {
    renderTasks([task]);
    expect(
      screen.getByRole("link", { name: `Ouvrir la tâche ${task.title}` }),
    ).toHaveAttribute("href", `/app/tasks?task=${task.id}`);

    render(
      <MemoryRouter>
        <RecentProjects items={[project]} serverControls={controls} />
      </MemoryRouter>,
    );
    expect(
      screen.getByRole("link", { name: `Ouvrir le projet ${project.name}` }),
    ).toHaveAttribute("href", `/app/projects/${project.id}`);
  });

  it("pages, searches and sorts tasks, back and forth", async () => {
    const user = userEvent.setup();
    renderTasks(
      Array.from({ length: 7 }, (_, index) => ({
        ...task,
        id: `task-${String(index)}`,
        title: `Tâche ${String(index + 1)}`,
      })),
    );

    expect(screen.queryByText("Tâche 7")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Page suivante" }));
    expect(screen.getByText("Tâche 7")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Page suivante" }),
    ).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Page précédente" }));
    expect(screen.getByText("Tâche 1")).toBeInTheDocument();

    const search = screen.getByRole("textbox");
    await user.type(search, "Tâche 6");
    expect(screen.getByText("1 résultat")).toBeInTheDocument();
    await user.type(search, "introuvable");
    expect(
      screen.getByText("Aucun résultat pour cette recherche."),
    ).toBeInTheDocument();
    expect(screen.getByText("Page 1 sur 1")).toBeInTheDocument();
  });

  it("shows custom, known and unknown statuses, and unassigned tasks", () => {
    renderTasks([
      { ...task, id: "a", status_is_completed: true, status_label: "Livré" },
      { ...task, assigned_user: null, id: "b", status: "todo" },
      { ...task, id: "c", status: "recette" },
    ]);

    expect(screen.getByText("Livré")).toBeInTheDocument();
    expect(screen.getByText("À faire")).toBeInTheDocument();
    expect(screen.getByText("recette")).toBeInTheDocument();
    expect(screen.getByText("Non assignée")).toBeInTheDocument();
  });

  it("turns rows into labelled cards on a phone", () => {
    setMobile(true);
    const { unmount } = renderTasks([task]);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    const taskCard = screen.getByRole("article");
    expect(within(taskCard).getByText("Assignée à")).toBeInTheDocument();
    expect(within(taskCard).getByText("Ada Lovelace")).toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter>
        <RecentProjects
          items={[
            project,
            { ...project, id: "done", name: "Terminé", status: "completed" },
            { ...project, id: "empty", name: "Neuf", status: "empty" },
          ]}
          serverControls={controls}
        />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    const cards = screen.getAllByRole("article");
    expect(cards).toHaveLength(3);
    expect(within(first(cards)).getByText("Progression")).toBeInTheDocument();
    expect(within(first(cards)).getByText("Actif")).toBeInTheDocument();
    expect(screen.getByText("Vide")).toBeInTheDocument();
  });

  it("goes back a page and tells an empty search from an empty workspace", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <MemoryRouter>
        <RecentProjects items={[project]} serverControls={controls} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Page 2 sur 3")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Page précédente" }));
    expect(controls.onPageChange).toHaveBeenCalledWith(0);

    rerender(
      <MemoryRouter>
        <RecentProjects
          items={[]}
          serverControls={{ ...controls, offset: 0, search: "zzz", total: 0 }}
        />
      </MemoryRouter>,
    );
    expect(
      screen.getByText("Aucun résultat pour cette recherche."),
    ).toBeInTheDocument();
    expect(screen.getByText("Page 1 sur 1")).toBeInTheDocument();
    expect(screen.queryByText("Créer un projet")).not.toBeInTheDocument();
  });

  it("names TaskMiner as the author of automatic activities", () => {
    render(
      <MemoryRouter>
        <ActivityList
          items={[
            { ...first(dashboardFixture.recent_activities), actor: null },
          ]}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText("TaskMiner · Produit")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("keeps unassigned work visible in the workload", () => {
    render(
      <DistributionOverview
        assignees={[
          {
            count: 4,
            percentage: 40,
            user_id: null,
            user_name: "Non assignées",
          },
        ]}
        events={[]}
        projects={[]}
      />,
    );
    expect(screen.getByText("Non assignées")).toBeInTheDocument();
  });
});

describe("statistics filters", () => {
  const { options, filters } = (() => {
    const options = dashboardFixture.filter_options;
    const filters: DashboardParams = {
      activity_limit: 8,
      period: "30d",
      workspace_id: first(options.workspaces).id,
    };
    return { filters, options };
  })();
  const projectId = first(options.projects).id;
  const userId = first(options.users).id;

  it("adds, combines and removes the project and user filters", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(
      <DashboardFilters
        filters={filters}
        onChange={onChange}
        options={options}
      />,
    );
    const byProject = screen.getByRole("combobox", {
      name: "Filtrer par projet",
    });
    const byUser = screen.getByRole("combobox", {
      name: "Filtrer par utilisateur",
    });
    expect(screen.getByRole("button", { name: "Effacer" })).toBeDisabled();

    await user.selectOptions(byProject, projectId);
    expect(onChange).toHaveBeenLastCalledWith({
      ...filters,
      project_id: projectId,
    });

    const both = { ...filters, project_id: projectId, user_id: userId };
    rerender(
      <DashboardFilters filters={both} onChange={onChange} options={options} />,
    );
    await user.selectOptions(byUser, "");
    expect(onChange).toHaveBeenLastCalledWith({
      ...filters,
      project_id: projectId,
    });
    await user.selectOptions(byProject, "");
    expect(onChange).toHaveBeenLastCalledWith({ ...filters, user_id: userId });
    await user.selectOptions(byUser, userId);
    expect(onChange).toHaveBeenLastCalledWith(both);

    // Clearing keeps the workspace and the period.
    await user.click(screen.getByRole("button", { name: "Effacer" }));
    expect(onChange).toHaveBeenLastCalledWith(filters);

    const withoutWorkspace: DashboardParams = {
      activity_limit: 8,
      period: "30d",
      project_id: projectId,
    };
    rerender(
      <DashboardFilters
        filters={withoutWorkspace}
        onChange={onChange}
        options={options}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Effacer" }));
    expect(onChange).toHaveBeenLastCalledWith({
      activity_limit: 8,
      period: "30d",
    });
  });
});
