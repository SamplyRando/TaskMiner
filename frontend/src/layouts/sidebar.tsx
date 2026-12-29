import {
  Activity,
  ChartColumn,
  CheckSquare2,
  ChevronDown,
  ClipboardList,
  CreditCard,
  FolderKanban,
  Home,
  Mail,
  Settings,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";

import { BrandLogo } from "@/components/brand-logo";
import { Button } from "@/components/ui/button";
import { Facet } from "@/components/ui/facet";
import { ConsentSettingsButton } from "@/features/consent/consent-settings-button";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";
import { preloadRoute } from "@/routes/route-preload";

type NavigationItem = {
  icon: LucideIcon | "facet";
  label: string;
  path: string;
  end?: boolean;
  /** Hidden when the current role cannot use the page (the route remains). */
  permission?: "manage_invitations";
};

type NavigationGroup = {
  id: string;
  label: string;
  items: NavigationItem[];
};

const navigationGroups: NavigationGroup[] = [
  {
    id: "work",
    label: "Travail",
    items: [
      { icon: Home, label: "Accueil", path: "/app", end: true },
      { icon: FolderKanban, label: "Mes projets", path: "/app/projects" },
      { icon: CheckSquare2, label: "Mes tâches", path: "/app/tasks" },
      { icon: "facet", label: "Assistant IA", path: "/app/ai" },
    ],
  },
  {
    id: "team",
    label: "Équipe",
    items: [
      { icon: Users, label: "Membres", path: "/app/members" },
      {
        icon: Mail,
        label: "Invitations",
        path: "/app/invitations",
        permission: "manage_invitations",
      },
    ],
  },
  {
    id: "management",
    label: "Gestion",
    items: [
      { icon: CreditCard, label: "Abonnement", path: "/app/subscription" },
      { icon: Settings, label: "Paramètres", path: "/app/settings" },
    ],
  },
];

// Consulted occasionally: kept one step away from the daily path.
const secondaryItems: NavigationItem[] = [
  { icon: ChartColumn, label: "Statistiques", path: "/app/statistics" },
  { icon: Activity, label: "Activité", path: "/app/activity" },
  {
    icon: ClipboardList,
    label: "Journal d’audit",
    path: "/app/audit",
    permission: "manage_invitations",
  },
];

// The AI assistant is the only entry marked with the Facette signature (brand
// colour, independent from the user accent).
function NavigationIcon({
  icon,
  isActive,
}: {
  icon: NavigationItem["icon"];
  isActive: boolean;
}) {
  if (icon === "facet") return <Facet className="size-4" />;
  const Icon = icon;
  return (
    <Icon
      aria-hidden="true"
      className={cn(
        "size-4 shrink-0 transition-colors duration-150",
        isActive ? "text-primary" : "group-hover:text-foreground",
      )}
    />
  );
}

type SidebarProps = {
  canManageInvitations?: boolean;
  isOpen: boolean;
  onClose: () => void;
};

export function Sidebar({
  canManageInvitations = true,
  isOpen,
  onClose,
}: SidebarProps) {
  const { pathname } = useLocation();
  const isSecondaryRoute = secondaryItems.some(({ path }) => path === pathname);
  const [secondaryOpen, setSecondaryOpen] = useState(isSecondaryRoute);
  const showsSecondary = secondaryOpen || isSecondaryRoute;
  const isVisible = (item: NavigationItem): boolean =>
    item.permission === undefined || canManageInvitations;
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const isNavigable = isDesktop || isOpen;

  useEffect(() => {
    if (!isOpen || isDesktop) return;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", closeOnEscape);
      previouslyFocused?.focus();
    };
  }, [isDesktop, isOpen, onClose]);

  const renderItem = ({
    end,
    icon,
    label,
    path,
  }: NavigationItem): ReactNode => (
    <NavLink
      className={({ isActive }) =>
        cn(
          "group relative flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors duration-150",
          isActive
            ? "bg-primary-subtle text-foreground before:bg-primary before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full"
            : "text-muted-foreground hover:bg-accent hover:text-foreground",
        )
      }
      end={end ?? false}
      key={path}
      onClick={onClose}
      onFocus={() => {
        preloadRoute(path);
      }}
      onPointerEnter={() => {
        preloadRoute(path);
      }}
      tabIndex={isNavigable ? 0 : -1}
      to={path}
    >
      {({ isActive }) => (
        <>
          <NavigationIcon icon={icon} isActive={isActive} />
          {label}
        </>
      )}
    </NavLink>
  );

  return (
    <>
      <button
        aria-label="Fermer la navigation"
        className={cn(
          "bg-scrim fixed inset-0 z-30 transition-opacity lg:hidden",
          isOpen ? "opacity-100" : "pointer-events-none opacity-0",
        )}
        onClick={onClose}
        type="button"
      />
      <aside
        aria-hidden={!isNavigable}
        className={cn(
          "bg-surface shadow-floating fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r transition-transform duration-200 lg:translate-x-0 lg:shadow-none",
          isOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex h-14 items-center justify-between px-5">
          <BrandLogo onClick={onClose} />
          <Button
            aria-label="Fermer le menu"
            className="lg:hidden"
            onClick={onClose}
            ref={closeButtonRef}
            size="icon"
            type="button"
            variant="ghost"
          >
            <X aria-hidden="true" className="size-5" />
          </Button>
        </div>
        <nav
          aria-label="Navigation principale"
          className="flex flex-1 flex-col gap-5 overflow-y-auto px-3 pt-3 pb-4"
        >
          {navigationGroups.map((group) => (
            <div
              aria-labelledby={`sidebar-group-${group.id}`}
              className="space-y-0.5"
              key={group.id}
              role="group"
            >
              <p
                className="text-caption text-muted-foreground px-3 pb-1"
                id={`sidebar-group-${group.id}`}
              >
                {group.label}
              </p>
              {group.items.filter(isVisible).map(renderItem)}
            </div>
          ))}
          <div className="mt-auto space-y-0.5 border-t pt-3">
            <button
              aria-controls="sidebar-secondary"
              aria-expanded={showsSecondary}
              className="text-muted-foreground hover:bg-accent hover:text-foreground flex w-full cursor-pointer items-center justify-between rounded-md px-3 py-2 text-sm font-medium transition-colors duration-150"
              onClick={() => {
                setSecondaryOpen((current) => !current);
              }}
              tabIndex={isNavigable ? 0 : -1}
              type="button"
            >
              Suivi avancé
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  "size-4 transition-transform duration-150 motion-reduce:transition-none",
                  showsSecondary && "rotate-180",
                )}
              />
            </button>
            <div
              className="space-y-0.5"
              hidden={!showsSecondary}
              id="sidebar-secondary"
            >
              {secondaryItems.filter(isVisible).map(renderItem)}
            </div>
          </div>
        </nav>
        <div className="text-caption text-muted-foreground flex items-center justify-between gap-3 border-t px-5 py-3 font-normal">
          <span>
            <span className="font-medium">TaskMiner</span> · v0.1.0
          </span>
          <ConsentSettingsButton className="hover:text-foreground rounded-sm hover:underline">
            Cookies
          </ConsentSettingsButton>
        </div>
      </aside>
    </>
  );
}
