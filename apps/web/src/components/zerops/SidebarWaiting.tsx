/**
 * Needs you: the list the menu's red count opens while anything needs the person, across their
 * Mates, as one decision lists them (`needsYou`). Each thing is one row: the Mate that asks (or
 * its project, where no Mate does), the work's title, where it stands on the five stops, and the
 * one act it needs. A row goes where the thing is answered: its Mate's conversation, the Board,
 * the crew, its sheet. ⌥↓ steps through the Mates that wait, in the menu.
 *
 * The rail's count opens the same list, beside the rail.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { useState, type ReactElement, type ReactNode } from "react";

import { cn } from "~/lib/utils";
import { fadeFillIn } from "~/lib/loadFills";
import { useOpenReview } from "~/zerops/review";
import { NEEDS_YOU_WORD } from "@t3tools/client-runtime/zerops/phaseWords";
import {
  NEEDS_YOU_OPENS_WORDS,
  needsYouRow,
  waitingCountWords,
  type NeedsYouLine,
  type WaitingItem,
} from "~/zerops/waiting.logic";

import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Kbd } from "../ui/kbd";
import { LogoTile } from "../ui/logo-tile";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Row } from "../ui/row";
import { SectionHeader } from "../ui/section";
import { Stops } from "../ui/stops";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { changeCardId, showAskInConversation } from "../ask/askReveal";
import { changeAnchor, rowCardAnchors } from "../chat/conversationCards.logic";
import { BOARD_ROW } from "./projectAutomation/BoardList";
import { RailTip } from "./SidebarRailTip";
import { MateFace } from "./primitives";

/** Where the list's rows go: a Mate's conversation, its crew, a task the viewer put, the Board. */
export interface WaitLabels {
  /** A Mate's conversation; `then` hears which one opened. */
  readonly onOpenMate: (projectId: string, then?: (conversation: ScopedThreadRef) => void) => void;
  /**
   * A task the viewer put on the Board asks them: where they answer it — their own card in the chat
   * they put it from, else the Board. Named by the Mate that holds it, or by its application.
   */
  readonly onOpenAskedTask: (
    task: { readonly taskId: string } & (
      | { readonly projectId: string }
      | { readonly appId: string }
    ),
  ) => void;
  /** An application's Board, the task of the viewer's that waits on them open in its panel. */
  readonly onOpenBoard: (appId: string, taskId: string) => void;
  readonly onOpenCrew: (projectId: string) => void;
}

/**
 * Where the list stands. Under the menu's count it hangs below the count, over the menu and the
 * page; beside the rail, at the rail's edge. In a phone's sheet it hangs under the menu's head,
 * across the screen.
 */
interface Placement {
  readonly side: "right" | "bottom";
  readonly align: "start" | "center";
  readonly sideOffset: number;
  readonly alignOffset: number;
}

/** The list's start past the count's: its title stands clear of the count, over the menu. */
const UNDER_COUNT_PX = 31;
/** The list's top under the menu's head row, clear of the count. */
const UNDER_HEAD_PX = 33;
/** The air between the rail's edge and the list. */
const BESIDE_PX = 8;

function placementOf(trigger: HTMLElement): Placement {
  const box = trigger.getBoundingClientRect();
  if (trigger.closest('[data-sidebar="sidebar"][data-mobile="true"]') !== null) {
    const head = trigger.closest('[data-slot="sidebar-header"]')?.getBoundingClientRect();
    return {
      side: "bottom",
      align: "center",
      sideOffset: Math.round((head?.bottom ?? box.bottom) - box.bottom + BESIDE_PX),
      alignOffset: 0,
    };
  }
  if (trigger.closest('[data-zerops-surface="sidebar-rail"]') !== null) {
    const rail = trigger.closest('[data-zerops-surface="sidebar-rail"]')?.getBoundingClientRect();
    return {
      side: "right",
      align: "start",
      sideOffset: Math.round((rail?.right ?? box.right) - box.right + BESIDE_PX),
      alignOffset: 0,
    };
  }
  return { side: "bottom", align: "start", sideOffset: UNDER_HEAD_PX, alignOffset: UNDER_COUNT_PX };
}

/**
 * A bare count of what waits on the person — the menu's headline, the rail — that opens the list;
 * hovered, it says what it counts (Needs you, the first things by name), so the number never
 * stands without its noun.
 */
