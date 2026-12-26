import { CheckIcon } from "lucide-react";
import { use, useEffect, useLayoutEffect, useRef, useState, type Ref } from "react";
import { afterLayout } from "~/lib/afterLayout";
import { formatDayAwareTimestamp } from "~/timestampFormat";
import { Mark, HelperFace } from "./RunMarks";
import { TypingDots } from "./RunTypingDots";
import { NOW_DOTS, RUN_NOW_WORDS } from "./runTray";
import { CallGroup } from "./RunCallRow";
import { THOUGHT_MARK, itemLine, ChatRow } from "./RunItemLine";
import { placeSlot, slotPasses } from "./runSlotGeometry";
import { MateFace } from "../zerops/primitives";
import { Spinner } from "../ui/spinner";
import { useCalmLine } from "./useCalmLine";
import {
  SLOT_MAX_ROWS,
  slotRows,
  slotRunningPast,
  type LiveSlot as LiveSlotState,
} from "./liveSlot.logic";
import { ChecksBubble } from "./RunOperationBubbles";
import { warmCommandGrammar } from "./CommandScript";
import { easeRooms, type Rooms } from "./runRoom";
import { slotOpenDeployLine } from "./operationBar.logic";
import type { RecordItem, RunStatus } from "./timelineRows/row";
import type { TurnHeaderActivity } from "./liveCalls.logic";
import { nowLineOf, nowLineWords, slotWords, type SlotFiller } from "./runCard.logic";
import { useEngineLiveNow } from "./useEngineLiveMessage";
import { TimelineRowActivityCtx, TimelineRowCtx } from "./timelineContext";
import { stepOf } from "~/zerops/runSteps/steps";
import {
  ChatLineContext,
  ChatShownContext,
  InSlotContext,
  SlotStandsOpenContext,
} from "./runCardContext";
import {
  type ChatEntry,
  type ChatLine,
  EASED_BOXES,
  gatherCalls,
  type RunMotion,
} from "./runChatLine";
import { Text } from "~/components/ui/text";

/**
 * The slot's rows, a card of calls keyed by the first call it ever held: one
 * whose first call leaves first stays the same card, its rows never mounted
 * again (B4), and a new batch's card is a new card, and rises in (E5).
 * `cards` says which card each call last stood in; the next one comes back.
 */
function slotEntries(
  lines: ReadonlyArray<ChatLine>,
  cards: ReadonlyMap<string, string>,
): { readonly entries: ReadonlyArray<ChatEntry>; readonly cards: ReadonlyMap<string, string> } {
  const next = new Map<string, string>();
  const taken = new Set<string>();
  const entries = gatherCalls(lines).map((entry) => {
    if (!("calls" in entry)) return entry;
    const kept = entry.calls
      .map((line) => cards.get(line.key))
      .find((key) => key !== undefined && !taken.has(key));
    const key = kept ?? `calls#${entry.calls[0]?.key ?? entry.key}`;
    taken.add(key);
    for (const line of entry.calls) next.set(line.key, key);
    return { ...entry, key };
  });
  return { entries, cards: next };
}

/** What the slot says between things, muted: "Thinking", "Writing", a wait. */
const SLOT_WORD = "font-medium text-muted-foreground";

/** Whether two cards-by-call maps say the same. */
function sameCards(left: ReadonlyMap<string, string>, right: ReadonlyMap<string, string>) {
  return left.size === right.size && [...left].every(([call, card]) => right.get(call) === card);
}

const NO_CARDS: ReadonlyMap<string, string> = new Map();

/** The slot's row of checks in the browser: its key, the entries over it, what it holds. */
interface ChecksRow {
  readonly key: string;
  readonly over: ReadonlySet<string>;
  readonly holds: ReadonlySet<string>;
}

/** Whether two sets hold the same. */
function sameKeys(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  return left.size === right.size && [...left].every((key) => right.has(key));
}

/** Whether two rows of checks say the same. */
function sameChecksRow(left: ChecksRow | null, right: ChecksRow | null): boolean {
  if (left === null || right === null) return left === right;
  return (
    left.key === right.key && sameKeys(left.over, right.over) && sameKeys(left.holds, right.holds)
  );
}

/**
 * A line the slot drew live that ended with no line of its own in the record:
 * said over, never still running — a step in its settled words.
 */
