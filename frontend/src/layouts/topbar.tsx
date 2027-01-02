import { ChevronDown, LogOut, Menu, Settings, UserRound } from "lucide-react";
import { Link } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { NotificationCenter } from "@/features/notifications/notification-center";
import { WorkspaceSwitcher } from "@/features/workspaces/workspace-switcher";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuthStore } from "@/store/auth-store";
import type { Workspace } from "@/types/workspace";

type TopbarProps = {
  activeWorkspaceId: string | null;
  onMenuClick: () => void;
  onWorkspaceChange: (workspaceId: string) => void;
  workspaces: Workspace[];
};

export function Topbar({
  activeWorkspaceId,
  onMenuClick,
  onWorkspaceChange,
  workspaces,
}: TopbarProps) {
  const currentUser = useAuthStore((state) => state.currentUser);
  const logout = useAuthStore((state) => state.logout);
  const displayName = currentUser?.full_name ?? "Compte TaskMiner";
  const initials = currentUser?.full_name
    ? currentUser.full_name
        .split(" ")
        .slice(0, 2)
        .map((part) => part.at(0))
        .join("")
        .toUpperCase()
    : "TM";

  return (
    <header className="bg-background/85 sticky top-0 z-20 flex h-14 min-w-0 items-center gap-3 border-b px-4 backdrop-blur-xl sm:px-6">
      <Button
        aria-label="Ouvrir le menu"
        aria-haspopup="dialog"
        className="lg:hidden"
        onClick={(event) => {
          // Touch activation does not always focus a button.
          event.currentTarget.focus();
          onMenuClick();
        }}
        size="icon"
        type="button"
        variant="ghost"
      >
        <Menu aria-hidden="true" className="size-5" />
      </Button>
      <WorkspaceSwitcher
        activeWorkspaceId={activeWorkspaceId}
        onWorkspaceChange={onWorkspaceChange}
        workspaces={workspaces}
      />
      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        <NotificationCenter onWorkspaceChange={onWorkspaceChange} />
        <span
          aria-hidden="true"
          className="bg-border hidden h-6 w-px sm:block"
        />
        <DropdownMenu>
          {/* Account metadata is not part of the menu's voice command. */}
          <div className="grid">
            <DropdownMenuTrigger asChild>
              <Button
                aria-label={`${displayName} : ouvrir le menu utilisateur`}
                className="col-start-1 row-start-1 h-auto justify-start gap-2.5 px-1.5 py-1"
                type="button"
                variant="ghost"
              >
                {currentUser?.avatar_url ? (
                  <img
                    alt=""
                    className="size-8 rounded-full border object-cover"
                    src={currentUser.avatar_url}
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    data-initials={initials}
                    className="bg-primary-subtle text-primary ring-primary/20 flex size-8 items-center justify-center rounded-full text-xs font-semibold ring-1 before:content-[attr(data-initials)]"
                  />
                )}
                <span className="hidden min-w-0 flex-1 pb-4 text-left sm:block">
                  <span className="block max-w-48 truncate text-sm leading-5 font-medium">
                    {displayName}
                  </span>
                </span>
                <ChevronDown
                  aria-hidden="true"
                  className="text-muted-foreground hidden size-4 sm:block"
                />
              </Button>
            </DropdownMenuTrigger>
            <span
              aria-hidden="true"
              className="text-muted-foreground pointer-events-none col-start-1 row-start-1 mx-1.5 mb-1 hidden max-w-48 self-end truncate text-xs leading-4 sm:mr-[2rem] sm:ml-12 sm:block"
            >
              {currentUser?.email ?? "Session active"}
            </span>
          </div>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel className="font-normal">
              <span className="flex items-center gap-2">
                <UserRound aria-hidden="true" className="size-4" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">
                    {displayName}
                  </span>
                  <span className="text-muted-foreground block truncate text-xs">
                    {currentUser?.email ?? "Session active"}
                  </span>
                </span>
              </span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link to="/app/settings">
                <Settings aria-hidden="true" className="size-4" />
                Paramètres
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={logout}>
              <LogOut aria-hidden="true" className="size-4" />
              Se déconnecter
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
