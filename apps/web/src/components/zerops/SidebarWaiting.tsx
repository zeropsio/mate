/**
 * The menu and rail's Needs you list. Each row says what waits and draws its one act.
 */
import type { BoardAsk } from "@t3tools/client-runtime/data";
import { Link } from "@tanstack/react-router";
import { useRef, useState, type ReactElement, type ReactNode } from "react";

import { cn } from "~/lib/utils";
import { fadeFillIn } from "~/lib/loadFills";
import { boardAskAnchor, projectBoardLocation } from "~/zerops/projectBoardLocation";
import { useOpenReview } from "~/zerops/review";
import { useTaskRecord } from "~/zerops/useTaskSourceSettings";
import { askAct, NEEDS_YOU_TITLE, type AskAction } from "~/zerops/waiting.logic";

import { Button } from "~/components/ui/button";
import { Text } from "~/components/ui/text";
import { Kbd } from "../ui/kbd";
import { List } from "../ui/list";
import { LogoTile } from "../ui/logo-tile";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Row } from "../ui/row";
import { SectionHeader } from "../ui/section";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { BoardTaskQuestion } from "./board/BoardTaskRow";
import { RailTip } from "./SidebarRailTip";

/**
 * Where the list stands: beside the menu, its title on the trigger's title line. In a phone's sheet
 * there is no beside: it hangs under the menu's head, across the screen.
 */
interface Placement {
  readonly side: "right" | "bottom";
  readonly sideOffset: number;
  readonly alignOffset: number;
}

/** The list's border, padding and half its title row: its title's centre below its top edge. */
const TITLE_CENTRE_PX = 29;
/** The air between the menu's edge and the list. */
const BESIDE_PX = 8;

function placementOf(trigger: HTMLElement): Placement {
  const box = trigger.getBoundingClientRect();
  const menu = trigger.closest('[data-sidebar="sidebar"]')?.getBoundingClientRect();
  const line = trigger.querySelector("[data-waiting-line]")?.getBoundingClientRect() ?? box;
  if (trigger.closest('[data-sidebar="sidebar"][data-mobile="true"]') !== null) {
    const head = trigger.closest('[data-slot="sidebar-header"]')?.getBoundingClientRect();
    return {
      side: "bottom",
      sideOffset: Math.round((head?.bottom ?? box.bottom) - box.bottom + BESIDE_PX),
      alignOffset: 0,
    };
  }
  return {
    side: "right",
    sideOffset: Math.round((menu?.right ?? box.right) - box.right + BESIDE_PX),
    alignOffset: Math.round(line.top + line.height / 2 - box.top - TITLE_CENTRE_PX),
  };
}

