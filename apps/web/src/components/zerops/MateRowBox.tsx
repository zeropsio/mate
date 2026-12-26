import { LayoutDashboardIcon, SettingsIcon } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { cn } from "~/lib/utils";
import { mateSettingsLocation } from "../settingsNext/mates/mates.logic";
import { useOptionalSidebar } from "../ui/sidebar";
import { Link } from "@tanstack/react-router";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { MateOffMark } from "./MateOffMark";
import {
  rowPointer,
  rowTagsBefore,
  rowTitleEnd,
  type RowDevice,
  type RowGesture,
} from "./SidebarZeropsTree.logic";

/**
 * The row's title spans the controls' track. The controls sit beside the row button, which still
 * spans the whole row.
 *
 * The end of its title line is one room, sized from the row's controls (`rowBoxStyle`):
 * `--menu-verbs-room` is what they cover — 24 px each and the fade before them under a mouse, 36 px
 * each on touch, less the 11 px that the last one reaches past its glyph and the line's end — and
 * `--menu-end-w` what the time and they take together, as `rowTagsBefore` says per pointer
 * (`rowBoxStyle`). The places' tag stands before that room and the title's meta holds it, so neither
 * the time nor the tag lies under a control.
 *
 * The meta holds the whole tag (`--menu-tags-w`) where the title has room, and gives way before the
 * title does, down to the folded tag, its dot alone (`--menu-tags-fold-w`): the title keeps all but
 * that room and the line's 8 px gap. What the meta keeps for the tag is its `TagsRoom`, which
 * `useTagsRoom` reads to fold the tag.
 *
 * On touch the second line ends before the release mark's press (`ProjectReleasePress`); in a narrow
 * menu it ends before the controls too, so the first line is the name's.
 */
export const ROW_BOX =
  "group/sidebar-row relative grid grid-cols-[3.625rem_minmax(0,1fr)_auto] [&_[data-slot=row-meta]]:relative [--menu-verbs-room:calc((var(--menu-verbs-n,0)_+_var(--menu-off-n,0))*1.5rem_+_min(var(--menu-verbs-n,0),1)*1rem)] pointer-coarse:[--menu-verbs-room:max(var(--menu-verbs-n,0)*2.25rem_-_0.6875rem,0px)] [--menu-end-w:var(--menu-end-rest)] pointer-fine:hover:[--menu-end-w:var(--menu-end-hover)] pointer-fine:has-focus-visible:[--menu-end-w:var(--menu-end-focus)] pointer-fine:has-data-popup-open:[--menu-end-w:var(--menu-end-focus)] pointer-coarse:[--menu-end-w:var(--menu-end-touch)] data-tags:[&_[data-slot=row-meta]]:min-w-[calc(var(--menu-end-w)+var(--menu-tags-fold-w,0px))] data-tags:[&_[data-slot=row-meta]]:basis-[calc(var(--menu-end-w)+var(--menu-tags-w,0px))] data-tags:[&_[data-slot=row-meta]]:shrink data-tags:[&_[data-slot=row-meta]]:justify-end data-tags:[&_[data-slot=row-heading]]:shrink-0 data-tags:[&_[data-slot=row-heading]]:basis-auto data-tags:[&_[data-slot=row-heading]]:max-w-[calc(100%-var(--menu-end-w)-var(--menu-tags-fold-w,0px)-0.5rem)] pointer-coarse:has-data-[zerops-surface=sidebar-project-release-press]:[--menu-release-room:3.25rem] pointer-coarse:[&_[data-slot=row-line]]:pe-(--menu-release-room,0px) pointer-coarse:@max-[15rem]/menu:[--menu-verbs-room:0px] pointer-coarse:@max-[15rem]/menu:[&_[data-slot=row-line]]:pe-[calc(var(--menu-release-room,0px)+var(--menu-verbs-n,0)*2.25rem)]";

/**
 * Where a press at the second line's end stands. On touch it clears the release mark's press with its
 * hit area. A narrow menu on touch has no room for it beside the controls, so it takes a line of its
 * own under them.
 */
export const ROW_LINE_END =
  "end-[calc(0.5rem+var(--menu-release-room,0px)*1.1)] pointer-coarse:@max-[15rem]/menu:static pointer-coarse:@max-[15rem]/menu:col-span-full pointer-coarse:@max-[15rem]/menu:me-2.5 pointer-coarse:@max-[15rem]/menu:mb-2 pointer-coarse:@max-[15rem]/menu:justify-self-end";

/**
 * What a row's meta keeps for its places' tag: the meta's width before the time and the controls'
 * room (`--menu-end-w`), where the tag stands. Drawn nothing; `useTagsRoom` folds the tag to its dot
 * where this is narrower than the whole tag.
 */
