import { mateTaskSourceLabel, type MateTaskSource } from "@t3tools/contracts";
import {
  HqChange,
  type HqAcceptedChangeStanding,
  type HqChangeStanding,
  type HqDraftStanding,
  type HqPreview,
} from "@t3tools/shared/hqChanges";
import { HqNavigationChange } from "@t3tools/shared/hqStream";
import * as Schema from "effect/Schema";
import { expect, expectTypeOf, it } from "vite-plus/test";
import { changeLineTone } from "./mateNextStep.ts";
import {
  acceptingAlreadyBuiltLiteral,
  baseStandingLiterals as B,
  cutoverPreviewBuild,
  readyNoteColleagueLiterals,
  standingLiterals as baseLiterals,
  taskStandingLiterals as T,
  unknownReadyNoteLiteral,
} from "./standingLiterals.ts";
import { changeNumberLabel, standingRow } from "./standingTable.ts";

const standingLiterals = { ...baseLiterals, ...readyNoteColleagueLiterals };
type LiteralName = keyof typeof standingLiterals;
type Literal = (typeof standingLiterals)[LiteralName];
type ChangeLiteral = Extract<Literal, { readonly standing: HqChangeStanding }>;

const names = Object.keys(standingLiterals) as LiteralName[];
const phrases = {
  working: "working",
  acceptingBuilding: "accepting-building",
  acceptingBuildingReader: "accepting-building",
  acceptingThenMerges: "accepting-building",
  acceptingOffline: "accepting-waiting-offline",
  acceptingStage: "accepting-waiting-stage",
  acceptingUnavailable: "accepting-unavailable",
  failed: "failed",
  ruleStopped: "rule-stopped",
  ruleStoppedWithResume: "rule-stopped",
  blockedBaseNotAccepted: "blocked-base-not-accepted",
  blockedBaseDropped: "blocked-base-dropped",
  blockedHoldsOtherWork: "blocked-holds-other-work",
  ready: "ready",
  readyAcceptFirst: "ready",
  readyMergeFirst: "ready",
  readyFirstVersion: "ready-first-version",
  readyFirstVersionColleague: "ready-first-version",
  readyBuiltWhileWorking: "ready-built-while-working",
  readyBuiltWhileWorkingColleague: "ready-built-while-working",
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
  conflictWaiting: "conflict",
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

  rebuilding: "rebuilding",
  unknownDraft: "unknown",
  unknownChange: "unknown",
  blockedGitHubDisconnected: "blocked-github-disconnected",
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
  "unknownDraft",
  "unknownChange",
  "previewUnknown",
]);

