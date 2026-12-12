import type { MessageId } from "@t3tools/contracts";
import { onAccountLifetimeClose } from "../../zerops/accountLifetime";

export type TimelineScrollMode = "following-end" | "anchoring-new-turn" | "free-scrolling";

interface TimelineListMeasurementState {
  readonly data: readonly unknown[];
  readonly scroll: number;
  readonly scrollLength: number;
  readonly positionAtIndex: (index: number) => number | undefined;
  readonly sizeAtIndex: (index: number) => number | undefined;
}

interface AnchoredTurnMetrics {
  readonly anchorTop: number;
  readonly lastBottom: number;
  readonly turnHeight: number;
  readonly usableViewportHeight: number;
  readonly visibleUsableBottom: number;
  readonly overflowsUsableViewport: boolean;
  readonly targetScrollToRevealEnd: number;
  readonly scrollDeltaToRevealEnd: number;
}

export function getRowBottom(state: TimelineListMeasurementState, index: number): number | null {
  const top = state.positionAtIndex(index);
  const height = state.sizeAtIndex(index);
  if (
    typeof top !== "number" ||
    typeof height !== "number" ||
    !Number.isFinite(top) ||
    !Number.isFinite(height)
  ) {
    return null;
  }

  return top + Math.max(1, height);
}

export function getAnchoredTurnMetrics({
  state,
  anchorIndex,
  composerOverlayHeight,
  anchorOffset,
}: {
  readonly state: TimelineListMeasurementState;
  readonly anchorIndex: number;
  readonly composerOverlayHeight: number;
  readonly anchorOffset: number;
}): AnchoredTurnMetrics | null {
  if (state.data.length === 0) {
    return null;
  }

  const boundedAnchorIndex = Math.max(0, Math.min(anchorIndex, state.data.length - 1));
  const anchorTop = state.positionAtIndex(boundedAnchorIndex);
  const lastBottom = getRowBottom(state, state.data.length - 1);
  if (typeof anchorTop !== "number" || !Number.isFinite(anchorTop) || lastBottom === null) {
    return null;
  }

  const usableViewportHeight = Math.max(
    0,
    state.scrollLength - composerOverlayHeight - anchorOffset,
  );
  const turnHeight = Math.max(0, lastBottom - anchorTop);
  const visibleUsableBottom = state.scroll + usableViewportHeight;
  const targetScrollToRevealEnd = Math.max(0, lastBottom - usableViewportHeight);
  const scrollDeltaToRevealEnd = Math.max(0, targetScrollToRevealEnd - state.scroll);

  return {
    anchorTop,
    lastBottom,
    turnHeight,
    usableViewportHeight,
    visibleUsableBottom,
    overflowsUsableViewport: turnHeight > usableViewportHeight,
    targetScrollToRevealEnd,
    scrollDeltaToRevealEnd,
  };
}

/**
 * Where the person was in a conversation, kept by row, not by pixels: the row
 * at the reading line (the viewport's top edge) and how far into it, with
 * what it takes to find that place again once the rows have changed — a run
 * the person watched folds when they leave it (K7), and its offset in pixels
 * points somewhere else then.
 */
export interface RememberedTimelinePosition {
  readonly rowId: string;
  readonly offsetWithinRow: number;
  /** The row's height then: shorter now, it has folded. */
  readonly rowHeight: number;
  /** The top of the run's card the row stands in: the run's line. */
  readonly cardTopId: string | null;
  /** The row above it: at its foot is where a row since gone stood. */
  readonly previousRowId: string | null;
  readonly atEnd: boolean;
}

interface RememberedTimelineView {
  readonly position?: RememberedTimelinePosition;
  readonly draftAnchorMessageId?: MessageId | null;
}
// Scoped thread keys keep separate environments independent. Bound the session cache.
const rememberedTimelineViews = new Map<string, RememberedTimelineView>();
// A reading position is account state: it goes with the account.
onAccountLifetimeClose(() => rememberedTimelineViews.clear());

export function readTimelinePosition(threadKey: string) {
  return rememberedTimelineViews.get(threadKey)?.position;
}

export function rememberTimelinePosition(threadKey: string, position: RememberedTimelinePosition) {
  rememberTimelineView(threadKey, { ...rememberedTimelineViews.get(threadKey), position });
}

