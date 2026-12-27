/** Measured work folding shut into its run's line; the list owns the outer handoff. */
import { approach } from "./runMotion.logic";

/** How long the fold takes to gather its speed: at full speed from rest, its first frame leapt 27 px. */
const FOLD_GATHER_MS = 80;

/** How it comes to rest: a card of 480 px shuts in 0.36 s, most of it at the fastest a move goes. */
const FOLD_TAU_MS = 28;

/** The list executes the fold's effects outside the measured child. */
export interface FoldOuter {
  readonly ready: () => boolean;
  readonly start: () => void;
  readonly resize: (taken: number, shrink: () => void) => void;
  readonly finish: () => void;
  readonly cancel: () => void;
}

export function foldWork({
  above,
  from,
  done,
  outer,
}: {
  /** The work over the line. */
  readonly above: HTMLElement;
  /** The height the fold starts from. */
  readonly from: number;
  readonly done: () => void;
  readonly outer?: FoldOuter;
}): () => void {
  let height = from;
  // Drawn whole pixels off where it started, as the view scrolls: a fraction left the answer
  // under a held head flickering half a pixel each frame (the owner's 29-step close, 2026-10-19).
  let drawn = from;
  let frame = 0;
  let last = 0;
  let began = 0;
  let finished = false;
  above.style.height = `${from}px`;
  const step = (now: number) => {
    frame = 0;
    if (outer?.ready() === false) {
      frame = requestAnimationFrame(step);
      return;
    }
    if (last === 0) outer?.start();
    if (last === 0) began = now;
    const frameMs = last === 0 ? 1000 / 60 : now - last;
    const pace = Math.min(1, (now - began + 1000 / 60) / FOLD_GATHER_MS);
    const next = approach(height, 0, frameMs * pace, FOLD_TAU_MS);
    last = now;
    height = next;
    const shown = next === 0 ? 0 : from - Math.round(from - next);
    const taken = drawn - shown;
    drawn = shown;
    // A clip, never a fade (run 11: the work was gone by 40 % of the fold
    // while the card still moved): it stays whole until the edge takes it.
    const shrink = () => {
      above.style.height = `${shown}px`;
    };
    if (outer === undefined) shrink();
    else outer.resize(taken, shrink);
    if (next === 0) {
      finished = true;
      outer?.finish();
      done();
      return;
    }
    frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
  // Stopped once shut, it holds the rows under the card on until the list has them.
  return () => {
    if (finished) return;
    cancelAnimationFrame(frame);
    outer?.cancel();
  };
}
