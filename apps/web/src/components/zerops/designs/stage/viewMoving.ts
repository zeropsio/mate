/**
 * Whether the person is moving the view: a pan step longer than `FAST_STEP` or a zoom, until
 * `CALM_MS` after the last. Nothing heavy starts meanwhile (a page mounting, a picture drawn).
 */
import type { DesignSessionStore } from "../designSession";

/** A view step longer than this, in the stage's pixels, is a fast move. */
export const FAST_STEP = 24;
/** How long after the last fast move the view counts as still. */
export const CALM_MS = 150;

/** `onMove`: told as the view starts moving fast, after standing still. */
export function watchViewMoving(store: DesignSessionStore, onMove?: () => void) {
  let last = store.getState().view;
  let movedAt = -Infinity;
  let waiting: Array<() => void> = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const settle = () => {
    const left = CALM_MS - (performance.now() - movedAt);
    if (left > 0) {
      timer = setTimeout(settle, left);
      return;
    }
    timer = undefined;
    const run = waiting;
    waiting = [];
    for (const each of run) each();
  };
  const stop = store.subscribe(({ view, shown }) => {
    if (view === last) return;
    const step = Math.hypot(view.x - last.x, view.y - last.y);
    // A view aimed again before the canvas is shown is no hand moving it.
    if (shown && (step > FAST_STEP || view.zoom !== last.zoom)) {
      const was = performance.now() - movedAt < CALM_MS;
      movedAt = performance.now();
      if (!was) onMove?.();
      if (timer === undefined && waiting.length > 0) settle();
    }
    last = view;
  });
  return {
    moving: () => performance.now() - movedAt < CALM_MS,
    /** How long the view has stood since it last moved fast. */
    stillFor: () => performance.now() - movedAt,
    /** Runs once the view is still. */
    whenStill: (run: () => void) => {
      waiting.push(run);
      if (timer === undefined) settle();
    },
    stop: () => {
      stop();
      clearTimeout(timer);
      waiting = [];
    },
  };
}
