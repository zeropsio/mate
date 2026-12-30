/**
 * Keeps the session's `live` pages (`liveScreens`) as the person works: what comes in hand goes
 * live at once; what the view brings near, once the view rests; the page under the pointer, once
 * the pointer rests on it.
 */
import { use, useEffect } from "react";

import {
  screenBox,
  type DesignSession,
  type DesignSessionState,
  type DesignSessionStore,
} from "../designSession";
import { FRAME_SHARPEST, PIECES_DRAWN, pieceOf } from "./closePiece";
import { CHOSEN_LIVE, liveScreens } from "./liveScreens";
import { showsEmptyBlocks } from "./emptyBlocks";
import { HandedFrames } from "../frame/ScreenFrame";
import type { PageStills } from "./pageStills";
import { PageStillsContext } from "./stillsContext";
import { pagesMovePreference } from "../designPreferences";
import { pagesMoving } from "./pageMoves";

/** The view holds this long before the pages it shows go live. */
const VIEW_RESTS_MS = 150;
/** A picture this much smaller than the pixels its page takes reads soft. */
const COARSE = 1.15;
/** The pointer rests this long on a page before it goes live. */
const POINTER_RESTS_MS = 200;

/** The pages in hand, most wanted first. */
function heldOf(state: DesignSession): ReadonlyArray<string> {
  const held: string[] = [];
  const { selection, editingText, drag } = state;
  if (editingText) held.push(editingText.screen);
  if (drag) {
    if ("screen" in drag) held.push(drag.screen);
    if (drag.kind === "move" && drag.drop) held.push(drag.drop.screen);
  }
  if (selection.kind === "nodes") held.push(selection.screen);
  if (selection.kind === "screens" && selection.screens.length <= CHOSEN_LIVE) {
    held.push(...selection.screens);
  }
  held.push(...state.woken, ...state.previewing);
  for (const hand of state.hands) held.push(hand.screen);
  // A frame waiting for its blocks to be drawn shows them by name only live.
  for (const screen of state.screens) if (showsEmptyBlocks(state, screen)) held.push(screen);
  return held.filter((screen) => state.screens.includes(screen));
}

/** Each page's share of the stage in sight. */
function seenOf(state: DesignSessionState): ReadonlyMap<string, number> {
  const { view, viewport } = state;
  const area = viewport.width * viewport.height;
  const seen = new Map<string, number>();
  if (area <= 0) return seen;
  for (const screen of state.screens) {
    const box = screenBox(state, screen);
    if (!box) continue;
    const left = Math.max(0, view.x + box.x * view.zoom);
    const top = Math.max(0, view.y + box.y * view.zoom);
    const right = Math.min(viewport.width, view.x + (box.x + box.width) * view.zoom);
    const bottom = Math.min(viewport.height, view.y + (box.y + box.height) * view.zoom);
    if (right > left && bottom > top) seen.set(screen, ((right - left) * (bottom - top)) / area);
  }
  return seen;
}

/** Pages in sight close up, past where their frames are drawn sharp: each draws its piece. */
function closeOf(state: DesignSessionState, seen: ReadonlyMap<string, number>) {
  if (state.view.zoom <= FRAME_SHARPEST) return [];
  const scale = window.devicePixelRatio || 1;
  return [...seen]
    .filter(([screen]) => {
      const box = screenBox(state, screen);
      return (
        box !== null &&
        pieceOf({
          view: state.view,
          box,
          stage: state.viewport,
          scale,
          sharpest: FRAME_SHARPEST,
        }) !== null
      );
    })
    .toSorted((a, b) => b[1] - a[1])
    .map(([screen]) => screen);
}

/** Pages in sight shown at more device pixels than their picture holds, the largest first. */
function coarseOf(
  state: DesignSessionState,
  seen: ReadonlyMap<string, number>,
  stills: PageStills | null,
): ReadonlyArray<string> {
  const scale = window.devicePixelRatio || 1;
  return [...seen]
    .filter(([screen]) => {
      const still = stills?.now(screen);
      const place = state.places.get(screen);
      return (
        still !== undefined &&
        place !== undefined &&
        place.width * state.view.zoom * scale > still.width * COARSE
      );
    })
    .toSorted((a, b) => b[1] - a[1])
    .map(([screen]) => screen);
}

