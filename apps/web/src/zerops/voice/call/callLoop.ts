/**
 * Draws a call's figure while something in it moves, and sleeps between: at rest only its next blink
 * is due, by a timer. The stylesheet's check against endless motion does not see a canvas, so this
 * loop's own test holds that it sleeps.
 */
import type { CallFigure, CallLevels } from "./callFigure";

export interface CallLoopHost {
  readonly now: () => number;
  readonly requestFrame: (callback: (now: number) => void) => number;
  readonly cancelFrame: (handle: number) => void;
  /** Calls back once after `ms`; the returned function takes it back. */
  readonly after: (ms: number, callback: () => void) => () => void;
  readonly reducedMotion: () => boolean;
}

export interface CallLoop {
  /** Something changed or is heard: draw until it lies still again. */
  readonly wake: () => void;
  readonly stop: () => void;
}

/** A page that did not draw for a while takes up where it was. */
const LONGEST_FRAME_S = 0.1;

export function createCallLoop(
  host: CallLoopHost,
  figure: CallFigure,
  view: { readonly levels: () => CallLevels; readonly draw: () => void },
): CallLoop {
  let frame: number | undefined;
  let stir: (() => void) | undefined;
  let lastAt: number | undefined;
  let sleptAt: number | undefined;

  const run = (now: number) => {
    frame = undefined;
    const passed = lastAt === undefined ? 1 / 60 : (now - lastAt) / 1000;
    lastAt = now;
    figure.still = host.reducedMotion();
    figure.advance(Math.min(LONGEST_FRAME_S, Math.max(0, passed)), view.levels());
    view.draw();
    if (figure.busy()) {
      frame = host.requestFrame(run);
      return;
    }
    lastAt = undefined;
    sleptAt = now;
    const due = figure.stirsIn();
    if (due !== null) stir = host.after(due * 1000, wake);
  };

  const wake = () => {
    stir?.();
    stir = undefined;
    if (frame !== undefined) return;
    if (sleptAt !== undefined) figure.slept(Math.max(0, (host.now() - sleptAt) / 1000));
    sleptAt = undefined;
    frame = host.requestFrame(run);
  };

  return {
    wake,
    stop: () => {
      stir?.();
      stir = undefined;
      if (frame !== undefined) host.cancelFrame(frame);
      frame = undefined;
    },
  };
}