// witness: packages/client-runtime/src/zerops/standingTable.ts | return `${row.workKind === "draft" ? "Draft" : "Change"} ${label}`; → return `Change ${label}`;
it("ZV335: A numbered reference says Draft for the displayed draft and Change for the accepted row; breaks: a draft is called a change before Accept", () => {
  const cases = [
    [standingLiterals.ready, "Draft #10"],
    [standingLiterals.mergeableMergerAsked, "Change #10"],
    [undefined, "#10"],
  ] as const;
  for (const [answer, label] of cases) {
    expect(changeNumberLabel(10, standingRow(answer))).toBe(label);
  }
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | !accepted && (draft || droppedDraft) → draft || droppedDraft
it("ZV369: An Accepted change with a newer revision stays a numbered Change while its Draft still supplies the review standing", () => {
  const row = standingRow(standingLiterals.newerWorkAuthor);
  expect(row).toMatchObject({ draft: true, workKind: "change", phraseKey: "ready" });
  expect(changeNumberLabel(12, row)).toBe("Change #12");
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | stopped: "ready-stopped" → stopped: "ready-after-failure"
it("ZV229: Each standing takes its phrase key from HQ's reason and note, and a ready Draft keeps its phrase when the Change has newer work", () => {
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
  const unknown = Schema.decodeUnknownSync(HqNavigationChange)({
    ...B.baseNotAccepted,
    standing: { draft: { kind: "blocked", reason: "a later reason" }, change: null },
  });
  expect(standingRow(unknown)).toMatchObject({ phraseKey: "unknown", presses: [], tone: "none" });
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
  expect(
    standingRow({ ...standingLiterals.ready, may: ["accept", "drop", "end-task"] })?.presses,
  ).toEqual(["accept", "drop"]);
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
    expect(row).toEqual({ phraseKey, tone, presses: answer.may, draft: false, workKind: "change" });
    expect(changeLineTone(row)).toBe(status);
  }
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | item?.kind === "mergeable" && acceptedVersion?.byRule === true → item?.kind === "mergeable" && item.notes?.length
it("ZV278: An acceptance that will merge and a change merged by rule keep HQ's notes, and a change ready to merge names the rule exactly when HQ says the rule accepted its version; breaks: the rule line appears for a person's Accept or in another standing", () => {
  expect(standingRow(standingLiterals.acceptingThenMerges)?.noteKey).toBe("then-merges");
  expect(standingRow(standingLiterals.mergedByRule)?.noteKey).toBe("merged-by-rule");
  expect(standingRow(standingLiterals.acceptingBuilding)?.noteKey).toBeUndefined();

  const { acceptedVersion } = standingLiterals.mergeableWithRule;
  const { byRule: _byRule, ...personVersion } = acceptedVersion;
  const ready = standingLiterals.mergeableAuthor;
  expect(standingRow({ ...ready, acceptedVersion })?.noteKey).toBe("accepted-by-rule");
  const hqNote = {
    draft: null,
    change: { kind: "mergeable", notes: ["main moved"] },
  } as const;
  expect(
    standingRow({ ...ready, standing: hqNote, acceptedVersion: personVersion })?.noteKey,
  ).toBeUndefined();
  for (const [name, noteKey] of [
    ["acceptingBuilding", undefined],
    ["acceptingThenMerges", "then-merges"],
    ["sendingPending", undefined],
    ["mergedInMate", undefined],
    ["mergedByRule", "merged-by-rule"],
    ["notMergedAuthor", undefined],
  ] as const) {
    expect(standingRow({ ...standingLiterals[name], acceptedVersion })?.noteKey, name).toBe(
      noteKey,
    );
  }
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | : "not-merged"; → : "not-merged-refused";
it("ZV279: An unrecognized reason keeps the not-merged row and only HQ's presses", () => {
  expect(standingRow(standingLiterals.notMergedUnknown)).toEqual({
    phraseKey: "not-merged",
    tone: "asks",
    presses: ["review", "drop"],
    draft: false,
    workKind: "change",
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | const offered = NOT_MERGED_PHRASES.has(phrase) ? offeredRepairs(mergeRefusal) : []; → const offered = NOT_MERGED_PHRASES.has(phrase) ? offeredRepairs(undefined) : [];
it("ZV514: A change HQ did not merge carries the keep-work and remove-work recoveries HQ offers on its refusal, each naming every change HQ lists, and none where HQ offers none; breaks: the author has no way to recover the dropped work HQ named", () => {
  const dropped = { reason: "held_work_dropped", changes: [7, 9] };
  const offered = { ...dropped, offers: ["keep_work", "remove_work"] };
  expect(
    standingRow({ ...standingLiterals.notMergedAuthor, mergeRefusal: offered }, true)?.basePresses,
  ).toEqual([
    { kind: "keep-work", numbers: [7, 9] },
    { kind: "remove-work", numbers: [7, 9] },
  ]);
  expect(
    standingRow({ ...standingLiterals.notMergedOtherMerger, mergeRefusal: dropped }, true)
      ?.basePresses,
  ).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | [{ kind: "view-base", number }] → [{ kind: "view-base", number: number + 1 }]
it("ZV308: A change waiting to merge behind its base offers View of the base to each reader and only the Drop HQ offers; breaks: a merger is sent to the wrong change or offered Merge too soon", () => {
  for (const [answer, mayAskMate, presses] of [
    [B.baseFirst, true, ["review", "drop"]],
    [B.baseFirst, false, ["review", "drop"]],
    [B.baseFirstReader, false, ["review"]],
  ] as const) {
    expect(standingRow(answer, mayAskMate)).toEqual({
      phraseKey: "base-first",
      draft: false,
      workKind: "change",
      tone: "quiet",
      presses,
      basePresses: [{ kind: "view-base", number: B.layout.number }],
    });
  }
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | case "blocked-base-not-accepted": → case "blocked-base-not-accepted": return [{ kind: "bring-base-in", number }];
it("ZV309: A draft on a base still waiting to be accepted has no repair or Accept press; breaks: the author is offered a repair while its base draft waits", () => {
  expect(standingRow(B.baseNotAccepted, true)).toEqual({
    phraseKey: "blocked-base-not-accepted",
    draft: true,
    workKind: "draft",
    tone: "asks",
    presses: ["drop"],
  });
  expect(standingRow(B.baseNotAcceptedReader)).toEqual({
    phraseKey: "blocked-base-not-accepted",
    draft: true,
    workKind: "draft",
    tone: "quiet",
    presses: [],
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | { kind: "keep-base-work", number }, → { kind: "take-out-base-work", number },
it("ZV310: A dropped base offers its Mate's reader both ways to repair the child and follows HQ for Drop; breaks: the reader cannot choose to keep the dropped base's work", () => {
  for (const [answer, phraseKey, mayAskMate, tone, presses] of [
    [B.draftBaseDropped, "blocked-base-dropped", true, "asks", ["drop"]],
    [B.draftBaseDroppedReader, "blocked-base-dropped", false, "quiet", []],
    [B.changeBaseDropped, "base-dropped", true, "asks", ["review", "drop"]],
    [B.changeBaseDroppedMerger, "base-dropped", false, "quiet", ["review", "drop"]],
    [B.changeBaseDroppedReader, "base-dropped", false, "quiet", ["review"]],
  ] as const) {
    expect(standingRow(answer, mayAskMate)).toEqual({
      phraseKey,
      draft: phraseKey === "blocked-base-dropped",
      workKind: phraseKey === "blocked-base-dropped" ? "draft" : "change",
      tone,
      presses,
      ...(mayAskMate
        ? {
            basePresses: [
              { kind: "keep-base-work", number: B.layout.number },
              { kind: "take-out-base-work", number: B.layout.number },
            ],
          }
        : {}),
    });
  }
});

// witness: packages/client-runtime/src/zerops/baseNote.ts | admitted === "none" → admitted === "base"
it("ZV311: A blocked draft holding other work offers a choice about the unadmitted change to its Mate's reader; breaks: the repair uses another change or offers Accept", () => {
  expect(standingRow(B.holdsOtherWork, true)).toEqual({
    phraseKey: "blocked-holds-other-work",
    draft: true,
    workKind: "draft",
    tone: "asks",
    presses: ["drop"],
    basePresses: [
      { kind: "build-on-held-work", number: B.layout.number },
      { kind: "take-out-held-work", number: B.layout.number },
    ],
  });
  expect(standingRow(B.holdsOtherWorkReader, true)).toEqual({
    phraseKey: "blocked-holds-other-work",
    draft: true,
    workKind: "draft",
    tone: "quiet",
    presses: [],
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | { kind: "bring-base-in", number } → { kind: "build-on-held-work", number }
it("ZV312: A newer accepted base version offers to bring it in alongside HQ's ordinary draft presses; breaks: the Mate is asked to choose a new base", () => {
  expect(standingRow(B.baseNewer, true)).toEqual({
    phraseKey: "ready",
    draft: true,
    workKind: "draft",
    tone: "asks",
    presses: ["accept", "drop"],
    basePresses: [{ kind: "bring-base-in", number: B.layout.number }],
  });
  expect(standingRow(B.baseNewer)).toEqual({
    phraseKey: "ready",
    draft: true,
    workKind: "draft",
    tone: "asks",
    presses: ["accept", "drop"],
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | : "ready"; → : "ready-stopped";
it("ZV330: A ready Draft with an unfamiliar note keeps the plain ready row and its offers; breaks: a note from a newer HQ blanks a Draft", () => {
  expect(standingRow(unknownReadyNoteLiteral)).toEqual({
    phraseKey: "ready",
    tone: "asks",
    presses: ["accept", "drop"],
    draft: true,
    workKind: "draft",
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | build?.alreadyBuilt === true → build?.alreadyBuilt !== true
it("ZV331: Accepting an already-built Draft uses HQ's check-only phrase and keeps Stop in the offered order; breaks: the composer calls a check a fresh build", () => {
  expect(standingRow(acceptingAlreadyBuiltLiteral)).toEqual({
    phraseKey: "accepting-already-built",
    tone: "quiet",
    presses: ["stop", "drop"],
    draft: true,
    workKind: "draft",
  });
});

const decodeChange = Schema.decodeUnknownSync(HqChange);

function expectSourceNamed(source: MateTaskSource) {
  const label = mateTaskSourceLabel(source);
  const row = standingRow({ ...T.mergeableMerger, task: { ...T.mergeableMerger.task, source } });
  expect(row?.taskWords).toBe(`task from ${label}`);
}

// witness: packages/client-runtime/src/zerops/standingTable.ts | const tone = kind === undefined || withoutTone.has(kind) ? "none" : asks ? "asks" : "quiet"; → const tone = kind === undefined || withoutTone.has(kind) ? "none" : asks && !(kind === "mergeable" && task) ? "asks" : "quiet";
it("ZV336: HQ asks the merger to review an automated Mate's accepted task; breaks: the accepted task disappears from the merger's waiting list.", () => {
  expect(standingRow(T.mergeableMerger)).toMatchObject({
    phraseKey: "mergeable",
    noteKey: "accepted-by-rule",
    tone: "asks",
    presses: ["review", "merge", "drop"],
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | const tone = kind === undefined || withoutTone.has(kind) ? "none" : asks ? "asks" : "quiet"; → const tone = kind === undefined || withoutTone.has(kind) ? "none" : asks || (kind === "mergeable" && task) ? "asks" : "quiet";
it("ZV337: An automated Mate's accepted task stays quiet when HQ does not ask the reader; breaks: every teammate gets a merger's waiting row.", () => {
  expect(standingRow(T.mergeableReader)).toMatchObject({ tone: "quiet", presses: ["review"] });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | presses: may, → presses: kind === "rule-stopped" && task ? may.filter((press) => press !== "try-again") : may,
it("ZV338: A rule-stopped automated draft keeps HQ's Try again before Accept and Drop; breaks: the merger loses the recovery press.", () => {
  expect(standingRow(T.ruleStopped)).toMatchObject({
    phraseKey: "rule-stopped",
    tone: "asks",
    presses: ["try-again", "accept", "drop"],
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | presses: may, → presses: kind === "ready" && task ? may.filter((press) => press !== "accept") : may,
it("ZV339: An automated Mate's first draft or one with automation Off waits with HQ's Accept and Drop; breaks: a merger cannot accept the draft when the rule cannot.", () => {
  expect(standingRow(T.firstVersion)).toMatchObject({
    phraseKey: "ready-first-version",
    tone: "asks",
    presses: ["accept", "drop"],
  });
  expect(standingRow(T.automaticOff)).toMatchObject({
    phraseKey: "ready",
    tone: "asks",
    presses: ["accept", "drop"],
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | `GitHub issue #${source.number}` → `GitHub issue ${source.repo}`
it("ZV340: An accepted GitHub task names its issue number on the rule line; breaks: a merger cannot identify the issue the change answers.", () => {
  const { source } = T.mergeableMerger.task;
  expect(standingRow(T.mergeableMerger)?.taskWords).toBe(
    `task from GitHub issue #${source.number}`,
  );
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | if (source.kind === "unknown") return undefined; → if (source.kind === "unknown" || source.kind === "slack-thread") return undefined;
it("ZV341: A Slack task's rule line identifies the thread's channel; breaks: a merger cannot identify where the task came from.", () => {
  expectSourceNamed({
    kind: "slack-thread",
    title: "Improve contrast",
    workspace: "Studio",
    channel: "bugs",
    url: "https://example.org/slack",
    author: null,
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | if (source.kind === "unknown") return undefined; → if (source.kind === "unknown" || source.kind === "discord-thread") return undefined;
it("ZV342: A Discord task's rule line identifies the thread's channel; breaks: a merger cannot identify where the task came from.", () => {
  expectSourceNamed({
    kind: "discord-thread",
    title: "Improve contrast",
    server: "Studio",
    channel: "review",
    url: "https://example.org/discord",
    author: null,
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | if (source.kind === "unknown") return undefined; → if (source.kind === "unknown" || source.kind === "webhook") return undefined;
it("ZV343: A webhook task's rule line identifies the configured name; breaks: a merger cannot identify where the task came from.", () => {
  expectSourceNamed({
    kind: "webhook",
    title: "Improve contrast",
    name: "Sentry",
    url: null,
    author: null,
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | if (source.kind === "unknown") return undefined; → if (source.kind === "unknown" || source.kind === "schedule") return undefined;
it("ZV344: A schedule task's rule line identifies the configured name; breaks: a merger cannot identify where the task came from.", () => {
  expectSourceNamed({
    kind: "schedule",
    title: "Improve contrast",
    name: "Weekly audit",
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | if (source.kind === "unknown") return undefined; → if (source.kind === "unknown" || source.kind === "conversation") return undefined;
it("ZV345: A conversation task's rule line identifies its source kind; breaks: a merger cannot identify where the task came from.", () => {
  expectSourceNamed({
    kind: "conversation",
    title: "Improve contrast",
    putBy: "sam",
    mateProjectId: "wren",
    conversationId: "thread-1",
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | if (source.kind === "unknown") return undefined; → if (source.kind === "unknown" || source.kind === "board") return undefined;
it("ZV346: A Board task's rule line identifies its source kind; breaks: a merger cannot identify where the task came from.", () => {
  expectSourceNamed({
    kind: "board",
    title: "Improve contrast",
    putBy: "sam",
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | if (source.kind === "unknown") return undefined; → if (source.kind === "unknown") return source.kind;
it("ZV347: An unfamiliar task source keeps the normal ready-to-merge row without source wording; breaks: a new source kind leaves the merger without a row.", () => {
  const unknown = {
    ...T.mergeableMerger,
    task: { ...T.mergeableMerger.task, source: { kind: "other" } },
  };
  const row = standingRow(decodeChange(unknown));
  expect(row).toMatchObject({
    phraseKey: "mergeable",
    tone: "asks",
    presses: ["review", "merge", "drop"],
  });
  expect(row?.taskWords).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | const note = itemNote(item, value.acceptedVersion); → const note = kind === "mergeable" && task ? "accepted-by-rule" : itemNote(item, value.acceptedVersion);
it("ZV348: A person who takes a task keeps their ordinary change standing and an older HQ answer needs no task source; breaks: the task link falsely credits the rule.", () => {
  const taken = standingRow(T.taken);
  expect(taken).toMatchObject({ phraseKey: "mergeable", tone: "asks", presses: T.taken.may });
  expect(taken?.noteKey).toBeUndefined();
  expect(standingRow(T.withoutTask)).toMatchObject({
    phraseKey: "mergeable",
    noteKey: "accepted-by-rule",
  });
  expect(standingRow(T.withoutTask)?.taskWords).toBeUndefined();
});
