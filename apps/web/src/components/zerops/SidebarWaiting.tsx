import type { BoardAsk } from "@t3tools/client-runtime/data";
import { Link } from "@tanstack/react-router";
import { boardAskAnchor, projectBoardLocation } from "~/zerops/projectBoardLocation";
/**
 * The menu and rail's Needs you list. Each row says what waits and draws its one act.
 */
import { EnvironmentId } from "@t3tools/contracts";
import { useRef, useState, type ReactElement, type ReactNode } from "react";

import { cn } from "~/lib/utils";
import { fadeFillIn } from "~/lib/loadFills";
import { useOpenReview } from "~/zerops/review";
import { useBoardTaskWrites, useTaskRecord } from "~/zerops/useTaskSourceSettings";
import { Button } from "~/components/ui/button";
import { Text } from "~/components/ui/text";
import { Kbd } from "../ui/kbd";
import { List } from "../ui/list";
import { LogoTile } from "../ui/logo-tile";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Row } from "../ui/row";
import { SectionHeader } from "../ui/section";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { AskAct } from "./AskAct";
import { BoardTaskQuestion } from "./board/BoardTaskRow";
import { ANSWERED_WORDS } from "./board/taskLife.logic";
import { RailTip } from "./SidebarRailTip";
import { MateFace } from "./primitives";
import {
  askAct,
  NEEDS_YOU_LINE,
  NEEDS_YOU_TITLE,
  needsYouCountsLine,
  needsYouCrewLine,
  needsYouCrewOf,
  needsYouHeldLine,
  needsYouTaskLine,
  releaseWaitingLine,
  waitingTitle,
  type AskAction,
  type NeedsYouCounts,
  type WaitingItem,
} from "~/zerops/waiting.logic";

export interface WaitingVerbs {
  readonly onOpenMate: (projectId: string) => void;
  readonly onOpenCrew: (projectId: string) => void;
}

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
    search: ask.kind === "task" ? { task: ask.taskId } : {},
  };
}

function BoardWaitingList({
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
            <div data-waiting-kind={ask.kind} key={`${ask.appId}/${ask.key}`}>
              <EntryRow
                control={answer?.kind === "answer" ? undefined : control}
                lead={<LogoTile>{ask.appName.trim().charAt(0).toLocaleUpperCase()}</LogoTile>}
                line={ask.kind === "release-failed" ? ask.tag : undefined}
                meta={ask.appName}
                title={ask.title}
              >
                {answer?.kind === "answer" ? <WaitingTaskAnswer act={answer} /> : null}
              </EntryRow>
            </div>
          );
        })}
      </List>
    </>
  );
}

/**
 * The list itself: its title and what it holds, ⌥↓, each thing as a row with its one action, and
 * under them the quiet line of what runs for the person and what they got today.
 */
