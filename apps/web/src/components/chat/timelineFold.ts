/** Outer placement during a measured work fold, executed by MessagesTimeline. */
import { foldWork } from "./foldWork";
import { GLIDING_ATTRIBUTE } from "./timelineEndFollow";

// Existing virtualizer handoff windows: allow initial layout, then hold through delayed placement.
const LIST_LAYS_OUT_FRAMES = 3;
const WAIT_AT_MOST_FRAMES = 60;

/**
 * A run's work folding shut into its line, in the card's one row: the list places that row's new
 * height, and the rows under it, in the frame each step takes it, so nothing outside the card is
 * moved by hand. Following its end, the view comes down by each step as the browser clamps it at
 * the shorter end; short of it, the end's follower or a held answer moves it in that frame.
 */
export function foldTimelineWork({
  above,
  from,
  done,
  viewport,
  waits,
  carried,
  start,
  release,
}: Omit<Parameters<typeof foldWork>[0], "outer"> & {
  readonly viewport: () => HTMLElement | null;
  /** Something else places the rows or the view now: the fold starts once it is done. */
  readonly waits: () => boolean;
  /** What the fold took this frame, drawn: a head held over it comes down by as much. */
  readonly carried: (taken: number) => void;
  readonly start: () => void;
  readonly release: () => void;
}): { readonly cancel: () => void; readonly dispose: () => void } {
  let waited = 0;
  let released = false;
  const clear = () => {
    if (released) return;
    released = true;
    release();
  };
  const cancel = foldWork({
    above,
    from,
    done,
    outer: {
      ready: () => {
        const busy =
          waited < LIST_LAYS_OUT_FRAMES ||
          viewport()?.hasAttribute(GLIDING_ATTRIBUTE) === true ||
          waits();
        if (!busy || waited >= WAIT_AT_MOST_FRAMES) return true;
        waited += 1;
        return false;
      },
      start,
      resize: (taken, shrink) => {
        shrink();
        carried(taken);
      },
      finish: clear,
      cancel: clear,
    },
  });
  return {
    cancel,
    dispose: () => {
      cancel();
      clear();
    },
  };
}
