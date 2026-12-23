/**
 * The menu's two rows that are no Mate, on the Mates' own columns: the page of every project and
 * Mate over the list, with what in it waits on the person, and New project under it.
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import { Link } from "@tanstack/react-router";
import { CirclePlusIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

import { ProjectsIcon } from "../Icons";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { overviewDoor, PROJECTS_PAGE_NAME } from "./projects/projectsView.logic";

/** What the page of all projects shows now, where it is the page open: all, or what waits. */
export type ProjectsPageAt = "all" | "waiting" | null;

/** "8 need you", "1 needs you", "99+ need you". */
export function needYouWords(waiting: number): string {
  if (waiting > 99) return "99+ need you";
  return oneOrMany(waiting, "1 needs you", `${String(waiting)} need you`);
}

const LOOK = "flex h-11 w-full min-w-0 items-center gap-3 rounded-card ps-2.5 pe-1";
const LIGHTS =
  "transition-colors duration-150 ease-out-strong motion-reduce:transition-none hover:bg-sidebar-row-hover";

function RowIcon({ children }: { readonly children: ReactNode }) {
  return <span className="grid w-9 flex-none place-items-center *:size-5">{children}</span>;
}

/** Projects & Mates: its name opens all of it, its count what waits on the person. */
export function SidebarProjectsRow({
  at,
  waiting,
  onGo,
}: {
  readonly at: ProjectsPageAt;
  /** What waits on the person; 0 while it is not known. */
  readonly waiting: number;
  /** A press: the phone's menu closes over the page it opens. */
  readonly onGo?: (() => void) | undefined;
}) {
  return (
    <div
      className={cn(LOOK, LIGHTS, "relative data-current:bg-sidebar-row-active")}
      data-current={at === null ? undefined : ""}
      data-zerops-surface="sidebar-overview"
    >
      <span className={at === null ? "text-sidebar-muted-foreground" : "text-sidebar-foreground"}>
        <RowIcon>
          <ProjectsIcon aria-hidden="true" />
        </RowIcon>
      </span>
      <Button
        aria-current={at === "all" ? "page" : undefined}
        className="grid min-w-0 flex-1 text-start after:absolute after:inset-0"
        onClick={onGo}
        render={<Link activeOptions={{ exact: true }} search={overviewDoor(0)} to="/zerops" />}
        variant="bare"
      >
        <span className="truncate text-emphasis leading-5.5 font-medium text-sidebar-foreground">
          {PROJECTS_PAGE_NAME}
        </span>
      </Button>
      {waiting === 0 ? null : (
        <Button
          aria-current={at === "waiting" ? "page" : undefined}
          className="group/waits relative z-1 flex-none motion-safe:transition-opacity motion-safe:duration-200 motion-safe:starting:opacity-0"
          data-zerops-surface="sidebar-overview-waiting"
          onClick={onGo}
          render={<Link search={overviewDoor(waiting)} to="/zerops" />}
          variant="bare"
        >
          <span className="grid h-8 place-items-center rounded-control px-1.5 text-body font-medium text-status-attention-text tabular-nums transition-colors duration-150 ease-out-strong group-hover/waits:bg-status-attention-surface motion-reduce:transition-none">
            {needYouWords(waiting)}
          </span>
        </Button>
      )}
    </div>
  );
}

/** New project, at the menu's very end whatever the list holds; off, it says why. */
export function SidebarNewProjectRow({
  onNewProject,
  why,
  end,
}: {
  readonly onNewProject?: (() => void) | undefined;
  /** Why the person starts none; the row is not there where neither is known. */
  readonly why?: string | undefined;
  /** At the row's end: a phone's way to close the menu. */
  readonly end?: ReactNode;
}) {
  const disabled = onNewProject === undefined;
  if (disabled && why === undefined)
    return end === undefined ? null : <div className={LOOK}>{end}</div>;
  const press = (
    <Button
      aria-disabled={disabled || undefined}
      aria-label={disabled ? `New project: ${why ?? ""}` : undefined}
      className="group/new min-w-0 flex-1"
      data-zerops-create={disabled ? undefined : "project"}
      data-zerops-surface="sidebar-create"
      onClick={onNewProject}
      variant="bare"
    >
      <span
        className={cn(
          LOOK,
          "text-sidebar-muted-foreground",
          disabled
            ? "opacity-64"
            : "transition-colors duration-150 ease-out-strong group-hover/new:bg-sidebar-row-hover group-hover/new:text-sidebar-foreground motion-reduce:transition-none",
        )}
      >
        <RowIcon>
          <CirclePlusIcon aria-hidden="true" />
        </RowIcon>
        <span className="truncate text-emphasis leading-5.5 font-medium">New project</span>
      </span>
    </Button>
  );
  return (
    <div className="flex items-center gap-1">
      {disabled ? (
        <Tooltip>
          <TooltipTrigger closeOnClick={false} render={press} />
          <TooltipPopup side="top">{why}</TooltipPopup>
        </Tooltip>
      ) : (
        press
      )}
      {end}
    </div>
  );
}