export function SidebarWaitingCount({
  items,
  count,
  verbs,
  seat,
  defaultOpen = false,
}: {
  readonly items: ReadonlyArray<WaitingItem>;
  readonly count: number;
  readonly verbs: WaitLabels;
  /** Where it stands: beside the headline's Overview, or on the rail's Overview's corner. */
  readonly seat: "head" | "rail";
  /** The list stands open from the first draw: a design state shows it open. */
  readonly defaultOpen?: boolean;
}) {
  const words = waitingCountWords(items, count);
  const [open, setOpen] = useState(defaultOpen);
  const [placement, setPlacement] = useState<Placement>(() =>
    seat === "rail"
      ? { side: "right", align: "start", sideOffset: 16, alignOffset: 0 }
      : { side: "bottom", align: "start", sideOffset: UNDER_HEAD_PX, alignOffset: UNDER_COUNT_PX },
  );
  // Nothing waits any more: the list has nothing to hold.
  const shown = open && count > 0;
  const trigger: ReactElement<Record<string, unknown>> = (
    <Button
      aria-label={words.label}
      data-waiting-trigger=""
      data-zerops-surface="sidebar-waiting"
      // It stands with the menu's fill, or arrives later into its own seat: either way it fades in
      // where it stands (`fadeFillIn`).
      ref={fadeFillIn}
      shape="round"
      // Its seat draws its red.
      variant="bare"
    />
  );
  return (
    // An 18 px circle in the theme's own red, the one every other count in the app wears, so it
    // reads from across the screen. Its seat: beside Overview in the open menu; on the rail's
    // Overview's corner, the menu's ground around it cutting it out of the square.
    <span
      className={cn(
        "grid flex-none *:grid *:h-4.5 *:min-w-4.5 *:place-items-center *:rounded-full *:bg-destructive! *:px-1.25 *:text-2xs *:leading-3.5 *:font-bold *:text-fill-ink! *:tabular-nums *:transition-[background-color,scale] *:duration-150 *:ease-out-strong pointer-fine:*:hover:bg-destructive/90! *:data-popup-open:bg-destructive/90! motion-safe:*:active:scale-96",
        seat === "rail" ? "absolute -top-1.5 -right-1.5 rounded-full bg-sidebar p-0.5" : "ms-2",
      )}
    >
      <Popover
        onOpenChange={(next, details) => {
          // What was pressed: the count the list stands under.
          const pressed = details.event?.target;
          const from =
            pressed instanceof Element ? pressed.closest("[data-waiting-trigger]") : null;
          if (next && from instanceof HTMLElement) setPlacement(placementOf(from));
          setOpen(next);
        }}
        open={shown}
      >
        <Tooltip>
          <TooltipTrigger render={<PopoverTrigger render={trigger} />}>
            <span data-zerops-surface="sidebar-waiting-count">{count}</span>
          </TooltipTrigger>
          <TooltipPopup side="right">
            <RailTip line={words.line} name={NEEDS_YOU_WORD} shortcut="⌥↓" />
          </TooltipPopup>
        </Tooltip>
        <PopoverPopup
          align={placement.align}
          alignOffset={placement.alignOffset}
          aria-label={NEEDS_YOU_WORD}
          // Its start stands past the count's, which shifting to stay beside the count would undo.
          collisionAvoidance={{ align: "none" }}
          data-zerops-surface="sidebar-waiting-list"
          // Opened by the keyboard, the first row takes focus; by a pointer, focus stays put, so
          // no row stands lit with its tooltip before the pointer reaches it.
          initialFocus={(openType) => openType === "keyboard"}
          padding="compact"
          side={placement.side}
          sideOffset={placement.sideOffset}
          width="2xl"
        >
          <WaitingList
            count={count}
            items={items}
            onClose={() => {
              setOpen(false);
            }}
            verbs={verbs}
          />
        </PopoverPopup>
      </Popover>
    </span>
  );
}

