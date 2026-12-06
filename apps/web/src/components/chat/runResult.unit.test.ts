import { changeNoticeLiterals } from "@t3tools/client-runtime/zerops/standingLiterals";
import type { HqChange } from "@t3tools/shared/hqChanges";
import { expect, it } from "vite-plus/test";

import { changeRow, type ResultFacts } from "./runResult.logic";

const reader = { mateName: "Opal", userId: "ada", person: () => "Ada", clock: () => "15:19" };

// witness: apps/web/src/components/chat/runResult.logic.ts |         detail?.state === "merged" || (detail?.task == null && detail?.state === "closed") →         detail?.task == null && (detail?.state === "merged" || detail?.state === "closed")
it("CS+1: A merged change navigation no longer lists keeps its row in the conversation when HQ links it to a Board task, so its card stands in the task's chapter, and a dropped task change has none; breaks: the work card vanishes from its chapter the moment Merge lands", () => {
  const merged = changeNoticeLiterals.merged;
  const task: NonNullable<HqChange["task"]> = {
    id: "t1",
    title: "Store a hidden flag",
    source: { kind: "board", putBy: "ada", title: "Store a hidden flag" },
  };
  const rowOf = (detail: HqChange) => {
    const changes: NonNullable<ResultFacts["changes"]> = {
      groupId: "app",
      rows: [],
      ended: [detail],
      reader,
    };
    return changeRow({ repository: detail.repo, number: detail.number }, changes) !== null;
  };
  expect([
    rowOf({ ...merged, task }),
    rowOf(merged),
    rowOf({ ...merged, state: "closed", task }),
  ]).toEqual([true, true, false]);
});
