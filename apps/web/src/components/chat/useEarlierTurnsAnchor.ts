import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import type { LegendListRef } from "@legendapp/list/react";
import {
  earlierTurnsHold,
  earlierTurnsReached,
  type MessagesTimelineRow,
} from "./MessagesTimeline.logic";

/** What hands the page back to the person while earlier turns are being placed. */
const GESTURES = ["wheel", "touchmove", "keydown", "pointerdown"] as const;

/** The person's own moves of the page, besides its scroll: each lets one page of earlier turns come. */
const MOVES = ["wheel", "touchmove", "keydown", "pointerdown"] as const;

/** Where *Load earlier turns* stands (`TimelineLoadEarlierHeader`): the list's head or the seam's row. */
export const EARLIER_LINE_ATTRIBUTE = "data-earlier-turns";

/** How long the row is held after the earlier turns land: their rows settle as they are drawn. */
const SETTLES_MS = 2000;
/** How long the hold waits for earlier turns that do not come (`askReveal`'s page deadline). */
const ARRIVES_WITHIN_MS = 20_000;

/** The rows in sight, top to bottom. */
function rowsInSight(viewport: HTMLElement): string[] {
  const box = viewport.getBoundingClientRect();
  return [...viewport.querySelectorAll<HTMLElement>("[data-timeline-row-id]")]
    .map((element) => ({
      id: element.dataset.timelineRowId ?? "",
      rect: element.getBoundingClientRect(),
    }))
    .filter(({ rect }) => rect.bottom > box.top && rect.top < box.bottom && rect.height > 0)
    .toSorted((a, b) => a.rect.top - b.rect.top)
    .map((row) => row.id);
}

/**
 * Loading earlier turns keeps the row the person was reading where it stood (`earlierTurnsHold`)
 * while the rows that came settle, until `letGo` gives the page to something else.
 *
 * The list does the keeping and keeps that row alone (`maintainVisibleContentPosition`, whose
 * `shouldRestorePosition` the list's patch also asks as rows change size), as the earlier turns are
 * placed and as what came settles: the list's own keeping lets go within 300 ms, then keeps the
 * row at the top of the view, and a row above the one read growing later pushed it 1,490 px down.
 * One keeper: a second one here, writing the page's scroll beside the list's, was undone by the
 * list in the next frame and painted the row 62 px off.
 *
 * The person's own move up toward the earlier turns' line loads them by itself
 * (`earlierTurnsReached`), the same load a press of the line asks for.
 */
