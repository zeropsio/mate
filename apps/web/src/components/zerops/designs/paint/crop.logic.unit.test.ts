import { expect, it } from "vite-plus/test";

import { cropMovedTo, readCrop, writeCrop } from "./crop.logic";

// witness: apps/web/src/components/zerops/designs/paint/crop.logic.ts | const keep = 1 - 1 / zoom; → const keep = 1 - zoom;
it("PNT-CROP: A crop draws the picture larger around a point and clips it back to its own box, and reads back from what the page computes", () => {
  expect(writeCrop({ zoom: 2, x: 0.25, y: 0.5 })).toEqual({
    "object-fit": "cover",
    scale: "2",
    "transform-origin": "25% 50%",
    "clip-path": "inset(25% 37.5% 25% 12.5%)",
  });
  expect(readCrop("2", "120px 200px", { width: 480, height: 400 })).toEqual({
    zoom: 2,
    x: 0.25,
    y: 0.5,
  });
  expect([
    readCrop("none", "50% 50%", { width: 1, height: 1 }),
    writeCrop(null)["clip-path"],
  ]).toEqual([null, null]);
});

// witness: apps/web/src/components/zerops/designs/paint/crop.logic.ts | x: clamp(left / (box.width * (1 - crop.zoom)), 0, 1), → x: clamp(left / box.width, 0, 1),
it("PNT-CROPMOVE: Moving a cropped picture keeps the box covered: it stops where an edge of the picture meets the box's", () => {
  const box = { width: 400, height: 200 };
  expect(cropMovedTo({ zoom: 2, x: 0.5, y: 0.5 }, box, -100, -50)).toEqual({
    zoom: 2,
    x: 0.25,
    y: 0.25,
  });
  expect(cropMovedTo({ zoom: 2, x: 0.5, y: 0.5 }, box, 80, -500)).toEqual({ zoom: 2, x: 0, y: 1 });
});