/** The list, opened from `trigger` — the menu's row, or the rail's count. */
function SidebarWaitingPopover({
  items,
  trigger,
  children,
  tooltip,
}: {
  readonly items: ReadonlyArray<BoardAsk>;
  /**
   * The element that opens it, marked `[data-waiting-trigger]`; its `[data-waiting-line]` names
   * the line the list's title stands on.
   */
  readonly trigger: ReactElement<Record<string, unknown>>;
  readonly children?: ReactNode;
  /** What the trigger says on hover, beside it (the rail's count). */
  readonly tooltip?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<Placement>({
    side: "right",
    sideOffset: 16,
    alignOffset: -5,
  });
  const anchor = useRef<HTMLElement | null>(null);
  // Nothing waits any more: the list has nothing to hold.
  const shown = open && items.length > 0;
  return (
    <Popover
      onOpenChange={(next, details) => {
        // What was pressed: the trigger the list stands beside.
        const pressed = details.event?.target;
        const from = pressed instanceof Element ? pressed.closest("[data-waiting-trigger]") : null;
        if (next && from instanceof HTMLElement) anchor.current = from;
        if (next && anchor.current !== null) setPlacement(placementOf(anchor.current));
        setOpen(next);
      }}
      open={shown}
    >
      {tooltip === undefined ? (
        <PopoverTrigger render={trigger}>{children}</PopoverTrigger>
      ) : (
        <Tooltip>
          <TooltipTrigger render={<PopoverTrigger render={trigger} />}>{children}</TooltipTrigger>
          <TooltipPopup side="right">{tooltip}</TooltipPopup>
        </Tooltip>
      )}
      <PopoverPopup
        align={placement.side === "bottom" ? "center" : "start"}
        alignOffset={placement.alignOffset}
        aria-label={NEEDS_YOU_TITLE}
        data-zerops-surface="sidebar-waiting-list"
        padding="compact"
        side={placement.side}
        sideOffset={placement.sideOffset}
        width="xl"
      >
        <div className="text-body">
          <BoardWaitingList items={items} onClose={() => setOpen(false)} />
        </div>
      </PopoverPopup>
    </Popover>
  );
}

/**
 * A bare count of what waits on the person — the menu's headline, the rail — that opens
 * the list; hovered, it says what it counts (Needs you, the first things by name), so the
 * number never stands without its noun.
 */
export function SidebarWaitingCount({
  items,
  seat,
}: {
  readonly items: ReadonlyArray<BoardAsk>;
  /** Where it stands: beside the headline's Overview, or on the rail's Overview's corner. */
  readonly seat: "head" | "rail";
}) {
  const line = items
    .slice(0, 2)
    .map((item) => item.title)
    .join(" · ");
  return (
    // An 18 px circle in the theme's own red, the one every other count in the app wears, so it
    // reads from across the screen. Its seat: beside Overview in the open menu; on the rail's
    // Overview's corner, the menu's ground around it cutting it out of the square.
    <span
      className={cn(
        "grid flex-none *:grid *:h-4.5 *:min-w-4.5 *:place-items-center *:rounded-full *:bg-destructive! *:px-1.25 *:text-2xs *:leading-3.5 *:font-bold *:text-fill-ink! *:tabular-nums *:transition-[background-color,scale] *:duration-150 *:ease-out-strong pointer-fine:*:hover:bg-destructive/90! *:data-popup-open:bg-destructive/90! motion-safe:*:active:scale-96",
        seat === "rail"
          ? "absolute -top-1.5 -right-1.5 rounded-full bg-sidebar p-0.5"
          : "min-w-5 place-items-center",
      )}
    >
      <SidebarWaitingPopover
        items={items}
        tooltip={<RailTip line={line} name={NEEDS_YOU_TITLE} shortcut="⌥↓" />}
        trigger={
          <Button
            aria-label={`Needs you, ${items.length}`}
            data-waiting-trigger=""
            data-zerops-surface="sidebar-waiting"
            // It stands with the menu's fill, or arrives later into its own seat: either way it
            // fades in where it stands (`fadeFillIn`).
            ref={fadeFillIn}
            shape="round"
            // Its seat draws its red.
            variant="bare"
          />
        }
      >
        <span data-zerops-surface="sidebar-waiting-count">{items.length}</span>
      </SidebarWaitingPopover>
    </span>
  );
}

export function boardAskLocation(ask: BoardAsk) {
  return {
    ...projectBoardLocation(ask.appId),
    hash: boardAskAnchor(ask.key),
    search: ask.kind === "task" ? { work: `t:${ask.taskId}` } : {},
  };
}

export function BoardWaitingList({
  items,
  onClose,
}: {
  readonly items: ReadonlyArray<BoardAsk>;
  readonly onClose: () => void;
}) {
  const openReview = useOpenReview();
  return (
    <>
      <div className="px-2 pt-1.5 pb-2">
        <SectionHeader
          action={
            <Text
              className="inline-flex items-center gap-1.5 pointer-coarse:hidden"
              variant="description"
            >
              <Kbd>⌥↓</Kbd>
              next
            </Text>
          }
          count={items.length}
          level={3}
          title={NEEDS_YOU_TITLE}
        />
      </div>
      <List>
        {items.map((ask) => {
          const control =
            ask.kind === "task" ? (
              <Button
                onClick={onClose}
                render={<Link {...boardAskLocation(ask)} />}
                size="sm"
                variant="secondary"
              >
                Open Board
              </Button>
            ) : (
              <Button
                onClick={(event) => {
                  onClose();
                  openReview(
                    ask.kind === "change"
                      ? {
                          kind: "change",
                          groupId: ask.appId,
                          repository: ask.change.repo,
                          number: ask.change.number,
                        }
                      : { kind: "release", groupId: ask.appId },
                    { from: event.currentTarget },
                  );
                }}
                size="sm"
                variant="secondary"
              >
                {ask.kind === "change" ? "Review" : "See why"}
              </Button>
            );
          const answer =
            ask.kind === "task" && ask.answer !== undefined
              ? askAct({ kind: "asked", board: ask.answer })
              : undefined;
          return (
            <div className="py-1" data-waiting-kind={ask.kind} key={`${ask.appId}/${ask.key}`}>
              <Row
                control={answer?.kind === "answer" ? undefined : control}
                controlStays
                lead={
                  <span aria-hidden="true">
                    <LogoTile>{ask.appName.trim().charAt(0).toLocaleUpperCase()}</LogoTile>
                  </span>
                }
                line={ask.kind === "release-failed" ? ask.tag : undefined}
                meta={ask.appName}
                title={ask.title}
              />
              {answer?.kind === "answer" ? (
                <div className="ps-13.5 pe-2.5 pb-2">
                  <WaitingTaskAnswer act={answer} />
                </div>
              ) : null}
            </div>
          );
        })}
      </List>
    </>
  );
}

function WaitingTaskAnswer({
  act,
}: {
  readonly act: Extract<AskAction, { readonly kind: "answer" }>;
}) {
  const { appId, taskId } = act.wait;
  const { record } = useTaskRecord(appId, taskId);
  return (
    <BoardTaskQuestion
      act={act}
      asker={record?.mate?.name ?? "Its Mate"}
      asks="you"
      question={record?.detail ?? null}
    />
  );
}
