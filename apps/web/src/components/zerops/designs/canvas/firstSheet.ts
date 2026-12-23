/**
 * The blank page an empty design shows, where its first screen will stand: in the middle of the
 * canvas the columns leave free. One place for it, because three things stand by it: what the page
 * says, the pointers of those about to draw, waiting on it under the words, and the first screen
 * itself, which takes the page's very place when it comes.
 */
import type { Box } from "@t3tools/shared/design/model";

import type { CanvasView, DesignSession } from "../designSession";

const WIDTH_PX = 640;
const SHAPE = 10 / 16;
/** Free round it, and the room the tools at the canvas's foot take. */
const ROUND_PX = 24;
const FOOT_PX = 96;
/** From the page's top to the words, while its Mate starts, as a share of its height. */
const WORDS_AT = 0.24;
/** From the words' top to the first pointer, and from one pointer to the next. */
const WORDS_PX = 100;
const NEXT_PX = 44;
/** Half of what a pointer and its plate usually take: the column of them stands in the middle. */
const COLUMN_HALF_PX = 84;

export interface FirstSheetPlace {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  /** From the page's top to its words, while its Mate starts. */
  readonly words: number;
}

/** Nothing is drawn yet: no page at all, or a new design's one page with nothing on it. */
export function nothingDrawn(s: Pick<DesignSession, "screens" | "tree">): boolean {
  const [only, ...more] = s.screens;
  if (only === undefined) return true;
  if (more.length > 0) return false;
  const tree = s.tree(only);
  return tree !== null && (tree.nodes.get(tree.body)?.children.length ?? 0) === 0;
}

type Room = Pick<DesignSession, "viewport" | "insetLeft" | "insetRight">;
type Standing = Room & Pick<DesignSession, "screens" | "places" | "heights" | "view">;

/** The blank page's place while the design has no page of its own, in the stage's pixels. */
function placeInRoom(room: Room): Omit<FirstSheetPlace, "words"> {
  const free = room.viewport.width - room.insetLeft - room.insetRight;
  const width = Math.max(200, Math.min(WIDTH_PX, free - ROUND_PX * 2));
  const height = width * SHAPE;
  return {
    left: Math.round(room.insetLeft + (free - width) / 2),
    top: Math.round(Math.max(ROUND_PX, (room.viewport.height - FOOT_PX + ROUND_PX - height) / 2)),
    width: Math.round(width),
    height: Math.round(height),
  };
}

/**
 * Where the blank page stands, in the stage's pixels: a new design's one empty page is that page,
 * and the words stand on it wherever the view shows it.
 */
export function firstSheetPlace(s: Standing): FirstSheetPlace {
  const only = s.screens[0];
  const page = only === undefined ? undefined : s.places.get(only);
  const at =
    page === undefined
      ? placeInRoom(s)
      : {
          left: s.view.x + page.x * s.view.zoom,
          top: s.view.y + page.y * s.view.zoom,
          width: page.width * s.view.zoom,
          height: (s.heights.get(only ?? "") ?? page.height) * s.view.zoom,
        };
  return { ...at, words: Math.round(at.height * WORDS_AT) };
}

/**
 * The view that opens a design on its first page: the page takes the blank page's very place, so
 * nothing moves as it comes. One too tall to be seen whole there opens as any page does (`fit`).
 */
export function firstPageView(room: Room, page: Box, fit: CanvasView): CanvasView {
  const place = placeInRoom(room);
  const zoom = place.width / page.width;
  return fit.zoom <= zoom
    ? fit
    : { zoom, x: place.left - page.x * zoom, y: place.top - page.y * zoom };
}

/** Where the pointer waiting as the `index`th stands on it, in the stage's pixels. */
export function waitingOnSheet(place: FirstSheetPlace, index: number): { x: number; y: number } {
  return {
    x: place.left + place.width / 2 - COLUMN_HALF_PX,
    y: place.top + place.words + WORDS_PX + index * NEXT_PX,
  };
}
