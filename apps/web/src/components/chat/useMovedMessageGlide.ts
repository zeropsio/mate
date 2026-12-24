import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import type { LegendListRef } from "@legendapp/list/react";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { messagesMovedUnderCard, waitsInQueue, type MovedRow } from "./timelineRows/reading.logic";
import { FOLLOW_TAU_MS, approach } from "./runMotion.logic";
import { watchPainted } from "./wordsLanding";

/** A message gliding from where it stood to its new place: where it is seen, and when last. */
interface Glide {
  seen: number;
  last: number;
  node: HTMLElement | null;
}

const rowOf = (scroller: HTMLElement, id: string) =>
  scroller.querySelector<HTMLElement>(`[data-timeline-row-id="${CSS.escape(id)}"]`);

/** Where each message waiting in the queue stands now, a screen y. */
function readWaiting(
  scroller: HTMLElement,
  rows: ReadonlyArray<MovedRow>,
  painted: Map<string, number>,
): void {
  painted.clear();
  for (const row of rows) {
    if (!waitsInQueue(row)) continue;
    const node = rowOf(scroller, row.id);
    if (node !== null) painted.set(row.id, node.getBoundingClientRect().top);
  }
}

/** What a glide's translate adds to where the list placed its row. */
const offsetOf = (node: HTMLElement) => {
  const [, y] = node.style.translate.split(" ");
  return y === undefined ? 0 : Number.parseFloat(y) || 0;
};

/**
 * A message that waited as a line of the working card goes under that card's answer once its run
 * ends (`messagesMovedUnderCard`): it glides there from where it was last painted, on the curve the
 * end follows, carried along as the card folds and the view moves; drawn there at once, it jumped
 * 732 px in one frame. Under reduced motion it stands there at once.
 */
export function useMovedMessageGlide(
  listRef: RefObject<LegendListRef | null>,
  rows: ReadonlyArray<MovedRow>,
): void {
  // Where each waiting message stood as last painted, read before a commit changes the rows.
  const paintedRef = useRef(new Map<string, number>());
  const rowsRef = useRef(rows);
  const glidesRef = useRef(new Map<string, Glide>());
  const frameRef = useRef(0);
  const watchedRef = useRef<{ readonly scroller: HTMLElement; readonly undo: () => void } | null>(
    null,
  );
  useLayoutEffect(() => {
    const previous = rowsRef.current;
    rowsRef.current = rows;
    const scroller = listRef.current?.getScrollableNode();
    if (!scroller) return;
    // Read as painted from the first commit its scroll stands in (`AsPainted`).
    if (watchedRef.current?.scroller !== scroller) {
      watchedRef.current?.undo();
      watchedRef.current = {
        scroller,
        undo: watchPainted(scroller, () =>
          readWaiting(scroller, rowsRef.current, paintedRef.current),
        ),
      };
    }
    if (previous === rows || prefersReducedMotion()) return;
    const glides = glidesRef.current;
    for (const id of messagesMovedUnderCard(previous, rows)) {
      const seen = paintedRef.current.get(id);
      if (seen !== undefined) glides.set(id, { seen, last: 0, node: null });
    }
    if (glides.size === 0) return;
    // Where the list placed each now, and the glide's first step from where it was seen.
    const step = (now: number) => {
      frameRef.current = 0;
      for (const [id, glide] of glides) {
        const node = rowOf(scroller, id);
        if (glide.node !== null && glide.node !== node) glide.node.style.translate = "";
        glide.node = node;
        if (node === null) {
          glides.delete(id);
          continue;
        }
        const placed = node.getBoundingClientRect().top - offsetOf(node);
        const seen =
          glide.last === 0
            ? glide.seen
            : approach(glide.seen, placed, now - glide.last, FOLLOW_TAU_MS);
        glide.seen = seen;
        glide.last = now;
        if (Math.abs(seen - placed) < 0.5) {
          node.style.translate = "";
          glides.delete(id);
          continue;
        }
        node.style.translate = `0 ${seen - placed}px`;
      }
      if (glides.size > 0) frameRef.current = requestAnimationFrame(step);
    };
    cancelAnimationFrame(frameRef.current);
    // Once the list has placed the commit's rows: it lays them out in a commit of its own, before
    // the frame paints.
    queueMicrotask(() => step(performance.now()));
  }, [listRef, rows]);
  useEffect(
    () => () => {
      watchedRef.current?.undo();
      cancelAnimationFrame(frameRef.current);
      for (const glide of glidesRef.current.values())
        if (glide.node !== null) glide.node.style.translate = "";
    },
    [],
  );
}
