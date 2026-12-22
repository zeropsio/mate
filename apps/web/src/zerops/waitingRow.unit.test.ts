import type { NeedsYouItem } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";

import { waitingRowOf, waitingTaskKey, type WaitingRowFacts } from "~/zerops/waitingRow";

const since = "2026-01-15T08:15:00.000Z";
const facts: WaitingRowFacts = {
  mates: new Map([
    [
      "juno",
      {
        place: { projectId: "juno", name: "Juno", tint: "olive", shape: "hexagon" } as const,
        appName: "Coffee",
      },
    ],
  ]),
  faceOf: () => ({ name: "Juno", tint: "olive", shape: "hexagon" }),
  crews: new Map(),
  appNames: new Map([["tea", "Tea"]]),
  taskTitles: new Map([[waitingTaskKey("tea", "c:17"), "Which tea first"]]),
};
const asked = (
  kind: "answer" | "merge" | "take",
  task?: string,
): Extract<NeedsYouItem, { kind: "work" }> => ({
  kind: "work",
  appId: "tea",
  projectId: "juno",
  sourceKey: "c:17",
  ask: { kind, since },
  ...(task === undefined ? {} : { task }),
});

// witness: apps/web/src/zerops/waitingRow.ts |   if (item.task === undefined && ref.change !== null) { →   if (ref.change !== null) {
it("CDS-TASKASK: An ask of a task that has a change already opens the task: its question where it is answered, its Take with the task's id; the change's own ask opens the change; breaks: a press on a Mate's question opens the change, where nothing can be answered", () => {
  const question = waitingRowOf(asked("answer", "gifts"), facts);
  expect(question).toMatchObject({
    kind: "asked",
    board: { appId: "tea", taskId: "gifts", title: "Which tea first" },
  });
  expect(waitingRowOf(asked("take", "gifts"), facts)).toMatchObject({
    kind: "given",
    mate: { given: { appId: "tea", taskId: "gifts" } },
  });
  expect(waitingRowOf(asked("merge"), facts)).toMatchObject({
    kind: "change",
    mate: { change: { groupId: "tea", number: 17, need: "merge" } },
  });
});

// witness: apps/web/src/zerops/waitingRow.ts |         ...mate("change"), →         ...mate("change"), appName: view?.appName,
it("CDS-MOVEDMATE: An ask names the project it is of, though its Mate has moved to another; what the Mate itself asks names the Mate's; breaks: a change of one project reads as another project's", () => {
  const rows = [
    waitingRowOf(asked("take", "gifts"), facts),
    waitingRowOf(asked("merge"), facts),
    waitingRowOf(
      { kind: "mate", projectId: "juno", sourceKey: "main", question: "input", turnId: null },
      facts,
    ),
  ];
  expect(rows.map((row) => ("mate" in row ? row.mate.appName : null))).toEqual([
    "Tea",
    "Tea",
    "Coffee",
  ]);
});
