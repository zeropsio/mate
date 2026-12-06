import { expect, it } from "vite-plus/test";

import { pillFold, type PillParts } from "./pillFold.ts";

const parts: PillParts = {
  full: 900,
  tightens: 40,
  frees: {
    "stop-names": 140,
    "project-name": 80,
    "board-word": 44,
    crew: 40,
    "release-word": 56,
    "mate-name": 40,
    version: 50,
  },
};

// witness: packages/client-runtime/src/zerops/pillFold.ts | if (parts.full - freed - parts.tightens <= width) return { folds, tight: true }; → if (parts.full - freed - parts.tightens <= width) return { folds: folds + 1, tight: false };
it("ZV+14: A Mate's app bar lets its parts go in one order as its column narrows, drawing them closer before each, and only as far as the width needs; breaks: the project's name goes before the stops' names, or a wide column folds anything", () => {
  const table: ReadonlyArray<readonly [number, { folds: number; tight: boolean }]> = [
    [1200, { folds: 0, tight: false }],
    [900, { folds: 0, tight: false }],
    [870, { folds: 0, tight: true }],
    [760, { folds: 1, tight: false }],
    [730, { folds: 1, tight: true }],
    [680, { folds: 2, tight: false }],
    [560, { folds: 4, tight: true }],
    [300, { folds: 7, tight: true }],
  ];
  for (const [width, fold] of table) expect(pillFold(width, parts), String(width)).toEqual(fold);
});
