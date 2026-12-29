import { Skeleton } from "@/components/ui/skeleton";
import { TASK_STATUSES } from "@/types/task";

export function TaskKanbanSkeleton() {
  return (
    <div
      aria-label="Chargement du Kanban"
      className="flex gap-4 overflow-hidden"
      role="status"
    >
      {TASK_STATUSES.map((status) => (
        <div
          className="bg-surface-sunken rounded-card min-h-64 min-w-72 flex-1 border p-3"
          key={status}
        >
          <div className="mb-4 flex items-center justify-between">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="size-6 rounded-full" />
          </div>
          <div className="space-y-3">
            <Skeleton className="rounded-card h-36 w-full" />
            <Skeleton className="rounded-card h-36 w-full" />
          </div>
        </div>
      ))}
      <span className="sr-only">Chargement des tâches…</span>
    </div>
  );
}
