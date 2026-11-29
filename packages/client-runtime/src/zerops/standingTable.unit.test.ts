import type {
  HqAcceptedChangeStanding,
  HqChangeStanding,
  HqDraftStanding,
  HqPreview,
} from "@t3tools/shared/hqChanges";
import { expect, expectTypeOf, it } from "vite-plus/test";
import { changeLineTone } from "./mateNextStep.ts";
import { cutoverPreviewBuild, standingLiterals } from "./standingLiterals.ts";
import { standingRow } from "./standingTable.ts";

type LiteralName = keyof typeof standingLiterals;
type Literal = (typeof standingLiterals)[LiteralName];
type ChangeLiteral = Extract<Literal, { readonly standing: HqChangeStanding }>;

const names = Object.keys(standingLiterals) as LiteralName[];
const phrases = {
  working: "working",
  acceptingBuilding: "accepting-building",
  acceptingThenMerges: "accepting-building",
  acceptingOffline: "accepting-waiting-offline",
  acceptingStage: "accepting-waiting-stage",
  acceptingUnavailable: "accepting-unavailable",
  failed: "failed",
  ruleStopped: "rule-stopped",
  ruleStoppedWithResume: "rule-stopped",
  blockedNotYourMate: "blocked-not-your-mate",
  blockedBaseNotAccepted: "blocked-base-not-accepted",
  blockedBaseDropped: "blocked-base-dropped",
  blockedHoldsOtherWork: "blocked-holds-other-work",
  ready: "ready",
  readyAcceptFirst: "ready",
  readyMergeFirst: "ready",
  readyFirstVersion: "ready-first-version",
  readyBuiltWhileWorking: "ready-built-while-working",
  readyAfterFailure: "ready-after-failure",
  readyStopped: "ready-stopped",
  readyCouldNotBuild: "ready-could-not-build",

  mergedInMate: "merged-in-mate",
  mergedByRule: "merged-in-mate",
  mergedOnGitHub: "merged-on-github",
  mergedAsPartOf: "merged-as-part-of",
  droppedInMate: "dropped-in-mate",
  droppedOnGitHub: "dropped-on-github",
  mergingClaimed: "merging-claimed",
  mergingUnknown: "merging-unknown",
  sendingPending: "sending-pending",
  sendingBehind: "sending-behind",
  sendingDiverged: "sending-diverged",
  conflictAuthor: "conflict",
  conflictTold: "conflict",
  conflictMerger: "conflict",
  conflictReader: "conflict",
  rebuildFailedAuthor: "rebuild-failed",
  rebuildFailedAcceptAgain: "rebuild-failed",
  rebuildFailedMerger: "rebuild-failed",
  rebuildFailedReader: "rebuild-failed",
  baseDropped: "base-dropped",
  baseFirst: "base-first",
  githubWaitChecks: "github-wait-checks",
  githubWaitReview: "github-wait-review",
  mergeWaitsChecks: "merge-waits-checks",
  mergeWaitsChecksReader: "merge-waits-checks",
  mergeWaitsReview: "merge-waits-review",
  mergeWaitsBase: "merge-waits-base",
  notMergedAuthor: "not-merged-refused",
  notMergedRefusedMerger: "not-merged-refused",
  notMergedOtherMerger: "not-merged-refused",
  notMergedConflict: "not-merged-conflict",
  notMergedCheck: "not-merged-check-failed",
  notMergedNoRight: "not-merged-no-right",
  notMergedTurnedOff: "not-merged-turned-off",
  notMergedNotNow: "not-merged-not-now",
  notMergedUnknown: "not-merged",
  newerWorkAuthor: "ready",
  newerWorkAuthorWorking: "working",
  newerWorkMerger: "newer-work",
  newerWorkReader: "newer-work",
  mergeableAuthor: "mergeable",
  mergeableAuthorMayAsk: "mergeable",
  mergeableAuthorHasAsked: "mergeable",
  mergeableAuthorWaitsForSoleMerger: "mergeable",
  mergeableMergerAsked: "mergeable",
  mergeableOtherMerger: "mergeable",
  mergeableSoleMerger: "mergeable",
  mergeableAutomatedMate: "mergeable",
  mergeableReader: "mergeable",
  mergeableMainMoved: "mergeable",
  mergeableWithChecks: "mergeable",
  mergeableWithRule: "mergeable",

  rebuilding: null,
  unknownDraft: "unknown",
  unknownChange: "unknown",
  question: "question",
  running: "running",
  previewBirth: "preview-birth",
  previewVersion: "preview-version",
  previewWork: "preview-work",
  previewUnpassed: "preview-unpassed",
  previewUnknown: "unknown",
} satisfies Record<LiteralName, string | null>;

