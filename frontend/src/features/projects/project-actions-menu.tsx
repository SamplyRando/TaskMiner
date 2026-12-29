import {
  Copy,
  Download,
  Ellipsis,
  ListChecks,
  Pencil,
  Trash2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Project } from "@/types/project";

export type ProjectActionHandlers = {
  onDelete: (project: Project) => void;
  onDuplicate: (project: Project) => void;
  onEdit: (project: Project) => void;
  onExport: (project: Project) => void;
  onWorkflow: (project: Project) => void;
};

export function ProjectActionsMenu({
  handlers,
  project,
}: {
  handlers: ProjectActionHandlers;
  project: Project;
}) {
  const items = [
    { icon: Pencil, label: "Modifier", run: handlers.onEdit },
    { icon: ListChecks, label: "Statuts des tâches", run: handlers.onWorkflow },
    { icon: Copy, label: "Dupliquer", run: handlers.onDuplicate },
    { icon: Download, label: "Exporter le modèle", run: handlers.onExport },
  ];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          aria-label={`Actions pour ${project.name}`}
          className="text-muted-foreground hover:text-foreground"
          size="icon"
          type="button"
          variant="ghost"
        >
          <Ellipsis aria-hidden="true" className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {items.map(({ icon: Icon, label, run }) => (
          <DropdownMenuItem
            key={label}
            onSelect={() => {
              run(project);
            }}
          >
            <Icon aria-hidden="true" className="size-4" /> {label}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="text-destructive focus:text-destructive"
          onSelect={() => {
            handlers.onDelete(project);
          }}
        >
          <Trash2 aria-hidden="true" className="size-4" /> Supprimer
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
