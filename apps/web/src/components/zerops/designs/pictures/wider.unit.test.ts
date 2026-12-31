import { expect, it } from "vite-plus/test";

import { boxFitEdits } from "@t3tools/shared/design/pictures";
import { readScreen } from "@t3tools/shared/design/tree";

import { widerFit, widerShapes } from "./pictures.logic";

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

// witness: apps/web/src/components/zerops/designs/pictures/pictures.logic.ts |   const width = Math.round(Math.min(box.height * ratioValue(ratio), room)); →   const width = Math.round(box.height * ratioValue(ratio));
it("PIC-WIDER-BOX: The box takes a wider picture's shape in the same change: it keeps its height and grows in width as far as its place lets it, past that it gives up height, and one that fills its place (w-full) keeps its width and gives up height, whatever held its height before; breaks: the wider picture is cropped back to the old view in a box of the old size", () => {
  // Fern's photo, 600 by 400, with the page's 1280 beside it: 933 wide, as tall as it was.
  expect(widerFit({ width: 600, height: 400 }, 1280, "21:9")).toEqual({
    ratio: "21:9",
    width: 933,
  });
  // Jade's banner, 1200 by 640, 1240 of room: as wide as the room, lower.
  expect(widerFit({ width: 1200, height: 640 }, 1240, "21:9")).toEqual({
    ratio: "21:9",
    width: 1240,
  });
  // A w-full box fills its place: its width stays, it gives up height.
  expect(widerFit({ width: 1280, height: 682 }, 1280, "21:9")).toEqual({ ratio: "21:9" });
  // Its height follows its width from then on, whatever held it: a height or an aspect class.
  const page = readScreen(
    `<body class="relative w-[1280px]"><img class="w-full aspect-[15/8] object-cover" src="assets/fern.png"><img class="w-[600px] h-[400px]" src="assets/jade.png"></body>`,
  );
  const [full, fixed] = [...page.nodes.values()].filter((node) => node.tag === "img");
  expect(boxFitEdits(full!, { ratio: "21:9" })).toEqual([
    { kind: "style", nodes: [full!.id], set: { "aspect-ratio": "21 / 9", height: "auto" } },
  ]);
  expect(boxFitEdits(fixed!, { ratio: "21:9", width: 933 })).toEqual([
    {
      kind: "style",
      nodes: [fixed!.id],
      set: { "aspect-ratio": "21 / 9", height: "auto", width: "933px" },
    },
  ]);
});
