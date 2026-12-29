import type { ColumnDef } from "@tanstack/react-table";

import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { ProjectActionsMenu } from "@/features/projects/project-actions-menu";
import { ProjectProgress } from "@/features/projects/project-progress";
import {
  ProjectDueDate,
  ProjectName,
  type ProjectRowOptions,
} from "@/features/projects/project-row";
import { formatDate } from "@/lib/format";
import type { Project } from "@/types/project";

export function getProjectColumns({
  canManage,
  handlers,
}: ProjectRowOptions): ColumnDef<Project>[] {
  return [
    {
      accessorKey: "name",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Projet" />
      ),
      cell: ({ row }) => (
        <div className="max-w-md">
          <ProjectName project={row.original} />
        </div>
      ),
    },
    {
      id: "progress",
      enableSorting: false,
      header: "Avancement",
      cell: ({ row }) => (
        <ProjectProgress className="min-w-44" project={row.original} />
      ),
    },
    {
      accessorKey: "due_date",
      enableSorting: false,
      header: "Livraison",
      cell: ({ row }) => <ProjectDueDate project={row.original} />,
    },
    {
      accessorKey: "created_at",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Créé le" />
      ),
      cell: ({ row }) => (
        <span className="text-muted-foreground whitespace-nowrap tabular-nums">
          {formatDate(row.original.created_at)}
        </span>
      ),
    },
    {
      id: "actions",
      enableSorting: false,
      header: () => <span className="sr-only">Actions</span>,
      cell: ({ row }) =>
        canManage ? (
          <div className="flex justify-end">
            <ProjectActionsMenu handlers={handlers} project={row.original} />
          </div>
        ) : null,
    },
  ];
}
