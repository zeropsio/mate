import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import { type LegendListRef } from "@legendapp/list/react";
import {
  EARLIER_SEAM_ID,
  earlierTurnsAnchor,
  type MessagesTimelineRow,
} from "./MessagesTimeline.logic";

/**
 * The first row of the loaded turns, the one earlier turns arrive above: after the line where
 * they go when rows were kept from them on their own (`EARLIER_SEAM_ID`), else the first.
 */
const firstLoadedRowId = (rows: ReadonlyArray<MessagesTimelineRow>): string | undefined => {
  const from = rows.findIndex((row) => row.id === EARLIER_SEAM_ID) + 1;
  return rows.slice(from).find((row) => row.kind !== "seam")?.id;
};

/** What hands the page back to the person while earlier turns are being placed. */
const GESTURES = ["wheel", "touchmove", "keydown", "pointerdown"] as const;

/**
 * Loading earlier turns keeps the row the person was reading where it stood, until `letGo` gives the
 * page to something else.
 */
export function useEarlierTurnsAnchor(
  listRef: RefObject<LegendListRef | null>,
  rows: MessagesTimelineRow[],
  loadEarlier: { readonly loading: boolean; readonly onLoadEarlier: () => void } | null,
) {
  // Loading earlier turns keeps the row the person was reading where it
  // stood. The list keeps the first row in sight in place, and at the top of
  // a loaded window that is the day's seam, which moves to the top of what
  // loads: the conversation under it was thrown 3,300 px down (Nova,
  // 2026-09-28). The first row of the conversation in sight, never a seam, is
  // taken back to where it stood once the earlier turns are drawn above it.
  const earlierAnchorRef = useRef<{
    readonly id: string;
    readonly top: number;
    readonly firstId: string | undefined;
  } | null>(null);
  // While the earlier turns are on their way the anchor follows the page: a
  // wheel made before they arrive is the person's, and the row goes back to
  // where they left it, not to where it stood at the press. One at a time.
  const stopFollowingRef = useRef<(() => void) | null>(null);
  const onLoadEarlier = useCallback(() => {
    const viewport = listRef.current?.getScrollableNode() as HTMLElement | undefined;
    if (viewport !== undefined) {
      stopFollowingRef.current?.();
      stopFollowingRef.current = null;
      // Rows kept from earlier turns on their own stand above where those turns go: the row held
      // is one of the loaded turns, which the earlier ones arrive above.
      const gap = rows.findIndex((row) => row.id === EARLIER_SEAM_ID);
      const kept = new Set(gap === -1 ? [] : rows.slice(0, gap).map((row) => row.id));
      const anchor = earlierTurnsAnchor(
        [...viewport.querySelectorAll<HTMLElement>("[data-timeline-row-id]")]
          .filter((element) => !kept.has(element.dataset.timelineRowId ?? ""))
          .map((element) => {
            const box = element.getBoundingClientRect();
            return {
              id: element.dataset.timelineRowId ?? "",
              kind: element.dataset.timelineRowKind,
              top: box.top,
              bottom: box.bottom,
            };
          }),
        viewport.getBoundingClientRect().top,
      );
      earlierAnchorRef.current =
        anchor === null ? null : { ...anchor, firstId: firstLoadedRowId(rows) };
      if (anchor !== null) {
        const follow = () => {
          const current = earlierAnchorRef.current;
          if (current === null) return;
          const element = viewport.querySelector(
            `[data-timeline-row-id="${CSS.escape(current.id)}"]`,
          );
          if (element === null) return;
          earlierAnchorRef.current = { ...current, top: element.getBoundingClientRect().top };
        };
        viewport.addEventListener("scroll", follow, { passive: true });
        stopFollowingRef.current = () => viewport.removeEventListener("scroll", follow);
      }
    }
    loadEarlier?.onLoadEarlier();
  }, [listRef, loadEarlier, rows]);
  // What takes the row back while the list places what arrived. It outlives the draw that brought
  // the earlier turns: the rows change again as what they show is read (a card's runs, a
  // picture), and a hold let go with that draw left the row 83 px off where it stood.
  const settlingRef = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    const anchor = earlierAnchorRef.current;
    const viewport = listRef.current?.getScrollableNode() as HTMLElement | undefined;
    if (anchor === null || viewport === undefined) return;
    // Nothing came in above it yet: the earlier turns are still on their way.
    if (firstLoadedRowId(rows) === anchor.firstId) return;
    // `anchor` holds the top the last pre-arrival scroll left the row at.
    stopFollowingRef.current?.();
    stopFollowingRef.current = null;
    earlierAnchorRef.current = null;
    settlingRef.current?.();
    // The list places what arrived in frames of its own: the row is taken
    // back each time it writes a row's place, before the page paints it.
    const settle = () => {
      const element = viewport.querySelector(`[data-timeline-row-id="${CSS.escape(anchor.id)}"]`);
      if (element === null) return;
      const moved = element.getBoundingClientRect().top - anchor.top;
      if (Math.abs(moved) > 0.5) viewport.scrollTop += moved;
    };
    settle();
    const observer = new MutationObserver(settle);
    observer.observe(viewport, {
      attributes: true,
      attributeFilter: ["style"],
      childList: true,
      subtree: true,
    });
    // The list moves the page itself as it measures what arrived: taken back
    // then too. The person moving the page takes it over at once.
    viewport.addEventListener("scroll", settle, { passive: true });
    const release = () => {
      if (settlingRef.current !== release) return;
      settlingRef.current = null;
      clearTimeout(done);
      observer.disconnect();
      viewport.removeEventListener("scroll", settle);
      for (const type of GESTURES) viewport.removeEventListener(type, release);
    };
    for (const type of GESTURES) viewport.addEventListener(type, release, { passive: true });
    const done = setTimeout(release, 1000);
    settlingRef.current = release;
  }, [listRef, rows]);
  // Something else takes the page (a reveal scrolling to a card the earlier turns brought): the
  // row is no longer held where it stood.
  const letGo = useCallback(() => {
    stopFollowingRef.current?.();
    stopFollowingRef.current = null;
    earlierAnchorRef.current = null;
    settlingRef.current?.();
  }, []);
  useLayoutEffect(() => letGo, [letGo]);

  return { onLoadEarlier, letGo };
}
