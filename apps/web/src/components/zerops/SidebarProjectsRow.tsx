/**
 * The menu's two rows that are no Mate, on the Mates' own columns: the page of every project and
 * Mate over the list, with what in it waits on the person, and New project under it.
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import { Link } from "@tanstack/react-router";
import { ChevronDownIcon, CirclePlusIcon } from "lucide-react";
import type { ReactNode } from "react";

import { needsYouFigure } from "~/zerops/waiting.logic";
import { cn } from "~/lib/utils";

import { ProjectsIcon } from "../Icons";
import { SidebarNewVersionPill } from "../sidebar/SidebarNewVersionPill";
import { Button } from "../ui/button";
import { overviewDoor, PROJECTS_PAGE_NAME } from "./projects/projectsView.logic";

/** What the page of all projects shows now, where it is the page open: all, or what waits. */
export type ProjectsPageAt = "all" | "waiting" | null;

/** "8 need you", "1 needs you", "99+ need you". */
export function needYouWords(waiting: number): string {
  return oneOrMany(waiting, "1 needs you", `${needsYouFigure(waiting)} need you`);
}

const LOOK = "flex h-11 w-full min-w-0 items-center gap-3 rounded-card ps-2.5 pe-2.5";
const LIGHTS =
  "transition-colors duration-150 ease-out-strong motion-reduce:transition-none hover:bg-sidebar-row-hover";

function RowIcon({ children }: { readonly children: ReactNode }) {
  return <span className="grid w-9 flex-none place-items-center *:size-5">{children}</span>;
}

/** The same words, their figure alone where the row has no room for them beside its whole name. */
function NeedYou({ waiting }: { readonly waiting: number }) {
  const [figure, ...words] = needYouWords(waiting).split(" ");
  return (
    <span className="whitespace-pre">
      {figure}
      <span className="@max-[18rem]/projects-row:hidden">{` ${words.join(" ")}`}</span>
    </span>
  );
}

/** Projects & Mates: its name opens all of it, its count what waits on the person. */
export function SidebarProjectsRow({
  at,
  waiting,
  onGo,
}: {
  readonly at: ProjectsPageAt;
  readonly waiting: number | null;
  /** A press: the phone's menu closes over the page it opens. */
  readonly onGo?: (() => void) | undefined;
}) {
  return (
    <div
      className={cn(
        LOOK,
        LIGHTS,
        "@container/projects-row relative data-current:bg-sidebar-row-active",
      )}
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
        <span className="truncate text-prose leading-5.5 font-medium text-sidebar-foreground">
          {PROJECTS_PAGE_NAME}
        </span>
      </Button>
      {waiting === null || waiting === 0 ? null : (
        <Button
          aria-current={at === "waiting" ? "page" : undefined}
          aria-label={needYouWords(waiting)}
          className="relative z-1 flex-none motion-safe:transition-opacity motion-safe:duration-200 motion-safe:starting:opacity-0"
          data-zerops-surface="sidebar-overview-waiting"
          onClick={onGo}
          render={<Link search={overviewDoor(waiting)} to="/zerops" />}
          shape="round"
          size="sm"
          variant="warning"
        >
          <NeedYou waiting={waiting} />
        </Button>
      )}
    </div>
  );
}

/**
 * New project, at the menu's very end whatever the list holds. Who may not start one reads who may
 * on its page.
 */
export function SidebarNewProjectRow({
  onNewProject,
  end,
}: {
  /** Opens New project; absent, there is no row. */
  readonly onNewProject?: (() => void) | undefined;
  /** At the row's end: a phone's way to close the menu. */
  readonly end?: ReactNode;
}) {
  const ends = (
    <>
      <SidebarNewVersionPill />
      {end}
    </>
  );
  if (onNewProject === undefined)
    return <div className="flex items-center justify-end gap-1 pe-2.5 empty:hidden">{ends}</div>;
  return (
    <div className="group/foot @container/foot flex items-center gap-1 pe-2.5">
      <Button
        className="group/new min-w-0 flex-1"
        data-zerops-create="project"
        data-zerops-surface="sidebar-create"
        onClick={onNewProject}
        variant="bare"
      >
        <span
          className={cn(
            LOOK,
            "text-sidebar-muted-foreground transition-colors duration-150 ease-out-strong group-hover/new:bg-sidebar-row-hover group-hover/new:text-sidebar-foreground motion-reduce:transition-none",
          )}
        >
          <RowIcon>
            <CirclePlusIcon aria-hidden="true" />
          </RowIcon>
          <span className="truncate text-prose leading-5.5 font-medium">New project</span>
        </span>
      </Button>
      {ends}
    </div>
  );
}

/**
 * What the list leaves out, under it, on the Mates' own columns: the whole row is the press. With
 * `open` it unfolds what it names under itself, and its chevron says so.
 */
export function SidebarLeftOutRow({
  icon,
  open,
  children,
  ...press
}: {
  readonly icon: ReactNode;
  readonly open?: boolean;
  readonly children: ReactNode;
  readonly onClick: () => void;
  readonly "data-zerops-surface": string;
}) {
  return (
    <Button
      aria-expanded={open}
      className="group/left-out w-full min-w-0 text-start"
      variant="bare"
      {...press}
    >
      <span
        className={cn(
          LOOK,
          "text-sidebar-muted-foreground transition-colors duration-150 ease-out-strong group-hover/left-out:bg-sidebar-row-hover group-hover/left-out:text-sidebar-foreground group-aria-expanded/left-out:text-sidebar-foreground motion-reduce:transition-none",
        )}
      >
        <RowIcon>{icon}</RowIcon>
        <span className="min-w-0 flex-1 truncate text-body leading-5.5">{children}</span>
        {open === undefined ? null : (
          <ChevronDownIcon
            aria-hidden="true"
            className="size-4 flex-none transition-[rotate] duration-200 ease-out-strong group-aria-expanded/left-out:rotate-180 motion-reduce:transition-none"
          />
        )}
      </span>
    </Button>
  );
}
