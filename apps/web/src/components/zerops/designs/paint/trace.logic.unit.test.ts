import { expect, it } from "vite-plus/test";

import { trace } from "./trace.logic";

/** A 6 × 6 white picture with a red 2 × 2 square at (2, 1). */
const squareOnWhite = () => {
  const data = new Uint8ClampedArray(6 * 6 * 4).fill(255);
  for (const [x, y] of [
    [2, 1],
    [3, 1],
    [2, 2],
    [3, 2],
  ] as const) {
    const at = (y * 6 + x) * 4;
    data[at + 1] = 0;
    data[at + 2] = 0;
  }
  return { width: 6, height: 6, data };
};

// witness: apps/web/src/components/zerops/designs/paint/trace.logic.ts | if (!at(x + 1, y)) edge([x + 1, y], [x + 1, y + 1]); → if (!at(x + 1, y)) edge([x + 1, y], [x + 1, y]);
it("PNT-TRACE: A picture turns into one shape per colour, the largest first, each outlined around its own pixels", () => {
  const traced = trace(squareOnWhite(), { colors: 2, tolerance: 0.5 });
  expect(traced.shapes.map((shape) => [shape.color, shape.area])).toEqual([
    ["#ffffff", 32],
    ["#ff0000", 4],
  ]);
  // Its outline turns at the square's four corners, each a curve between its sides' midpoints.
  const corners = [...(traced.shapes[1]?.d.matchAll(/Q(\d+) (\d+)/gu) ?? [])].map(
    (match) => `${match[1]},${match[2]}`,
  );
  expect(corners.toSorted()).toEqual(["2,1", "2,3", "4,1", "4,3"]);
  // The white keeps the square as its hole: an outer loop and an inner one.
  expect(traced.shapes[0]?.d.split("M").length).toBe(3);
  expect(traced.shapes[1]?.d.startsWith("M")).toBe(true);
});
