import { OperationStopped } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";

import { releaseManyRows } from "../../../design/work/release.fixtures";
import { statusWorkRows } from "../../../design/work/status.fixtures";
import { releaseWorkGroups, releaseWorkWindow } from "./releaseWork.logic";
import { workStatusGroups, workStatusWindow } from "./work.logic";
import {
  WORK_BATCH_IDLE,
  workBatchBar,
  workBatchOffer,
  workBatchRows,
  workBatchSequence,
  type WorkBatchState,
} from "./workBatch.logic";

// witness: apps/web/src/components/zerops/work/work.logic.ts | members.length < 2 → members.length < 3
it("WK111: The Mate's status groups rows sharing a standing from two, and offers batches at the Ready and Checked heads", () => {
  function grouped(count: number) {
    return workStatusGroups(statusWorkRows(count)).map((group) =>
      group.kind === "row"
        ? group.row.title
        : { label: group.label, count: group.rows.length, action: group.action },
    );
  }
  const ready = (count: number) => ({ label: "ready to try · your turn", count, action: "accept" });
  expect(grouped(2)).toEqual([ready(2)]);
  expect(grouped(5)).toEqual([
    ready(3),
    "Show items that can be restored",
    "Add a footer with contact links",
  ]);
  expect(grouped(20)).toEqual([
    ready(3),
    { label: "Checked", count: 2, action: "merge" },
    "Use the same labels on mobile",
    { label: "working on it", count: 5, action: undefined },
    { label: "in main", count: 9, action: undefined },
  ]);
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | hidden.filter((row) => view.waiting.has(row.key)).length → view.waiting.size
it("WK112: The Mate's status chip counts only the rows and reader asks hidden at its width", () => {
  const words = (count: number, narrow: boolean) => {
    const rows = statusWorkRows(count);
    const waiting = new Set(rows.filter(({ ask }) => ask !== null).map(({ key }) => key));
    const view = workStatusWindow({ rows, waiting }, narrow);
    return [view.rows.length, view.more];
  };
  expect(words(2, true)).toEqual([2, undefined]);
  expect(words(2, false)).toEqual([2, undefined]);
  expect(words(3, true)).toEqual([2, "+1 more waiting for you"]);
  expect(words(5, true)).toEqual([2, "+3 more · 2 waiting for you"]);
  expect(words(5, false)).toEqual([4, "Show 1 more"]);
  expect(words(20, true)).toEqual([2, "+18 more · 4 waiting for you"]);
  expect(words(20, false)).toEqual([4, "Show 16 more · 2 waiting for you"]);
});

// witness: apps/web/src/components/zerops/work/workBatch.logic.ts | state.results.filter(({ outcome }) => outcome.kind === "succeeded").length → state.results.length
it("WK113: A batch confirms the selected works, counts its progress and ends with the successful works and a Done press", async () => {
  const offer = workBatchOffer("accept", statusWorkRows(3))!;
  const idle = (count: number) => workBatchBar("accept", WORK_BATCH_IDLE, count);
  expect(idle(3).press).toEqual({ action: "start", label: "Accept 3", enabled: true });
  expect(idle(2).press).toEqual({ action: "start", label: "Accept 2", enabled: true });
  expect(idle(1).press.enabled).toBe(false);
  const selected = offer.items.filter(({ write }) => write.link.number !== 2);
  const writes = selected.map(({ write }) => write);
  const states: WorkBatchState[] = [];
  const sequence = workBatchSequence((state) => states.push(state));
  const sent: number[] = [];
  await sequence.start(writes, async ({ link }) => {
    sent.push(link.number);
    if (link.number === 3) throw new OperationStopped("Main moved.", "conflict");
  });
  expect(sent).toEqual([1, 3]);
  const [first, second, done] = states;
  expect(workBatchBar("accept", first!, 2).title).toBe("Accepting 1 of 2");
  expect(workBatchBar("accept", second!, 2)).toMatchObject({
    title: "Accepting 2 of 2",
    press: { action: "stop", label: "Stop" },
  });
  expect(workBatchBar("accept", done!, 2)).toEqual({
    title: "1 accepted",
    line: "Their checks run now.",
    press: { action: "done", label: "Done", enabled: true },
  });
  expect(workBatchRows(selected, done!).map(({ outcome }) => outcome?.kind)).toEqual([
    "conflict",
    "succeeded",
  ]);
  expect(workBatchBar("merge", WORK_BATCH_IDLE, 2).title).toBe("Merge 2");
  expect(workBatchBar("merge", second!, 2).title).toBe("Merging 2 of 2");
  expect(workBatchBar("merge", done!, 2).title).toBe("1 merged");

  sequence.close();
  const reopened = workBatchSequence((state) => states.push(state));
  await reopened.start(writes, async () => {});
  expect(workBatchBar("accept", states.at(-1)!, 2).title).toBe("2 accepted");
});

// witness: apps/web/src/components/zerops/work/releaseWork.logic.ts | const RELEASE_WORK_FOLD = 5 → const RELEASE_WORK_FOLD = 6
it("WK114: A release draws carried works by person, with the reader first and a five-title window on large groups", () => {
  const groups = releaseWorkGroups(releaseManyRows, "dana");
  expect(groups.map(({ label, open, rows }) => [label, rows.length, open])).toEqual([
    ["Yours with Wren", 9, true],
    ["Anya with Finch", 6, false],
    ["Lina with Kite", 3, false],
    ["Tom with Robin", 2, false],
  ]);
  const [mine, colleague] = groups;
  expect(releaseWorkWindow(mine!.rows, false)).toMatchObject({
    rows: mine!.rows.slice(0, 5),
    hidden: 4,
  });
  expect(releaseWorkWindow(mine!.rows, true).rows).toHaveLength(9);
  expect(releaseWorkGroups(colleague!.rows.slice(0, 5), "dana")[0]?.open).toBe(true);
});