// The draft and saved routes render the same conversation in different mounts. Carry the
// send-time framing through that handover; the saved view clears the transfer after reading it.
export function readDraftTimelineAnchor(threadKey: string | null): MessageId | null {
  return threadKey === null
    ? null
    : (rememberedTimelineViews.get(threadKey)?.draftAnchorMessageId ?? null);
}

export function rememberDraftTimelineAnchor(threadKey: string, messageId: MessageId | null) {
  const current = rememberedTimelineViews.get(threadKey);
  if ((current?.draftAnchorMessageId ?? null) === messageId) return;
  rememberTimelineView(threadKey, {
    ...current,
    draftAnchorMessageId: messageId,
  });
}

function rememberTimelineView(threadKey: string, view: RememberedTimelineView) {
  rememberedTimelineViews.delete(threadKey);
  rememberedTimelineViews.set(threadKey, view);
  if (rememberedTimelineViews.size > 100) {
    const oldest = rememberedTimelineViews.keys().next().value;
    if (oldest !== undefined) rememberedTimelineViews.delete(oldest);
  }
}

/** The row at the current offset; a virtualizer's cached visible range can lag a fling. */
export function resolveTimelineScrollAnchor(state: {
  readonly data: ReadonlyArray<{ readonly id: string }>;
  readonly scroll: number;
  readonly positionAtIndex: (index: number) => number | undefined;
}) {
  if (state.data.length === 0 || !Number.isFinite(state.scroll)) return undefined;
  const scrollOffset = Math.max(0, state.scroll);
  let low = 0;
  let high = state.data.length - 1;
  let index = 0;
  const firstTop = state.positionAtIndex(0);
  if (firstTop === undefined || !Number.isFinite(firstTop)) return undefined;

  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    const top = state.positionAtIndex(middle);
    if (top === undefined || !Number.isFinite(top)) return undefined;
    if (top <= scrollOffset) {
      index = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }

  return { rowId: state.data[index]!.id, index };
}

/** The run's line and the row above, for the row at `index`. */
export function describeTimelineAnchor(
  rows: ReadonlyArray<{ readonly id: string; readonly card?: "top" | "middle" | "bottom" }>,
  index: number,
): Pick<RememberedTimelinePosition, "cardTopId" | "previousRowId"> {
  let cardTopId: string | null = null;
  if (rows[index]?.card !== undefined) {
    for (let cursor = index; cursor >= 0; cursor -= 1) {
      if (rows[cursor]!.card === "top") {
        cardTopId = rows[cursor]!.id;
        break;
      }
    }
  }
  return { cardTopId, previousRowId: rows[index - 1]?.id ?? null };
}

/**
 * Where a remembered position lands: the reading line exactly where it was
 * (`row`), or a row's top or foot where a conversation's first line sits,
 * clear of the fade under the header (`line`).
 */
type TimelineRestoreTarget =
  | { readonly kind: "end" }
  | { readonly kind: "row"; readonly rowId: string; readonly offsetWithinRow: number }
  | { readonly kind: "line"; readonly rowId: string; readonly edge: "top" | "foot" };

/** A row this much shorter than it was has folded; less is the measure's rounding. */
const FOLDED_BY_PX = 1;

/**
 * Where a remembered position lands in the rows as they are now, measured
 * once they are: the same line of the same row; the run's line when the row
 * has folded since or is gone from its card; the foot of the row above one
 * gone from outside a card; the end when nothing of it is left.
 */
export function resolveTimelineRestoreTarget({
  position,
  rowIds,
  heightOf,
}: {
  readonly position: RememberedTimelinePosition;
  readonly rowIds: ReadonlyArray<string>;
  /** The row's height as measured now, once it is. */
  readonly heightOf: (rowId: string) => number | undefined;
}): TimelineRestoreTarget {
  if (position.atEnd) return { kind: "end" };
  const present = (rowId: string | null): rowId is string =>
    rowId !== null && rowIds.includes(rowId);
  const runLine = present(position.cardTopId) ? position.cardTopId : null;
  if (present(position.rowId)) {
    const height = heightOf(position.rowId);
    if (height === undefined || height > position.rowHeight - FOLDED_BY_PX) {
      return { kind: "row", rowId: position.rowId, offsetWithinRow: position.offsetWithinRow };
    }
    return { kind: "line", rowId: runLine ?? position.rowId, edge: "top" };
  }
  if (runLine !== null) return { kind: "line", rowId: runLine, edge: "top" };
  if (present(position.previousRowId)) {
    return { kind: "line", rowId: position.previousRowId, edge: "foot" };
  }
  return { kind: "end" };
}

