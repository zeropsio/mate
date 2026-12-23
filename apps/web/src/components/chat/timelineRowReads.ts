/**
 * The rows of a conversation still reading what they show (an approved domain's records, read once
 * its card is drawn): while the conversation is placed out of sight, a row reading keeps it hidden
 * (`judgeTimelinePlacing`), so it does not grow under the reader once shown. A row that stands
 * wholly above the view or under it holds nothing: what it grows by there is carried in the frame it
 * comes (`createEndFollow`), and the reader sees none of it. A
 * picture cut by the view's top edge kept a conversation already in its place out of sight for up
 * to 0.74 s (2026-12-23).
 */
import { createContext, use, useLayoutEffect, useMemo } from "react";

/** The element a row is drawn in; null until it is. */
type RowPlace = () => Pick<Element, "getBoundingClientRect"> | null;

interface TimelineRowReads {
  /** A row begins to read; the returned call says it is done. `row`: where it stands; `part`: only that part reads. */
  readonly hold: (row?: RowPlace, part?: boolean) => () => void;
  /** A row is about to stand at a height of its own saying; the returned call says it does. */
  readonly settle: (row?: RowPlace) => () => void;
}

export const TimelineRowReadsCtx = createContext<TimelineRowReads | null>(null);

/**
 * The rows' reads: whether any that shows in `view` still reads, or is about to settle its height.
 * `atEnd`: the view stands at the conversation's end, not at a line put back.
 */
export function makeTimelineRowReads(): TimelineRowReads & {
  readonly reading: (view: Pick<Element, "getBoundingClientRect">, atEnd: boolean) => boolean;
  readonly settling: (view: Pick<Element, "getBoundingClientRect">, atEnd: boolean) => boolean;
} {
  const kept = () => {
    const holds = new Set<{ readonly row: RowPlace | undefined; readonly part: boolean }>();
    return {
      hold: (row?: RowPlace, part = false) => {
        const hold = { row, part };
        holds.add(hold);
        return () => void holds.delete(hold);
      },
      showsIn: (view: Pick<Element, "getBoundingClientRect">, atEnd: boolean) => {
        if (holds.size === 0) return false;
        const seen = view.getBoundingClientRect();
        return [...holds].some(({ part, row }) => {
          const place = row?.()?.getBoundingClientRect();
          if (place === undefined) return true;
          // Stood at the end, what a part grows by goes up from it: cut by the view's top edge, it
          // moves nothing the reader sees.
          const from = part && atEnd ? place.top : place.bottom;
          return from > seen.top && place.top < seen.bottom;
        });
      },
    };
  };
  const reads = kept();
  const settles = kept();
  return {
    hold: reads.hold,
    settle: settles.hold,
    reading: reads.showsIn,
    settling: settles.showsIn,
  };
}

/** A row's own reads: its holds say where the row stands. */
export function useRowReadsAt(row: RowPlace): TimelineRowReads | null {
  const reads = use(TimelineRowReadsCtx);
  return useMemo(
    () =>
      reads === null
        ? null
        : {
            hold: (at) => reads.hold(() => at?.() ?? row(), at !== undefined),
            settle: () => reads.settle(row),
          },
    [reads, row],
  );
}

/**
 * Says, from a row, that it still reads what it shows. Before paint, so placing hears it. `at`: the
 * one part of the row that reads, stable between renders; without it, the whole row.
 */
export function useTimelineRowReading(reading: boolean, at?: RowPlace): void {
  const reads = use(TimelineRowReadsCtx);
  useLayoutEffect(() => {
    if (!reading || reads === null) return;
    return reads.hold(at);
  }, [at, reading, reads]);
}

/**
 * Says, from a row, that it is about to stand at a height of its own saying (a page in its frame,
 * heard within a few frames; an access proposal's lines, come with a read under way): placing
 * waits for it, briefly (`TIMELINE_ROW_SETTLE_DEADLINE_MS`).
 */
export function useTimelineRowSettling(settling: boolean): void {
  const reads = use(TimelineRowReadsCtx);
  useLayoutEffect(() => {
    if (!settling || reads === null) return;
    return reads.settle();
  }, [settling, reads]);
}
