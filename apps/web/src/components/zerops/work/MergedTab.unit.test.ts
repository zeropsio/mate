import { expect, it } from "vite-plus/test";

import { workFixture } from "~/design/work/fixtures";

import { workRowWindow, workView } from "./work.logic";

// witness: apps/web/src/components/zerops/work/work.logic.ts | rows.slice(0, 5) → rows
it("WK34: Merged folds to the first five merged works when it hides at least three rows", () => {
  const { work } = workFixture({ stage: 100 });
  const rows = workView(work).phases.stage.items;
  for (const [count, initial] of [
    [2, 2],
    [7, 7],
    [8, 5],
    [30, 5],
    [100, 5],
  ] as const) {
    const items = rows.slice(0, count);
    expect(workRowWindow(items, false)).toEqual({
      rows: items.slice(0, initial),
      more: count - initial,
    });
    expect(workRowWindow(items, true).rows).toEqual(items);
  }
});
