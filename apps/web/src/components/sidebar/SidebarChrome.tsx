import {
  Building2Icon,
  ChartNoAxesColumnIcon,
  GitPullRequestIcon,
  LayersIcon,
  LayoutGridIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  CirclePlusIcon,
  SettingsIcon,
  UsersIcon,
  WalletIcon,
} from "lucide-react";
import type { SidebarAccountDestination } from "../zerops/SidebarZeropsAccount.logic";
import { SidebarZeropsAccountRow } from "../zerops/SidebarZeropsAccount";
import type { ReactNode } from "react";
import { memo } from "react";
import { Link } from "@tanstack/react-router";

import { cn } from "../../lib/utils";
import { APP_BASE_NAME } from "../../branding";
import { MateMark } from "../MateMark";
import {
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "../ui/sidebar";
import { NEEDS_YOU_WORD } from "@t3tools/client-runtime/zerops/phaseWords";
import { overviewDoor } from "../zerops/projects/projectsView.logic";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { SidebarNewVersionPill } from "./SidebarNewVersionPill";
import { SidebarProviderUpdatePill } from "./SidebarProviderUpdatePill";

export const SidebarChromeHeader = memo(function SidebarChromeHeader({
  isElectron,
  status,
  actions,
  brand,
}: {
  isElectron: boolean;
  /**
   * What stands in the mark's place: Projects, on the menu's faces' column (`SidebarOverviewLink`).
   */
  brand?: ReactNode;
  /**
   * How current the menu is, while it is not (`SidebarHqStatus`): between the mark and the
   * squares, so saying it moves neither.
   */
  status?: ReactNode;
  /**
   * The row's two quiet squares, on its end edge 16 px in from the divider: search, and + for a
   * new project. Absent where the menu does not offer it.
   */
  actions?: ReactNode;
}) {
  return (
    // The row is the top bar's (`--workspace-topbar-height`), so a page's header beside it shares
    // its centre and its bottom edge; on the web its 40 px mark stands centred in it on the Mates'
    // faces' column. Beside a desktop's traffic lights the bar is the title bar's height, centred
    // on them.
    <SidebarHeader variant="bar" dragRegion={isElectron} className="@container/sidebar-header">
      {/* The phone's sheet has no toggle of its own up here: the bar is Overview's and the
          squares', whole. A tap beside the sheet, a swipe, or the foot's toggle closes it. */}
      {brand ?? <SidebarBrand />}
      {status === undefined && actions === undefined ? null : (
        <div
          className="flex min-w-0 flex-1 items-center justify-end gap-1 ps-3 pe-4"
          data-zerops-surface="sidebar-top-actions"
        >
          {status}
          {actions}
        </div>
      )}
    </SidebarHeader>
  );
});

/**
 * What waits on the viewer, counted on Overview's grid: the kit's corner count in the tone of what
 * needs the person, the same as Overview's Needs you tab and section — it waits on the reader, it
 * is no failure, so never red. Part of the grid's press, not a press of its own; the menu's ground
 * cuts it out of the square. In the menu free room follows the grid, so more figures grow out
 * into it; in the rail + stands right after it, so they grow back over the grid.
 */
export function OverviewWaitingMark({
  count,
  grows,
}: {
  readonly count: number;
  readonly grows: "out" | "in";
}) {
  if (count === 0) return null;
  return (
    <Badge
      aria-hidden="true"
      className="[--mark-ground:var(--color-sidebar)]"
      corner={grows}
      count
      tone="warning"
    >
      {count}
    </Badge>
  );
}
/**
 * The menu's headline: Overview, a square as quiet as search and +, its grid on the Mates' faces'
 * column, its name in its tooltip; held lit while it is the page open.
 */
export function SidebarOverviewLink({
  current,
  waiting = 0,
}: {
  readonly current: boolean;
  /**
   * What waits on the viewer: counted on the grid's corner, as a bell's count stands on the bell,
   * and the press opens Overview on Needs you (`overviewDoor`); none, on All.
   */
  readonly waiting?: number;
}) {
  return (
    // On the Mates' faces' column. It lights only under the pointer, never while its page is
    // open: at rest it keeps the squares' muted ink and no ground (`!` over the button's
    // current-page ground and ink).
    <span className="ms-[calc(var(--sidebar-content-inset)+1px+12px)] flex [&>[aria-current=page]:not(:hover,[data-popup-open])]:bg-transparent! [&>[aria-current=page]:not(:hover,[data-popup-open])]:text-muted-foreground!">
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              aria-current={current ? "page" : undefined}
              aria-label={waiting > 0 ? `Projects, ${NEEDS_YOU_WORD} ${waiting}` : "Projects"}
              className="relative"
              data-zerops-surface="sidebar-overview"
              render={
                <Link activeOptions={{ exact: true }} search={overviewDoor(waiting)} to="/zerops" />
              }
              size="icon-md"
              variant="sidebar"
            />
          }
        >
          <LayoutGridIcon aria-hidden="true" className="size-5" />
          <OverviewWaitingMark count={waiting} grows="out" />
        </TooltipTrigger>
        <TooltipPopup side="bottom">
          {waiting > 0 ? `Projects · ${NEEDS_YOU_WORD} ${waiting}` : "Projects"}
        </TooltipPopup>
      </Tooltip>
    </span>
  );
}

