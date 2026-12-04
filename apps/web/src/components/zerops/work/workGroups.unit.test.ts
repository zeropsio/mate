import { EMPTY_APP_WORK, OperationStopped } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";

import { releaseManyRows } from "../../../design/work/release.fixtures";
import { statusWorkRows } from "../../../design/work/status.fixtures";
import { releaseWorkGroups, releaseWorkWindow } from "./releaseWork.logic";
import { workStatusGroups, workStatusWindow, workView } from "./work.logic";
import {
  WORK_BATCH_IDLE,
  workBatchBar,
  workBatchOffer,
  workBatchRows,
  workBatchSequence,
  type WorkBatchState,
} from "./workBatch.logic";

function statusView(count: number) {
  const rows = statusWorkRows(count);
  return workView({ ...EMPTY_APP_WORK, rows: new Map(rows.map((row) => [row.key, row])) }, "wren");
}

// witness: apps/web/src/components/zerops/work/work.logic.ts | members.length < 2 → members.length < 3
it("WK111: The Mate's status groups rows sharing a standing from two, and offers batches at the Ready and Checked heads", () => {
  function grouped(count: number) {
    return workStatusGroups(statusView(count).rows).map((group) =>
      group.kind === "row"
        ? group.row.key
        : { cell: group.rows[0]?.step.cell, count: group.rows.length, action: group.action },
    );
  }
  const ready = (count: number) => ({ cell: "D3", count, action: "accept" });
  expect(grouped(2)).toEqual([ready(2)]);
  expect(grouped(5)).toEqual([ready(3), "c:web:4", "c:web:5"]);
  expect(grouped(20)).toEqual([
    ready(3),
    { cell: "C3", count: 2, action: "merge" },
    "c:web:6",
    { cell: "D1", count: 14, action: undefined },
  ]);
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | hidden.filter((row) => view.waiting.has(row.key)).length → view.waiting.size
it("WK112: The Mate's status chip counts only the rows and reader asks hidden at its width", () => {
  const window = (count: number, narrow: boolean) => {
    const view = workStatusWindow(statusView(count), narrow);
    return [view.rows.length, view.more, view.moreWaiting];
  };
  expect(window(2, true)).toEqual([2, 0, 0]);
  expect(window(2, false)).toEqual([2, 0, 0]);
  expect(window(3, true)).toEqual([2, 1, 1]);
  expect(window(5, true)).toEqual([2, 3, 2]);
  expect(window(5, false)).toEqual([4, 1, 0]);
  expect(window(20, true)).toEqual([2, 18, 4]);
  expect(window(20, false)).toEqual([4, 16, 2]);

  const many = statusView(5);
  const desktop = workStatusWindow(many, false, "c:web:5");
  expect(desktop.rows.map(({ key }) => key)).toEqual(["c:web:1", "c:web:2", "c:web:3", "c:web:5"]);
  expect(desktop).toMatchObject({ more: 1, moreWaiting: 1 });
  const phone = workStatusWindow(many, true, "c:web:5");
  expect(phone.rows.map(({ key }) => key)).toEqual(["c:web:1", "c:web:5"]);
  expect(phone).toMatchObject({ more: 3, moreWaiting: 3 });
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
