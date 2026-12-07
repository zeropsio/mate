/**
 * A box whose height glides when what it holds changes: a work's process block whose step's box
 * becomes its row, whose rows fold into one, or under which a line arrives (the owner,
 * 2026-12-06: each was a cut, and the conversation caught up a frame later, every row under the
 * card standing 40 to 132 px off for that frame).
 *
 * Its height travels as a run's card does (`travelTiming`), stepped by hand (`stepHeight`): in a
 * conversation, each step waits for the list to have moved its rows for the last one and carries
 * the rows the list is about to move (`rowsCarried`), so no frame shows a row standing off the
 * box. Elsewhere — a sheet — it steps every frame and what is under it follows in its layout.
 *
 * Only a draw that changed what it holds moves it: a first draw stands as drawn, a draw that
 * changed nothing reads no layout, and a change out of sight stands at once (`inSight`).
 * A change mid-glide glides on from where the box stands. Under reduced motion the new height
 * stands in one step, still carried with the list.
 *
 * A box drawn anew in the same commit as one that stood in its place — a conversation's card
 * whose presses go once its change merges is another component, and React draws it afresh —
 * takes the height that one left (`handedOn`): it is the same box to the person.
 */
import { useLayoutEffect, useRef, type RefObject } from "react";

import { prefersReducedMotion } from "~/lib/reducedMotion";
import { travelProgress, travelTiming } from "./runMotion.logic";
import { stepHeight, type CarriedRow } from "./stepHeight";

/**
 * The rows of the conversation's list the box's row stands among, as the list moves them for a
 * step of the box: following its end, the list keeps the end where it stands, so the box's own
 * row and every row over it go down as it shrinks (up as it grows) and the rows under it stand
 * still; reading elsewhere, the list keeps its place, and the rows under it come up with its foot.
 * The rows the list draws are few: all of them are carried. Null outside a conversation.
 */
function rowsCarried(box: HTMLElement): ReadonlyArray<CarriedRow> | null {
  const own = box.closest<HTMLElement>("[data-timeline-row-id]");
  const list = own?.closest<HTMLElement>(".timeline-legend-list") ?? null;
  if (own === null || list === null) return null;
  const ownTop = own.getBoundingClientRect().top;
  const follows = own.closest("[data-timeline-follows-end]") !== null;
  const carried: CarriedRow[] = follows ? [{ row: own, direction: 1 }] : [];
  for (const row of list.querySelectorAll<HTMLElement>("[data-timeline-row-id]")) {
    if (row === own) continue;
    if (row.getBoundingClientRect().top < ownTop) {
      if (follows) carried.push({ row, direction: 1 });
    } else carried.push({ row, direction: follows ? 0 : -1 });
  }
  return carried;
}

/**
 * Whether the person sees `box` change, standing at `top` and `reach` px tall at most: in the
 * window of a tab in sight, in the conversation shown (a kept one stands inert beside it) once it
 * is placed (while it opens, what it reads arrives into it as drawn).
 */
function inSight(box: HTMLElement, top: number, reach: number): boolean {
  return (
    document.visibilityState !== "hidden" &&
    top < window.innerHeight &&
    top + reach > 0 &&
    box.closest("[inert], [data-timeline-placing]") === null
  );
}

/** Whether `records` changed what `box` holds, rather than its own height and clip. */
function held(box: HTMLElement, records: ReadonlyArray<MutationRecord>): boolean {
  return records.some((record) => record.target !== box);
}

/**
 * Heights left by boxes taken down in this commit, by their place (`placeOf`): a box drawn in the
 * same place in the same commit glides from it. Emptied once the commit's task is done.
 */
const handedOn = new Map<string, number>();

/** A box's place: its conversation row and its order among the gliding boxes in it. */
function placeOf(box: HTMLElement): string | null {
  const row = box.closest<HTMLElement>("[data-timeline-row-id]");
  if (row === null) return null;
  const order = [...row.querySelectorAll("[data-gliding-height]")].indexOf(box);
  return `${row.getAttribute("data-timeline-row-id")}#${order}`;
}

/** What a gliding box keeps between its draws. */
interface GlideCell {
  /** Its height as it last settled. */
  stood: number | null;
  /** Stops the glide under way. */
  stop: (() => void) | null;
  /** Whether what it holds changed since its last draw: its own height and clip are not. */
  changes: { readonly observer: MutationObserver; heard: boolean } | null;
}

/** Eases `box` from `from` to the height it holds now, or stands it there at once. */
function glideFrom(box: HTMLElement, from: number, cell: GlideCell): void {
  cell.stop?.();
  cell.stop = null;
  box.style.height = "";
  box.style.overflow = "";
  const { top, height: to } = box.getBoundingClientRect();
  cell.stood = to;
  if (Math.abs(to - from) < 0.5 || !inSight(box, top, Math.max(from, to))) return;
  const { durationMs, steepness } = travelTiming(to - from);
  box.style.overflow = "clip";
  cell.stop = stepHeight({
    element: box,
    from,
    to,
    duration: prefersReducedMotion() ? 0 : durationMs,
    ease: (time) => travelProgress(time, steepness),
    carried: rowsCarried(box),
    done: () => {
      cell.stop = null;
      box.style.height = "";
      box.style.overflow = "";
    },
  });
}

/**
 * A ref for the box whose height glides, what it holds being its children; the box carries
 * `data-gliding-height`.
 */
export function useGlidingHeight<T extends HTMLElement>(): RefObject<T | null> {
  const boxRef = useRef<T | null>(null);
  const cellRef = useRef<GlideCell>({ stood: null, stop: null, changes: null });
  useLayoutEffect(() => {
    const box = boxRef.current;
    const cell = cellRef.current;
    if (box === null || typeof ResizeObserver === "undefined") return;
    box.setAttribute("data-gliding-height", "");
    const place = placeOf(box);
    const left = place === null ? undefined : handedOn.get(place);
    if (left !== undefined) glideFrom(box, left, cell);
    const changes = {
      observer: new MutationObserver((records) => {
        if (held(box, records)) changes.heard = true;
      }),
      heard: false,
    };
    changes.observer.observe(box, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
    });
    cell.changes = changes;
    // Its first size, and every change of it not its own glide's (a narrower column reflowing).
    const sizes = new ResizeObserver(([entry]) => {
      if (cell.stop === null && entry !== undefined)
        cell.stood = entry.borderBoxSize[0]?.blockSize ?? entry.contentRect.height;
    });
    sizes.observe(box);
    return () => {
      // Where it stands, for a box drawn in its place in this commit.
      const standing = cell.stop === null ? cell.stood : parseFloat(box.style.height);
      if (place !== null && standing !== null && Number.isFinite(standing)) {
        if (handedOn.size === 0) queueMicrotask(() => handedOn.clear());
        handedOn.set(place, standing);
      }
      changes.observer.disconnect();
      cell.changes = null;
      sizes.disconnect();
      cell.stop?.();
      cell.stop = null;
      box.style.height = "";
      box.style.overflow = "";
    };
  }, []);
  useLayoutEffect(() => {
    const box = boxRef.current;
    const cell = cellRef.current;
    const changes = cell.changes;
    if (box === null || changes === null) return;
    const changed = changes.heard || held(box, changes.observer.takeRecords());
    changes.heard = false;
    if (!changed || cell.stood === null) return;
    glideFrom(box, cell.stop === null ? cell.stood : box.getBoundingClientRect().height, cell);
  });
  return boxRef;
}
