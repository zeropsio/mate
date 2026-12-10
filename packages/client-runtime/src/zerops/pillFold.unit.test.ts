import { expect, it } from "vite-plus/test";

import { PILL_FOLDS, pillFold, type PillFold, type PillParts } from "./pillFold.ts";

/** The width the pill draws at an answer. */
const drawn = (parts: PillParts, fold: PillFold) =>
  (fold.tight ? parts.tight : parts.loose)[fold.folds] ?? 0;

// witness: packages/client-runtime/src/zerops/pillFold.ts | if ((parts.tight[folds] ?? 0) <= width) return { folds, tight: true }; → if ((parts.tight[folds] ?? 0) <= width) return { folds: folds + 1, tight: false };
it("ZV553: A Mate's app bar lets its words go first, in one order (the crews' \"+N\", the project's name, the Mate's name), then the cluster's size and last the › between the project and its Mate; before each step it draws its parts closer at the width it measured closer at that step, and goes only as far as the width needs; breaks: the Mate's name goes before the project's, a wide column folds anything, or a pill drawn closer is taken to save at every step what it saves unfolded and spills its column", () => {
  // A busy Mate's pill, as the app bar's design state measured it at each step.
  const parts: PillParts = {
    loose: [366, 347, 296, 248, 236, 216],
    tight: [344, 325, 274, 228, 216, 200],
  };
  const table: ReadonlyArray<readonly [number, PillFold]> = [
    [1200, { folds: 0, tight: false }],
    [366, { folds: 0, tight: false }],
    [350, { folds: 0, tight: true }],
    [330, { folds: 1, tight: true }],
    [300, { folds: 2, tight: false }],
    [210, { folds: 5, tight: true }],
  ];
  for (const [width, fold] of table) expect(pillFold(width, parts), String(width)).toEqual(fold);
  expect(PILL_FOLDS).toEqual(["crew", "project-name", "mate-name", "cluster-small", "rules"]);
});

// witness: packages/client-runtime/src/zerops/pillFold.ts | if ((parts.loose[folds] ?? 0) <= width) return { folds, tight: false }; → if ((parts.loose[folds] ?? 0) >= width) return { folds, tight: false };
it("ZV554: On a 390 phone every surface's pill fits the room its seat leaves beside the menu's opener, inside both margins, as far as its folds take it: a busy Mate's chat with its side panel press, a crewmate's conversation, the Board with a busy Mate, and the project page with no current Mate; breaks: a busy chat's pill keeps its words and runs past the screen's right edge", () => {
  // 390 less the corner the menu's opener keeps (56) and the column's two margins (8 each).
  const room = 390 - 56 - 2 * 8;
  // Each surface's pill as the browser measured it at each step (the app bar's design states).
  const surfaces: ReadonlyArray<readonly [string, PillParts]> = [
    [
      "a busy Mate's chat",
      { loose: [366, 347, 296, 248, 236, 216], tight: [344, 325, 274, 228, 216, 200] },
    ],
    [
      "a crewmate's conversation",
      { loose: [405, 405, 353, 252, 252, 232], tight: [383, 383, 331, 232, 232, 216] },
    ],
    [
      "the Board, a busy Mate",
      { loose: [366, 347, 296, 248, 236, 216], tight: [344, 325, 274, 228, 216, 200] },
    ],
    [
      "the project page, no current Mate",
      { loose: [129, 129, 78, 78, 78, 78], tight: [121, 121, 70, 70, 70, 70] },
    ],
  ];
  for (const [surface, parts] of surfaces) {
    expect(drawn(parts, pillFold(room, parts)), surface).toBeLessThanOrEqual(room);
  }
});
