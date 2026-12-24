/**
 * What the drawing hand's aids (rulers, guides, layout grids) read of the canvas: the page they
 * count from, the extent marked on the rulers, the ruler's steps. Pure, over the session.
 */
import type { Box } from "@t3tools/shared/design/model";

import { screenBox, type DesignSessionState } from "../../designSession";
import { unionOf } from "../geometry";

/** A ruler's width across, in the stage's pixels. */
export const RULER = 20;

/** The least room between two numbers of a ruler, in the stage's pixels. */
const NUMBERS_APART = 64;

/**
 * The step between a ruler's numbers at `zoom`, in page pixels: 1, 2 or 5 times a power of ten,
 * the least that keeps them `NUMBERS_APART` apart.
 */
export function rulerStep(zoom: number): number {
  const least = NUMBERS_APART / zoom;
  let power = 10 ** Math.floor(Math.log10(least));
  for (;;) {
    for (const times of [1, 2, 5]) if (power * times >= least) return Math.max(1, power * times);
    power *= 10;
  }
}

/** The page the rulers count from: the one whose element or which itself is chosen; else none. */
export function pageInHand(state: DesignSessionState): string | null {
  const { selection } = state;
  if (selection.kind === "nodes") return selection.screen;
  if (selection.kind === "screens") return selection.screens[0] ?? null;
  return null;
}

/** What is chosen, as it stands now (a drag in hand moves it), in the world's pixels. */
export function extentInHand(state: DesignSessionState): Box | null {
  const { selection, drag } = state;
  if (selection.kind === "screens") {
    const boxes = selection.screens.flatMap((screen) => screenBox(state, screen) ?? []);
    const union = unionOf(boxes);
    if (!union || drag?.kind !== "screens") return union;
    return { ...union, x: union.x + drag.by.x, y: union.y + drag.by.y };
  }
  if (selection.kind !== "nodes") return null;
  const place = state.places.get(selection.screen);
  if (!place) return null;
  if (drag?.kind === "resize" && drag.screen === selection.screen) {
    return { ...drag.box, x: drag.box.x + place.x, y: drag.box.y + place.y };
  }
  const boxes = state.boxes.get(selection.screen);
  if (!boxes) return null;
  const union = unionOf(selection.nodes.flatMap((node) => boxes[node] ?? []));
  if (!union) return null;
  const by = drag?.kind === "move" && drag.screen === selection.screen ? drag.by : { x: 0, y: 0 };
  return { ...union, x: union.x + place.x + by.x, y: union.y + place.y + by.y };
}
