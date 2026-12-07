import { useCallback, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { type LegendListRef } from "@legendapp/list/react";
import { earlierTurnsHold, type MessagesTimelineRow } from "./MessagesTimeline.logic";

/** What hands the page back to the person while earlier turns are being placed. */
const GESTURES = ["wheel", "touchmove", "keydown", "pointerdown"] as const;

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
 */
export function useEarlierTurnsAnchor(
  listRef: RefObject<LegendListRef | null>,
  rows: MessagesTimelineRow[],
  loadEarlier: { readonly onLoadEarlier: () => void } | null,
) {
  // The rows in sight from the press until the hold ends: a wheel before the earlier turns arrive
  // is the person's, and the rows it leaves in sight are the ones read.
  const sightRef = useRef<string[] | null>(null);
  // Whether the earlier turns are still on their way.
  const awaitingRef = useRef(false);
  const [holding, setHolding] = useState(false);
  const endRef = useRef<(() => void) | null>(null);
  const letGo = useCallback(() => {
    endRef.current?.();
    endRef.current = null;
    sightRef.current = null;
    awaitingRef.current = false;
    setHolding(false);
  }, []);
  const maintainVisibleContentPosition = useMemo(() => {
    if (!holding) return null;
    let asked: { rows: readonly MessagesTimelineRow[]; id: string | null } | null = null;
    return {
      data: true,
      size: true,
      // The list asks this of each row it could keep; one answer per draw.
      shouldRestorePosition: (
        row: MessagesTimelineRow,
        _index: number,
        next: readonly MessagesTimelineRow[],
      ) => {
        const sight = sightRef.current;
        if (sight === null) return true;
        if (asked?.rows !== next) asked = { rows: next, id: earlierTurnsHold(sight, next) };
        return row.id === asked.id;
      },
    };
  }, [holding]);

  const onLoadEarlier = useCallback(() => {
    const viewport = listRef.current?.getScrollableNode() as HTMLElement | undefined;
    if (viewport !== undefined) {
      endRef.current?.();
      sightRef.current = rowsInSight(viewport);
      awaitingRef.current = true;
      setHolding(true);
      const follow = () => {
        if (awaitingRef.current) sightRef.current = rowsInSight(viewport);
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
  // were while what came settles, unless they move the page themselves.
  const drawnRef = useRef(rows);
  useLayoutEffect(() => {
    const before = drawnRef.current;
    drawnRef.current = rows;
    const sight = sightRef.current;
    const viewport = listRef.current?.getScrollableNode() as HTMLElement | undefined;
    if (!awaitingRef.current || sight === null || viewport === undefined) return;
    const id = earlierTurnsHold(sight, rows);
    const at = (list: readonly MessagesTimelineRow[]) => list.findIndex((row) => row.id === id);
    if (id === null || at(rows) <= at(before)) return;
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

  return { onLoadEarlier, letGo, maintainVisibleContentPosition };
}
