/**
 * One person's hand on this canvas: their pointer's path as their words bring it, played back
 * frame by frame (`handPlayback`) for everything that moves with it (the pointer, what they
 * carry), on one clock. It runs a frame loop only while there is path to play, and none in a
 * hidden page; with less motion it stands at each newest point at once. Nothing here renders.
 */
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { pathOf, type RoomPointer } from "~/zerops/designs/designRoom";

import { hearPath, playedOut, playNewest, stepPlayback, type HandPlayback } from "./handPlayback";

/** A gap this long in a path its hand said is the hand standing still: one a frame while it moves. */
const STILL_MS = 100;
/**
 * A pointer said without its path (a tab of an older web) is timed by its arrival, about every
 * 50 ms while it moves: a longer silence is the hand standing still.
 */
const STILL_HEARD_MS = 150;

export interface PersonHand {
  /** Takes in the pointer as the person said it last; null: they left the canvas. */
  readonly hear: (
    pointer: RoomPointer | null,
    placeOf: (screen: string) => { readonly x: number; readonly y: number } | undefined,
  ) => void;
  /** Called with where the hand stands each time it moves, null once it left the canvas. */
  readonly listen: (listener: (at: { x: number; y: number } | null) => void) => () => void;
  /** Where it stands now, in the world; null while it is not on the canvas. */
  readonly at: () => { x: number; y: number } | null;
  /** Where the playback is on the hand's clock, and the newest time it knows; null off the canvas. */
  readonly clock: () => { readonly play: number; readonly newest: number } | null;
  readonly stop: () => void;
}

export function personHand(): PersonHand {
  let playback: HandPlayback | null = null;
  let at: { x: number; y: number } | null = null;
  /** The last pointer said without a path, to hear only its moves. */
  let heardBare: RoomPointer | null = null;
  let frame = 0;
  const listeners = new Set<(at: { x: number; y: number } | null) => void>();
  const tell = (next: { x: number; y: number } | null) => {
    at = next;
    for (const listener of listeners) listener(next);
  };
  const tick = (now: number) => {
    frame = 0;
    if (!playback) return;
    tell(stepPlayback(playback, now));
    if (!playedOut(playback)) frame = requestAnimationFrame(tick);
  };
  const stop = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  };
  return {
    hear: (pointer, placeOf) => {
      if (pointer === null) {
        stop();
        playback = null;
        heardBare = null;
        tell(null);
        return;
      }
      const place = placeOf(pointer.s);
      if (!place) return;
      const now = performance.now();
      let path = pathOf(pointer);
      const bare = path.length === 0;
      if (bare) {
        if (
          heardBare &&
          heardBare.s === pointer.s &&
          heardBare.x === pointer.x &&
          heardBare.y === pointer.y
        )
          return;
        heardBare = pointer;
        path = [{ t: now, x: pointer.x, y: pointer.y }];
      }
      const world = path.map((point) => ({
        t: point.t,
        x: place.x + point.x,
        y: place.y + point.y,
      }));
      const first = playback === null;
      playback = hearPath(playback, world, now, bare ? STILL_HEARD_MS : STILL_MS, bare);
      if (!playback) return;
      if (first || prefersReducedMotion()) {
        stop();
        tell(playNewest(playback));
        return;
      }
      if (!frame && !playedOut(playback)) frame = requestAnimationFrame(tick);
    },
    listen: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    at: () => at,
    clock: () =>
      playback === null ? null : { play: playback.play, newest: playback.points.at(-1)!.t },
    stop,
  };
}
