import type { MateBarRow } from "@t3tools/client-runtime/zerops/mateBar";
import { expect, it } from "vite-plus/test";

import { tasksPanelView } from "./tasksPanel.logic";

const row = (key: string, extra: Partial<MateBarRow> = {}): MateBarRow => ({
  key,
  title: key,
  stop: 1,
  waits: false,
  open: { kind: "change", number: 1 },
  ...extra,
});
const bar = (
  inProgress: ReadonlyArray<MateBarRow> | null,
  queued = 0,
  inReview: ReadonlyArray<MateBarRow> | null = inProgress === null ? null : [],
  failedRead?: string,
) => ({
  list: inProgress === null || inReview === null ? null : { inProgress, inReview, crew: null },
  queued,
  unread: undefined,
  failedRead,
});

// witness: apps/web/src/components/chat/appBar/tasksPanel.logic.ts | const whole = list !== null; → const whole = true;
it("AB-TASKSSTATE: The tasks panel says it reads while a read its list needs has not answered, names the read that failed, says No open work only once every read is whole and nothing is open, and taken tasks waiting their turn when only they are; its circles draw no digit until the reads are whole; breaks: an unanswered or failed read shows an empty list with 0 Drafts", () => {
  const reading = tasksPanelView(bar(null, 2));
  expect([reading.state, reading.drafts, reading.ready, reading.atWork]).toEqual([
    "reading",
    null,
    null,
    null,
  ]);
  expect(tasksPanelView(bar(null, 0, null, "HQ did not answer")).state).toBe("unavailable");
  expect(tasksPanelView(bar([])).state).toBe("empty");
  expect(tasksPanelView(bar([], 2)).state).toBe("queued");
  expect(tasksPanelView(bar([row("piece:1")])).state).toBe("rows");
});

// witness: apps/web/src/components/chat/appBar/tasksPanel.logic.ts | rowsOf("merge").filter((row) => row.waits && row.act !== undefined).length → rowsOf("merge").length
it("AB-TASKSCOUNT: The tasks' drawing counts at the Mate only what it or its crew is known at work on, at Drafts the Drafts the reader accepts and at PRs only those the reader merges; a Draft its Mate has not handed over, or an accepted one whose checks run or that waits on someone else, stands listed and uncounted; breaks: an idle Mate's Draft counts as at work, or a PR waiting on GitHub counts as one to merge", () => {
  const view = tasksPanelView(
    bar(
      [
        row("c:1", { waits: true, act: { press: "accept", word: "Accept" } }),
        row("c:2"),
        row("c:4", { busy: true }),
        row("crew:run", { knownBy: "request", crewRun: true, busy: true }),
      ],
      0,
      [
        row("c:3", { stop: 2, waits: true, act: { press: "merge", word: "Merge" } }),
        row("c:5", { stop: 2 }),
      ],
    ),
  );
  expect([view.atWork, view.drafts, view.ready, view.open]).toEqual([2, 1, 1, 6]);
  expect(view.groups.map((group) => [group.id, group.rows.map((each) => each.key)])).toEqual([
    ["accept", ["c:1"]],
    ["merge", ["c:3", "c:5"]],
    ["with", ["c:2", "c:4", "crew:run"]],
  ]);
});
