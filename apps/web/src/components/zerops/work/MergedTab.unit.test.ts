import { flowChange } from "@t3tools/client-runtime/zerops";
import { overviewStandingLiterals } from "@t3tools/client-runtime/zerops/standingLiterals";
import { expect, it } from "vite-plus/test";

import { overviewSections } from "../projectAutomation/boardChanges.logic";
import { mergedList } from "./mergedTab.logic";
import type { WorkRow } from "./work.logic";

// witness: apps/web/src/components/zerops/work/mergedTab.logic.ts | phase.items.slice(0, limit) → phase.items.slice(0, phase.count)
it("WK34: Merged folds to the latest five or two of the reader's when it hides at least three rows", () => {
  const { rows: changes } = overviewSections({
    changes: Array.from({ length: 100 }, (_, index) =>
      flowChange(
        { ...overviewStandingLiterals.empty[0]!, number: 100 - index },
        "https://hq.example",
      ),
    ),
    reader: { userId: "reader", person: () => undefined, clock: (at) => at },
    releaseOf: () => "waiting",
  });
  const rows = changes.map((change, index): WorkRow => ({
    kind: "change",
    key: String(change.pull.number),
    change,
    task: null,
    waits: false,
    mine: index < 9,
  }));
  for (const [count, mine, initial] of [
    [2, false, 2],
    [7, false, 7],
    [8, false, 5],
    [4, true, 4],
    [5, true, 2],
    [30, false, 5],
    [100, false, 5],
    [9, true, 2],
  ] as const) {
    const items = (mine ? rows.filter((row) => row.mine) : rows).slice(0, count);
    const phase = { count, waits: 0, items };
    expect(mergedList(phase, mine, false)).toEqual({
      rows: items.slice(0, initial),
      more: count - initial,
    });
    expect(mergedList(phase, mine, true).rows).toEqual(items);
  }
});
