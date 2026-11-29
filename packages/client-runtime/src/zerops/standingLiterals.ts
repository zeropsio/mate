import type {
  HqAcceptedChangeStanding,
  HqChangePress,
  HqDraftStanding,
  HqPreview,
} from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";

function draft<const T extends HqDraftStanding>(
  draft: T,
  may: ReadonlyArray<HqChangePress>,
  asks: boolean,
) {
  return { standing: { draft, change: null }, may, asks } as const;
}

function change<const T extends HqAcceptedChangeStanding>(
  change: T,
  may: ReadonlyArray<HqChangePress>,
  asks: boolean,
) {
  return { standing: { draft: null, change }, may, asks } as const;
}

const acceptAndDrop = ["accept", "drop"] as const;
const stopAndDrop = ["stop", "drop"] as const;
const review = ["review"] as const;
const reviewAndDrop = ["review", "drop"] as const;
const reviewMergeAndDrop = ["review", "merge", "drop"] as const;
const mergeable = { kind: "mergeable" } as const;

export const cutoverPreviewBuild = {
  id: "preview-1",
  repo: "web",
  number: 1,
  head: "a".repeat(40),
  origin: "rebuild",
  version: 1,
  state: "unavailable",
  reason: "not on the Preview before go-live",
  at: "2026-01-15T08:15:00.000Z",
} as const satisfies NonNullable<HqNavigationChange["previewBuild"]>;

/** HQ answers shared by the table's cases and the change surfaces' fixtures. */
export const standingLiterals = {
  working: draft({ kind: "working" }, ["drop"], false),
  acceptingBuilding: draft({ kind: "accepting", reason: "building" }, stopAndDrop, false),
  acceptingOffline: draft(
    { kind: "accepting", reason: "waiting", wait: "offline" },
    stopAndDrop,
    false,
  ),
  acceptingStage: draft(
    { kind: "accepting", reason: "waiting", wait: "stage" },
    stopAndDrop,
    false,
  ),
  acceptingUnavailable: draft(
    { kind: "accepting", reason: "unavailable", retryAt: "2026-01-15T08:21:00.000Z" },
    stopAndDrop,
    false,
  ),
  failed: draft({ kind: "failed" }, acceptAndDrop, true),
  ruleStopped: draft({ kind: "rule-stopped" }, acceptAndDrop, true),
  blockedNotYourMate: draft(
    { kind: "blocked", reason: "not your Mate" },
    ["drop", "hand-author"],
    true,
  ),
  blockedBaseNotAccepted: draft({ kind: "blocked", reason: "base not accepted" }, ["drop"], true),
  blockedBaseDropped: draft({ kind: "blocked", reason: "base dropped" }, ["drop"], true),
  blockedHoldsOtherWork: draft({ kind: "blocked", reason: "holds other work" }, ["drop"], true),
  ready: draft({ kind: "ready" }, acceptAndDrop, true),
  readyFirstVersion: draft({ kind: "ready", note: "first version" }, acceptAndDrop, true),
  readyBuiltWhileWorking: draft(
    { kind: "ready", note: "built while working" },
    acceptAndDrop,
    true,
  ),
  readyAfterFailure: draft({ kind: "ready", note: "after failure" }, acceptAndDrop, true),
  readyStopped: draft({ kind: "ready", note: "stopped" }, acceptAndDrop, true),
  readyCouldNotBuild: draft({ kind: "ready", note: "could not build" }, acceptAndDrop, true),

  mergedInMate: change({ kind: "merged", reason: "in Mate" }, review, false),
  mergedOnGitHub: change({ kind: "merged", reason: "on GitHub" }, review, false),
  mergedAsPartOf: change({ kind: "merged", reason: "as part of" }, review, false),
  droppedInMate: change({ kind: "dropped", reason: "in Mate" }, review, false),
  droppedOnGitHub: change({ kind: "dropped", reason: "on GitHub" }, review, false),
  mergingClaimed: change({ kind: "merging", reason: "claimed" }, review, false),
  mergingUnknown: change({ kind: "merging", reason: "unknown" }, review, false),
  sendingPending: change({ kind: "sending", reason: "pending" }, reviewAndDrop, false),
  sendingBehind: change({ kind: "sending", reason: "behind" }, reviewAndDrop, false),
  sendingDiverged: change({ kind: "sending", reason: "diverged" }, reviewAndDrop, false),
  conflictAuthor: change({ kind: "conflict" }, ["review", "ask-mate", "drop"], true),
  conflictTold: change({ kind: "conflict", mateAsked: true }, reviewAndDrop, true),
  conflictMerger: change({ kind: "conflict" }, reviewAndDrop, false),
  conflictReader: change({ kind: "conflict" }, review, false),
  rebuildFailedAuthor: change({ kind: "rebuild-failed" }, ["review", "rebuild", "drop"], true),
  rebuildFailedAcceptAgain: change({ kind: "rebuild-failed" }, ["review", "accept", "drop"], true),
  rebuildFailedMerger: change({ kind: "rebuild-failed" }, reviewAndDrop, false),
  rebuildFailedReader: change({ kind: "rebuild-failed" }, review, false),
  baseDropped: change({ kind: "base-dropped" }, reviewAndDrop, false),
  baseFirst: change({ kind: "base-first" }, reviewAndDrop, false),
  githubWaitChecks: change({ kind: "github-wait", reason: "checks" }, reviewAndDrop, false),
  githubWaitReview: change({ kind: "github-wait", reason: "review" }, reviewAndDrop, false),
  mergeWaitsChecks: change({ kind: "merge-waits", reason: "checks" }, reviewAndDrop, false),
  mergeWaitsReview: change({ kind: "merge-waits", reason: "review" }, reviewAndDrop, false),
  mergeWaitsBase: change({ kind: "merge-waits", reason: "base" }, reviewAndDrop, false),
  notMergedAuthor: change({ kind: "not-merged", reason: "github_refused" }, reviewAndDrop, true),
  notMergedRefusedMerger: change(
    { kind: "not-merged", reason: "github_refused" },
    reviewMergeAndDrop,
    true,
  ),
  notMergedOtherMerger: change(
    { kind: "not-merged", reason: "github_refused" },
    reviewMergeAndDrop,
    false,
  ),
  newerWorkAuthor: {
    standing: { draft: { kind: "ready" }, change: { kind: "newer-work" } },
    may: acceptAndDrop,
    asks: true,
  },
  newerWorkAuthorWorking: {
    standing: { draft: { kind: "working" }, change: { kind: "newer-work" } },
    may: ["drop"],
    asks: false,
  },
  newerWorkMerger: change({ kind: "newer-work" }, reviewAndDrop, false),
  newerWorkReader: change({ kind: "newer-work" }, review, false),
  mergeableAuthor: change(mergeable, reviewMergeAndDrop, true),
  mergeableAuthorMayAsk: change(mergeable, ["review", "ask", "drop"], false),
  mergeableAuthorHasAsked: change(mergeable, ["review", "ask", "take-back", "drop"], false),
  mergeableAuthorWaitsForSoleMerger: change(mergeable, reviewAndDrop, false),
  mergeableMergerAsked: change(mergeable, reviewMergeAndDrop, true),
  mergeableOtherMerger: change(mergeable, reviewMergeAndDrop, false),
  mergeableSoleMerger: change(mergeable, reviewMergeAndDrop, true),
  mergeableAutomatedMate: change(mergeable, reviewMergeAndDrop, true),
  mergeableReader: change(mergeable, review, false),
  mergeableMainMoved: change(
    { kind: "mergeable", notes: ["main moved"] },
    ["review", "rebuild", "merge", "drop"],
    true,
  ),
  mergeableWithChecks: change(
    { kind: "mergeable", notes: ["checks state"] },
    reviewMergeAndDrop,
    true,
  ),
  mergeableWithRule: change(
    { kind: "mergeable", notes: ["main moved", "checks state", "accepted by rule"] },
    reviewMergeAndDrop,
    true,
  ),

  rebuilding: {
    standing: { draft: null, change: null },
    may: ["review", "stop", "drop"],
    asks: false,
  },
  unknownDraft: draft({ kind: "unknown" }, [], false),
  unknownChange: change({ kind: "unknown" }, [], false),
  question: { standing: { kind: "question" }, may: [], asks: true },
  running: { standing: { kind: "running" }, may: [], asks: false },

  previewBirth: { repo: "web", part: "web", kind: "birth" } satisfies HqPreview,
  previewVersion: {
    repo: "web",
    part: "web",
    kind: "version",
    number: 7,
    version: 3,
  } satisfies HqPreview,
  previewWork: { repo: "web", part: "web", kind: "work", number: 7 } satisfies HqPreview,
  previewUnpassed: { repo: "web", part: "web", kind: "unpassed" } satisfies HqPreview,
  previewUnknown: { repo: "web", part: "web", kind: "unknown" } satisfies HqPreview,
} as const;

