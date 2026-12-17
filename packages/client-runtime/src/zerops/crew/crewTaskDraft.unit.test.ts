import type { CrewRunEndReceipt } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { draftsLeftByTurn } from "../model/handedChange.ts";
import type { ZeropsTimelineEntry } from "../model/types.ts";
import { crewTaskDraft } from "./crewTaskDraft.ts";

/** A run on main that landed its pieces in a builder's own tree, as its report says it. */
const onMain: CrewRunEndReceipt = {
  run: "run-1",
  crew: "shop-crew",
  end: {
    kind: "draft",
    drafts: [{ host: "apppool-6", branch: "crew/shop", head: "a1b2c3d" }],
    holding: [],
  },
  landed: ["Catalogue grid", "Product page"],
};

/** zcp's answer to an open-change: the Draft it opened, by its address. */
const opened = (number: number) =>
  JSON.stringify({
    service: "apppool-6",
    branch: "catalogue",
    pullRequest: number,
    pullRequestUrl: `https://hq.example.invalid/changes/app-1/${number}`,
  });

const handover = (
  id: string,
  turnId: string,
  number: number,
): Extract<ZeropsTimelineEntry, { kind: "generic-call" }> => ({
  kind: "generic-call",
  key: id,
  anchorAt: "2026-12-12T10:00:00.000Z",
  anchorActivityId: id,
  call: {
    id,
    turnId,
    toolName: "zerops_workflow",
    input: { action: "open-change" },
    status: "completed",
    resultText: opened(number),
    truncated: false,
    startedAt: "2026-12-12T10:00:00.000Z",
    anchorActivityId: id,
    rowIds: new Set([id]),
    agentInternal: false,
  },
});

// witness: packages/client-runtime/src/zerops/crew/crewTaskDraft.ts |   if (report.landed.length === 0) return null; →   if (report.landed.length >= 0) return null;
it("CA-TASKDRAFT-WOKE: A crew run on main whose report names no Draft has its work in the Draft the Mate opened in the turn the report woke, read from that turn's own handover; breaks: the task's card keeps its ended state and the Draft the Mate opened for its work stands as an unrelated card", () => {
  const left = draftsLeftByTurn([handover("a", "turn-before", 9), handover("b", "turn-woke", 14)]);
  const answered = left.get("turn-woke") ?? new Set<number>();
  expect(crewTaskDraft({ worked: null, report: onMain, answered })).toBe(14);
});

/** zcp's answer to a group-recipe call: the setup change it proposed, by its address. */
const proposal = (id: string, turnId: string, number: number) => {
  const entry = handover(id, turnId, number);
  return {
    ...entry,
    call: {
      ...entry.call,
      input: { action: "group-recipe", service: "cache" },
      resultText: JSON.stringify({
        groupRepo: "group",
        branch: `mate/shop/${String(number)}`,
        change: number,
        changeUrl: `https://hq.example.invalid/changes/app-1/${String(number)}`,
      }),
    },
  };
};

// witness: packages/client-runtime/src/zerops/model/handedChange.ts | const number = changeLeftBy(entry, isDraftHandoverCall); → const number = changeLeftBy(entry, isHandoverCall);
it("CA-TASKDRAFT-SETUP: A crew run on main has its work in the Draft the turn its report woke opened, though that turn also proposed a setup change, and in none where it only proposed one; breaks: the task's card names no Draft beside a setup proposal, or is numbered as the setup change", () => {
  const woke = (entries: ReadonlyArray<ZeropsTimelineEntry>) =>
    crewTaskDraft({
      worked: null,
      report: onMain,
      answered: draftsLeftByTurn(entries).get("turn-woke") ?? new Set<number>(),
    });
  expect([
    woke([handover("a", "turn-woke", 33), proposal("b", "turn-woke", 34)]),
    woke([proposal("b", "turn-woke", 34)]),
  ]).toEqual([33, null]);
});

// witness: packages/client-runtime/src/zerops/crew/crewTaskDraft.ts |   return opened !== undefined && others.length === 0 ? opened : null; →   return opened !== undefined ? opened : null;
it("CA-TASKDRAFT-NONE: A crew run on main names no Draft where the turn its report woke opened none or several, or where it landed nothing, and before its report a run in no Draft names none; breaks: the task's card is numbered as a Draft that need not hold its work", () => {
  expect([
    crewTaskDraft({ worked: null, report: onMain, answered: new Set() }),
    crewTaskDraft({ worked: null, report: onMain, answered: new Set([14, 15]) }),
    crewTaskDraft({ worked: null, report: { ...onMain, landed: [] }, answered: new Set([14]) }),
    crewTaskDraft({ worked: null, report: null, answered: new Set([14]) }),
  ]).toEqual([null, null, null, null]);
});
