import { expect, it } from "vite-plus/test";

import { maskStyle } from "./masks";

const group = { x: 100, y: 50, width: 400, height: 300 };

// witness: apps/web/src/components/zerops/designs/paint/masks.ts | const right = group.width - (x + width); → const right = group.width - width;
it("PNT-MASK: A mask clips its group to the shape's own box and corners, an ellipse when its corners meet, or a picture's outline at its place", () => {
  expect(
    maskStyle(
      { kind: "shape", box: { x: 120, y: 80, width: 200, height: 100 }, radius: 12 },
      group,
    ),
  ).toEqual({
    "clip-path": "inset(30px 180px 170px 20px round 12px)",
  });
  expect(
    maskStyle(
      { kind: "shape", box: { x: 100, y: 50, width: 200, height: 200 }, radius: 999 },
      group,
    ),
  ).toEqual({
    "clip-path": "ellipse(100px 100px at 100px 100px)",
  });
  expect(
    maskStyle(
      { kind: "picture", file: "assets/star.png", box: { x: 150, y: 60, width: 80, height: 40 } },
      group,
    ),
  ).toEqual({
    "mask-image": "url(assets/star.png)",
    "mask-size": "80px 40px",
    "mask-position": "50px 10px",
    "mask-repeat": "no-repeat",
  });
});
