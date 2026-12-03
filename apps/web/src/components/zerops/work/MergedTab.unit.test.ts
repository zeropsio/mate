import { expect, it } from "vite-plus/test";

import { workFixture } from "~/design/work/fixtures";

import { releaseOfferRows } from "../review/ZeropsReview.logic";
import { mergedList } from "./mergedTab.logic";

// witness: apps/web/src/components/zerops/work/mergedTab.logic.ts | phase.items.slice(0, limit) → phase.items.slice(0, phase.count)
it("WK34: Merged folds to the first five offered works when it hides at least three rows", () => {
  const { offered, changes } = workFixture({ stage: 100 });
  const rows = releaseOfferRows({ carried: { state: "known", changes: offered }, known: changes })!;
  for (const [count, initial] of [
    [2, 2],
    [7, 7],
    [8, 5],
    [30, 5],
    [100, 5],
  ] as const) {
    const items = rows.slice(0, count);
    const phase = { count, waits: 0, items };
    expect(mergedList(phase, false)).toEqual({
      rows: items.slice(0, initial),
      more: count - initial,
    });
    expect(mergedList(phase, true).rows).toEqual(items);
  }
});
