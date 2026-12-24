/**
 * What the drawing hand's aids (rulers, guides, layout grids) read of the canvas: the page they
 * count from, the extent marked on the rulers, the ruler's steps. Pure, over the session.
 */
import type { Box, PageGuides, Point } from "@t3tools/shared/design/model";

import { screenBox, type DesignSessionState } from "../../designSession";
import { NO_LINES, unionOf, type SnapLines } from "../geometry";
import { layoutGuidesShown } from "./aidsShown";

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

const NO_GUIDES: PageGuides = { x: [], y: [] };

/** A screen's guides, as its design keeps them. */
export const guidesOf = (state: DesignSessionState, screen: string): PageGuides =>
  state.manifest.guides[screen] ?? NO_GUIDES;

/**
 * What an edge drawn, moved or resized on `screen` snaps to besides its neighbours: the page's
 * guides, while they show.
 */
export function snapLinesOf(state: DesignSessionState, screen: string): SnapLines {
  if (!layoutGuidesShown.read()) return NO_LINES;
  return guidesOf(state, screen);
}

/**
 * A point drawn with a tool, in the world's pixels, met with a line of the page it stands on
 * within `within` on each axis, as an edge moved is.
 */
export function snapPointOf(state: DesignSessionState, point: Point, within: number): Point {
  for (const screen of state.screens) {
    const box = screenBox(state, screen);
    if (
      !box ||
      point.x < box.x ||
      point.y < box.y ||
      point.x > box.x + box.width ||
      point.y > box.y + box.height
    )
      continue;
    const lines = snapLinesOf(state, screen);
    const nearest = (value: number, candidates: ReadonlyArray<number>) =>
      candidates.reduce(
        (best, line) => (Math.abs(line - value) < Math.abs(best - value) ? line : best),
        Number.POSITIVE_INFINITY,
      );
    const x = nearest(point.x - box.x, lines.x);
    const y = nearest(point.y - box.y, lines.y);
    return {
      x: Math.abs(x - (point.x - box.x)) <= within ? box.x + x : point.x,
      y: Math.abs(y - (point.y - box.y)) <= within ? box.y + y : point.y,
    };
  }
  return point;
}