export function TagsRoom() {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0 start-0 end-(--menu-end-w,0px)"
      data-menu-tags-room=""
    />
  );
}

/** The room the time and the controls take at the title line's end, by what the tag stands before. */
const END_ROOM: Record<ReturnType<typeof rowTagsBefore>, string> = {
  time: "var(--menu-time-w,0px)",
  "wider-of-time-and-controls": "max(var(--menu-time-w,0px),var(--menu-verbs-room))",
  "time-and-controls": "calc(var(--menu-time-w,0px) + var(--menu-verbs-room))",
};

/** `ROW_BOX` gives a hovering pointer's rest, hover and focus their rooms, and touch one room. */
const END_ROOMS = {
  "--menu-end-rest": END_ROOM[rowTagsBefore(rowPointer("mouse", "rest"))],
  "--menu-end-hover": END_ROOM[rowTagsBefore(rowPointer("mouse", "hover"))],
  "--menu-end-focus": END_ROOM[rowTagsBefore(rowPointer("mouse", "focus"))],
  "--menu-end-touch": END_ROOM[rowTagsBefore(rowPointer("touch", "rest"))],
};

/**
 * A row's box carries how many controls end its title line (Stop while it runs, and its marks) and
 * the room they and the time take under each pointer (`ROW_BOX`). `off`: under a mouse the off mark
 * stands after them (`OffMarkUnderControls`).
 */
export function rowBoxStyle(controls: 0 | 1 | 2 | 3, off = false): CSSProperties {
  return {
    "--menu-verbs-n": controls,
    "--menu-off-n": off && controls > 0 ? 1 : 0,
    ...END_ROOMS,
  } as CSSProperties;
}

/**
 * The mark of a Mate that is off, last among its row's controls and where it stood at rest, so the
 * pointer reaches the words it says. On touch the mark at rest stays beside the controls.
 */
export function OffMarkUnderControls(mark: Parameters<typeof MateOffMark>[0]) {
  return (
    <span
      aria-hidden="true"
      className="grid size-6 place-items-center text-muted-foreground pointer-coarse:hidden"
    >
      <MateOffMark {...mark} />
    </span>
  );
}

/**
 * A project's places' tag — there only while a place is not calm — at the end of the name's line,
 * just before the time, beside the row's own button and never in it (the owner, 2026-10-16: at
 * the start of the second line a busy stage's chip pushed the Mate's words aside, and back). Only
 * its doors take a press; the rest of it is its row's. It stands before the room its time and
 * controls take (`ROW_BOX`).
 */
export const ROW_TAGS =
  "pointer-events-none absolute top-2.75 end-[calc(10px+var(--menu-end-w,0px))] z-1 flex h-5.5 items-center gap-2 [&_:is(button,a,[role=button])]:pointer-events-auto";

/**
 * A row's controls at the end of its title line, standing in its time's place on the row's own
 * ground, a short fade before them over what the line holds there. On touch they stand after the
 * time with nothing under them, so they have no ground and no fade. Under both pointers their
 * glyphs, not their buttons, end where the row's words do. A finger gets 36 by 44 px of each: the
 * kit's 44 px width would reach over the control beside it.
 */
const ROW_VERBS =
  "absolute top-2 end-1 z-2 h-7 items-center bg-(--menu-ground,var(--color-sidebar)) before:pointer-events-none before:absolute before:inset-y-0 before:end-full before:w-4 before:bg-linear-to-l before:from-(--menu-ground,var(--color-sidebar)) before:to-transparent rtl:before:bg-linear-to-r pointer-coarse:-end-px pointer-coarse:bg-transparent pointer-coarse:[&>*]:min-w-9 pointer-coarse:[&>*]:after:min-w-0! pointer-coarse:before:hidden pointer-coarse:@max-[15rem]/menu:top-7.5";

/**
 * The end of a row's title line as `rowTitleEnd` says for each device and gesture (`rowPointer`),
 * for its time and its controls: on a hovering pointer the time steps aside for the controls under
 * it or the keyboard's focus; on touch it makes room for them after it, and a keyboard's focus there
 * swaps nothing.
 */
