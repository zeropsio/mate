import { expect, it } from "vite-plus/test";

import { lieOf } from "./geometry";

// witness: apps/web/src/components/zerops/designs/canvas/geometry.ts |   const row = spread("x") > spread("y"); →   const row = false;
it("CNV-LIE: Things wrapped in a layout keep how they lie: side by side they become a row, one under another a column, with the room that stood between them as the gap; breaks: three links in a line turn into a column eight pixels apart, and the person sets direction and gap by hand each time", () => {
  const link = (x: number, y: number, width = 60) => ({ x, y, width, height: 20 });
  expect(lieOf([link(0, 0), link(84, 2), link(168, 0)])).toEqual({ direction: "row", gap: 24 });
  expect(lieOf([link(0, 96, 300), link(0, 0, 200), link(0, 40, 120)])).toEqual({
    direction: "column",
    gap: 20,
  });
  // Lying over each other they have no room between them, never less than none.
  expect(lieOf([link(0, 0), link(30, 0)])).toEqual({ direction: "row", gap: 0 });
  expect(lieOf([link(5, 5)])).toEqual({ direction: "column", gap: 0 });
});
