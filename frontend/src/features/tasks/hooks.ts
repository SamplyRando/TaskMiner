import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import {
  assignTask,
  createTask,
  deleteTask,
  duplicateTask,
  getTask,
  listAllTasks,
  listTasks,
  unassignTask,
  updateTask,
} from "@/api/tasks";
import type { PaginatedResponse } from "@/types/pagination";
import type {
  Task,
  TaskInput,
  TaskKanbanParams,
  TaskListParams,
  TaskUpdate,
} from "@/types/task";

export const taskKeys = {
  all: ["tasks"] as const,
  lists: () => [...taskKeys.all, "list"] as const,
  list: (params: TaskListParams) => [...taskKeys.lists(), params] as const,
  kanban: (params: TaskKanbanParams) =>
    [...taskKeys.lists(), "kanban", params] as const,
  detail: (taskId: string) => [...taskKeys.all, "detail", taskId] as const,
};

export const useTask = (taskId: string | null) =>
  useQuery({
    enabled: taskId !== null,
    queryKey: taskKeys.detail(taskId ?? ""),
    queryFn: () => getTask(taskId ?? ""),
  });

export const useTasks = (params: TaskListParams, enabled = true) =>
  useQuery({
    enabled,
    queryKey: taskKeys.list(params),
    queryFn: () => listTasks(params),
    placeholderData: keepPreviousData,
  });

/** Every task matching the filters, for views that show them all at once. */
export const useKanbanTasks = (params: TaskKanbanParams, enabled = true) =>
  useQuery({
    enabled,
    queryKey: taskKeys.kanban(params),
    queryFn: () => listAllTasks(params),
    placeholderData: keepPreviousData,
  });

type CreateTaskVariables = {
  projectId: string;
  data: TaskInput;
};

export const useCreateTask = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ data, projectId }: CreateTaskVariables) =>
      createTask(projectId, data),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: taskKeys.all }),
        queryClient.invalidateQueries({ queryKey: ["projects"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      ]);
    },
  });
};

type UpdateTaskVariables = {
  taskId: string;
  data: TaskUpdate;
};

type TaskQueriesSnapshot = [
  readonly unknown[],
  PaginatedResponse<Task> | undefined,
][];

const restoreTaskQueries = (
  queryClient: ReturnType<typeof useQueryClient>,
  snapshot: TaskQueriesSnapshot,
): void => {
  snapshot.forEach(([queryKey, data]) => {
    queryClient.setQueryData(queryKey, data);
  });
};

const getOptimisticFields = (data: TaskUpdate): Partial<Task> => {
  const fields: Partial<Task> = {};
  if (data.title !== undefined) fields.title = data.title;
  if (data.description !== undefined) fields.description = data.description;
  if (data.status !== undefined) fields.status = data.status;
  if (data.priority !== undefined) fields.priority = data.priority;
  if (data.due_date !== undefined) fields.due_date = data.due_date;
  return fields;
};

const optimisticallyUpdateTask = (
  queryClient: ReturnType<typeof useQueryClient>,
  taskId: string,
  updates: Partial<Task>,
): void => {
  queryClient.setQueriesData<PaginatedResponse<Task>>(
    { queryKey: taskKeys.lists() },
    (current) =>
      current
        ? {
            ...current,
            items: current.items.map((task) =>
              task.id === taskId ? { ...task, ...updates } : task,
            ),
          }
        : current,
  );
};

export const useUpdateTask = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ data, taskId }: UpdateTaskVariables) =>
      updateTask(taskId, data),
    onMutate: async ({ data, taskId }) => {
      await queryClient.cancelQueries({ queryKey: taskKeys.lists() });
      const previous = queryClient.getQueriesData<PaginatedResponse<Task>>({
        queryKey: taskKeys.lists(),
      });
      // Dependencies, milestones and sub-tasks need server data to be shown:
      // only plain fields are applied ahead of the response.
      optimisticallyUpdateTask(queryClient, taskId, getOptimisticFields(data));
      const detailKey = taskKeys.detail(taskId);
      await queryClient.cancelQueries({ queryKey: detailKey });
      const previousTask = queryClient.getQueryData<Task>(detailKey);
      if (previousTask) {
        queryClient.setQueryData<Task>(detailKey, {
          ...previousTask,
          ...getOptimisticFields(data),
          ...(data.subtasks
            ? {
                subtasks: data.subtasks.map((subtask, index) => ({
                  ...subtask,
                  id: previousTask.subtasks?.[index]?.id ?? String(index),
                })),
              }
            : {}),
        });
      }
      return { previous, previousTask };
    },
    onError: (_error, { taskId }, context) => {
      if (context?.previous) {
        restoreTaskQueries(queryClient, context.previous);
      }
      if (context?.previousTask) {
        queryClient.setQueryData(taskKeys.detail(taskId), context.previousTask);
      }
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: taskKeys.all }),
        queryClient.invalidateQueries({ queryKey: ["projects"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      ]);
    },
  });
};

export const useDeleteTask = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteTask,
    onMutate: async (taskId) => {
      await queryClient.cancelQueries({ queryKey: taskKeys.lists() });
      const previous = queryClient.getQueriesData<PaginatedResponse<Task>>({
        queryKey: taskKeys.lists(),
      });
      queryClient.setQueriesData<PaginatedResponse<Task>>(
        { queryKey: taskKeys.lists() },
        (current) =>
          current
            ? {
                ...current,
                items: current.items.filter((task) => task.id !== taskId),
                total: Math.max(0, current.total - 1),
              }
            : current,
      );
      return { previous };
    },
    onError: (_error, _taskId, context) => {
      if (context?.previous) {
        restoreTaskQueries(queryClient, context.previous);
      }
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: taskKeys.all }),
        queryClient.invalidateQueries({ queryKey: ["projects"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      ]);
    },
  });
};

export const useDuplicateTask = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: duplicateTask,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: taskKeys.all }),
        queryClient.invalidateQueries({ queryKey: ["projects"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      ]);
    },
  });
};

type AssignTaskVariables = {
  taskId: string;
  assignedUserId: string | null;
};

export const useAssignTask = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ assignedUserId, taskId }: AssignTaskVariables) =>
      assignedUserId
        ? assignTask(taskId, assignedUserId)
        : unassignTask(taskId).then(() => null),
    onMutate: async ({ assignedUserId, taskId }) => {
      await queryClient.cancelQueries({ queryKey: taskKeys.lists() });
      const previous = queryClient.getQueriesData<PaginatedResponse<Task>>({
        queryKey: taskKeys.lists(),
      });
      optimisticallyUpdateTask(queryClient, taskId, {
        assigned_user_id: assignedUserId,
      });
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) {
        restoreTaskQueries(queryClient, context.previous);
      }
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: taskKeys.all }),
        queryClient.invalidateQueries({ queryKey: ["projects"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      ]);
    },
  });
};