function titleEndClasses(controls: boolean): { readonly time: string; readonly verbs: string } {
  const at = (device: RowDevice, gesture: RowGesture) =>
    rowTitleEnd(controls, rowPointer(device, gesture));
  return {
    time: cn(
      "transition-opacity motion-reduce:transition-none",
      at("mouse", "hover") === "controls" && "group-hover/sidebar-row:opacity-0",
      at("mouse", "focus") === "controls" &&
        "pointer-fine:group-has-[:focus-visible]/sidebar-row:opacity-0 pointer-fine:group-has-[[data-popup-open]]/sidebar-row:opacity-0",
      at("touch", "focus") === "controls" &&
        "pointer-coarse:group-has-[:focus-visible]/sidebar-row:opacity-0 pointer-coarse:group-has-[[data-popup-open]]/sidebar-row:opacity-0",
      at("touch", "rest") === "time-then-controls" && "pointer-coarse:me-(--menu-verbs-room)",
    ),
    verbs: cn(
      ROW_VERBS,
      at("mouse", "rest") === "time" ? "hidden" : "flex",
      at("mouse", "hover") === "controls" && "group-hover/sidebar-row:flex",
      at("mouse", "focus") === "controls" &&
        "group-has-[:focus-visible]/sidebar-row:flex has-[[data-popup-open]]:flex",
      at("touch", "rest") !== "time" && "pointer-coarse:flex",
    ),
  };
}

export const TITLE_END = { controls: titleEndClasses(true), none: titleEndClasses(false) } as const;

/** How many controls end a row's title line: Stop while it runs, and its marks (`rowMarks`). */
export function controlsCount(
  stop: boolean,
  mateSettings: boolean,
  projectPage: boolean,
): 0 | 1 | 2 | 3 {
  return ((stop ? 1 : 0) + (mateSettings ? 1 : 0) + (projectPage ? 1 : 0)) as 0 | 1 | 2 | 3;
}

/** A row's project page mark: the project's Settings, its Overview with the places' addresses. */
export function ProjectPageMark({
  name,
  onOpen,
}: {
  readonly name: string;
  readonly onOpen: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={`${name}'s settings and addresses`}
            data-zerops-surface="sidebar-project-page"
            onClick={onOpen}
            size="icon-xs"
            variant="sidebar"
          />
        }
      >
        <LayoutDashboardIcon aria-hidden="true" className="size-3.5" />
      </TooltipTrigger>
      <TooltipPopup side="bottom">{`${name}'s settings and addresses`}</TooltipPopup>
    </Tooltip>
  );
}

/** A Mate row's settings mark: that Mate's settings, under its project's head. */
export function MateSettingsMark({
  groupId,
  mateKey,
  name,
}: {
  readonly groupId: string;
  readonly mateKey: string;
  readonly name: string;
}) {
  const sidebar = useOptionalSidebar();
  const label = `${name}'s settings`;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={label}
            data-zerops-surface="sidebar-mate-settings"
            onClick={() => {
              if (sidebar?.isMobile) sidebar.setOpenMobile(false);
            }}
            render={<Link {...mateSettingsLocation(groupId, mateKey)} />}
            size="icon-xs"
            variant="sidebar"
          />
        }
      >
        <SettingsIcon aria-hidden="true" className="size-3.5" />
      </TooltipTrigger>
      <TooltipPopup side="bottom">{label}</TooltipPopup>
    </Tooltip>
  );
}

/** "Project · Mate": the Mate's name after the project's, muted, gives way first. */
const MATE_NAME_AFTER =
  "min-w-0 max-w-max flex-[1_0_3rem] truncate font-normal text-sidebar-muted-foreground";

/**
 * What stands after a project's name: its marks, then its Mate's name, one line high. What does not
 * fit wraps out of sight whole, since the line shown is the last one (reversed, packed to its end):
 * first the marks, then a Mate's name with less than 3 rem, which leaves the last thing in it, a
 * strut. It shrinks so much sooner that the project's name loses not even a part of a pixel.
 */
const MARKS_THEN_MATE =
  "flex h-5.25 min-w-0 flex-[0_100000_auto] flex-wrap-reverse content-end items-center overflow-hidden";

/**
 * A project's name that gives way before its end: of two projects named alike, the end is what
 * tells them apart. One that fits reads as it is.
 */
function NameCutInside({ name }: { readonly name: string }) {
  const end = name.length > 14 ? name.slice(-6) : "";
  return (
    <span className="flex min-w-0">
      <span className="min-w-0 truncate whitespace-pre">
        {end === "" ? name : name.slice(0, -end.length)}
      </span>
      {end === "" ? null : <span className="shrink-0 whitespace-pre">{end}</span>}
    </span>
  );
}

/**
 * A project's only Mate, named with it: "Project · Mate". The project's name holds; the Mate's gives
 * way first. The space before the dot is a fixed one: a flex item drops a leading space.
 */
export function SoloMateName({
  project,
  name,
  marks,
}: {
  readonly project: string;
  readonly name: string;
  readonly marks: ReactNode;
}) {
  return (
    <>
      <NameCutInside name={project} />
      <span className={MARKS_THEN_MATE}>
        {marks}
        <span className={MATE_NAME_AFTER}>{`\u00a0· ${name}`}</span>
        <span aria-hidden="true" className="h-5.25 w-px" />
      </span>
    </>
  );
}

export const TIME_CLASS = "shrink-0 text-caption text-muted-foreground tabular-nums";