export function useEarlierTurnsAnchor(
  listRef: RefObject<LegendListRef | null>,
  rows: MessagesTimelineRow[],
  loadEarlier: { readonly loading: boolean; readonly onLoadEarlier: () => void } | null,
) {
  // The rows as last drawn: the row held is judged among the rows the person saw.
  const drawnRef = useRef(rows);
  // The row held, from the press until the hold ends: a wheel before the earlier turns arrive is
  // the person's, and the row is the one it leaves in sight.
  const heldRef = useRef<string | null>(null);
  // Whether the earlier turns are still on their way.
  const awaitingRef = useRef(false);
  const [holding, setHolding] = useState(false);
  const endRef = useRef<(() => void) | null>(null);
  const letGo = useCallback(() => {
    endRef.current?.();
    endRef.current = null;
    heldRef.current = null;
    awaitingRef.current = false;
    setHolding(false);
  }, []);
  const maintainVisibleContentPosition = useMemo(
    () =>
      holding
        ? {
            data: true,
            size: true,
            shouldRestorePosition: (row: MessagesTimelineRow) =>
              heldRef.current === null || row.id === heldRef.current,
          }
        : null,
    [holding],
  );

  const onLoadEarlier = useCallback(() => {
    const viewport = listRef.current?.getScrollableNode() as HTMLElement | undefined;
    if (viewport !== undefined) {
      endRef.current?.();
      const hold = () => {
        heldRef.current = earlierTurnsHold(rowsInSight(viewport), drawnRef.current);
      };
      hold();
      awaitingRef.current = true;
      setHolding(true);
      const follow = () => {
        if (awaitingRef.current) hold();
      };
      viewport.addEventListener("scroll", follow, { passive: true });
      const late = setTimeout(letGo, ARRIVES_WITHIN_MS);
      endRef.current = () => {
        clearTimeout(late);
        viewport.removeEventListener("scroll", follow);
      };
    }
    loadEarlier?.onLoadEarlier();
  }, [letGo, listRef, loadEarlier]);

  // The earlier turns landed when rows came in above the row held: the person reads where they
  // were while what came settles, unless they move the page themselves. The list, a child, has
  // placed the rows that came before this runs.
  useLayoutEffect(() => {
    const before = drawnRef.current;
    drawnRef.current = rows;
    const id = heldRef.current;
    const viewport = listRef.current?.getScrollableNode() as HTMLElement | undefined;
    if (!awaitingRef.current || id === null || viewport === undefined) return;
    const at = (list: readonly MessagesTimelineRow[]) => list.findIndex((row) => row.id === id);
    if (at(rows) <= at(before)) return;
    awaitingRef.current = false;
    endRef.current?.();
    const done = setTimeout(letGo, SETTLES_MS);
    for (const type of GESTURES) viewport.addEventListener(type, letGo, { passive: true });
    endRef.current = () => {
      clearTimeout(done);
      for (const type of GESTURES) viewport.removeEventListener(type, letGo);
    };
  }, [letGo, listRef, rows]);
  useLayoutEffect(() => letGo, [letGo]);

  // A move of the person's toward the line loads the earlier turns, once per move: the list's own
  // scrolls (a page landing, the row read kept in place) are no move.
  const offered = loadEarlier !== null;
  const movedRef = useRef(false);
  const topRef = useRef<number | null>(null);
  const reach = useEffectEvent((viewport: HTMLElement, towardTop: boolean) => {
    const line = viewport.querySelector(`[${EARLIER_LINE_ATTRIBUTE}]`)?.getBoundingClientRect();
    const view = viewport.getBoundingClientRect();
    if (
      !earlierTurnsReached({
        moved: movedRef.current,
        loading: loadEarlier?.loading === true,
        towardTop,
        line: line === undefined ? null : { top: line.top, bottom: line.bottom },
        view: { top: view.top, bottom: view.bottom },
      })
    )
      return;
    movedRef.current = false;
    onLoadEarlier();
  });
  useEffect(() => {
    if (!offered) return;
    // The list may mount after this (a draft's rows first): its viewport is found from each event.
    const viewportOf = (target: EventTarget | null): HTMLElement | null => {
      const viewport = listRef.current?.getScrollableNode() as HTMLElement | undefined;
      return viewport !== undefined && target instanceof Node && viewport.contains(target)
        ? viewport
        : null;
    };
    const onMove = (event: Event) => {
      const viewport = viewportOf(event.target);
      if (viewport === null) return;
      movedRef.current = true;
      // A wheel up at the very top scrolls nothing: it is the move up itself.
      if (event instanceof WheelEvent && event.deltaY < 0 && viewport.scrollTop <= 0) {
        reach(viewport, true);
      }
    };
    const onScroll = (event: Event) => {
      const viewport = viewportOf(event.target);
      if (viewport === null) return;
      const before = topRef.current;
      topRef.current = viewport.scrollTop;
      reach(viewport, before !== null && viewport.scrollTop < before);
    };
    for (const type of MOVES)
      document.addEventListener(type, onMove, { capture: true, passive: true });
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => {
      for (const type of MOVES) document.removeEventListener(type, onMove, { capture: true });
      document.removeEventListener("scroll", onScroll, { capture: true });
    };
  }, [listRef, offered]);

  return { onLoadEarlier, letGo, maintainVisibleContentPosition };
}