/** The list itself: its title and count, ⌥↓, and each thing as one row. */
function WaitingList({
  items,
  count,
  verbs,
  onClose,
}: {
  readonly items: ReadonlyArray<WaitingItem>;
  readonly count: number;
  readonly verbs: WaitLabels;
  readonly onClose: () => void;
}) {
  const openReview = useOpenReview();
  const open = (item: WaitingItem) => {
    // The list closes first, and what it opens comes over the page.
    onClose();
    switch (item.kind) {
      case "release":
        openReview({ kind: "release", groupId: item.release.groupId });
        return;
      case "work":
        openReview({ kind: "change", ...item.change });
        return;
      case "crew":
        verbs.onOpenCrew(item.crew.projectId);
        return;
      case "task":
        if (item.task.put === true) verbs.onOpenAskedTask(item.task);
        else verbs.onOpenMate(item.task.projectId);
        return;
      case "asked":
        verbs.onOpenAskedTask({ appId: item.board.appId, taskId: item.board.taskId });
        return;
      case "held":
        verbs.onOpenBoard(item.board.appId, item.board.taskId);
        return;
      case "change": {
        // Its work card in the conversation that opens, rung; where no turn read holds it, its sheet.
        const change = item.mate.change;
        if (change === undefined) return verbs.onOpenMate(item.mate.projectId);
        const { groupId, repository, number } = change;
        verbs.onOpenMate(item.mate.projectId, (conversation) => {
          showAskInConversation({
            askId: changeCardId(change),
            holds: (row) => rowCardAnchors(row).includes(changeAnchor(repository, number)),
            conversation: scopedThreadKey(conversation),
            elsewhere: () => openReview({ kind: "change", groupId, repository, number }),
          });
        });
        return;
      }
      default:
        verbs.onOpenMate(item.mate.projectId);
    }
  };
  return (
    <div className="text-body">
      <div className="px-2 pt-1.5 pb-2">
        <SectionHeader
          action={
            // A key's hint means nothing under a finger.
            <Tooltip>
              <TooltipTrigger
                render={<Text className="flex pointer-coarse:hidden" variant="description" />}
              >
                <Kbd>⌥↓</Kbd>
              </TooltipTrigger>
              <TooltipPopup side="top">Next</TooltipPopup>
            </Tooltip>
          }
          count={
            <Badge count tone="warning">
              {count}
            </Badge>
          }
          level={3}
          title={NEEDS_YOU_WORD}
        />
      </div>
      <ul className={cn(BOARD_ROW.rows, ROWS)}>
        {items.map((item) => (
          <WaitingRow item={item} key={item.key} onOpen={open} />
        ))}
      </ul>
    </div>
  );
}

/** Its rows' grid: the lead, the title with its line, and no press column — the row is the press. */
const ROWS = "grid-cols-[auto_minmax(0,1fr)_0] max-sm:grid-cols-[auto_minmax(0,1fr)_0]";
/** The title and its line on one line, the line in a slot as wide on every row. */
const ONE_LINE = "col-start-2 row-start-1 flex min-w-0 items-center gap-4";
const LINE_SLOT = "flex h-5 w-60 min-w-0 shrink-0 items-center";

/** Who a row is about: the Mate or crewmate that asks, else its project's tile. */
function leadOf(item: WaitingItem): ReactNode {
  const face = (tint: MateTintId, shape: MateShapeId) => (
    <MateFace shape={shape} size={24} state="needs" tint={tint} />
  );
  const tile = (name: string) => (
    <LogoTile size="sm">{name.trim().charAt(0).toLocaleUpperCase()}</LogoTile>
  );
  switch (item.kind) {
    case "release":
      return tile(item.release.name);
    case "work":
      return tile(item.change.title);
    case "asked":
    case "held":
      return tile(item.board.appName);
    case "crew":
      return face(item.crew.crewmate.tint, item.crew.crewmate.shape);
    case "task":
      return face(item.task.tint, item.task.shape);
    default:
      return face(item.mate.tint, item.mate.shape);
  }
}

/** One thing that waits: a press across the row, its lead, title, line and need word. */
function WaitingRow({
  item,
  onOpen,
}: {
  readonly item: WaitingItem;
  readonly onOpen: (item: WaitingItem) => void;
}) {
  const row = needsYouRow(item);
  return (
    <li className={BOARD_ROW.row} data-waiting-key={item.key} data-waiting-kind={item.kind}>
      <Tooltip>
        <TooltipTrigger
          render={
            <Row
              className="row-start-1 items-center"
              columns
              onClick={() => {
                onOpen(item);
              }}
              pressable
              render={<button type="button" />}
            >
              <span aria-hidden="true" className={BOARD_ROW.lead}>
                {leadOf(item)}
              </span>
              <span className={ONE_LINE}>
                <span className={BOARD_ROW.title}>{row.title}</span>
                <span className={LINE_SLOT}>
                  <WaitLine line={row.line} word={row.word} />
                </span>
              </span>
            </Row>
          }
        />
        <TooltipPopup side="top">{NEEDS_YOU_OPENS_WORDS[row.opens]}</TooltipPopup>
      </Tooltip>
    </li>
  );
}

/** Where the work stands on its five stops, and the one act it needs, in the attention ink. */
function WaitLine({ line, word }: { readonly line: NeedsYouLine | null; readonly word: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      {/* Five stops' room whatever its length, so every word starts on one edge. */}
      <span className="flex w-27 shrink-0">
        {line === null ? null : (
          <Stops
            at={line.at}
            // Where it stands; the need word beside it says the act, once.
            said={line.stops[line.at]}
            stops={line.stops}
            tone={line.tone}
          />
        )}
      </span>
      <span className={cn(BOARD_ROW.meta, "font-medium text-status-attention-text")}>{word}</span>
    </span>
  );
}
