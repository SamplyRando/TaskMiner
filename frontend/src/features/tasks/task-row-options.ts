import type { TaskActionHandlers } from "@/features/tasks/task-actions-menu";
import { getProjectStatuses, type Project } from "@/types/project";
import type { Task, TaskUpdate } from "@/types/task";

export type TaskRowOptions = {
  canManage: boolean;
  currentUserId: string;
  handlers: TaskActionHandlers;
  onUpdate: (task: Task, data: TaskUpdate) => Promise<void>;
  projects: Project[];
};

export const findTaskStatuses = (projects: Project[], task: Task) =>
  getProjectStatuses(projects.find(({ id }) => id === task.project_id));
