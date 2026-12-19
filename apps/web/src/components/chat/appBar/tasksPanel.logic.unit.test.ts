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
) => ({ inProgress, inReview, queued, unread: undefined });

// witness: apps/web/src/components/chat/appBar/tasksPanel.logic.ts | bar.inProgress === null || bar.inReview === null → false
it("AB-TASKSSTATE: The tasks panel says it reads while a read its list needs has not answered, nothing in progress only once every read is whole and nothing is open, and taken tasks waiting their turn when only they are; breaks: an unanswered read shows an empty list", () => {
  expect(tasksPanelView(bar(null, 2)).state).toBe("reading");
  expect(tasksPanelView(bar([])).state).toBe("empty");
  expect(tasksPanelView(bar([], 2)).state).toBe("queued");
  expect(tasksPanelView(bar([row("piece:1")])).state).toBe("rows");
});

// witness: apps/web/src/components/chat/appBar/tasksPanel.logic.ts | drafts: count("accept"), → drafts: count("accept") + count("progress"),
it("AB-TASKSCOUNT: The tasks' drawing counts at the Mate what it and its crew work on, at Drafts only those that wait to be accepted and at PRs the accepted ones; breaks: a Draft still being built counts as one to accept", () => {
  const view = tasksPanelView(
    bar(
      [
        row("c:1", { waits: true, act: { press: "accept", word: "Accept" } }),
        row("c:2"),
        row("crew:run", { knownBy: "request" }),
      ],
      0,
      [row("c:3", { stop: 2, waits: true, act: { press: "merge", word: "Merge" } })],
    ),
  );
  expect([view.atWork, view.drafts, view.ready, view.open]).toEqual([2, 1, 1, 4]);
});