/** A project the menu names: its id (the group) and its name. */
export interface SidebarCreateProject {
  readonly id: string;
  readonly name: string;
}

/**
 * The top row's + opens New project or explains why it stands disabled.
 */
export function SidebarCreateButton({
  onNewProject,
  why,
}: {
  /** New project, where the viewer's role creates projects. */
  readonly onNewProject?: (() => void) | undefined;
  /** The New project door's reason, shown while disabled. */
  readonly why?: string | undefined;
}) {
  const disabled = onNewProject === undefined;
  if (disabled && why === undefined) return null;
  return (
    <Tooltip>
      <TooltipTrigger
        closeOnClick={!disabled}
        render={
          <Button
            aria-disabled={disabled || undefined}
            aria-label={disabled ? `New project: ${why}` : "New project"}
            data-zerops-create={disabled ? undefined : "project"}
            data-zerops-surface="sidebar-create"
            onClick={onNewProject}
            size="icon-md"
            variant="sidebar"
          />
        }
      >
        <CirclePlusIcon aria-hidden="true" className="size-5" />
      </TooltipTrigger>
      <TooltipPopup side="bottom">{disabled ? why : "New project"}</TooltipPopup>
    </Tooltip>
  );
}

function SidebarBrand() {
  return (
    // The mark leads to the overview. It stands on the menu's faces' column, its centre theirs (the
    // owner, 2026-10-11: "alignment of Mate logo against mates below is shit").
    <Link
      aria-label={APP_BASE_NAME}
      className="ml-[max(var(--workspace-controls-left),22px)] flex h-9 w-7.5 min-w-0 shrink-0 items-center rounded-control text-foreground outline-hidden ring-ring focus-visible:ring-2"
      to="/zerops"
    >
      {/* The live mark alone, 30 x 36 centred in the row (the owner, 2026-10-12: "logo is too
          big, it can be smaller and still centered with the mates below"). Awake as it mounts:
          the boot frame painted the same mark in the same box, and this one takes over from it. */}
      <MateMark awake playful className="h-9 w-7.5" />
    </Link>
  );
}

function SidebarUtilityItem({
  active = false,
  className,
  icon,
  label,
  onClick,
}: {
  /** The page this item opens is the one open now: lit the way the menu lights its open row. */
  active?: boolean;
  className?: string;
  icon: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <SidebarMenuItem className={cn("shrink-0", className)}>
      <Tooltip>
        <TooltipTrigger
          render={
            <SidebarMenuButton
              aria-current={active ? "page" : undefined}
              aria-label={label}
              isActive={active}
              onClick={onClick}
              size="icon"
            >
              {icon}
            </SidebarMenuButton>
          }
        />
        <TooltipPopup side="top">{label}</TooltipPopup>
      </Tooltip>
    </SidebarMenuItem>
  );
}

/**
 * The glyph beside each destination in the account menu. It lives here rather
 * than in the row: the chrome already owns which icon stands for which place,
 * and the design system keeps one icon map (design-system.md §3).
 */
export function sidebarAccountDestinationIcon(id: SidebarAccountDestination["id"]) {
  switch (id) {
    case "projects":
      return <LayersIcon />;
    case "git":
      return <GitPullRequestIcon />;
    case "usage":
      return <ChartNoAxesColumnIcon />;
    case "team":
      return <UsersIcon />;
    case "billing":
      return <WalletIcon />;
    case "settings":
      return <SettingsIcon />;
  }
}

export const SidebarUtilityMenu = memo(function SidebarUtilityMenu() {
  const { isMobile, open, toggleSidebar } = useSidebar();
  return (
    <SidebarMenu className="flex-row items-center">
      <SidebarMenuItem className="min-w-0 flex-1">
        <SidebarZeropsAccountRow
          chiefIcon={<Building2Icon />}
          destinationIcon={sidebarAccountDestinationIcon}
        />
      </SidebarMenuItem>
      {/* Peeking out of the rail, the menu docks where it stands. */}
      <SidebarUtilityItem
        className="ml-auto"
        icon={isMobile || open ? <PanelLeftCloseIcon /> : <PanelLeftOpenIcon />}
        label={isMobile || open ? "Collapse sidebar" : "Open the menu"}
        onClick={toggleSidebar}
      />
    </SidebarMenu>
  );
});

export const SidebarChromeFooter = memo(function SidebarChromeFooter() {
  return (
    <SidebarFooter>
      <SidebarNewVersionPill />
      <SidebarProviderUpdatePill />
      <SidebarUtilityMenu />
    </SidebarFooter>
  );
});
