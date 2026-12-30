/**
 * Which pages move: a page in hand (the pointer on it, it or something in it chosen, typed in or
 * dragged in) moves; with "Let pages move" (`pagesMovePreference`) every page near the view does
 * too. Every other page stands still: as its picture where it has no frame, held where it has one
 * (`frame/runtime.ts`'s `sleep`), and costs nothing. A page an agent writes in stands still too and
 * shows each write. Play, a shared page and an export are not the canvas: there everything moves.
 */
import { screenBox, type DesignSessionState } from "../designSession";
import { CHOSEN_LIVE } from "./liveScreens";

/** The pages in hand. */
export function inHandOf(state: DesignSessionState): ReadonlyArray<string> {
  const { selection, editingText, drag, hover } = state;
  const held: string[] = [];
  if (hover) held.push(hover.screen);
  if (editingText) held.push(editingText.screen);
  if (drag && "screen" in drag) held.push(drag.screen);
  if (selection.kind === "nodes")
    held.push(selection.screen, ...(selection.also ?? []).map((page) => page.screen));
  if (selection.kind === "screens" && selection.screens.length <= CHOSEN_LIVE)
    held.push(...selection.screens);
  return held;
}

/** Pages within one viewport of the view on every side: they wake before they come into view. */
export function nearOf(state: DesignSessionState): ReadonlyArray<string> {
  const { view, viewport } = state;
  const left = -view.x / view.zoom - viewport.width / view.zoom;
  const top = -view.y / view.zoom - viewport.height / view.zoom;
  const right = left + (viewport.width * 3) / view.zoom;
  const bottom = top + (viewport.height * 3) / view.zoom;
  return state.screens.filter((screen) => {
    const box = screenBox(state, screen);
    return (
      box !== null &&
      box.x <= right &&
      box.x + box.width >= left &&
      box.y <= bottom &&
      box.y + box.height >= top
    );
  });
}

/** The pages that move now. */
export function pagesMoving(state: DesignSessionState, letMove: boolean): ReadonlySet<string> {
  return new Set([...inHandOf(state), ...(letMove ? nearOf(state) : [])]);
}