export function WaitingList({
  items,
  counts,
  verbs,
  onClose,
}: {
  readonly items: ReadonlyArray<WaitingItem>;
  readonly counts: NeedsYouCounts;
  readonly verbs: WaitingVerbs;
  readonly onClose: () => void;
}) {
  return (
    <>
      <div className="px-2 pt-1.5 pb-2">
        <SectionHeader
          action={
            // A key's hint means nothing under a finger.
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
          line={NEEDS_YOU_LINE}
          title={NEEDS_YOU_TITLE}
        />
      </div>
      <List>
        {items.map((item) => (
          <WaitingEntry item={item} key={item.key} onClose={onClose} verbs={verbs} />
        ))}
      </List>
      <Text className="block px-2 pt-2 pb-1" data-needs-you-counts="" variant="meta">
        {needsYouCountsLine(counts)}
      </Text>
    </>
  );
}

function EntryRow({
  lead,
  title,
  meta,
  line,
  control,
  children,
}: {
  readonly lead: ReactNode;
  readonly title: string;
  /** Whose it is, where the title alone does not say: a crewmate's Mate. */
  readonly meta?: string | undefined;
  readonly line: string | undefined;
  readonly control: ReactNode;
  readonly children?: ReactNode;
}) {
  return (
    <div className="py-1">
      <Row
        control={control}
        controlStays
        lead={<span aria-hidden="true">{lead}</span>}
        line={line === undefined || line.length === 0 ? undefined : line}
        meta={meta}
        title={title}
      />
      {children == null ? null : <div className="ps-13.5 pe-2.5 pb-2">{children}</div>}
    </div>
  );
}

function WaitingEntry({
  item,
  verbs,
  onClose,
}: {
  readonly item: WaitingItem;
  readonly verbs: WaitingVerbs;
  readonly onClose: () => void;
}) {
  const openReview = useOpenReview();
  let lead: ReactNode;
  let line: string | undefined;
  let meta: string | undefined;
  let control: ReactNode;
  let below: ReactNode;
  const opening = (open: () => void) => {
    onClose();
    open();
  };
  switch (item.kind) {
    case "release": {
      const { release } = item;
      lead = <LogoTile>{release.name.trim().charAt(0).toLocaleUpperCase()}</LogoTile>;
      line = releaseWaitingLine(release);
      control = (
        <AskAct
          act={item.act}
          onPress={() => opening(() => openReview({ kind: "release", groupId: release.groupId }))}
        />
      );
      break;
    }
    case "crew": {
      const { crew } = item;
      const { need, crewmate, environmentId } = crew;
      lead = <MateFace shape={crewmate.shape} size={32} state="needs" tint={crewmate.tint} />;
      line = needsYouCrewLine(need);
      meta = needsYouCrewOf(crew.mateName);
      control = (
        <AskAct
          act={item.act}
          onPress={() =>
            opening(() => {
              if (need.kind === "ready" && environmentId !== undefined)
                openReview({
                  kind: "crew-task",
                  environmentId: EnvironmentId.make(environmentId),
                  taskId: need.taskId,
                });
              else verbs.onOpenCrew(crew.projectId);
            })
          }
        />
      );
      break;
    }
    case "asked":
    case "held": {
      const { board, act } = item;
      lead = <LogoTile>{board.appName.trim().charAt(0).toLocaleUpperCase()}</LogoTile>;
      line = item.kind === "asked" ? needsYouTaskLine(board.title) : needsYouHeldLine(board.title);
      below = act.kind === "answer" ? <WaitingTaskAnswer act={act} /> : <AskAct act={act} />;
      break;
    }
    case "answered": {
      // Its Mate answered it and rests: the task by its title, whose it is beside, and Mark done.
      const { task, act } = item;
      lead = <MateFace shape={task.shape} size={32} state="idle" tint={task.tint} />;
      line = ANSWERED_WORDS;
      meta = task.name;
      control = <MarkDone act={act} appId={task.appId} taskId={task.taskId} />;
      break;
    }
    case "task": {
      const { task, act } = item;
      lead = <MateFace shape={task.shape} size={32} state="needs" tint={task.tint} />;
      line = needsYouTaskLine(task.title);
      if (act.kind === "answer") below = <WaitingTaskAnswer act={act} mateName={task.name} />;
      else control = <AskAct act={act} onOpen={onClose} />;
      break;
    }
    default: {
      const { mate, act } = item;
      lead = <MateFace shape={mate.shape} size={32} state={mate.face} tint={mate.tint} />;
      line = mate.text;
      const change = mate.change;
      control = (
        <AskAct
          act={act}
          onOpen={onClose}
          onPress={() =>
            opening(() => {
              if (item.kind !== "change" || change === undefined) {
                verbs.onOpenMate(mate.projectId);
                return;
              }
              const groupId = change.groupId;
              openReview(
                { kind: "change", groupId, repository: change.repository, number: change.number },
                { queue: change.queue?.map((row) => ({ kind: "change", groupId, ...row })) },
              );
            })
          }
        />
      );
    }
  }
  return (
    <div data-waiting-kind={item.kind} data-waiting-key={item.key}>
      <EntryRow control={control} lead={lead} line={line} meta={meta} title={waitingTitle(item)}>
        {below}
      </EntryRow>
    </div>
  );
}

/**
 * Mark done on a task its Mate answered, written to its application's Board. Pressed, it waits for
 * HQ's answer; once HQ ended the task, navigation drops it and the row goes with it.
 */
function MarkDone({
  act,
  appId,
  taskId,
}: {
  readonly act: AskAction;
  readonly appId: string;
  readonly taskId: string;
}) {
  const writes = useBoardTaskWrites(appId);
  const [pressed, setPressed] = useState(false);
  if (act.kind !== "press") return null;
  return (
    <Button
      disabled={writes === null || pressed}
      onClick={() => {
        if (writes === null) return;
        setPressed(true);
        // A refusal leaves the task as it was: the press is offered again.
        void writes.done(taskId).then((task) => {
          if (task === null) setPressed(false);
        });
      }}
      size="sm"
      variant="secondary"
    >
      {act.label}
    </Button>
  );
}

function WaitingTaskAnswer({
  act,
  mateName,
}: {
  readonly act: Extract<AskAction, { readonly kind: "answer" }>;
  readonly mateName?: string;
}) {
  const { appId, taskId } = act.wait;
  const { record } = useTaskRecord(appId, taskId);
  return (
    <BoardTaskQuestion
      act={act}
      asker={mateName ?? record?.mate?.name ?? "Its Mate"}
      asks="you"
      question={record?.detail ?? null}
    />
  );
}
