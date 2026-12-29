import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "react-router-dom";

import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { TaskActionsMenu } from "@/features/tasks/task-actions-menu";
import { TaskAssignee, TaskDueDate } from "@/features/tasks/task-indicators";
import {
  InlineTaskPriority,
  InlineTaskStatus,
} from "@/features/tasks/task-inline-fields";
import { TaskTitle } from "@/features/tasks/task-row";
import {
  findTaskStatuses,
  type TaskRowOptions,
} from "@/features/tasks/task-row-options";
import type { Task } from "@/types/task";

export function getTaskColumns({
  canManage,
  currentUserId,
  handlers,
  onUpdate,
  projects,
}: TaskRowOptions): ColumnDef<Task>[] {
  return [
    {
      accessorKey: "title",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Tâche" />
      ),
      cell: ({ row }) => (
        <div className="max-w-md min-w-48">
          <TaskTitle onOpen={handlers.onOpen} task={row.original} />
          <Link
            className="text-muted-foreground hover:text-foreground mt-0.5 block truncate text-xs underline-offset-4 hover:underline"
            to={`/app/projects/${row.original.project_id}`}
          >
            {row.original.project_name ??
              projects.find(({ id }) => id === row.original.project_id)?.name ??
              "Voir le projet"}
          </Link>
        </div>
      ),
    },
    {
      accessorKey: "assigned_user_id",
      enableSorting: false,
      header: "Responsable",
      cell: ({ row }) => (
        <TaskAssignee
          className="max-w-40"
          currentUserId={currentUserId}
          task={row.original}
        />
      ),
    },
    {
      accessorKey: "status",
      enableSorting: false,
      header: "Statut",
      cell: ({ row }) => (
        <InlineTaskStatus
          canManage={canManage}
          onUpdate={onUpdate}
          statuses={findTaskStatuses(projects, row.original)}
          task={row.original}
        />
      ),
    },
    {
      accessorKey: "priority",
      // The first click brings the most urgent tasks up.
      sortDescFirst: true,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Priorité" />
      ),
      cell: ({ row }) => (
        <InlineTaskPriority
          canManage={canManage}
          onUpdate={onUpdate}
          task={row.original}
        />
      ),
    },
    {
      accessorKey: "due_date",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Échéance" />
      ),
      cell: ({ row }) => <TaskDueDate task={row.original} />,
    },
    {
      id: "actions",
      enableSorting: false,
      header: () => <span className="sr-only">Actions</span>,
      cell: ({ row }) => (
        <div className="flex justify-end">
          <TaskActionsMenu
            canManage={canManage}
            handlers={handlers}
            task={row.original}
          />
        </div>
      ),
    },
  ];
}
