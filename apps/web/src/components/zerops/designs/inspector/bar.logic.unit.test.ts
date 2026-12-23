import { expect, it } from "vite-plus/test";

import { BAR_MOST, barKindOf, barRowOf, barRowsOf, type BarFacts, type BarKind } from "./bar.logic";

const one: BarFacts = {
  selection: "elements",
  count: 1,
  use: false,
  words: false,
  picture: false,
  stacks: false,
};

// witness: apps/web/src/components/zerops/designs/inspector/bar.logic.ts | if (facts.use) return "use"; → if (facts.use && !facts.words) return "use";
it("INS-BAR-KIND: What is in hand is one kind for the bar: a screen, several things, a use of a component before what it holds, words, a picture, a thing that stacks its own, else a box; nothing and a component's own card have no bar.", () => {
  const table: ReadonlyArray<readonly [BarFacts, BarKind | null]> = [
    [{ ...one, selection: "none", count: 0 }, null],
    [{ ...one, selection: "component", count: 0 }, null],
    [{ ...one, selection: "screen", count: 0 }, "screen"],
    [{ ...one, count: 0 }, null],
    [{ ...one, count: 3, words: true }, "several"],
    [{ ...one, use: true, words: true }, "use"],
    [{ ...one, words: true, stacks: true }, "text"],
    [{ ...one, picture: true }, "picture"],
    [{ ...one, stacks: true }, "stack"],
    [one, "box"],
  ];
  for (const [facts, kind] of table) expect(barKindOf(facts)).toBe(kind);
});

// witness: apps/web/src/components/zerops/designs/inspector/bar.logic.ts | { id: "type.size", width: 64 }, → { id: "type.spacing", width: 64 },
it("INS-BAR-ROWS: The bar holds the column's own rows for a kind by the id each row wears, never more than five, and a row it does not name stays the column's alone.", () => {
  const kinds: ReadonlyArray<BarKind> = [
    "screen",
    "text",
    "stack",
    "picture",
    "box",
    "use",
    "several",
  ];
  for (const kind of kinds) {
    const rows = barRowsOf(kind);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThanOrEqual(BAR_MOST);
  }
  expect(barRowsOf(null)).toEqual([]);
  expect(barRowsOf("text").map((row) => row.id)).toEqual([
    "type.font",
    "type.size",
    "type.align",
    "type.colour",
  ]);
  expect(barRowOf(barRowsOf("text"), "type.colour")?.width).toBe(124);
  // A row that wears no id, or another kind's, is the column's alone.
  expect(barRowOf(barRowsOf("text"), undefined)).toBeUndefined();
  expect(barRowOf(barRowsOf("text"), "position.align")).toBeUndefined();
});