function endedLine(item: RecordItem): RecordItem {
  if (item.kind !== "step" || item.step.state !== "running") return item;
  const last = item.step.entries.at(-1);
  if (last === undefined) return item;
  const over = stepOf({ ...last, toolLifecycleStatus: "completed" }, undefined, false);
  return { ...item, step: { ...over, key: item.step.key } };
}

/** How many of its rows the slot draws, as read with the rows drawn then (`fewerRows`). */
interface SlotFit {
  readonly rows: string;
  readonly drawn: number;
}

/**
 * One row fewer where the drawn rows pass the slot's room, the row past it read as gone: what
 * fits holds while the rows drawn stay, and whether it did anything.
 */
function fewerRows(
  list: HTMLOListElement | null,
  drawn: ReadonlyArray<string>,
  /** How many of them stay whatever their room. */
  least: number,
  setFit: (fit: SlotFit) => void,
): boolean {
  if (drawn.length <= least || !slotPasses(list)) return false;
  setFit({ rows: drawn.slice(0, -1).join(","), drawn: drawn.length - 1 });
  return true;
}

/** Fewer rows where they pass the slot's room, else the room the card holds for them. */
function placeRows(
  list: HTMLOListElement | null,
  drawn: ReadonlyArray<string>,
  least: number,
  setFit: (fit: SlotFit) => void,
): void {
  if (!fewerRows(list, drawn, least, setFit)) placeSlot(list);
}

/**
 * What the slot says when no item stands in it: "Thinking", muted, from its
 * first frame — a word fading in late left the Mate's face alone on the line
 * for half a second (run 5, E +0:23.6); a quick gap between two steps is
 * bridged by the step standing its minimum — its words on their way, a wait
 * on the person, the context condensing. It stands as the row that takes its
 * place does: its mark in the Mate's column, its words on the items' text
 * edge, so what comes next replaces it where it stands (2026-11-10: a bare
 * word 12 px left of every item, no mark beside it).
 */
function SlotFillerWords({
  filler,
  whose,
}: {
  readonly filler: SlotFiller;
  readonly whose: string | undefined;
}) {
  switch (filler.kind) {
    case "thinking":
      return <span className={SLOT_WORD}>Thinking</span>;
    case "writing":
      return (
        <>
          <span className={SLOT_WORD}>Writing</span>
          <TypingDots className={NOW_DOTS} />
        </>
      );
    case "condensing":
      return (
        <>
          <span className={SLOT_WORD}>Summarising the earlier conversation</span>
          <TypingDots className={NOW_DOTS} />
        </>
      );
    case "waiting":
      return (
        <span className={SLOT_WORD}>{nowLineWords({ kind: "waiting", on: filler.on, whose })}</span>
      );
    case "away":
      return <span className={SLOT_WORD}>{filler.words}</span>;
    case "paused":
      return <span className={SLOT_WORD}>{slotWords(null, filler)}</span>;
    case "after":
    case "starting":
      return (
        <>
          <span className={SLOT_WORD}>{nowLineWords(filler)}</span>
          <TypingDots className={NOW_DOTS} />
        </>
      );
  }
}

/**
 * The working row, the card's foot while the run goes on (pass 35; the board,
 * 2026-11-10): the one panel inside the card, holding what the Mate is doing
 * this moment with its body — its face at work, its words in ink, a
 * command's code, a spinner while a call runs — and nothing to open: it
 * shows the thing up to its cap, and lands in the log as its row. Several at
 * once are a row each — checks in the browser one row of their takes side by
 * side — three rows at most, as many as fit its room (`--run-slot-cap`), then
 * "+N more running". In a burst it is one compact line of one height. Nothing standing in it, it says what
 * the Mate does between things: "Thinking", "Writing", a wait.
 */
const NO_ITEMS: ReadonlyMap<string, RecordItem> = new Map();

/**
 * A wait the card's head says, never the slot. A start is not one: the head says Working from the
 * send (`cardHeadLine`) and the slot says how the start goes, so the card stands at its working
 * height from its first frame rather than growing a row when the first thought comes.
 */
function headSays(filler: SlotFiller): boolean {
  return filler.kind === "waiting" || filler.kind === "after" || filler.kind === "paused";
}

/** What the slot says while its question stands in the composer: nothing, the head says the wait. */
const ASKED_BELOW = { kind: "waiting", on: "answer" } as const;

/** What the empty slot says, as a key: the same words are no change. */
function fillerKey(filler: SlotFiller): string {
  return filler.kind === "waiting" ? `${filler.kind}:${filler.on}` : filler.kind;
}