export function useLiveScreens(store: DesignSessionStore) {
  const stills = use(PageStillsContext);
  // A design handed on has its folder's pictures and no sharper ones: a page shown larger than
  // its picture is drawn as its page.
  const handed = use(HandedFrames) !== null;
  useEffect(() => {
    /** Pages that have had a frame: one of them with no picture keeps it while in sight. */
    const framedOnce = new Set<string>();
    let resting: string | null = null;
    let viewTimer: ReturnType<typeof setTimeout> | undefined;
    let pointerTimer: ReturnType<typeof setTimeout> | undefined;
    let viewMoved = -Infinity;
    /** What the view and the pointer bring live waits until the view rests too. */
    const settleAtRest = () => {
      const waited = performance.now() - viewMoved;
      clearTimeout(viewTimer);
      if (waited >= VIEW_RESTS_MS) settle();
      else viewTimer = setTimeout(settleAtRest, VIEW_RESTS_MS - waited);
    };
    const settle = () => {
      const state = store.getState();
      for (const screen of state.framed) framedOnce.add(screen);
      const seen = seenOf(state);
      const moves = pagesMoving(state, pagesMovePreference.read());
      state.setLive(
        liveScreens({
          held: heldOf(state),
          // In sight with no picture at all, or framed with none of it as it is now (an old one,
          // or it changes still), one whose picture could not be made, or something in it moves
          // and may move now (`pagesMoving`): a picture would stand still, or for another page. A
          // page with an old picture and no frame shows that picture until its new one comes. The
          // largest first.
          unpictured: [...seen]
            .filter(
              ([screen]) =>
                (state.moving.has(screen) && moves.has(screen)) ||
                (stills === null
                  ? framedOnce.has(screen)
                  : (stills.isNow(screen) === false &&
                      (stills.now(screen) === undefined || state.framed.includes(screen))) ||
                    stills.failed(screen)),
            )
            .toSorted((a, b) => b[1] - a[1])
            .map(([screen]) => screen),
          coarse: handed ? coarseOf(state, seen, stills) : PIECES_DRAWN ? closeOf(state, seen) : [],
          resting: resting !== null && state.screens.includes(resting) ? resting : null,
          seen,
          before: state.live,
        }),
      );
    };
    settle();
    const stop = store.subscribe((state, before) => {
      if (
        state.selection !== before.selection ||
        state.editingText !== before.editingText ||
        state.drag !== before.drag ||
        state.hands !== before.hands ||
        state.woken !== before.woken ||
        state.previewing !== before.previewing ||
        state.moving !== before.moving ||
        state.screens !== before.screens ||
        state.working !== before.working ||
        (state.working && state.files !== before.files)
      ) {
        settle();
      }
      if (
        state.view !== before.view ||
        state.viewport !== before.viewport ||
        state.places !== before.places ||
        state.heights !== before.heights
      ) {
        // Before the canvas stands, its pages are chosen as it is aimed: nobody moves it yet.
        if (state.shown) {
          viewMoved = performance.now();
          settleAtRest();
        } else settle();
      }
      const pointed = state.hover?.screen ?? null;
      if (pointed !== (before.hover?.screen ?? null)) {
        clearTimeout(pointerTimer);
        resting = null;
        if (pointed !== null) {
          pointerTimer = setTimeout(() => {
            resting = pointed;
            settleAtRest();
          }, POINTER_RESTS_MS);
        }
      }
    });
    // A picture that comes lets a page that kept its frame for want of one go back to it.
    const stopStills = stills?.subscribe(() => settleAtRest());
    const stopPreference = pagesMovePreference.subscribe(settle);
    return () => {
      stop();
      stopStills?.();
      stopPreference();
      clearTimeout(viewTimer);
      clearTimeout(pointerTimer);
    };
  }, [handed, stills, store]);
}