/** A declared CSS length in px: rem against the root's font size; anything else is none. */
export function cssLengthToPx(value: string, rootFontSize: number): number {
  const length = /^(\d+(?:\.\d+)?)(rem|px)$/u.exec(value.trim());
  if (length === null) return 0;
  return length[2] === "rem" ? Number(length[1]) * rootFontSize : Number(length[1]);
}

/**
 * Where a conversation's first line sits in `scroller`: under the fade the
 * header casts on the list, when it casts one — a run's line put back at the
 * very top would stand half faded.
 */
export function readTimelineFirstLineInset(scroller: Element): number {
  const view = scroller.ownerDocument.defaultView;
  if (view === null) return 0;
  return cssLengthToPx(
    view.getComputedStyle(scroller).getPropertyValue("--topbar-scroll-fade-height"),
    Number.parseFloat(view.getComputedStyle(scroller.ownerDocument.documentElement).fontSize),
  );
}

/** Frames a conversation must stand where it stays before it is shown. */
const PLACED_AFTER_FRAMES = 2;
/** A row off by more than this many pixels is corrected; within it, the timeline stands. */
const OFF_BY_PX = 1;

/**
 * How long a measurable conversation may keep moving before it is shown where it stands: a Mate
 * streaming its answer moves the end every frame and never stands still.
 */
export const TIMELINE_PLACING_DEADLINE_MS = 400;

/**
 * How long a conversation stays hidden while one of its rows still reads what it shows (an
 * approved domain's records, read once its card is drawn): it would grow under the reader once
 * shown. The opening's own beat (1 s); past it, it shows as it stands.
 */
export const TIMELINE_ROW_READ_DEADLINE_MS = 1_000;

/**
 * How long a conversation stays hidden while one of its rows is about to stand at a height of its
 * own saying (a page heard from its frame, a few frames after it mounts; an access proposal's
 * lines, read as its card mounts). Past it, it shows as it stands: a page slow to speak, or a
 * read that never answers, does not hold its conversation back for long.
 */
const TIMELINE_ROW_SETTLE_DEADLINE_MS = 300;

/**
 * One frame of placing a conversation: wait for the list and the row it
 * lands on, put back a place more than a pixel off, call it placed after two
 * frames standing where it stays — a place just put back stays hidden while the
 * rows' late measurements still move it, so the first frame shown is the settled
 * one; a row still reading what it shows keeps it hidden too, up to its own deadline. Past the
 * deadline a place still moving is put back once more and shown (`settle`). A deadline cannot
 * prove the rows ready: one still undrawn waits.
 */
export function judgeTimelinePlacing(
  frame: {
    /** The list has placed and shown its rows once (LegendList's `onLoad`). */
    readonly listReady: boolean;
    /** How far the view stands from where it should, in px; null until measurable. */
    readonly offBy: number | null;
    /** How long this placing has run, in ms. */
    readonly elapsedMs: number;
    /** A row still reads what it shows (`useTimelineRowReading`). */
    readonly rowsReading: boolean;
    /** A row is about to stand at a height of its own saying (`useTimelineRowSettling`). */
    readonly rowsSettling?: boolean;
  },
  stableFrames: number,
): { readonly verdict: "wait" | "correct" | "settle" | "placed"; readonly stableFrames: number } {
  if (!frame.listReady || frame.offBy === null) return { verdict: "wait", stableFrames: 0 };
  if (
    (frame.rowsReading && frame.elapsedMs < TIMELINE_ROW_READ_DEADLINE_MS) ||
    (frame.rowsSettling === true && frame.elapsedMs < TIMELINE_ROW_SETTLE_DEADLINE_MS)
  )
    return { verdict: Math.abs(frame.offBy) > OFF_BY_PX ? "correct" : "wait", stableFrames: 0 };
  if (Math.abs(frame.offBy) > OFF_BY_PX)
    return {
      verdict: frame.elapsedMs >= TIMELINE_PLACING_DEADLINE_MS ? "settle" : "correct",
      stableFrames: 0,
    };
  const stable = stableFrames + 1;
  return { verdict: stable >= PLACED_AFTER_FRAMES ? "placed" : "wait", stableFrames: stable };
}
