import { Check, ChevronsUpDown, Settings2 } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Workspace } from "@/types/workspace";

type WorkspaceSwitcherProps = {
  activeWorkspaceId: string | null;
  onWorkspaceChange: (workspaceId: string) => void;
  workspaces: Workspace[];
};

/** The one place where a workspace is chosen; pages simply follow it. */
export function WorkspaceSwitcher({
  activeWorkspaceId,
  onWorkspaceChange,
  workspaces,
}: WorkspaceSwitcherProps) {
  const navigate = useNavigate();
  const active = workspaces.find(({ id }) => id === activeWorkspaceId);
  if (!active) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          aria-label={`Espace de travail : ${active.name}. Changer d’espace`}
          className="h-9 max-w-64 min-w-0 shrink gap-2 px-1.5"
          type="button"
          variant="ghost"
        >
          <span
            aria-hidden="true"
            className="bg-brand-subtle text-brand border-brand-border flex size-6 shrink-0 items-center justify-center rounded-sm border text-xs font-semibold before:content-[attr(data-initial)]"
            data-initial={active.name.trim().charAt(0).toUpperCase()}
          />
          <span className="truncate">{active.name}</span>
          <ChevronsUpDown
            aria-hidden="true"
            className="text-muted-foreground size-3.5 shrink-0"
          />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuLabel className="text-muted-foreground text-xs font-medium">
          Espaces de travail
        </DropdownMenuLabel>
        <div className="max-h-72 overflow-y-auto">
          {workspaces.map((workspace) => {
            const isActive = workspace.id === active.id;
            return (
              <DropdownMenuItem
                aria-current={isActive || undefined}
                key={workspace.id}
                onSelect={() => {
                  if (!isActive) onWorkspaceChange(workspace.id);
                }}
              >
                <span className="min-w-0 flex-1 truncate">
                  {workspace.name}
                </span>
                {isActive ? (
                  <Check aria-hidden="true" className="text-brand size-4" />
                ) : null}
              </DropdownMenuItem>
            );
          })}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => {
            void navigate("/app/workspaces");
          }}
        >
          <Settings2 aria-hidden="true" className="size-4" />
          Gérer les espaces de travail
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
