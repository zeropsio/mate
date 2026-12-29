import { flushSync } from "react-dom";

import { whenFirstScreenStands } from "./firstScreen";
import { watchIntersections, type RestingIntersections } from "./restingIntersections";

/** How far past its list's edge a row is built: some five rows, so a scroll finds them drawn. */
const BEYOND_PX = 400;
/** A list not laid out (a closed sheet) says no places: its first screen of rows is built. */
const UNLAID_ROWS = 16;
/** How long one idle slice builds rows ahead before it gives the frame back. */
const AHEAD_SLICE_MS = 6;
/**
 * An idle period this long says the page is quiet: no frame is due and no task is waiting (the
 * browser grants at most 50 ms). The first one after the first screen opens the rows ahead, past
 * the first bursts of answers, which leave only short gaps between their tasks.
 */
const QUIET_IDLE_MS = 45;
/**
 * How long that moment is waited for. Safari on an iPhone grants idle time only to the next frame,
 * and so does any browser while something on the page moves: asked for on and on, it kept the page
 * drawing every frame for as long as it was open.
 */
const QUIET_WAIT_MS = 3_000;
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
/**
 * Where each row stood from its list's view when its observer last said so: the browser's own
 * reading, taken in its frame, so ordering the rows ahead reads no layout of a page still drawing.
 */
const reported = new WeakMap<Element, number>();

interface Place {
  readonly top: number;
  readonly bottom: number;
}

const viewOf = (scroller: Element | null): Place =>
  scroller?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight };

/** How far a row's box stands from its list's view, in px; null for a row not laid out. */
function distanceBetween(
  {
    top,
    bottom,
    height,
  }: { readonly top: number; readonly bottom: number; readonly height: number },
  view: Place,
): number | null {
  if (height === 0) return null;
  return Math.max(0, view.top - bottom, top - view.bottom);
}

const distanceOf = (row: Element, view: Place): number | null =>
  distanceBetween(row.getBoundingClientRect(), view);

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
/** A press is on its way: a row built under it would take the click's target away, and lose it. */
let pressing = false;
let aheadOpen = false;
let aheadAsked = false;
let inputHeard = false;
let opening = false;
/** Rows built in one slice, last measured: a slice is one commit, its rows' layout read once. */
let perSlice = 1;

const heardInput = () => {
  lastInput = performance.now();
};

const pressed = () => {
  pressing = true;
};

/** The press is over: its click is told with it, so the rows that waited are built a task later. */
const released = () => {
  if (!pressing) return;
  setTimeout(() => {
    pressing = false;
    for (const { look } of lists.values()) look();
  }, 0);
};

function hearInput(): void {
  if (inputHeard || typeof window === "undefined") return;
  inputHeard = true;
  for (const type of ["wheel", "pointerdown", "keydown", "touchmove"] as const)
    window.addEventListener(type, heardInput, { capture: true, passive: true });
  window.addEventListener("scroll", heardInput, { capture: true, passive: true });
  window.addEventListener("pointerdown", pressed, { capture: true, passive: true });
  for (const type of ["pointerup", "pointercancel"] as const)
    window.addEventListener(type, released, { capture: true, passive: true });
}

const idle = (then: (deadline?: IdleDeadline) => void) => {
  if (typeof requestIdleCallback === "function") requestIdleCallback(then);
  else setTimeout(then, 0);
};

/** Whether the rows ahead may be built: in a quiet moment, or once one was waited for long enough. */
export const aheadMayOpen = (idleMs: number, waitedMs: number): boolean =>
  idleMs >= QUIET_IDLE_MS || waitedMs >= QUIET_WAIT_MS;

/** Waits for the page's first quiet moment (`QUIET_IDLE_MS`, `QUIET_WAIT_MS` at most), then builds rows ahead. */
function openAhead(): void {
  if (opening) return;
  opening = true;
  const asked = performance.now();
  const wait = () =>
    idle((deadline) => {
      const idleMs = deadline?.timeRemaining() ?? QUIET_IDLE_MS;
      if (!aheadMayOpen(idleMs, performance.now() - asked)) return wait();
      aheadOpen = true;
      askAhead();
    });
  wait();
}

