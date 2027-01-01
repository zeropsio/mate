import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { LegendListRef } from "@legendapp/list/react";
import {
  classifyTimelineScroll,
  jumpedAway,
  nextTimelineReading,
  personIsScrolling,
  type TimelineScrollDirection,
  type TimelineScrollReading,
} from "@t3tools/client-runtime/zerops/timelineFollow";
import { takeOwnScroll } from "./timelineEndFollow";
import { wheelHandedToList } from "./timelineScrollTarget";
import type { MessagesTimelineRow } from "./timelineRows/row";
import type { useTimelineMotion } from "./useTimelineMotion";
import type { useTimelinePersonInput } from "./useTimelinePersonInput";

/** Each scroll of the list, read: whose it was, whether it left the end, where the person reads. */
export function useTimelineScrollReading({
  listRef,
  viewportHeight,
  motion,
  person,
  restoringReadingPosition,
  rows,
  rememberPosition,
  onIsAtEndChange,
}: {
  listRef: RefObject<LegendListRef | null>;
  viewportHeight: number | undefined;
  motion: ReturnType<typeof useTimelineMotion>;
  person: ReturnType<typeof useTimelinePersonInput>;
  restoringReadingPosition: boolean;
  rows: MessagesTimelineRow[];
  rememberPosition: () => boolean | undefined;
  onIsAtEndChange: (
    isAtEnd: boolean,
    scroll: {
      readonly byPerson: boolean;
      readonly direction: TimelineScrollDirection | null;
      readonly jumped?: boolean;
    },
  ) => void;
}) {
  const { followingEndRef, listPlacedRef, followEnd } = motion;
  const { personSessionRef, notePersonSession, wheelLatchRef, onPersonInputRef } = person;
  // Where the list stood at the last read: what tells which way it moved since.
  const lastReadingRef = useRef<TimelineScrollReading | null>(null);

  const readList = useCallback(
    (source: "scroll" | "layout") => {
      const node = listRef.current?.getScrollableNode();
      const own = node ? takeOwnScroll(node) : undefined;
      const reading = node
        ? {
            scrollTop: node.scrollTop,
            contentHeight: node.scrollHeight,
            clientHeight: node.clientHeight,
          }
        : null;
      // The browser carried a wheel gesture of a nested scroller on into the list: the reader
      // took the list, and the wheel's leave or return is told as theirs.
      const now = performance.now();
      const personScrolling =
        source === "scroll" && personIsScrolling(personSessionRef.current, now);
      const handed =
        source === "scroll" && own === undefined && reading
          ? wheelHandedToList(wheelLatchRef.current, {
              at: now,
              ...classifyTimelineScroll({
                previous: lastReadingRef.current,
                current: reading,
                personScrolling: true,
              }),
            })
          : null;
      if (handed !== null) {
        wheelLatchRef.current = handed;
        notePersonSession({ type: "input", at: now });
        onPersonInputRef.current({ kind: "wheel", direction: handed.direction });
      }
      const scroll = reading
        ? {
            ...classifyTimelineScroll({
              previous: lastReadingRef.current,
              current: reading,
              personScrolling: own === undefined && (personScrolling || handed !== null),
            }),
            // A jump far up that no change of the content or the viewport
            // explains — find in page, a fragment link, focus moving — leaves
            // the end, whoever made it; the page's own moves never do.
            jumped: !own && jumpedAway({ previous: lastReadingRef.current, current: reading }),
          }
        : { byPerson: false, direction: null };
      lastReadingRef.current = reading && nextTimelineReading(lastReadingRef.current, reading);
      notePersonSession({ type: "scrolled", at: performance.now(), byPerson: scroll.byPerson });
      const state = listRef.current?.getState?.();
      if (restoringReadingPosition || state?.data !== rows) return own;
      const isAtEnd = rememberPosition();
      if (isAtEnd !== undefined) {
        onIsAtEndChange(isAtEnd, scroll);
      }
      return own;
    },
    [listRef, notePersonSession, onIsAtEndChange, rememberPosition, restoringReadingPosition, rows],
  );
  // A move the page made itself (`scrollOwn`: a glide, a fold) is never the
  // person's, however recently they touched the list.
  const handleScroll = useCallback(() => {
    const own = readList("scroll");
    // A move of the page's own that left the end while it follows: back to the end; the list's
    // own before the frame paints.
    if (own && followingEndRef.current && listPlacedRef.current) followEnd(0, own);
  }, [followEnd, readList]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => readList("layout"));
    return () => cancelAnimationFrame(frame);
  }, [readList, rows.length, viewportHeight]);
  return handleScroll;
}
