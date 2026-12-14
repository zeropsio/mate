/**
 * A height eased by hand inside the conversation's list, a step a frame: the list places the row's
 * new height, the rows under it and the end it follows in the frame each step takes it.
 */

import { LONG_GONE_MS } from "./runMotion.logic";

/**
 * The longest step a timed ease counts: two frames at 60 Hz, so a step that
 * waits a frame on the list's hearing keeps its pace.
 */
export const LATE_STEP_MS = 34;

/**
 * How far along a timed ease of `duration` stands after a frame `dtMs` past
 * its last: a late frame counts no more than a late step — a stall slows the
 * ease and nothing drops (run 12: a 195 ms stall dropped the helpers' card
 * 41 px in one frame) — but a frame long gone, a tab out of sight coming
 * back, finds it at its end.
 */
export function easedClock(elapsed: number, dtMs: number, duration: number): number {
  if (dtMs <= 0) return elapsed;
  if (dtMs >= LONG_GONE_MS) return duration;
  return Math.min(duration, elapsed + Math.min(dtMs, LATE_STEP_MS));
}

/** A CSS cubic-bezier timing function, by bisection. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  const at = (p1: number, p2: number, t: number) =>
    3 * p1 * (1 - t) * (1 - t) * t + 3 * p2 * (1 - t) * t * t + t * t * t;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let low = 0;
    let high = 1;
    let t = x;
    for (let round = 0; round < 30; round += 1) {
      const reached = at(x1, x2, t);
      if (Math.abs(reached - x) < 1e-6) break;
      if (reached < x) low = t;
      else high = t;
      t = (low + high) / 2;
    }
    return at(y1, y2, t);
  };
}

/** The run rooms' curve (index.css `--animate-room-in`), gentler at the start than the strong ease-out. */
export const drawerEase = cubicBezier(0.32, 0.72, 0, 1);

/**
 * Eases `element`'s height from `from` to `to` over `duration` on `ease`, a
 * step a frame, after `wait` frames. `each` hears every step (how far along
 * the ease, and the height), `done` the last. Returns what stops it; the
 * element keeps the height it stood at.
 */
export function stepHeight({
  element,
  from,
  to,
  duration,
  ease,
  wait = 0,
  each,
  done,
}: {
  readonly element: HTMLElement;
  readonly from: number;
  readonly to: number;
  readonly duration: number;
  readonly ease: (t: number) => number;
  /** Frames before the first step. */
  readonly wait?: number;
  readonly each?: (eased: number, height: number) => void;
  readonly done: () => void;
}): () => void {
  let last: number | null = null;
  let elapsed = 0;
  let frame = 0;
  let over = false;
  let settling = wait;
  const stop = () => {
    over = true;
    cancelAnimationFrame(frame);
  };
  const step = (now: number) => {
    frame = 0;
    if (over) return;
    if (settling > 0) {
      settling -= 1;
      frame = requestAnimationFrame(step);
      return;
    }
    if (last !== null) elapsed = easedClock(elapsed, now - last, duration);
    last = now;
    const t = duration > 0 ? Math.min(1, elapsed / duration) : 1;
    const eased = ease(t);
    const next = from + (to - from) * eased;
    element.style.height = `${next}px`;
    each?.(eased, next);
    if (t < 1) {
      frame = requestAnimationFrame(step);
      return;
    }
    stop();
    done();
  };
  element.style.height = `${from}px`;
  frame = requestAnimationFrame(step);
  return stop;
}