function askAhead(delayMs = 0): void {
  if (!aheadOpen || aheadAsked || lists.size === 0) return;
  aheadAsked = true;
  if (delayMs > 0) setTimeout(() => idle(buildAhead), delayMs);
  else idle(buildAhead);
}

/**
 * The rows not built yet, in the order they are built ahead: the nearest to their list's view
 * first, where their observer last saw them; a list not laid out (a phone's closed menu) and a
 * row not seen yet have none ahead. Without an observer (a server render) a row is measured.
 */
export function rowsAhead(): ReadonlyArray<{ readonly row: Element; readonly list: NearList }> {
  const waiting: Array<{
    readonly distance: number;
    readonly row: Element;
    readonly list: NearList;
  }> = [];
  for (const list of lists.values()) {
    const view = list.watching === undefined ? viewOf(list.scroller) : null;
    for (const row of list.rows.keys()) {
      const distance = view === null ? reported.get(row) : distanceOf(row, view);
      if (distance !== undefined && distance !== null) waiting.push({ distance, row, list });
    }
  }
  return waiting.sort((a, b) => a.distance - b.distance);
}

function buildAhead(): void {
  aheadAsked = false;
  const quietFor = pressing ? 0 : performance.now() - lastInput;
  if (quietFor < INPUT_QUIET_MS) return askAhead(INPUT_QUIET_MS - quietFor);
  const waiting = rowsAhead();
  if (waiting.length === 0) return;
  // One commit for the slice: its rows' own layout reads find the page laid out once.
  const slice = waiting.slice(0, perSlice);
  const start = performance.now();
  flushSync(() => {
    for (const { row, list } of slice) {
      const near = list.rows.get(row);
      if (near === undefined) continue;
      // Told once: it builds now, and its watch ends here whatever its own cleanup does.
      list.rows.delete(row);
      list.watching?.unobserve(row);
      near();
    }
  });
  const took = performance.now() - start;
  perSlice = Math.max(1, Math.floor((slice.length * AHEAD_SLICE_MS) / Math.max(took, 0.1)));
  if (waiting.length > slice.length) askAhead();
}

/**
 * Calls `near` once `row` stands in or near its list's view: at once where it already does, so a
 * layout effect draws it before the paint, else in the frame after a scroll or a changed size
 * brings it there, or in an idle moment ahead of that, nearest first. Never while a press is on
 * its way.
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
    // Never inside the scroll: a row reached before its turn stands at its held height for the
    // frame that brings it, and is built in the task after it. Asked and built in that one task, a
    // press falls before it, and it waits, or after it, on the built row: told to React to build
    // when it saw fit, the row was swapped under a press that came in between.
    const look = () => {
      if (looking) return;
      looking = true;
      nextFrame(() => {
        setTimeout(() => {
          looking = false;
          if (pressing) return;
          const view = viewOf(scroller);
          const reached = [...rows].filter(([each]) => isNear(each, scroller, view));
          if (reached.length > 0) flushSync(() => reached.forEach(([, nearEach]) => nearEach()));
        }, 0);
      });
    };
    list = {
      scroller,
      rows,
      look,
      watching: watchIntersections(
        (entries) => {
          for (const entry of entries) {
            const distance = distanceBetween(
              entry.boundingClientRect,
              entry.rootBounds ?? { top: 0, bottom: window.innerHeight },
            );
            if (distance === null) reported.delete(entry.target);
            else reported.set(entry.target, distance);
          }
          if (entries.some((entry) => entry.isIntersecting)) look();
        },
        { root: scroller, rootMargin: `${String(BEYOND_PX)}px 0px` },
      ),
    };
    lists.set(scroller, list);
    scroller?.addEventListener("scroll", look, { passive: true });
    hearInput();
    whenFirstScreenStands(openAhead);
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
