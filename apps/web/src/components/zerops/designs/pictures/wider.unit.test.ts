import { expect, it } from "vite-plus/test";

import { widerShapes } from "./pictures.logic";

const ROUTER = ["1:1", "3:2", "2:3", "4:3", "3:4", "16:9", "9:16"];
const OPENAI = [...ROUTER, "21:9", "3:1"];

// witness: apps/web/src/components/zerops/designs/pictures/pictures.logic.ts |     .filter((ratio) => ratioValue(ratio) > boxRatio * 1.01) →     .filter((ratio) => ratioValue(ratio) > 0)
it("PIC-WIDER-SHAPES: A wider picture is offered only at the model's shapes wider than its box, the narrowest first, and none where the model makes nothing wider, so nothing of the box's own shape is ever paid for; breaks: Make it wider in a 1200 by 640 box is made at 16:9 and comes back as it was", () => {
  expect(widerShapes(ROUTER, 1200 / 640)).toEqual([]);
  expect(widerShapes(OPENAI, 1200 / 640)).toEqual(["21:9", "3:1"]);
  expect(widerShapes([...OPENAI].reverse(), 4 / 3)).toEqual(["3:2", "16:9", "21:9", "3:1"]);
  // A box of 16:9 already: 16:9 is no wider.
  expect(widerShapes(OPENAI, 1792 / 1008)).toEqual(["21:9", "3:1"]);
});
