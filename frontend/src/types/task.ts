import type { PaginationParams } from "@/types/pagination";

export const TASK_STATUSES = ["todo", "in_progress", "done"] as const;
export const TASK_PRIORITIES = ["low", "medium", "high", "urgent"] as const;

export type TaskStatus = string;
export type LegacyTaskStatus = (typeof TASK_STATUSES)[number];
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export type TaskDependency = {
  id: string;
  title: string;
  status_label: string;
  status_is_completed: boolean;
  due_date: string | null;
};

export type TaskSubtask = {
  id: string;
  title: string;
  is_done: boolean;
};

export type Task = {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  status_label?: string;
  status_is_completed?: boolean;
  priority: TaskPriority;
  due_date: string | null;
  start_date?: string | null;
  estimated_hours?: number | null;
  position?: number;
  project_id: string;
  project_name?: string | null;
  milestone_id?: string | null;
  milestone_name?: string | null;
  assigned_user_id: string | null;
  assigned_user_name?: string | null;
  dependency_ids?: string[];
  dependencies?: TaskDependency[];
  subtasks?: TaskSubtask[];
  is_blocked?: boolean;
  created_at: string;
  updated_at: string;
};

export type TaskInput = {
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  due_date: string | null;
  start_date?: string | null;
  estimated_hours?: number | null;
  milestone_id?: string | null;
  dependency_ids?: string[];
  subtasks?: Omit<TaskSubtask, "id">[];
};

export type TaskUpdate = Partial<TaskInput>;

export type TaskSort =
  | "created_at"
  | "updated_at"
  | "title"
  | "-created_at"
  | "-updated_at"
  | "-title"
  | "due_date"
  | "-due_date"
  | "priority"
  | "-priority"
  | "position";

export type TaskDueFilter = "overdue" | "today" | "upcoming";

export type TaskListParams = PaginationParams & {
  search?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  project_id?: string;
  workspace_id?: string;
  milestone_id?: string;
  assigned_user_id?: string;
  unassigned?: boolean;
  completed?: boolean;
  blocked?: boolean;
  due?: TaskDueFilter;
  /** Local calendar day of the reader (YYYY-MM-DD), required by `due`. */
  today?: string;
  sort: TaskSort;
};

export type TaskKanbanParams = Omit<TaskListParams, "limit" | "skip">;
