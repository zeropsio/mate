import type { HqAppTask } from "@t3tools/shared/hqIntake";
import { expect, it } from "vite-plus/test";

import { overviewStandingLiterals, standingLiterals } from "../standingLiterals.ts";
import { homeOf, workState, type WorkState } from "./workState.ts";
import { works } from "./works.ts";

const standingStates = {
  working: "making",
  acceptingBuilding: "making",
  acceptingBuildingReader: "making",
  acceptingThenMerges: "making",
  acceptingOffline: "making",
  acceptingStage: "making",
  acceptingUnavailable: "making",
  failed: "making",
  ruleStopped: "making",
  ruleStoppedWithResume: "making",
  blockedBaseNotAccepted: "making",
  blockedBaseDropped: "making",
  blockedHoldsOtherWork: "making",
  ready: "making",
  readyAcceptFirst: "making",
  readyMergeFirst: "making",
  readyFirstVersion: "making",
  readyBuiltWhileWorking: "making",
  readyAfterFailure: "making",
  readyStopped: "making",
  readyCouldNotBuild: "making",
  mergedInMate: "merged",
  mergedByRule: "merged",
  mergedOnGitHub: "merged",
  mergedAsPartOf: "merged",
  droppedInMate: "ended",
  droppedOnGitHub: "ended",
  mergingClaimed: "checked",
  mergingUnknown: "checked",
  sendingPending: "checked",
  sendingBehind: "checked",
  sendingDiverged: "checked",
  conflictAuthor: "checked",
  conflictWaiting: "checked",
  conflictTold: "checked",
  conflictMerger: "checked",
  conflictReader: "checked",
  rebuildFailedAuthor: "checked",
  rebuildFailedAcceptAgain: "checked",
  rebuildFailedMerger: "checked",
  rebuildFailedReader: "checked",
  baseDropped: "checked",
  baseFirst: "checked",
  githubWaitChecks: "checked",
  githubWaitReview: "checked",
  mergeWaitsChecks: "checked",
  mergeWaitsChecksReader: "checked",
  mergeWaitsReview: "checked",
  mergeWaitsBase: "checked",
  notMergedAuthor: "checked",
  notMergedRefusedMerger: "checked",
  notMergedOtherMerger: "checked",
  notMergedConflict: "checked",
  notMergedCheck: "checked",
  notMergedNoRight: "checked",
  notMergedTurnedOff: "checked",
  notMergedNotNow: "checked",
  notMergedUnknown: "checked",
  newerWorkAuthor: "making",
  newerWorkAuthorWorking: "making",
  newerWorkMerger: "making",
  newerWorkReader: "making",
  mergeableAuthor: "checked",
  mergeableAuthorMayAsk: "checked",
  mergeableAuthorHasAsked: "checked",
  mergeableAuthorWaitsForSoleMerger: "checked",
  mergeableMergerAsked: "checked",
  mergeableOtherMerger: "checked",
  mergeableSoleMerger: "checked",
  mergeableAutomatedMate: "checked",
  mergeableReader: "checked",
  mergeableMainMoved: "checked",
  mergeableWithChecks: "checked",
  mergeableWithRule: "checked",
  rebuilding: "checked",
  unknownDraft: "making",
  unknownChange: "checked",
  question: "making",
  running: "making",
  previewBirth: "making",
  previewVersion: "making",
  previewWork: "making",
  previewUnpassed: "making",
  previewUnknown: "making",
} as const satisfies Record<keyof typeof standingLiterals, WorkState>;

const taskStates = {
  queued: "notStarted",
  held: "notStarted",
  taken: "making",
  assigned: "making",
  working: "making",
  waiting: "making",
  stopping: "making",
  review: "making",
  merged: "merged",
  done: "ended",
  closed: "ended",
  failed: "ended",
  stopped: "ended",
} as const satisfies Record<HqAppTask["state"], WorkState>;

// witness: packages/client-runtime/src/zerops/work/workState.ts | if (standing?.draft != null || accepted?.kind === "newer-work") return "making"; → if (standing?.draft != null) return "making";
it("WSA1: Every reader sees the current work in one state, even when a newer Draft and an Accepted version coexist", () => {
  for (const name of Object.keys(standingStates) as Array<keyof typeof standingLiterals>) {
    const literal = standingLiterals[name];
    const standing =
      "standing" in literal && "draft" in literal.standing ? literal.standing : undefined;
    expect(workState({ kind: "change", task: null, change: { standing } }), name).toBe(
      standingStates[name],
    );
  }

  const taskKinds = Object.keys(taskStates) as Array<HqAppTask["state"]>;
  for (const state of taskKinds) {
    const task = { state };
    const open = { state: "open", ...standingLiterals.ready } as const;
    const merged = { state: "merged" } as const;
    const closed = { state: "closed" } as const;
    expect(workState({ kind: "task", task }), state).toBe(taskStates[state]);
    expect(workState({ kind: "change", task, change: open }), state).toBe("making");
    expect(workState({ kind: "change", task, change: merged }), state).toBe("merged");
    expect(workState({ kind: "change", task, change: merged }, "live"), state).toBe("live");
    expect(workState({ kind: "change", task, change: closed }), state).toBe("ended");
  }

  const [accepted] = overviewStandingLiterals.newerWork;
  const roles = [
    standingLiterals.newerWorkAuthor,
    standingLiterals.newerWorkMerger,
    standingLiterals.newerWorkReader,
  ];
  for (const role of roles) {
    const change = { ...accepted, ...role };
    expect(workState({ kind: "change", task: null, change })).toBe("making");
  }
  expect(
    ["notStarted", "making", "checked", "merged", "live", "ended"].map((state) =>
      homeOf(state as WorkState),
    ),
  ).toEqual(["working", "working", "checked", "merged", "live", "ended"]);
});

// witness: packages/client-runtime/src/zerops/work/works.ts | const task = tasksById.get(change.task?.id ?? "") ?? tasksByChange.get(workChangeKey(change)); → const task = tasksById.get(change.task?.id ?? "");
it("WSA2: Every change keeps its own work row and shares its linked task's brief, with a separate row for each task that made no listed change", () => {
  const unstarted = { id: "queued" };
  const task = { id: "task", changeKeys: ["web#1", "docs#1"] };
  const other = { id: "other", changeKeys: ["shop#1"] };
  const one = { repository: "web", number: 1 };
  const two = { repository: "docs", number: 1 };
  const standalone = { repository: "web", number: 2 };
  const named = {
    repository: "shop",
    number: 1,
    task: { id: "task" },
  } as const;
  expect(works({ tasks: [unstarted], changes: [] })).toEqual([{ kind: "task", task: unstarted }]);
  expect(works({ tasks: [task], changes: [one] })).toEqual([{ kind: "change", task, change: one }]);
  expect(
    works({ tasks: [task, other, unstarted], changes: [one, two, standalone, named] }),
  ).toEqual([
    { kind: "change", task, change: one },
    { kind: "change", task, change: two },
    { kind: "change", task: null, change: standalone },
    { kind: "change", task, change: named },
    { kind: "task", task: other },
    { kind: "task", task: unstarted },
  ]);
});
