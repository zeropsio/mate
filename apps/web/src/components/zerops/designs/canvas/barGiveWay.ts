/**
 * What gives way when the canvas's two corner bars would touch, decided once for both from how far
 * apart they stand: first the zoom's number goes behind the bar's dots, then the design's sign
 * keeps its mark without its words, then the people here fold to one face and how many more. Each
 * comes back once there is room for what it took, never earlier, so nothing flickers at an edge.
 */
import { createContext, useEffect, useLayoutEffect, useRef, useState } from "react";

/** Nothing given way. */
export const BARS_WHOLE = 0;
/** The zoom's number stands behind the bar's dots. */
export const ZOOM_BEHIND = 1;
/** The design's sign keeps its mark, its words go. */
export const SIGN_FOLDED = 2;
/** The people here stand as one face and how many more. */
export const FACES_FOLDED = 3;

/** How far given way the bars are, for each part of them that gives way. */
export const BarGiveWay = createContext(BARS_WHOLE);

/** The corner bars stand at least this far apart. */
export const BARS_APART = 8;
/** What a step back must leave free beyond its own width: an edge never flickers. */
const SLACK = 4;

export function useBarsGiveWay(
  stage: HTMLElement | null,
  left: HTMLElement | null,
  right: HTMLElement | null,
): number {
  const [level, setLevel] = useState(BARS_WHOLE);
  // What each step freed, learnt once it was taken; a step not yet measured never goes back.
  const freed = useRef<Array<number | undefined>>([]);
  const taken = useRef<{ readonly level: number; readonly before: number } | null>(null);
  const read = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!stage || !left || !right) return;
    read.current = () => {
      // A bar held back to its room (`useLeftRoom`) stands exactly apart: that is short too.
      const free = right.getBoundingClientRect().left - left.getBoundingClientRect().right;
      setLevel((now) => {
        const step = taken.current;
        if (step !== null && step.level === now) {
          freed.current[now] = Math.max(0, free - step.before);
          taken.current = null;
        }
        if (free < BARS_APART + 1 && now < FACES_FOLDED) {
          taken.current = { level: now + 1, before: free };
          return now + 1;
        }
        const back = now > BARS_WHOLE ? freed.current[now] : undefined;
        return back !== undefined && free - back >= BARS_APART + 1 + SLACK ? now - 1 : now;
      });
    };
    read.current();
    const observer = new ResizeObserver(() => read.current?.());
    for (const each of [stage, left, right]) observer.observe(each);
    return () => {
      observer.disconnect();
      read.current = null;
    };
  }, [stage, left, right]);
  // A step that changed no bar's size is read again as it stands: the next may be needed.
  useLayoutEffect(() => {
    read.current?.();
  }, [level]);
  return level;
}
