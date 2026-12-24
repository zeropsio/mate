import { expect, it } from "vite-plus/test";

import { pieceOf } from "./closePiece";

const stage = { width: 1000, height: 600 };
const page = { x: 10, y: 0, width: 1440, height: 900 };

// witness: apps/web/src/components/zerops/designs/stage/closePiece.ts | const x0 = Math.max(Math.ceil(left), Math.floor(-margin)); → const x0 = Math.max(Math.floor(left), Math.floor(-margin));
it("STG-PIECE: Past the zoom a frame is drawn sharp at, a page in sight draws the piece in sight and a margin, from its first whole device pixel, at zoom × device pixels; none at that zoom or under, none out of sight; breaks: a piece begun on a pixel the page covers only in part lies off the stage's grid", () => {
  // At 500 % the browser draws the frame sharp itself.
  expect(
    pieceOf({ view: { x: -100.25, y: -50, zoom: 5 }, box: page, stage, scale: 2, sharpest: 5 }),
  ).toBeNull();
  // At 800 % on a 2x screen: the page begins at device pixel −40.5, so its piece at −40; the
  // margin is 32 CSS px (64 device px) past each side of the stage.
  expect(
    pieceOf({ view: { x: -100.25, y: -50, zoom: 8 }, box: page, stage, scale: 2, sharpest: 5 }),
  ).toEqual({ x: 0.03125, y: 2.25, width: 131.5, height: 83, scale: 16 });
  // The page's right edge in sight: the piece ends at its last whole pixel.
  expect(
    pieceOf({
      view: { x: -700, y: 0, zoom: 8 },
      box: { x: 0, y: 0, width: 100, height: 50 },
      stage,
      scale: 1,
      sharpest: 5,
    }),
  ).toEqual({ x: 83.5, y: 0, width: 16.5, height: 50, scale: 8 });
  // Out of sight: nothing to draw.
  expect(
    pieceOf({
      view: { x: 0, y: 0, zoom: 8 },
      box: { x: 2000, y: 0, width: 100, height: 50 },
      stage,
      scale: 2,
      sharpest: 5,
    }),
  ).toBeNull();
});
