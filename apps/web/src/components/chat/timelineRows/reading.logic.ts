import type { MessagesTimelineRow } from "./row";
import { ownRow } from "./tail.logic";

interface TimelineEndState {
  readonly isAtEnd?: boolean;
  readonly contentLength?: number;
  readonly scroll?: number;
  readonly scrollLength?: number;
}

/**
 * Follow re-arm band above the hard bottom. Strict on purpose: LegendList's
 * isNearEnd fires within half a viewport, which re-armed live-follow while the
 * user was reading history and yanked them back down on the next stream chunk.
 * A small pixel band (instead of the 1px isAtEnd epsilon alone) keeps re-arming
 * reliable while streaming content is still growing under the viewport.
 */
const TIMELINE_FOLLOW_REARM_THRESHOLD_PX = 40;

export function resolveTimelineIsAtEnd(state: TimelineEndState | undefined): boolean | undefined {
  if (!state) {
    return undefined;
  }
  const { contentLength, scroll, scrollLength } = state;
  if (contentLength === undefined || scroll === undefined || scrollLength === undefined) {
    return state.isAtEnd;
  }
  // The end is where the list stops, the composer's inset scrolled into view. LegendList's own
  // flag is blind to that inset — it calls the end reached while the last rows still stand under
  // the composer, a composer's height short of it — so a step down there re-armed following and
  // the list leapt to its end (the owner, 2026-10-12: "at this scroll (like 100px from bottom), a
  // single tiny scroll to bottom causes it to jump to bottom").
  return contentLength - scroll - scrollLength <= TIMELINE_FOLLOW_REARM_THRESHOLD_PX;
}

/**
 * Where the old tail, the conversation's last row but the notices under it, stands in the new
 * order: -1 when it is gone. A message sent with a notice standing at the end comes in above that
 * notice, and is the end's arrival all the same.
 */
function oldTailIn(previous: ReadonlyArray<string>, next: ReadonlyArray<string>): number {
  const tail = previous.findLast(ownRow);
  return tail === undefined ? -1 : next.indexOf(tail);
}

/** New rows before the previously painted tail are history joining, rather than a live arrival. */
export function historicalInsertions(
  previous: ReadonlyArray<string>,
  next: ReadonlyArray<string>,
): ReadonlySet<string> {
  const end = oldTailIn(previous, next);
  const known = new Set(previous);
  return new Set(next.slice(0, Math.max(0, end)).filter((id) => !known.has(id)));
}

/** The rows that came after the list's old tail: arrivals at the conversation's end. */
export function endArrivals(
  previous: ReadonlyArray<string>,
  next: ReadonlyArray<string>,
): ReadonlySet<string> {
  const end = oldTailIn(previous, next);
  const known = new Set(previous);
  return new Set(next.slice(end + 1).filter((id) => !known.has(id)));
}

/**
 * The messages that waited in the queue as a line of the run's card above it and now stand under
 * that card: their run gone on to a card of its own under the card's answer (CS-QUEUED-LINE).
 * Each glides from where it stood to its new place, never a jump.
 */
export function messagesMovedUnderCard(
  previous: ReadonlyArray<MovedRow>,
  next: ReadonlyArray<MovedRow>,
): ReadonlySet<string> {
  const at = new Map(next.map((row, index) => [row.id, index]));
  const moved = new Set<string>();
  // The first card under each row, read from the end: one pass.
  let cardUnder: string | undefined;
  for (let index = previous.length - 1; index >= 0; index -= 1) {
    const row = previous[index]!;
    if (row.kind === "card" || row.kind === "record") cardUnder = row.id;
    if (!waitsInQueue(row) || cardUnder === undefined) continue;
    const now = at.get(row.id);
    const cardNow = at.get(cardUnder);
    if (now !== undefined && cardNow !== undefined && cardNow < now) moved.add(row.id);
  }
  return moved;
}

/** What `messagesMovedUnderCard` reads of a row: its kind, its id, and a message's queue. */
export interface MovedRow {
  readonly kind: string;
  readonly id: string;
  readonly message?: object;
}

/** A message row waiting in the queue behind a run. */
export const waitsInQueue = (row: MovedRow): boolean =>
  row.kind === "message" &&
  row.message !== undefined &&
  "queued" in row.message &&
  row.message.queued === true;

