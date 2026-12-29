import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import { EmptyState } from "@/components/empty-state";
import type { TaskActionHandlers } from "@/features/tasks/task-actions-menu";
import { TaskKanbanCard } from "@/features/tasks/kanban/task-kanban-card";
import { TaskKanbanColumn } from "@/features/tasks/kanban/task-kanban-column";
import {
  performTaskMove,
  resolveTaskMove,
  type TaskMoveNotice,
} from "@/features/tasks/kanban/task-kanban-move";
import { TaskKanbanSkeleton } from "@/features/tasks/kanban/task-kanban-skeleton";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";
import {
  DEFAULT_PROJECT_STATUSES,
  type ProjectTaskStatus,
} from "@/types/project";
import type { Task, TaskStatus } from "@/types/task";

type TaskKanbanProps = {
  canManageTasks: boolean;
  currentUserId: string;
  emptyAction?: ReactNode;
  isLoading: boolean;
  handlers: TaskActionHandlers;
  onStatusChange: (task: Task, status: TaskStatus) => Promise<void>;
  showProject?: boolean;
  statusFilter?: TaskStatus;
  statuses?: ProjectTaskStatus[];
  tasks: Task[];
};

export function TaskKanban({
  canManageTasks,
  currentUserId,
  emptyAction,
  isLoading,
  handlers,
  onStatusChange,
  showProject = true,
  statusFilter = "",
  statuses = DEFAULT_PROJECT_STATUSES,
  tasks,
}: TaskKanbanProps) {
  const isMobile = useMediaQuery("(max-width: 639px)");
  const availableStatuses = useMemo(
    () =>
      statusFilter
        ? statuses.filter((status) => status.key === statusFilter)
        : statuses,
    [statusFilter, statuses],
  );
  const [mobileStatus, setMobileStatus] = useState<TaskStatus>(
    availableStatuses[0]?.key ?? "todo",
  );
  const [activeTask, setActiveTask] = useState<Task | null>(null);
  const [notice, setNotice] = useState<TaskMoveNotice | null>(null);
  const tasksByStatus = useMemo(
    () =>
      new Map(
        statuses.map((status) => [
          status.key,
          tasks.filter((task) => task.status === status.key),
        ]),
      ),
    [statuses, tasks],
  );
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  useEffect(() => {
    if (!notice) {
      return undefined;
    }
    const timeout = window.setTimeout(() => {
      setNotice(null);
    }, 4_000);
    return () => {
      window.clearTimeout(timeout);
    };
  }, [notice]);

  if (isLoading) {
    return <TaskKanbanSkeleton />;
  }

  if (tasks.length === 0) {
    return (
      <div className="bg-card rounded-card border py-12">
        <EmptyState
          action={emptyAction}
          description="Créez une tâche ou ajustez les filtres actifs."
          title="Aucune tâche à afficher"
        />
      </div>
    );
  }

  const resolvedMobileStatus = availableStatuses.some(
    (status) => status.key === mobileStatus,
  )
    ? mobileStatus
    : (availableStatuses[0]?.key ?? "todo");
  const visibleStatuses = isMobile
    ? availableStatuses.filter((status) => status.key === resolvedMobileStatus)
    : availableStatuses;
  const mobileIndex = availableStatuses.findIndex(
    (status) => status.key === resolvedMobileStatus,
  );

  const handleDragStart = ({ active }: DragStartEvent) => {
    setNotice(null);
    setActiveTask(tasks.find((task) => task.id === active.id) ?? null);
  };

  const handleDragEnd = async ({ active, over }: DragEndEvent) => {
    const overData: unknown = over?.data.current;
    setActiveTask(null);
    const move = resolveTaskMove(
      tasks,
      String(active.id),
      overData,
      canManageTasks,
      statuses.map((status) => status.key),
    );
    if (!move) {
      return;
    }
    setNotice(await performTaskMove(move, onStatusChange, statuses));
  };

  return (
    <>
      {isMobile && availableStatuses.length > 1 ? (
        <nav
          aria-label="Navigation entre les colonnes Kanban"
          className="bg-card rounded-card mb-3 flex items-center justify-between border p-1.5 shadow-xs"
        >
          <button
            aria-label="Colonne précédente"
            className="hover:bg-accent rounded-md p-2.5 transition-colors duration-150 disabled:opacity-40"
            disabled={mobileIndex <= 0}
            onClick={() => {
              const previous = availableStatuses[mobileIndex - 1];
              if (previous) setMobileStatus(previous.key);
            }}
            type="button"
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
          </button>
          <p className="text-sm font-medium">
            {availableStatuses[mobileIndex]?.label ?? resolvedMobileStatus} ·{" "}
            {mobileIndex + 1}/{availableStatuses.length}
          </p>
          <button
            aria-label="Colonne suivante"
            className="hover:bg-accent rounded-md p-2.5 transition-colors duration-150 disabled:opacity-40"
            disabled={mobileIndex >= availableStatuses.length - 1}
            onClick={() => {
              const next = availableStatuses[mobileIndex + 1];
              if (next) setMobileStatus(next.key);
            }}
            type="button"
          >
            <ChevronRight aria-hidden="true" className="size-4" />
          </button>
        </nav>
      ) : null}

      <DndContext
        accessibility={{
          screenReaderInstructions: {
            draggable:
              "Pour déplacer une tâche, appuyez sur Espace, utilisez les flèches, puis appuyez à nouveau sur Espace.",
          },
        }}
        autoScroll
        collisionDetection={closestCorners}
        onDragCancel={() => {
          setActiveTask(null);
        }}
        onDragEnd={(event) => {
          void handleDragEnd(event);
        }}
        onDragStart={handleDragStart}
        sensors={sensors}
      >
        <div
          aria-label="Tableau Kanban des tâches"
          className={cn(
            "flex gap-3 pb-3",
            isMobile ? "w-full" : "overflow-x-auto overscroll-x-contain",
          )}
        >
          {visibleStatuses.map((status) => (
            <TaskKanbanColumn
              canManage={canManageTasks}
              currentUserId={currentUserId}
              handlers={handlers}
              key={status.key}
              showProject={showProject}
              status={status}
              tasks={tasksByStatus.get(status.key) ?? []}
            />
          ))}
        </div>

        <DragOverlay dropAnimation={{ duration: 220, easing: "ease" }}>
          {activeTask ? (
            <TaskKanbanCard
              canManage
              currentUserId={currentUserId}
              handlers={handlers}
              isOverlay
              showProject={showProject}
              task={activeTask}
            />
          ) : null}
        </DragOverlay>
      </DndContext>

      {notice ? (
        <div
          className={cn(
            "toast-arrival bg-popover rounded-floating shadow-floating fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-50 max-w-sm border-l-2 px-4 py-3 text-sm font-medium",
            notice.kind === "success"
              ? "border-border border-l-success"
              : "border-destructive-border border-l-destructive text-destructive",
          )}
          role={notice.kind === "error" ? "alert" : "status"}
        >
          {notice.message}
        </div>
      ) : null}
    </>
  );
}
