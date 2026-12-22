import type { NeedsYouItem } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";

import { needsYouRow, waitingAct } from "~/zerops/waitingKinds";
import { waitingRowOf, type WaitingRowFacts } from "~/zerops/waitingRow";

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
};
const asked = (
  kind: "answer" | "merge" | "take",
  task?: string,
): Extract<NeedsYouItem, { kind: "work" }> => ({
  kind: "work",
  appId: "tea",
  projectId: "juno",
  sourceKey: "c:17",
  title: "Which tea first",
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

// witness: apps/web/src/zerops/waitingRow.ts | ("appId" in item ? appNames.get(item.appId) : undefined) ?? "Project" → view?.appName ?? "Project"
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

// witness: apps/web/src/zerops/waitingKinds.ts | : { press: "open", body: "send" }, → : GO,
it("CDS-SENDASK: A Mate's question that waits for a Send says who wants to ask whom, its press Send, and opens in place to the card of its conversation; where the Mate's conversation is not known, the press goes to the Mate; breaks: the row names no asked Mate, or its press leaves the overview", () => {
  const item = {
    kind: "send",
    projectId: "juno",
    sourceKey: "p-1",
    threadId: "main",
    to: "Shop - Dispo",
    since,
  } as const;
  const place = { projectId: "juno", name: "Juno", tint: "olive", shape: "hexagon" } as const;
  const held = waitingRowOf(item, {
    ...facts,
    mates: new Map([["juno", { place: { ...place, environmentId: "env" }, appName: "Coffee" }]]),
  });
  expect(held).toMatchObject({
    kind: "send",
    since,
    mate: { threadId: "main", send: { proposalId: "p-1", to: "Dispo" } },
  });
  expect(needsYouRow(held)).toMatchObject({
    title: "Juno wants to ask Dispo",
    place: "Coffee",
    word: "Send",
  });
  expect(waitingAct(held)).toEqual({ press: "open", body: "send" });
  expect(waitingAct(waitingRowOf(item, facts))).toEqual({ press: "go", body: "none" });
});

// witness: apps/web/src/zerops/waitingRow.ts | (projectId === null ? undefined : crews.get(projectId)?.environmentId) → undefined
it("CDS-ASKFIRSTVISIT: What a Mate asks opens in place in a browser that has never connected to that Mate, by the environment HQ names; breaks: a question's press leaves the overview until its Mate was opened once", () => {
  const read = {
    ...facts,
    crews: new Map([["juno", { environmentId: "env", standing: undefined }]]),
  };
  const asks = [
    { kind: "send", projectId: "juno", sourceKey: "p-1", threadId: "main", to: "Dispo", since },
    { kind: "mate", projectId: "juno", sourceKey: "main", question: "input", turnId: null },
  ] as const;
  expect(asks.map((item) => waitingAct(waitingRowOf(item, read)))).toEqual([
    { press: "open", body: "send" },
    { press: "open", body: "answer" },
  ]);
});
