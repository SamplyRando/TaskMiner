import {
  Copy,
  Ellipsis,
  MessageSquareText,
  Paperclip,
  Pencil,
  Trash2,
  UserRoundCog,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { Task } from "@/types/task";

export type TaskActionHandlers = {
  onAssign: (task: Task) => void;
  onAttachments: (task: Task) => void;
  onComments: (task: Task) => void;
  onDelete: (task: Task) => void;
  onDuplicate: (task: Task) => void;
  onEdit: (task: Task) => void;
  onOpen: (task: Task) => void;
};

type TaskActionsMenuProps = {
  canManage: boolean;
  className?: string;
  handlers: TaskActionHandlers;
  task: Task;
};

export function TaskActionsMenu({
  canManage,
  className,
  handlers,
  task,
}: TaskActionsMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          aria-label={`Actions pour ${task.title}`}
          className={cn(
            "text-muted-foreground hover:text-foreground size-8 pointer-coarse:size-10",
            className,
          )}
          size="icon"
          type="button"
          variant="ghost"
        >
          <Ellipsis aria-hidden="true" className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {canManage ? (
          <>
            <DropdownMenuItem
              onSelect={() => {
                handlers.onEdit(task);
              }}
            >
              <Pencil aria-hidden="true" className="size-4" /> Modifier
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => {
                handlers.onAssign(task);
              }}
            >
              <UserRoundCog aria-hidden="true" className="size-4" /> Changer le
              responsable
            </DropdownMenuItem>
          </>
        ) : null}
        <DropdownMenuItem
          onSelect={() => {
            handlers.onComments(task);
          }}
        >
          <MessageSquareText aria-hidden="true" className="size-4" />
          Commentaires
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => {
            handlers.onAttachments(task);
          }}
        >
          <Paperclip aria-hidden="true" className="size-4" /> Pièces jointes
        </DropdownMenuItem>
        {canManage ? (
          <>
            <DropdownMenuItem
              onSelect={() => {
                handlers.onDuplicate(task);
              }}
            >
              <Copy aria-hidden="true" className="size-4" /> Dupliquer
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onSelect={() => {
                handlers.onDelete(task);
              }}
            >
              <Trash2 aria-hidden="true" className="size-4" /> Supprimer
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
