import { expect, it } from "vite-plus/test";

import { lineFrom, placesUnder } from "./markerLines";

// witness: apps/web/src/components/zerops/designs/canvas/markerLines.ts |     if (Math.hypot(last.x - first.x, last.y - first.y) < around / 8) { →     if (first === last) {
it("CNV-DRAWN-ABOUT: A loop is about what it goes round, a line about what it runs over and where its ends are; breaks: three cards circled name only what the ink touches", () => {
  const loop = [0, 0, 300, 0, 300, 200, 0, 200, 4, 6];
  const inside = placesUnder([loop]);
  expect(inside.some(({ x, y }) => Math.abs(x - 150) < 1 && Math.abs(y - 100) < 1)).toBe(true);
  expect(inside.every(({ x, y }) => x > 0 && x < 300 && y > 0 && y < 200)).toBe(true);
  const arrow = placesUnder([[0, 0, 100, 40, 400, 90]]);
  expect(arrow).toContainEqual({ x: 0, y: 0 });
  expect(arrow).toContainEqual({ x: 400, y: 90 });
});

// witness: apps/web/src/components/zerops/designs/canvas/markerLines.ts |     if (from > far) { →     if (from < far) {
it("CNV-DRAWN-THIN: A drawn line keeps its bends and drops the points between them, so a drawing stays small in the design's file; breaks: a corner drawn is saved as a straight line", () => {
  const down = Array.from({ length: 50 }, (_, at) => ({ x: 100, y: 100 + at * 4 }));
  const across = Array.from({ length: 50 }, (_, at) => ({ x: 100 + at * 4, y: 296 }));
  expect(lineFrom([...down, ...across], { x: 100, y: 100 }, 1)).toEqual([0, 0, 0, 196, 196, 196]);
});
