/**
 * Close up, the part of a page in sight drawn sharp. Chrome draws a frame of another process at
 * most `FRAME_SHARPEST` times its own pixels and stretches it past that (remote_frame_view.cc,
 * UpdateCompositingScaleFactor clamps 0.25 to 5): at 6400 % words would stand a dozen times
 * stretched. Past it, the page in sight draws the piece in sight at the very pixels it stands at,
 * and the stage shows that piece over its live frame. Safari and Firefox draw a frame sharp at
 * any zoom (seen to 6400 %), and so does Chrome a frame of the canvas's own origin.
 */
import type { Box } from "@t3tools/shared/design/model";

import type { CanvasView } from "../designSession";

/** How many of its own pixels a frame of another process is drawn at most, per page pixel. */
export const FRAME_SHARPEST = 5;
/** Whether a page draws its piece here: where it can draw a picture of itself (HTML-in-Canvas). */
export const PIECES_DRAWN =
  typeof CanvasRenderingContext2D !== "undefined" &&
  "drawElementImage" in CanvasRenderingContext2D.prototype;
/** CSS px of the stage past each side a piece reaches, so a nudge finds it drawn there. */
export const PIECE_MARGIN = 32;

/** A part of a page to draw, in the page's CSS px, at `scale` device pixels per page pixel. */
export interface Piece {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
}

/**
 * The piece of a page the stage wants drawn at this view; null at a zoom its frame is drawn
 * sharp at, or out of sight. Its device pixels are whole pixels of the stage, from the first
 * pixel the page covers whole to the last: it lies exactly on the stage's grid, and a page's
 * own soft edge stays its frame's.
 */
export function pieceOf({
  view,
  box,
  stage,
  scale,
  sharpest,
}: {
  readonly view: CanvasView;
  /** Where the page stands on the canvas. */
  readonly box: Box;
  /** The stage's CSS size. */
  readonly stage: { readonly width: number; readonly height: number };
  /** Device pixels per CSS px. */
  readonly scale: number;
  /** The zoom up to which the browser draws the page's frame sharp itself. */
  readonly sharpest: number;
}): Piece | null {
  if (view.zoom <= sharpest) return null;
  const s = view.zoom * scale;
  const left = (view.x + box.x * view.zoom) * scale;
  const top = (view.y + box.y * view.zoom) * scale;
  const margin = PIECE_MARGIN * scale;
  const x0 = Math.max(Math.ceil(left), Math.floor(-margin));
  const y0 = Math.max(Math.ceil(top), Math.floor(-margin));
  const x1 = Math.min(Math.floor(left + box.width * s), Math.ceil(stage.width * scale + margin));
  const y1 = Math.min(Math.floor(top + box.height * s), Math.ceil(stage.height * scale + margin));
  if (x1 <= Math.max(x0, 0) || y1 <= Math.max(y0, 0)) return null;
  if (x0 >= stage.width * scale || y0 >= stage.height * scale) return null;
  return {
    x: (x0 - left) / s,
    y: (y0 - top) / s,
    width: (x1 - x0) / s,
    height: (y1 - y0) / s,
    scale: s,
  };
}
