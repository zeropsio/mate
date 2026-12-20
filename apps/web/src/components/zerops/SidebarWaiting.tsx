/**
 * Needs you: the list the menu's red count opens while anything needs the person, across their
 * Mates, as one decision lists them (`needsYou`). Each thing is one row of four: who asks (the
 * Mate's or crewmate's face with the amber dot, the change's number, or the project where neither
 * asks), the ask in its own words, where it is under it, and a press named for the one act it
 * needs. A row goes where the thing is answered: its Mate's conversation, the Board, the crew, its
 * sheet. ⌥↓ steps through the Mates that wait, in the menu.
 *
 * The rail's count opens the same list, beside the rail.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { CREW_ROW_VERBS } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { useNavigate } from "@tanstack/react-router";
import { ChevronRightIcon } from "lucide-react";
import { useMemo, useState, type ReactElement, type ReactNode } from "react";

import { cn } from "~/lib/utils";
import { fadeFillIn } from "~/lib/loadFills";
import { useOpenReview } from "~/zerops/review";
import { useCrewDevAsk } from "~/zerops/crew/useCrewDevAsk";
import { useChangeAskPress } from "~/zerops/useChangeSheet";
import { NEEDS_YOU_WORD, WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import {
  heldOpenList,
  NEEDS_YOU_OPENS_WORDS,
  needsYouList,
  needsYouOpensWord,
  needsYouPress,
  SIGN_IN_AGAIN_LINE,
  waitingCountWords,
  type NeedsYouEntry,
  type NeedsYouList,
  type NeedsYouListRow,
  type WaitingItem,
} from "~/zerops/waiting.logic";

import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import { Kbd } from "../ui/kbd";
import { LogoTile } from "../ui/logo-tile";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Row } from "../ui/row";
import { SectionHeader } from "../ui/section";
import { FAILED_WORD } from "@t3tools/client-runtime/zerops/phaseWords";
import { FailedOnIt } from "../ui/stops";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { pressDraft } from "../chat/pressDraft";
import { githubHoldLocation } from "./gitMirror.logic";
import { BOARD_ROW } from "./projectAutomation/BoardList";
import { RailTip } from "./SidebarRailTip";
import { useNeedsYouRowSaid } from "./useNeedsYouRowSaid";
import { MateFace, PersonAvatar } from "./primitives";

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
  /** A crew's row: its task's card where its run reports (the crew named, else the one at work). */
  readonly onOpenCrew: (projectId: string, crewId: string | null) => void;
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
  defaultFoldsOpen = false,
}: {
  readonly items: ReadonlyArray<WaitingItem>;
  readonly count: number;
  readonly verbs: WaitLabels;
  /** Where it stands: beside the headline's Overview, or on the rail's Overview's corner. */
  readonly seat: "head" | "rail";
  /** The list stands open from the first draw: a design state shows it open. */
  readonly defaultOpen?: boolean;
  /** Its folds stand open from the first draw: a design state shows them open. */
  readonly defaultFoldsOpen?: boolean;
}) {
  const live = useMemo(() => needsYouList(items), [items]);
  const words = waitingCountWords(live, count);
  const [open, setOpen] = useState(defaultOpen);
  // While the list stands open its rows hold their places (`heldOpenList`): what it shows is
  // carried from the last draw, never redrawn from the live list alone.
  const [list, setList] = useState(live);
  const [read, setRead] = useState(live);
  if (read !== live) {
    setRead(live);
    setList(open ? heldOpenList(list, live) : live);
  }
  const [placement, setPlacement] = useState<Placement>(() =>
    seat === "rail"
      ? { side: "right", align: "start", sideOffset: 16, alignOffset: 0 }
      : { side: "bottom", align: "start", sideOffset: UNDER_HEAD_PX, alignOffset: UNDER_COUNT_PX },
  );
  // Nothing waits, and nothing stands in the open list: it has nothing to hold.
  const shown = open && (count > 0 || list.work.length > 0);
  const trigger: ReactElement<Record<string, unknown>> = (
    <Button
      aria-label={words.label}
      data-waiting-trigger=""
      data-zerops-surface="sidebar-waiting"
      // It stands with the menu's fill, or arrives later into its own seat: either way it fades in
      // where it stands (`fadeFillIn`).
      ref={fadeFillIn}
      shape="round"
      // Its seat draws its amber.
      variant="bare"
    />
  );
  return (
    // An 18 px circle in the amber that means "waits for you" everywhere (red is only for what
    // failed), so it reads from across the screen as the app's one count of what waits. Its seat: beside Overview in the open menu; on the rail's
    // Overview's corner, the menu's ground around it cutting it out of the square.
    <span
      className={cn(
        "grid flex-none *:grid *:h-4.5 *:min-w-4.5 *:place-items-center *:rounded-full *:bg-status-attention! *:px-1.25 *:text-2xs *:leading-3.5 *:font-bold *:text-fill-ink! *:tabular-nums *:transition-[background-color,scale] *:duration-150 *:ease-out-strong pointer-fine:*:hover:bg-status-attention/90! *:data-popup-open:bg-status-attention/90! motion-safe:*:active:scale-96",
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
          // It opens on what waits now, and drops what it held as it closes.
          setList(live);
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
          // Its start stands past the count's, which shifting to stay beside the count would undo;
          // and it keeps its side as a fold opens in it: it grows to the window's edge and scrolls
          // inside, never jumping to another side of the count.
          collisionAvoidance={{ side: "none", align: "none" }}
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
            defaultFoldsOpen={defaultFoldsOpen}
            list={list}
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

/**
 * The list itself: its title and count, ⌥↓, and each press it owes as one row (`needsYouList`):
 * the work, then the Mates to sign in again under their one line.
 */
function WaitingList({
  list,
  count,
  verbs,
  onClose,
  defaultFoldsOpen,
}: {
  readonly list: NeedsYouList;
  readonly defaultFoldsOpen: boolean;
  readonly count: number;
  readonly verbs: WaitLabels;
  readonly onClose: () => void;
}) {
  const openReview = useOpenReview();
  const navigate = useNavigate();
  const open = (item: WaitingItem) => {
    // The list closes first, and what it opens comes over the page.
    onClose();
    switch (item.kind) {
      case "release":
        // The release that failed, by its tag: its own sheet says why, and its press goes on.
        openReview({ kind: "release", groupId: item.release.groupId, tag: item.release.tag });
        return;
      case "rollback":
        openReview({ kind: "rollback", groupId: item.rollback.groupId, tag: item.rollback.tag });
        return;
      case "work":
        openReview({ kind: "change", ...item.change });
        return;
      case "crew":
        verbs.onOpenCrew(
          item.crew.projectId,
          item.crew.need.kind === "row" ? (item.crew.need.crewId ?? null) : null,
        );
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
        // The conversation that opens goes where every press on a Draft goes (`pressDraft`).
        const change = item.mate.change;
        if (change === undefined) return verbs.onOpenMate(item.mate.projectId);
        const { groupId, number } = change;
        verbs.onOpenMate(item.mate.projectId, (conversation) =>
          pressDraft({
            appId: groupId,
            number,
            openReview,
            conversation: scopedThreadKey(conversation),
          }),
        );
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
              <TooltipPopup side="top">Next need</TooltipPopup>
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
      {list.work.length === 0 ? null : (
        <ul className={cn(BOARD_ROW.rows, ROWS)}>
          {list.work.map((entry) =>
            entry.kind === "one" ? (
              <WaitingRow entry={entry} key={entry.key} onOpen={open} />
            ) : (
              <HoldRow
                defaultOpen={defaultFoldsOpen}
                entry={entry}
                key={entry.key}
                onFree={() => {
                  onClose();
                  void navigate(githubHoldLocation(entry.groupId, entry.hold));
                }}
                onOpen={open}
              />
            ),
          )}
        </ul>
      )}
      <SignInsAgain defaultOpen={defaultFoldsOpen} onOpen={open} signIns={list.signIns} />
    </div>
  );
}

/** A row whose thing no longer waits, held in its place while the list stands open: dimmed, inert. */
const RESOLVED = "transition-opacity duration-200 ease-out-strong data-resolved:opacity-40";

/** Its rows' grid: who asks, the ask over where it is, and its press at the end. */
const ROWS = "grid-cols-[auto_minmax(0,1fr)_auto] max-sm:grid-cols-[auto_minmax(0,1fr)_auto]";
/** Who asks: as wide as a change's number, every face centred in it, so every title starts on one edge. */
const LEAD = "col-start-1 row-start-1 me-3 grid h-6 min-w-6 place-items-center";

/** A project as a row's lead: its initial on its tile. */
function ProjectTile({ name }: { readonly name: string }) {
  return <LogoTile size="sm">{name.trim().charAt(0).toLocaleUpperCase()}</LogoTile>;
}

/**
 * Who asks where no change's number leads: the Mate or crewmate, its face with the amber dot;
 * else the project's tile.
 */
function leadOf(item: WaitingItem): ReactNode {
  // Every row here waits on the reader, so no row wears the waiting mark; only what failed is marked.
  const face = (tint: MateTintId, shape: MateShapeId) => (
    <MateFace shape={shape} size={20} state="needs" tint={tint} />
  );
  const tile = (name: string) => <ProjectTile name={name} />;
  switch (item.kind) {
    case "release":
      return tile(item.release.name);
    case "rollback":
      return <PersonAvatar name={item.rollback.by} size={20} />;
    case "work":
      return tile(item.change.title);
    case "asked":
    case "held":
      return tile(item.board.appName);
    case "crew":
      return face(item.crew.crewmate.tint, item.crew.crewmate.shape);
    case "task":
      return face(item.task.tint, item.task.shape);
    case "failed":
      return <FailedOnIt>{face(item.mate.tint, item.mate.shape)}</FailedOnIt>;
    default:
      return face(item.mate.tint, item.mate.shape);
  }
}

/**
 * The changes of a project one press frees together: what is held, counted, with that press's
 * word; pressed, it opens to the changes under it, each opening its own, none saying the word again.
 */
function HoldRow({
  entry,
  onOpen,
  onFree,
  defaultOpen,
}: {
  readonly entry: Extract<NeedsYouEntry, { readonly kind: "hold" }>;
  readonly onOpen: (item: WaitingItem) => void;
  /** The one press that frees every change it holds: where GitHub is connected again. */
  readonly onFree: () => void;
  readonly defaultOpen: boolean;
}) {
  return (
    <li
      className={cn(BOARD_ROW.row, RESOLVED)}
      data-resolved={entry.resolved === true ? "" : undefined}
      data-waiting-key={entry.key}
      data-waiting-kind="hold"
      inert={entry.resolved === true}
    >
      <Collapsible className="col-span-full grid grid-cols-subgrid" defaultOpen={defaultOpen}>
        <CollapsibleTrigger
          render={
            <Row
              className="row-start-1 items-center"
              columns
              pressable
              render={<button type="button" />}
            >
              <span aria-hidden="true" className={LEAD}>
                <ProjectTile name={entry.appName} />
              </span>
              <RowTitle title={entry.title}>
                <ChevronRightIcon
                  aria-hidden="true"
                  className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-out-strong group-aria-expanded/row:rotate-90 motion-reduce:transition-none"
                />
              </RowTitle>
            </Row>
          }
        />
        <span className={BOARD_ROW.seat}>
          <Button onClick={onFree} size="sm" variant="secondary">
            {needsYouOpensWord(entry.word)}
          </Button>
        </span>
        <CollapsiblePanel className="col-span-full">
          <ul className={cn(BOARD_ROW.rows, ROWS, "mx-0 ps-9")}>
            {entry.items.map((held) => (
              <WaitingRow entry={held} key={held.item.key} onOpen={onOpen} />
            ))}
          </ul>
        </CollapsiblePanel>
      </Collapsible>
    </li>
  );
}

/**
 * The Mates whose coding agent needs them to sign in again, after the work: one quiet line says
 * the need once and counts them. A few stand open under it; more all fold behind it, so a closed
 * line never shows a part of what it counts. Each row says only its Mate, and its own press.
 */
function SignInsAgain({
  signIns,
  onOpen,
  defaultOpen,
}: {
  readonly signIns: NeedsYouList["signIns"];
  readonly onOpen: (item: WaitingItem) => void;
  readonly defaultOpen: boolean;
}) {
  const { shown, folded } = signIns;
  if (shown.length + folded.length === 0) return null;
  const rows = (entries: ReadonlyArray<NeedsYouListRow>) =>
    entries.map((entry) => <WaitingRow entry={entry} key={entry.item.key} onOpen={onOpen} />);
  return (
    <Collapsible className="mt-4" defaultOpen={defaultOpen}>
      <div className="px-2 pb-1">
        <SectionHeader
          count={shown.length + folded.length}
          folds={folded.length > 0}
          level={3}
          size="panel"
          title={SIGN_IN_AGAIN_LINE}
        />
      </div>
      {shown.length === 0 ? null : <ul className={cn(BOARD_ROW.rows, ROWS)}>{rows(shown)}</ul>}
      {folded.length === 0 ? null : (
        <CollapsiblePanel>
          <ul className={cn(BOARD_ROW.rows, ROWS, "pt-0.5")}>{rows(folded)}</ul>
        </CollapsiblePanel>
      )}
    </Collapsible>
  );
}

/**
 * One thing that waits: a press across the row, its lead, title (and its place, quietly), line and
 * need word, as the list says it (`NeedsYouListRow`).
 */
function WaitingRow({
  entry: { item, row, resolved },
  onOpen,
}: {
  readonly entry: NeedsYouListRow;
  readonly onOpen: (item: WaitingItem) => void;
}) {
  // A builder's ask for the shared dev site is answered on its row: Let it, Not now.
  const presses = useCrewDevAsk(item);
  const said = useNeedsYouRowSaid(item, row);
  // A change's act its row names is made from the row, as from its card.
  const acts = needsYouPress(item);
  return (
    <li
      className={cn(BOARD_ROW.row, RESOLVED)}
      data-resolved={resolved === true ? "" : undefined}
      data-waiting-key={item.key}
      data-waiting-kind={item.kind}
      inert={resolved === true}
    >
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
              <span aria-hidden="true" className={LEAD}>
                {/* Who asks: a change, its number in its phase's ink. */}
                {row.mark?.number === undefined ? (
                  leadOf(item)
                ) : (
                  <Chip form="change" ink={row.mark.tone}>
                    {row.mark.tone === "failed"
                      ? `${WORK_CARD_WORDS.number(row.mark.number)} ${FAILED_WORD.toLowerCase()}`
                      : WORK_CARD_WORDS.number(row.mark.number)}
                  </Chip>
                )}
              </span>
              <RowTitle place={said.place} title={said.title} />
            </Row>
          }
        />
        <TooltipPopup side="top">{NEEDS_YOU_OPENS_WORDS[row.opens]}</TooltipPopup>
      </Tooltip>
      {/* A dark press acts at once; a bordered one opens where the ask is answered. */}
      <span className={cn(BOARD_ROW.seat, "flex items-center gap-1")}>
        {acts !== undefined && row.word !== null ? (
          <ChangeAskPress acts={acts} word={row.word} />
        ) : presses === null ? (
          row.word === null ? null : (
            <Button
              onClick={() => {
                onOpen(item);
              }}
              size="sm"
              variant="secondary"
            >
              {needsYouOpensWord(row.word)}
            </Button>
          )
        ) : (
          <>
            <Button onClick={presses.letIt} size="sm">
              {CREW_ROW_VERBS.letIt}
            </Button>
            <Button onClick={presses.notNow} size="sm" variant="ghost">
              {CREW_ROW_VERBS.notNow}
            </Button>
          </>
        )}
      </span>
    </li>
  );
}

/**
 * A change's act on its row: the press its card and its sheet make (`useChangeAskPress`), held
 * while any press of the change is on its way wherever it was pressed. The row leaves the list
 * once HQ says the change no longer waits for it.
 */
function ChangeAskPress({
  acts: { change, press },
  word,
}: {
  readonly acts: NonNullable<ReturnType<typeof needsYouPress>>;
  readonly word: string;
}) {
  const link = useMemo(
    () => ({ appId: change.groupId, number: change.number }),
    [change.groupId, change.number],
  );
  const act = useChangeAskPress(link, press);
  // Held, it still takes the press, which says why (`useChangeAskPress`): only one on its way waits.
  const why = act.held ?? act.said;
  const button = (
    <Button
      aria-disabled={act.held === undefined ? undefined : true}
      disabled={act.pending}
      onClick={act.press}
      size="sm"
    >
      {word}
    </Button>
  );
  if (why === undefined) return button;
  return (
    <Tooltip>
      <TooltipTrigger render={button} />
      <TooltipPopup>{why}</TooltipPopup>
    </Tooltip>
  );
}

/** A row's ask, and where it is on the line under it in the quiet ink, each cut at its end. */
function RowTitle({
  title,
  place,
  children,
}: {
  readonly title: string;
  readonly place?: string | undefined;
  readonly children?: ReactNode;
}) {
  return (
    <span className={BOARD_ROW.text}>
      <span className="flex min-w-0 items-center gap-2">
        <span className={cn(BOARD_ROW.title, "flex-initial")}>{title}</span>
        {children}
      </span>
      {place === undefined ? null : <span className={BOARD_ROW.meta}>{place}</span>}
    </span>
  );
}