/** Streamed words carry their line, including its first words; other arrivals still glide. */
function streamedRecordGrowth(
  previous: Pick<Extract<MessagesTimelineRow, { kind: "record" }>, "items" | "slot"> | undefined,
  next: Pick<Extract<MessagesTimelineRow, { kind: "record" }>, "items" | "slot">,
): boolean {
  if (previous === undefined) return false;
  // The active note lives in the slot; its words reach the leaf subscription before its record.
  // Its first words can arrive after the empty slot was measured on reload.
  // Another item's new shape or a changed sequence still arrives by a glide.
  return (
    next.slot.live.some((item) => item.kind === "note" && item.message.streaming === true) &&
    (
      [
        [previous.items, next.items],
        [previous.slot.live, next.slot.live],
      ] as const
    ).every(
      ([before, after]) =>
        before === after ||
        (before.length === 0 &&
          after.length === 1 &&
          after[0]?.kind === "note" &&
          after[0].message.streaming === true) ||
        (before.length === after.length &&
          after.every((item, index) => {
            const old = before[index];
            return (
              item === old ||
              (item.key === old?.key &&
                ((item.kind === "note" &&
                  item.message.streaming === true &&
                  old.kind === "note" &&
                  old.message.streaming === true) ||
                  // Native receipts rebuild the warning even when its rendered words are unchanged.
                  (item.kind === "warning" &&
                    old.kind === "warning" &&
                    item.entry.label === old.entry.label &&
                    item.entry.detail === old.entry.detail)))
            );
          })),
    )
  );
}

/**
 * How much of a row's new size the end follower carries at once; the rest of the way to the end
 * is an arrival's glide. Growth of what is already there is carried whatever it is — a picture
 * laying out, words reflowing at a new width, an estimate replaced by the real height, words
 * streaming in. Only an arrival glides: a row that came at the end, and something new entering
 * the live run other than its streamed words.
 */
export function carriedRowGrowth(row: {
  readonly inserted: boolean;
  /** It came at the end and its arrival has not yet landed (`endArrivals`). */
  readonly arriving: boolean;
  readonly previous: MessagesTimelineRow | undefined;
  readonly next: MessagesTimelineRow | undefined;
  readonly size: number;
  readonly previousSize: number;
}): number {
  const growth = Math.max(0, row.size - row.previousSize);
  if (row.inserted) return row.previous === undefined ? row.size : growth;
  if (row.arriving) return 0;
  // A card grows as its line does: the record heads it.
  const previous = row.previous?.kind === "card" ? row.previous.parts[0] : row.previous;
  const next = row.next?.kind === "card" ? row.next.parts[0] : row.next;
  if (
    next?.kind === "record" &&
    next.live &&
    previous !== undefined &&
    previous !== next &&
    !streamedRecordGrowth(previous.kind === "record" ? previous : undefined, next)
  )
    return 0;
  return growth;
}

/**
 * The rows that may keep the reader's place as earlier turns land, as `rows` stand before they
 * land: the turns read, which begin at their first message. The list keeps the first of them in
 * its own view where it stood (`maintainVisibleContentPosition`): its view begins at the first row
 * wholly in sight, so one row picked from what the page shows, often a row cut off at the top, was
 * none it kept, and the earlier turns threw the reader 3,500 to 7,900 px (Milo, Opal, Tess,
 * 2026-12-21). What stands above the first message was kept from earlier turns on its own (an
 * open ask, with or without the line where the earlier turns go) and joins its turn when they
 * come. Never a line of time: a day's line, keyed by its day, goes to where the day begins (held,
 * it threw the conversation 3,300 px down, Nova, 2026-09-28), and one that stays is drawn anew
 * where it now stands (the conversation's first stands taller; held, the rows under it moved
 * 28 px). With no message read, every row that is no line.
 */
export function earlierTurnsRead(
  rows: ReadonlyArray<{ readonly id: string; readonly kind: string }>,
): ReadonlySet<string> {
  const read = Math.max(
    0,
    rows.findIndex((row) => row.kind === "message"),
  );
  return new Set(rows.slice(read).flatMap((row) => (row.kind === "seam" ? [] : [row.id])));
}

/**
 * Whether the earlier turns load by themselves now (Karel, 2026-12-20: "muselo se tam pořád mačkat
 * to tlačítko"): the person's own move up (`towardTop`, a scroll up or a wheel up at the top) has
 * brought their line (`line`, absent while it is not drawn) within a screen above the view. Once
 * per move of the person's (`moved`): a page that lands, or the list keeping the row read in
 * place, moves nothing, so a page that leaves the line in sight never asks for the next one.
 */
export function earlierTurnsReached(input: {
  readonly moved: boolean;
  readonly loading: boolean;
  readonly towardTop: boolean;
  readonly line: { readonly top: number; readonly bottom: number } | null;
  readonly view: { readonly top: number; readonly bottom: number };
}): boolean {
  if (!input.moved || input.loading || !input.towardTop || input.line === null) return false;
  const screen = input.view.bottom - input.view.top;
  return input.line.bottom >= input.view.top - screen && input.line.top <= input.view.bottom;
}