export function LiveSlot({
  ref,
  folded,
  burst,
  slot,
  live,
  items,
  filler,
  now: recordedNow,
  answering,
  status,
  undone,
  motionRef,
}: {
  readonly ref: Ref<HTMLDivElement>;
  readonly folded: boolean;
  /** The burst it is in (`slotBurst`): which of how many passes through it. */
  readonly burst: { readonly at: number; readonly of: number } | null;
  readonly slot: LiveSlotState;
  /** What is live now, as the items they become. */
  readonly live: ReadonlyArray<RecordItem>;
  /** The record: what an item that ended and stands its minimum is drawn from. */
  readonly items: ReadonlyArray<RecordItem>;
  readonly filler: SlotFiller;
  readonly now: TurnHeaderActivity | null;
  readonly answering: boolean;
  readonly status: RunStatus;
  readonly undone: ReadonlySet<string>;
  /** Its card's motion: the history reads the slot's ease from it. */
  readonly motionRef: { readonly current: RunMotion };
}) {
  const now = useEngineLiveNow(recordedNow);
  const ctx = use(TimelineRowCtx);
  const { isCompacting, isStopping } = use(TimelineRowActivityCtx);
  // What the face and a screen reader say stands its dwell, as the slot's
  // items do: a call of 180 ms between two thoughts never flips them.
  const doing = nowLineOf({
    status,
    now,
    answering,
    compacting: isCompacting,
    speaker: ctx.speaker.name,
    effort: null,
    stopping: isStopping === true,
    asker: ctx.asker,
    at: (iso) => formatDayAwareTimestamp(iso, ctx.timestampFormat, Date.now(), "within"),
  });
  const latest = useCalmLine(doing, nowLineWords(doing), !status.live);
  // "Thinking", "Writing": what the empty slot says stands its dwell too. A wait is the head's to
  // say, at once: the slot leaves with the turn's last words, never saying "Writing" a second more.
  // A question the person answers in the composer's ask box is such a wait too.
  const waitsForAnswer = (item: (typeof live)[number]) =>
    item.kind === "question" && item.standing.kind === "waiting";
  const askedBelow = ctx.questionAskedBelow === true && live.some(waitsForAnswer);
  const between = askedBelow ? ASKED_BELOW : filler;
  const said = useCalmLine(between, fillerKey(between), !status.live || headSays(between));
  // What each entry last showed live: one that ended with no line of its own
  // in the record yet stands its minimum as it last showed, never a gap.
  const [lastLive, setLastLive] = useState<ReadonlyMap<string, RecordItem>>(NO_ITEMS);
  if (live.some((item) => lastLive.get(item.key) !== item)) {
    const standing = new Set(slot.entries.map((entry) => entry.key));
    setLastLive(
      new Map([
        ...[...lastLive].filter(([key]) => standing.has(key)),
        ...live.map((item) => [item.key, item] as const),
      ]),
    );
  }
  const byKey = new Map<string, RecordItem>();
  for (const [key, item] of lastLive) {
    // A check the record drew into the row of the one before it is drawn there.
    if (item.kind !== "strip") byKey.set(key, live.includes(item) ? item : endedLine(item));
  }
  for (const item of items) {
    // A call the record folded into the line before it is drawn as it ended
    // while it stands here (`parts`).
    if (item.kind === "step") {
      for (const part of item.parts ?? []) byKey.set(part.key, part);
    }
    byKey.set(item.key, item);
  }
  for (const item of live) byKey.set(item.key, item);
  const shown = slot.entries.flatMap((entry) => {
    // One the record drew into another line (a check joining the row of the
    // one before it) is drawn there already.
    const item = byKey.get(entry.key);
    if (item === undefined) return [];
    // A question still waiting stands in the composer's ask box when the person answers it there:
    // the head says the card waits on them, and the slot says nothing twice.
    if (ctx.questionAskedBelow && waitsForAnswer(item)) return [];
    // A question's answer rises in under it, and the pair plops as one.
    const said =
      item.kind === "question" && entry.answer !== undefined ? byKey.get(entry.answer) : undefined;
    const answer = said?.kind === "person" ? [{ entry, item: said }] : [];
    return [{ entry, item }, ...answer];
  });
  // Checks in the browser standing at once are one row of takes (`slotRows`); the slot draws its
  // first rows, as many as fit its room (`--run-slot-cap`), so the log above keeps its own.
  // The row of checks keeps one key, and its place, while any check it held stands in it: a check
  // joining or leaving it never draws the others again, nor moves the row.
  const [checksRow, setChecksRow] = useState<ChecksRow | null>(null);
  const checks = shown.filter(({ item }) => item.kind === "strip");
  const keptRow =
    checksRow !== null && checks.some(({ item }) => checksRow.holds.has(item.key))
      ? checksRow
      : null;
  const nextChecksRow: ChecksRow | null =
    checks[0] === undefined
      ? null
      : {
          key: keptRow?.key ?? `checks#${checks[0].item.key}`,
          // What stood over it as it formed stands over it while it stands.
          over:
            keptRow?.over ??
            new Set(
              shown
                .slice(0, shown.indexOf(checks[0]))
                .filter(({ item }) => item.kind !== "strip")
                .map(({ entry }) => entry.key),
            ),
          holds: new Set(checks.map(({ item }) => item.key)),
        };
  if (!sameChecksRow(checksRow, nextChecksRow)) setChecksRow(nextChecksRow);
  // The Mate's words to the person stand at the slot's foot, always drawn (`slotRows`).
  const words = ({ item }: (typeof shown)[number]) => item.kind === "note";
  const rows = slotRows(
    shown,
    ({ item }) => item.kind === "strip",
    nextChecksRow?.over ?? null,
    words,
  );
  const feet = rows.filter((row) => row[0] !== undefined && words(row[0]));
  const others = rows.filter((row) => row[0] !== undefined && !words(row[0]));
  // Each row over the words by one key: the row of checks by its own, whatever checks it holds.
  const rowKeys = others.map((row) =>
    row[0]?.item.kind === "strip" && nextChecksRow !== null ? nextChecksRow.key : row[0]!.item.key,
  );
  // How many rows over the words fit, as read with the rows drawn then: it holds while those
  // stay; once one of them leaves, the slot tries its whole count again.
  const [fit, setFit] = useState<SlotFit | null>(null);
  const fits =
    fit !== null && rowKeys.slice(0, fit.drawn).join(",") === fit.rows
      ? fit.drawn
      : Math.max(0, SLOT_MAX_ROWS - feet.length);
  const drawnRows = [...others.slice(0, fits), ...feet];
  const drawn = drawnRows.flat();
  const more = slotRunningPast(rows, drawnRows);
  // The deploy line standing open keeps standing until it plops.
  const [heldOpen, setHeldOpen] = useState<string | null>(null);
  const standsOpen = slotOpenDeployLine(
    drawn.flatMap(({ item }) =>
      item.kind === "operation" && item.noResult === undefined
        ? [{ key: item.key, operation: item.operation }]
        : [],
    ),
    heldOpen,
  );
  if (standsOpen !== heldOpen) setHeldOpen(standsOpen);
  const lines = drawnRows
    .map((row): ChatLine => {
      // The checks of the row, each by the item it stands for (a second of one item's, by its own).
      const strips = row.flatMap(({ item }) => (item.kind === "strip" ? [item] : []));
      const first = strips[0];
      if (first === undefined || nextChecksRow === null) return itemLine(row[0]!.item, undone);
      const slotKeys = strips.flatMap((item) =>
        item.strip.checks.map((check, index) =>
          index === 0 ? item.key : `${item.key}#${check.key}`,
        ),
      );
      return {
        key: nextChecksRow.key,
        bubble: (
          // The row draws its checks alone, as one strip under its first's key.
          <ChecksBubble
            slotKeys={slotKeys}
            strip={{ ...first.strip, checks: strips.flatMap((item) => item.strip.checks) }}
            undone={strips.every((item) => undone.has(item.key))}
          />
        ),
        call: true,
      };
    })
    .map((line, index, all) =>
      line.theirs === true && all[index - 1]?.asks === true ? { ...line, pairs: true } : line,
    );
  const firstDrawn = lines.length === 0 ? undefined : drawn[0];
  // A wait with nothing standing in the slot is the card's head's to say: never twice.
  const saysHead = lines.length === 0 && headSays(said);
  // Which card each call stands in, kept from draw to draw (`slotEntries`).
  const [cards, setCards] = useState<ReadonlyMap<string, string>>(NO_CARDS);
  const slotted = slotEntries(lines, cards);
  if (!sameCards(cards, slotted.cards)) setCards(slotted.cards);
  const listRef = useRef<HTMLOListElement>(null);
  // A run at work reaches for a command soon: its colours are there as the first one is drawn.
  useEffect(() => warmCommandGrammar(), []);
  // What enters after the slot's first draw arrived while the person watched.
  const shownRef = useRef(false);
  useLayoutEffect(() => {
    shownRef.current = true;
  }, []);
  // Its room eases as rows come and go (`easeRooms`), uncovering a row that
  // joins at its foot; nothing eases on a resync.
  const syncingRef = useRef(ctx.syncing);
  const slotRoomsRef = useRef<Rooms | null>(null);
  useLayoutEffect(() => {
    syncingRef.current = ctx.syncing;
  }, [ctx.syncing]);
  useLayoutEffect(() => {
    const list = listRef.current;
    // The working row itself, whatever wraps its list inside it (its words' padding).
    const slotBox = list?.closest<HTMLElement>("[data-run-slot]");
    if (list === null || slotBox === null || slotBox === undefined) return;
    const motion = motionRef.current;
    const rooms = easeRooms({
      root: slotBox,
      selector: EASED_BOXES,
      eases: () => shownRef.current && !syncingRef.current,
      rootClips: true,
      // The working row grows as it shrinks: a thought gaining lines, a
      // command's body arriving, the next thing taller than the last.
      grows: () => true,
      travels: motion.travels,
      afterStep: () => motion.keep?.(),
    });
    slotRoomsRef.current = rooms;
    motion.slot = rooms;
    return () => {
      rooms.stop();
      slotRoomsRef.current = null;
      if (motion.slot === rooms) motion.slot = null;
    };
  }, [motionRef]);
  // Every commit, before the list's row measures it in its own.
  useLayoutEffect(() => slotRoomsRef.current?.flush());
  // Its rows past its room give way to "+N more running", the first — or the words at its foot —
  // always drawn (`fewerRows`).
  const drawnKeys = rowKeys.slice(0, Math.min(fits, others.length));
  // With the words at its foot, every row over them may give way; with none, the first stays.
  const least = feet.length > 0 ? 0 : 1;
  const drawnKey = drawnKeys.join(",");
  const drawnRef = useRef<{ readonly keys: ReadonlyArray<string>; readonly least: number }>({
    keys: [],
    least: 1,
  });
  useLayoutEffect(() => {
    drawnRef.current = { keys: drawnKeys, least };
  });
  // Rows come or go: read before the frame paints, so a row past its room is never painted.
  useLayoutEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- what fits is read from the layout
    fewerRows(listRef.current, drawnKey === "" ? [] : drawnKey.split(","), least, setFit);
  }, [drawnKey, least]);
  // What fits, the card holds: the face and the clock stand on the first line, whatever bubble
  // it is in. Read once its room holds the height it showed: a slot read at its new
  // height first lowered the card's cap at once, and the card bounced back
  // the next frame as the slot eased (a phone's card, run 9).
  // Read once the page is laid out, before it paints: in the draw itself it
  // laid the page out early, on every word streamed into the slot.
  useLayoutEffect(() => {
    afterLayout(() =>
      placeRows(listRef.current, drawnRef.current.keys, drawnRef.current.least, setFit),
    );
    // Read when what it shows changed, never on every draw.
  }, [slot, live, items, said, lines.length]);
  // A row opened or shut in place, or grew, or the page resized: the room it takes
  // changes with no change of what it shows.
  useEffect(() => {
    const slotBox = listRef.current?.closest<HTMLElement>("[data-run-slot]");
    if (slotBox === null || slotBox === undefined || typeof ResizeObserver === "undefined") return;
    const place = () =>
      placeRows(listRef.current, drawnRef.current.keys, drawnRef.current.least, setFit);
    const observer = new ResizeObserver(place);
    observer.observe(slotBox);
    return () => observer.disconnect();
  }, []);
  // Folded, the card is its head alone: the working row is the hidden work's
  // too, and the head says what it shows under its line (`underHeadWords`).
  // What waits on the person stays in sight: a question it asked, their
  // answer under it.
  const asksPerson = drawn.some(({ item }) => item.kind === "question" || item.kind === "person");
  const shut = (folded && !asksPerson) || saysHead;
  return (
    <div
      ref={ref}
      // The working row: what the Mate does this moment, the card's last line on the card's own
      // ground, told from the work above it by its mark and its ink. Its marks and words stand on
      // the card's own mark column and text edge, as the work above it does. Under the log, a
      // hairline in the card's rule parts them, 12 px from each: the log's scroll ends there, and
      // what runs stands under it, never in it.
      className="relative -mx-2 mt-0.5 flex flex-col [[data-run-above]:not([hidden])+&]:mt-2 [[data-run-above]:not([hidden])+&]:before:absolute [[data-run-above]:not([hidden])+&]:before:inset-x-2 [[data-run-above]:not([hidden])+&]:before:top-0 [[data-run-above]:not([hidden])+&]:before:h-px [[data-run-above]:not([hidden])+&]:before:bg-rule"
      data-run-slot=""
      // Its last row is the Mate's words to the person, which become the answer (`liveHeightOf`).
      data-run-words={feet.length > 0 && lines.length > 0 && burst === null ? "" : undefined}
      hidden={shut}
      style={shut ? { display: "none" } : undefined}
      data-run-now={lines.length === 0 ? said.kind : "items"}
      data-run-status={latest.kind === "waiting" ? "waiting" : "working"}
      data-work-line={status.face}
    >
      <div className="px-2 py-2 in-[[data-run-above]:not([hidden])+[data-run-slot]]:pt-3">
        <InSlotContext value>
          <SlotStandsOpenContext value={standsOpen}>
            <ChatShownContext value={shownRef}>
              <ol ref={listRef} className="flex min-w-0 flex-col gap-4">
                {burst !== null ? (
                  // A burst: one line of one height, whatever passes through it — what it is,
                  // and which of how many (the board, 2026-11-10).
                  <li key="compact" className="flex min-w-0 items-start gap-2 text-body">
                    <Mark line="call">
                      {ctx.speaker.helper ? (
                        <HelperFace />
                      ) : (
                        <MateFace
                          shape={ctx.speaker.shape}
                          size={20}
                          state="working"
                          tint={ctx.speaker.tint}
                        />
                      )}
                    </Mark>
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {slotWords(firstDrawn?.item ?? null, said, ctx.asker)}
                    </span>
                    <span className="flex-none text-line tabular-nums text-muted-foreground">{`${burst.at} of ${burst.of}`}</span>
                    <span className="flex h-5 w-3.5 flex-none items-center justify-center">
                      {burst.at === burst.of && firstDrawn?.entry.endedAt != null ? (
                        <CheckIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
                      ) : (
                        <Spinner aria-hidden="true" role="presentation" size="xs" tone="muted" />
                      )}
                    </span>
                  </li>
                ) : lines.length === 0 ? (
                  <li
                    key={`filler:${said.kind}`}
                    // Nothing standing in it: a row as an item's, its mark in the Mate's column.
                    className="flex items-start gap-2"
                    data-slot-filler={said.kind}
                  >
                    {/* "Thinking" wears the thought's mark: the thought that follows
                      keeps it where it is. The card's head has the one face. */}
                    <Mark line={said.kind === "thinking" ? "thought" : "call"}>
                      {said.kind === "thinking" ? THOUGHT_MARK : null}
                    </Mark>
                    <span className={RUN_NOW_WORDS}>
                      <SlotFillerWords filler={said} whose={ctx.asker} />
                    </span>
                  </li>
                ) : (
                  slotted.entries.map((entry) =>
                    "calls" in entry ? (
                      <ChatRow key={entry.key} across={false} lineKey={entry.key} theirs={false}>
                        <CallGroup>
                          {entry.calls.map((line) => (
                            <ChatLineContext key={line.key} value={line.key}>
                              {line.bubble}
                            </ChatLineContext>
                          ))}
                        </CallGroup>
                      </ChatRow>
                    ) : (
                      <ChatRow
                        key={entry.key}
                        across={entry.across === true}
                        lineKey={entry.key}
                        mark={entry.mark}
                        markLine={entry.markLine}
                        pairs={entry.pairs === true}
                        said={entry.said === true}
                        theirs={entry.theirs === true}
                      >
                        {entry.bubble}
                      </ChatRow>
                    ),
                  )
                )}
                {more > 0 && burst === null ? (
                  <Text
                    className="ps-7"
                    render={<li />}
                    variant="description"
                  >{`+${more} more running`}</Text>
                ) : null}
              </ol>
            </ChatShownContext>
          </SlotStandsOpenContext>
        </InSlotContext>
      </div>
      {/* What a screen reader hears: what the slot shows, as it changes. */}
      <span className="sr-only" role="status">
        {slotWords(firstDrawn?.item ?? null, said, ctx.asker)}
      </span>
    </div>
  );
}
