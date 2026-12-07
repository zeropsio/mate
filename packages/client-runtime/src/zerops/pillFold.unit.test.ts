import { expect, it } from "vite-plus/test";

import { PILL_FOLDS, pillFold, type PillFold, type PillParts } from "./pillFold.ts";

/** The width the pill draws at an answer. */
const drawn = (parts: PillParts, fold: PillFold) =>
  (fold.tight ? parts.tight : parts.loose)[fold.folds] ?? 0;

// witness: packages/client-runtime/src/zerops/pillFold.ts | if ((parts.tight[folds] ?? 0) <= width) return { folds, tight: true }; → if ((parts.tight[folds] ?? 0) <= width) return { folds: folds + 1, tight: false };
it("ZV+1: A Mate's app bar lets its words go first, in one order (the stops' names, the project's name, Board's word, the crews' \"+N\", Release's word, the Mate's name), then its version, the stops' two-figure slots, the cluster's size and last the taken tasks' \"+N\"; before each step it draws its parts closer at the width it measured closer at that step, and goes only as far as the width needs; breaks: the project's name goes before the stops' names, a wide column folds anything, or a pill drawn closer is taken to save at every step what it saves unfolded and spills its column", () => {
  // A quiet Mate's pill: drawn closer it saves 54 unfolded but only 42 once its name has gone.
  const parts: PillParts = {
    loose: [460, 460, 385, 340, 340, 340, 271, 227, 227, 227, 227],
    tight: [406, 406, 333, 290, 290, 290, 229, 163, 163, 163, 163],
  };
  const table: ReadonlyArray<readonly [number, PillFold]> = [
    [1200, { folds: 0, tight: false }],
    [460, { folds: 0, tight: false }],
    [420, { folds: 0, tight: true }],
    [400, { folds: 2, tight: false }],
    [350, { folds: 2, tight: true }],
    [220, { folds: 7, tight: true }],
  ];
  for (const [width, fold] of table) expect(pillFold(width, parts), String(width)).toEqual(fold);
  expect(PILL_FOLDS.slice(0, PILL_FOLDS.indexOf("cluster-small") + 1)).toEqual([
    "stop-names",
    "project-name",
    "board-word",
    "crew",
    "release-word",
    "mate-name",
    "version",
    "figure-slots",
    "cluster-small",
  ]);
  expect(PILL_FOLDS.at(-1)).toBe("queued");
});

