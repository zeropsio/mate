import { flushSync } from "react-dom";

import { whenFirstScreenStands } from "./firstScreen";
import { watchIntersections, type RestingIntersections } from "./restingIntersections";

/** How far past its list's edge a row is built: some five rows, so a scroll finds them drawn. */
const BEYOND_PX = 400;
/** A list not laid out (a closed sheet) says no places: its first screen of rows is built. */
const UNLAID_ROWS = 16;
/** How long one idle slice builds rows ahead before it gives the frame back. */
const AHEAD_SLICE_MS = 6;
/** How long after a scroll, a press or a key the rows ahead wait: the person's frames come first. */
const INPUT_QUIET_MS = 300;

interface NearList {
  readonly scroller: Element | null;
  readonly rows: Map<Element, () => void>;
  readonly watching: RestingIntersections | undefined;
  /** Looks at every row once the list has scrolled, in the next frame. */
  readonly look: () => void;
}

const lists = new Map<Element | null, NearList>();
const unlaid = new WeakMap<Element, number>();

interface Place {
  readonly top: number;
  readonly bottom: number;
}

const viewOf = (scroller: Element | null): Place =>
  scroller?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight };

/** How far `row` stands from its list's view, in px; null for a row not laid out. */
function distanceOf(row: Element, view: Place): number | null {
  const { top, bottom, height } = row.getBoundingClientRect();
  if (height === 0) return null;
  return Math.max(0, view.top - bottom, top - view.bottom);
}

function isNear(row: Element, scroller: Element | null, view: Place = viewOf(scroller)): boolean {
  const distance = distanceOf(row, view);
  if (distance === null) {
    const before = scroller === null ? 0 : (unlaid.get(scroller) ?? 0);
    if (scroller !== null) unlaid.set(scroller, before + 1);
    return before < UNLAID_ROWS;
  }
  return distance < BEYOND_PX;
}

const nextFrame = (then: () => void) => {
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(then);
  else setTimeout(then, 16);
};

// ── Rows ahead ─────────────────────────────────────────────────────────────────────────────────
// Once the first screen stands, the rows not built yet are built in idle slices, the nearest to
// their list's view first, each slice bounded, and none while the person scrolls, presses or
// types: a scroll down the whole list finds its rows built, and builds none inside its frames.

let lastInput = Number.NEGATIVE_INFINITY;
let aheadOpen = false;
let aheadAsked = false;
let inputHeard = false;

const heardInput = () => {
  lastInput = performance.now();
};

function hearInput(): void {
  if (inputHeard || typeof window === "undefined") return;
  inputHeard = true;
  for (const type of ["wheel", "pointerdown", "keydown", "touchmove"] as const)
    window.addEventListener(type, heardInput, { capture: true, passive: true });
  window.addEventListener("scroll", heardInput, { capture: true, passive: true });
}

function askAhead(delayMs = 0): void {
  if (!aheadOpen || aheadAsked || lists.size === 0) return;
  aheadAsked = true;
  const run = () => {
    if (typeof requestIdleCallback === "function") requestIdleCallback(buildAhead);
    else setTimeout(buildAhead, 0);
  };
  if (delayMs > 0) setTimeout(run, delayMs);
  else run();
}

/**
 * The rows not built yet, in the order they are built ahead: the nearest to their list's view
 * first; a list not laid out (a phone's closed menu) has none ahead.
 */
export function rowsAhead(): ReadonlyArray<{ readonly row: Element; readonly list: NearList }> {
  const waiting: Array<{
    readonly distance: number;
    readonly row: Element;
    readonly list: NearList;
  }> = [];
  for (const list of lists.values()) {
    const view = viewOf(list.scroller);
    for (const row of list.rows.keys()) {
      const distance = distanceOf(row, view);
      if (distance !== null) waiting.push({ distance, row, list });
    }
  }
  return waiting.sort((a, b) => a.distance - b.distance);
}

function buildAhead(): void {
  aheadAsked = false;
  const start = performance.now();
  const quietFor = start - lastInput;
  if (quietFor < INPUT_QUIET_MS) return askAhead(INPUT_QUIET_MS - quietFor);
  const waiting = rowsAhead();
  let left = waiting.length;
  for (const { row, list } of waiting) {
    if (performance.now() - start > AHEAD_SLICE_MS) break;
    const near = list.rows.get(row);
    left -= 1;
    if (near === undefined) continue;
    // Told once: it builds now, and its watch ends here whatever its own cleanup does.
    list.rows.delete(row);
    list.watching?.unobserve(row);
    flushSync(near);
  }
  if (left > 0) askAhead();
}

/**
 * Calls `near` once `row` stands in or near its list's view: at once where it already does, so a
 * layout effect draws it before the paint, else in the frame after a scroll or a changed size
 * brings it there, or in an idle moment ahead of that, nearest first.
 */
export function watchNear(row: Element, near: () => void): () => void {
  const scroller = row.closest('[data-slot="scroll-area-viewport"]');
  if (isNear(row, scroller)) {
    near();
    return () => {};
  }
  let list = lists.get(scroller);
  if (list === undefined) {
    const rows = new Map<Element, () => void>();
    let looking = false;
    // Never inside the scroll: a row reached before its turn stands at its held height, and is
    // built in the next frame.
    const look = () => {
      if (looking) return;
      looking = true;
      nextFrame(() => {
        looking = false;
        const view = viewOf(scroller);
        for (const [each, nearEach] of rows) if (isNear(each, scroller, view)) nearEach();
      });
    };
    list = {
      scroller,
      rows,
      look,
      watching: watchIntersections(
        (entries) => {
          for (const entry of entries) if (entry.isIntersecting) rows.get(entry.target)?.();
        },
        { root: scroller, rootMargin: `${String(BEYOND_PX)}px 0px` },
      ),
    };
    lists.set(scroller, list);
    scroller?.addEventListener("scroll", look, { passive: true });
    hearInput();
    whenFirstScreenStands(() => {
      aheadOpen = true;
      askAhead();
    });
  }
  const { rows, watching, look } = list;
  rows.set(row, near);
  watching?.observe(row);
  askAhead();
  return () => {
    rows.delete(row);
    watching?.unobserve(row);
    if (rows.size > 0) return;
    watching?.disconnect();
    scroller?.removeEventListener("scroll", look);
    lists.delete(scroller);
  };
}
