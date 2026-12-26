/**
 * The one owner of the canvas's top edge: its two corner bars and, between them, the notice of new
 * pages out of view, placed from their real widths so that nothing there ever lies over anything
 * else. When the bars would touch, they give way, decided once for both from how far apart they
 * stand, what they hold measured whole (what runs past a bar's own room counts): first the zoom's
 * number goes behind the bar's dots, then the design's standing keeps its mark without its words,
 * then the faces at work and the people here fold to one face and how many more, then the left bar
 * folds as on a narrow canvas (its pages but Layers, and forward, behind its More), then people and
 * Mates stand as one face, whoever draws now, and how many more; where even then they would touch
 * (a phone's width under a finger), the view's bar stands under the corner bar. Each comes back
 * once there is room for what it took, never earlier, so nothing flickers at an edge. The notice
 * stands between the bars where it has room whole; else it stands on its own under them, centred
 * on the canvas, in its words: a thing to press is never squeezed to a number nobody can read.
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
/** The left bar folds as on a narrow canvas: its pages but Layers, and forward, behind its More. */
export const BAR_FOLDED = 4;
/** People and Mates stand as one face, whoever draws now, and how many more. */
export const ALL_FOLDED = 5;
/** The view's bar stands under the corner bar, at its own edge: beside it nothing would fit. */
export const BARS_STACKED = 6;

/** How far given way the bars are, for each part of them that gives way. */
export const BarGiveWay = createContext(BARS_WHOLE);

/** The corner bars, and the notice between them, stand at least this far apart. */
export const BARS_APART = 8;
/** What a step back must leave free beyond its own width: an edge never flickers. */
const SLACK = 4;
/** How far under the bars the notice stands when it has no room between them. */
const NOTICE_UNDER = 8;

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
    // Stacked, no bar moved sideways: it freed nothing beside, and going back moves nothing beside
    // either, so it needs no room to spare.
    (freed as Array<number | undefined>)[now.level] =
      now.level === BARS_STACKED ? 0 : Math.max(0, free - now.taken.before);
  }
  if (free < BARS_APART + 1 && now.level < BARS_STACKED)
    return { level: now.level + 1, freed, taken: { level: now.level + 1, before: free } };
  const back = now.level > BARS_WHOLE ? freed[now.level] : undefined;
  const spare = now.level === BARS_STACKED ? 0 : SLACK;
  const level =
    back !== undefined && free - back >= BARS_APART + 1 + spare ? now.level - 1 : now.level;
  return { level, freed, taken: null };
}

/**
 * Where the notice stands: between the bars where it fits whole with room on both sides (to come
 * back there, a little more, so it never flickers at an edge), else under them.
 */
export function noticePlace(input: {
  /** The room between the bars as they stand. */
  readonly free: number;
  /** The notice's own width, in its words. */
  readonly width: number;
  readonly was: "between" | "under" | null;
}): "between" | "under" {
  const need = input.width + 2 * BARS_APART + (input.was === "under" ? SLACK : 0);
  return input.free >= need ? "between" : "under";
}

/** The notice's place in the stage, and whether it glides there (it stood somewhere already). */
export interface NoticeSpot {
  readonly x: number;
  readonly y: number;
  readonly glides: boolean;
}

/** The stage's edges of what floats over it, for a notice centred in the room between them. */
export interface StageRoom {
  readonly left: number;
  readonly right: number;
}

export function useBarsGiveWay(
  stage: HTMLElement | null,
  left: HTMLElement | null,
  right: HTMLElement | null,
  notice: HTMLElement | null,
  /** The stage's room between what floats over its edges, where the notice centres under. */
  room: StageRoom,
): { readonly level: number; readonly notice: NoticeSpot | null } {
  const [level, setLevel] = useState(BARS_WHOLE);
  const [spot, setSpot] = useState<NoticeSpot | null>(null);
  const given = useRef(NOTHING_GIVEN);
  const placed = useRef<"between" | "under" | null>(null);
  const roomNow = useRef(room);
  const read = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!stage || !left || !right) return;
    read.current = () => {
      const at = stage.getBoundingClientRect();
      // What the left bar holds is measured whole: held back to its room (`useLeftRoom`), what
      // runs past it lies over the right bar all the same.
      const leftBox = left.getBoundingClientRect();
      const leftEnd = leftBox.left + left.scrollWidth;
      const rightBox = right.getBoundingClientRect();
      const free = rightBox.left - leftEnd;
      given.current = giveWayStep(given.current, free);
      setLevel(given.current.level);
      const width = notice?.scrollWidth ?? 0;
      if (notice === null || width === 0) {
        placed.current = null;
        setSpot(null);
        return;
      }
      const place = noticePlace({ free, width, was: placed.current });
      const glides = placed.current !== null;
      placed.current = place;
      const { left: from, right: to } = roomNow.current;
      const next =
        place === "between"
          ? {
              x: Math.round(leftEnd - at.left + BARS_APART),
              // On the bars' middle line, whatever its own height.
              y: Math.round(leftBox.top - at.top + (leftBox.height - notice.offsetHeight) / 2),
            }
          : {
              x: Math.round(from + (to - from - width) / 2),
              y: Math.round(Math.max(leftBox.bottom, rightBox.bottom) - at.top + NOTICE_UNDER),
            };
      setSpot((was) =>
        was !== null && was.x === next.x && was.y === next.y ? was : { ...next, glides },
      );
    };
    read.current();
    const observer = new ResizeObserver(() => read.current?.());
    const holders = notice === null ? [left, right] : [left, right, notice];
    // The bars' own boxes and the notice's, and what they hold: a press come into a bar held to
    // its room moves no box.
    const watch = () => {
      observer.disconnect();
      for (const each of [stage, ...holders, ...holders.flatMap((one) => [...one.children])])
        observer.observe(each);
    };
    watch();
    const held = new MutationObserver(() => {
      watch();
      read.current?.();
    });
    for (const one of holders) held.observe(one, { childList: true });
    return () => {
      observer.disconnect();
      held.disconnect();
      read.current = null;
    };
  }, [stage, left, right, notice]);
  // A step that changed no bar's size is read again as it stands: the next may be needed.
  useLayoutEffect(() => {
    read.current?.();
  }, [level]);
  // What floats over the stage's edges came or went: the notice under the bars centres anew.
  useLayoutEffect(() => {
    roomNow.current = { left: room.left, right: room.right };
    read.current?.();
  }, [room.left, room.right]);
  return { level, notice: spot };
}
