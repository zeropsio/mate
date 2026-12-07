import { expect, it } from "vite-plus/test";

import { PILL_FOLDS, pillFold, type PillFold, type PillParts } from "./pillFold.ts";

/** The width the pill draws at an answer. */
const drawn = (parts: PillParts, fold: PillFold) =>
  (fold.tight ? parts.tight : parts.loose)[fold.folds] ?? 0;

// witness: packages/client-runtime/src/zerops/pillFold.ts | if ((parts.tight[folds] ?? 0) <= width) return { folds, tight: true }; → if ((parts.tight[folds] ?? 0) <= width) return { folds: folds + 1, tight: false };
it("ZV553: A Mate's app bar lets its words go first, in one order (the stops' names, the project's name, Board's word, the crews' \"+N\", Release's word, the Mate's name), then its version, the stops' two-figure slots, the cluster's size, the hairlines between its parts and last the taken tasks' \"+N\"; before each step it draws its parts closer at the width it measured closer at that step, and goes only as far as the width needs; breaks: the project's name goes before the stops' names, a wide column folds anything, or a pill drawn closer is taken to save at every step what it saves unfolded and spills its column", () => {
  // A quiet Mate's pill: drawn closer it saves 54 unfolded but only 42 once its name has gone.
  const parts: PillParts = {
    loose: [460, 460, 385, 340, 340, 340, 271, 227, 227, 227, 194, 194],
    tight: [406, 406, 333, 290, 290, 290, 229, 163, 163, 163, 148, 148],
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

// witness: packages/client-runtime/src/zerops/pillFold.ts |   "rules", →
it("ZV554: On a 390 phone every surface's pill fits the room its seat leaves beside the menu's opener, inside both margins, as far as its folds take it: a busy Mate's chat with its side panel press, a crewmate's conversation, the Board, the project page and a Mate's settings with a busy Mate, and the project page with no current Mate; breaks: a busy chat's pill with every word folded keeps its hairlines and runs past the screen's right edge", () => {
  // 390 less the corner the menu's opener keeps (56) and the column's two margins (8 each).
  const room = 390 - 56 - 2 * 8;
  // Each surface's pill as the browser measured it at each step (the app bar's design states).
  const surfaces: ReadonlyArray<readonly [string, PillParts]> = [
    [
      "a busy Mate's chat",
      {
        loose: [927, 798, 723, 678, 658, 623, 527, 484, 469, 457, 424, 393],
        tight: [840, 713, 640, 597, 577, 542, 458, 385, 370, 358, 343, 313],
      },
    ],
    [
      "a crewmate's conversation",
      {
        loose: [925, 795, 719, 674, 674, 639, 514, 464, 424, 424, 391, 391],
        tight: [837, 709, 635, 592, 592, 557, 444, 366, 327, 327, 312, 312],
      },
    ],
    [
      "the Board, the project page or a Mate's settings, a busy Mate",
      {
        loose: [880, 751, 676, 631, 611, 576, 480, 437, 422, 410, 388, 357],
        tight: [801, 674, 601, 558, 538, 503, 419, 350, 335, 323, 313, 283],
      },
    ],
    [
      "the project page, no current Mate",
      {
        loose: [400, 400, 326, 281, 281, 245, 245, 202, 202, 202, 191, 191],
        tight: [360, 360, 288, 245, 245, 209, 209, 148, 148, 148, 143, 143],
      },
    ],
  ];
  for (const [surface, parts] of surfaces) {
    expect(drawn(parts, pillFold(room, parts)), surface).toBeLessThanOrEqual(room);
  }
});
