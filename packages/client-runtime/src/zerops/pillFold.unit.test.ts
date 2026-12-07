import { expect, it } from "vite-plus/test";

import { PILL_FOLDS, pillFold, type PillParts } from "./pillFold.ts";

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
    "figure-slots": 20,
    "cluster-small": 14,
    queued: 30,
  },
};

// witness: packages/client-runtime/src/zerops/pillFold.ts | if (parts.full - freed - parts.tightens <= width) return { folds, tight: true }; → if (parts.full - freed - parts.tightens <= width) return { folds: folds + 1, tight: false };
it("ZV528: A Mate's app bar lets its parts go in one order as its column narrows, drawing them closer before each, and only as far as the width needs; past its version the stops' figures give up their two-figure slots, then the crews' cluster draws small, and last the taken tasks' \"+N\" goes; breaks: the project's name goes before the stops' names, a wide column folds anything, or a phone's pill spills its column while a fold is left", () => {
  const table: ReadonlyArray<readonly [number, { folds: number; tight: boolean }]> = [
    [1200, { folds: 0, tight: false }],
    [900, { folds: 0, tight: false }],
    [870, { folds: 0, tight: true }],
    [760, { folds: 1, tight: false }],
    [730, { folds: 1, tight: true }],
    [680, { folds: 2, tight: false }],
    [560, { folds: 4, tight: true }],
    [410, { folds: 7, tight: true }],
    [390, { folds: 8, tight: true }],
    [376, { folds: 9, tight: true }],
    [346, { folds: 10, tight: true }],
    [300, { folds: 10, tight: true }],
  ];
  for (const [width, fold] of table) expect(pillFold(width, parts), String(width)).toEqual(fold);
  expect(PILL_FOLDS.slice(PILL_FOLDS.indexOf("version"))).toEqual([
    "version",
    "figure-slots",
    "cluster-small",
    "queued",
  ]);
});