export const readyDraftReader = draft({ kind: "ready" }, [], false);

export const newerDraftReader = {
  standing: standingLiterals.newerWorkAuthor.standing,
  may: [],
  asks: false,
} as const;

/** An HQ navigation record with the standing supplied by its case. */
export function navigationStandingLiteral(
  number: number,
  title: string,
  answer: Pick<HqNavigationChange, "standing" | "may" | "asks">,
): HqNavigationChange {
  return {
    repo: "web",
    number,
    title,
    mateProjectId: "mate",
    state: "open",
    hasHead: true,
    updatedAt: "2026-01-15T08:15:00.000Z",
    ...answer,
  };
}

const cutoverChange = {
  ...navigationStandingLiteral(1, "Colours", standingLiterals.rebuildFailedAcceptAgain),
  acceptedVersion: {
    number: 1,
    title: "Colours",
    head: cutoverPreviewBuild.head,
    acceptedAt: cutoverPreviewBuild.at,
  },
  previewBuild: cutoverPreviewBuild,
};

export const cutoverChangeLiterals = {
  author: cutoverChange,
  colleague: { ...cutoverChange, ...standingLiterals.rebuildFailedReader },
};

/** Change answers only, as they would arrive on the chat's navigation scope. */
export const navigationStandingLiterals = Object.entries(standingLiterals).flatMap(
  ([name, answer], index) =>
    "standing" in answer && "draft" in answer.standing
      ? [
          navigationStandingLiteral(index + 1, name, {
            standing: answer.standing,
            may: answer.may,
            asks: answer.asks,
          }),
        ]
      : [],
);

const theoReady = navigationStandingLiteral(
  2,
  "Přidat telefon a e-mail do patičky",
  standingLiterals.ready,
);
const theoUnavailable = navigationStandingLiteral(
  1,
  "Květ a něha jako couture květinový salon",
  standingLiterals.acceptingUnavailable,
);

/** The same two branches before and after the second draft's build attempts end. */
export const theoStandingLiterals = {
  waiting: [theoUnavailable, theoReady],
  settled: [{ ...theoUnavailable, ...standingLiterals.readyCouldNotBuild }, theoReady],
} as const;
