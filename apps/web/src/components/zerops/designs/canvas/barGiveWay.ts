/**
 * What gives way when the canvas's two corner bars would touch, decided once for both from how far
 * apart they stand, what they hold measured whole (what runs past a bar's own room counts): first
 * the zoom's number goes behind the bar's dots, then the design's standing keeps its mark without
 * its words, then the faces at work and the people here fold to one face and how many more, then
 * the new pages' word to its number. Each comes back once there is room for what it took, never
 * earlier, so nothing flickers at an edge.
 */
import { createContext, useEffect, useLayoutEffect, useRef, useState } from "react";

/** Nothing given way. */
export const BARS_WHOLE = 0;
/** The zoom's number stands behind the bar's dots. */
export const ZOOM_BEHIND = 1;
/** The design's sign keeps its mark, its words go. */
export const SIGN_FOLDED = 2;
/** The faces at work and the people here stand as one face and how many more. */
export const FACES_FOLDED = 3;
/** The new pages' word stands as their number. */
export const NEW_FOLDED = 4;

/** How far given way the bars are, for each part of them that gives way. */
export const BarGiveWay = createContext(BARS_WHOLE);

/** The corner bars stand at least this far apart. */
export const BARS_APART = 8;
/** What a step back must leave free beyond its own width: an edge never flickers. */
const SLACK = 4;

/** Where the giving way stands: its step, what each step freed once taken, the one just taken. */
export interface GiveWay {
  readonly level: number;
  /** By step: how far it moved the bars apart, learnt once it was taken. */
  readonly freed: ReadonlyArray<number | undefined>;
  readonly taken: { readonly level: number; readonly before: number } | null;
}

export const NOTHING_GIVEN: GiveWay = { level: BARS_WHOLE, freed: [], taken: null };

/**
 * The next step for `free`, the room between the bars as they stand now: one more step while they
 * stand closer than `BARS_APART`, one back once what that step freed fits again with room to spare;
 * a step not yet measured never goes back.
 */
export function giveWayStep(now: GiveWay, free: number): GiveWay {
  let { freed } = now;
  if (now.taken !== null && now.taken.level === now.level) {
    freed = [...freed];
    (freed as Array<number | undefined>)[now.level] = Math.max(0, free - now.taken.before);
  }
  if (free < BARS_APART + 1 && now.level < NEW_FOLDED)
    return { level: now.level + 1, freed, taken: { level: now.level + 1, before: free } };
  const back = now.level > BARS_WHOLE ? freed[now.level] : undefined;
  const level =
    back !== undefined && free - back >= BARS_APART + 1 + SLACK ? now.level - 1 : now.level;
  return { level, freed, taken: null };
}

export function useBarsGiveWay(
  stage: HTMLElement | null,
  left: HTMLElement | null,
  right: HTMLElement | null,
): number {
  const [level, setLevel] = useState(BARS_WHOLE);
  const given = useRef(NOTHING_GIVEN);
  const read = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!stage || !left || !right) return;
    read.current = () => {
      // What the left bar holds is measured whole: held back to its room (`useLeftRoom`), what
      // runs past it lies over the right bar all the same.
      const free =
        right.getBoundingClientRect().left - (left.getBoundingClientRect().left + left.scrollWidth);
      given.current = giveWayStep(given.current, free);
      setLevel(given.current.level);
    };
    read.current();
    const observer = new ResizeObserver(() => read.current?.());
    // The bars' own boxes, and what they hold: a press come into a bar held to its room moves no box.
    const watch = () => {
      observer.disconnect();
      for (const each of [stage, left, right, ...left.children, ...right.children])
        observer.observe(each);
    };
    watch();
    const held = new MutationObserver(watch);
    held.observe(left, { childList: true });
    held.observe(right, { childList: true });
    return () => {
      observer.disconnect();
      held.disconnect();
      read.current = null;
    };
  }, [stage, left, right]);
  // A step that changed no bar's size is read again as it stands: the next may be needed.
  useLayoutEffect(() => {
    read.current?.();
  }, [level]);
  return level;
}