const withoutTone = new Set<LiteralName>([
  "working",
  "newerWorkAuthorWorking",
  "mergedInMate",
  "mergedByRule",
  "mergedOnGitHub",
  "mergedAsPartOf",
  "droppedInMate",
  "droppedOnGitHub",
  "rebuilding",
  "unknownDraft",
  "unknownChange",
  "previewUnknown",
]);

// witness: packages/client-runtime/src/zerops/standingTable.ts | stopped: "ready-stopped" → stopped: "ready-after-failure"
it("ZV229: Each standing takes its phrase key from HQ's reason and note, with the Draft first when HQ answers both sides so a ready Draft keeps its phrase", () => {
  expectTypeOf<NonNullable<ChangeLiteral["standing"]["draft"]>["kind"]>().toEqualTypeOf<
    HqDraftStanding["kind"]
  >();
  expectTypeOf<NonNullable<ChangeLiteral["standing"]["change"]>["kind"]>().toEqualTypeOf<
    HqAcceptedChangeStanding["kind"]
  >();
  expectTypeOf<Extract<Literal, HqPreview>["kind"]>().toEqualTypeOf<HqPreview["kind"]>();

  for (const name of names) {
    expect(standingRow(standingLiterals[name])?.phraseKey, name).toBe(phrases[name]);
  }
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | ["working", "merged", "dropped", "unknown"] → ["working", "merged", "unknown"]
it("ZV230: Working, settled and unknown standings have no tone so a dropped change leaves the strip, and a missing HQ answer yields no row", () => {
  for (const name of withoutTone) {
    expect(standingRow(standingLiterals[name])?.tone, name).toBe("none");
  }
  expect(standingRow(undefined)).toBeUndefined();
  expect(standingRow({})).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | presses: may, → presses: may.toReversed(),
it("ZV231: The row keeps the exact presses in the order HQ offers them so Drop stays after the offered action", () => {
  for (const name of names) {
    const answer = standingLiterals[name];
    expect(standingRow(answer)?.presses, name).toEqual("may" in answer ? answer.may : []);
  }
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | asks ? "asks" : "quiet" → asks ? "quiet" : "asks"
it("ZV232: A visible standing counts in Waiting on you only when HQ says it waits on this reader, so two mergers can see the same presses and different counts", () => {
  for (const name of names) {
    if (withoutTone.has(name)) continue;
    const answer = standingLiterals[name];
    expect(standingRow(answer)?.tone, name).toBe(
      "asks" in answer && answer.asks ? "asks" : "quiet",
    );
  }
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | build.reason === "not on the Preview before go-live" → build.reason !== "not on the Preview before go-live"
it("ZV244: A change brought over before the Preview is waiting for its author and quiet for other readers, while a failed build stays stuck; breaks: a change that never ran tells every reader that its build failed", () => {
  const L = standingLiterals;
  const cases = [
    [L.rebuildFailedAcceptAgain, cutoverPreviewBuild, "preview-not-yet", "asks", "off"],
    [L.rebuildFailedMerger, cutoverPreviewBuild, "preview-not-yet", "quiet", "off"],
    [L.rebuildFailedReader, cutoverPreviewBuild, "preview-not-yet", "quiet", "off"],
    [
      L.rebuildFailedAuthor,
      { ...cutoverPreviewBuild, state: "failed" },
      "rebuild-failed",
      "asks",
      "attention",
    ],
    [
      L.rebuildFailedReader,
      { ...cutoverPreviewBuild, reason: "a stage did not answer" },
      "rebuild-failed",
      "quiet",
      "attention",
    ],
  ] as const;
  for (const [answer, previewBuild, phraseKey, tone, status] of cases) {
    const row = standingRow({ ...answer, previewBuild });
    expect(row).toEqual({ phraseKey, tone, presses: answer.may, draft: false });
    expect(changeLineTone(row)).toBe(status);
  }
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | noteKey: note → noteKey: undefined
it("ZV278: An acceptance that will merge and the versions accepted or merged by rule keep HQ's notes alongside their standings", () => {
  expect(standingRow(standingLiterals.acceptingThenMerges)?.noteKey).toBe("then-merges");
  expect(standingRow(standingLiterals.mergeableWithRule)?.noteKey).toBe("accepted-by-rule");
  expect(standingRow(standingLiterals.mergedByRule)?.noteKey).toBe("merged-by-rule");
  expect(standingRow(standingLiterals.acceptingBuilding)?.noteKey).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | : "not-merged"; → : "not-merged-refused";
it("ZV279: An unrecognized reason keeps the not-merged row and only HQ's presses", () => {
  expect(standingRow(standingLiterals.notMergedUnknown)).toEqual({
    phraseKey: "not-merged",
    tone: "asks",
    presses: ["review", "drop"],
    draft: false,
  });
});
