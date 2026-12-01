import {
  ZeropsUserId,
  type MateMessageItem,
  type ZeropsLease,
  type ZeropsRunVersionCheck,
  type ZeropsVersionRun,
} from "@t3tools/contracts";
import type {
  HqAcceptedChangeStanding,
  HqChange,
  HqChangeComment,
  HqChangePress,
  HqDraftStanding,
  HqPreview,
  RepoListEntry,
} from "@t3tools/shared/hqChanges";
import type { HqMateWork, HqNavigationChange, HqNavigationMate } from "@t3tools/shared/hqStream";
import type { HqNewWorkStart } from "@t3tools/shared/hqModes";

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
const firstVersion = { kind: "ready", note: "first version" } as const;
const builtWhileWorking = { kind: "ready", note: "built while working" } as const;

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

const noticeVersion = {
  number: 1,
  title: "Colours",
  acceptedAt: "2026-01-15T08:10:00.000Z",
  head: "b".repeat(40),
  body: "",
  text: "v1-text",
  main: "a".repeat(40),
  builtTree: "c".repeat(40),
  buildId: "build-1",
  latestBuildId: "build-1",
  snapshot: { services: [], vaultDigest: "vault" },
  headRef: "refs/changes/1/versions/1/head",
  builtRef: "refs/changes/1/versions/1/built",
} satisfies NonNullable<HqChange["acceptedVersion"]>;

const noticeVersionByRule = { ...noticeVersion, byRule: true } as const;

/** HQ answers shared by the table's cases and the change surfaces' fixtures. */
export const standingLiterals = {
  working: {
    ...draft({ kind: "working" }, ["drop"], false),
    next: { who: "mate", move: "describe" },
  },
  acceptingBuilding: {
    ...draft({ kind: "accepting", reason: "building" }, stopAndDrop, false),
    next: { who: "mate", move: "build-preview" },
  },
  acceptingBuildingReader: {
    ...draft({ kind: "accepting", reason: "building" }, [], false),
    next: { who: "mate", move: "build-preview" },
  },
  acceptingThenMerges: draft(
    { kind: "accepting", reason: "building", note: "then merges" },
    stopAndDrop,
    false,
  ),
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
  ruleStoppedWithResume: draft({ kind: "rule-stopped" }, ["accept", "try-again", "drop"], true),
  blockedBaseNotAccepted: draft({ kind: "blocked", reason: "base not accepted" }, ["drop"], true),
  blockedBaseDropped: draft({ kind: "blocked", reason: "base dropped" }, ["drop"], true),
  blockedHoldsOtherWork: draft({ kind: "blocked", reason: "holds other work" }, ["drop"], true),
  ready: draft({ kind: "ready" }, acceptAndDrop, true),
  readyAcceptFirst: draft({ kind: "ready" }, ["accept", "accept-merge", "drop"], true),
  readyMergeFirst: draft({ kind: "ready" }, ["accept-merge", "accept", "drop"], true),
  readyFirstVersion: draft(firstVersion, acceptAndDrop, true),
  readyBuiltWhileWorking: draft(builtWhileWorking, acceptAndDrop, true),
  readyAfterFailure: draft({ kind: "ready", note: "after failure" }, acceptAndDrop, true),
  readyStopped: draft({ kind: "ready", note: "stopped" }, acceptAndDrop, true),
  readyCouldNotBuild: draft({ kind: "ready", note: "could not build" }, acceptAndDrop, true),

  mergedInMate: change({ kind: "merged", reason: "in Mate" }, review, false),
  mergedByRule: change({ kind: "merged", reason: "in Mate", note: "by rule" }, review, false),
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
  conflictWaiting: {
    ...change({ kind: "conflict", notice: "waiting" }, reviewAndDrop, false),
    next: { who: "mate", move: "merge-main" },
  },
  conflictTold: {
    ...change({ kind: "conflict", notice: "taken" }, reviewAndDrop, false),
    next: { who: "mate", move: "merge-main" },
  },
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
  mergeWaitsChecks: change(
    { kind: "merge-waits", reason: "checks" },
    ["review", "not-now", "drop"],
    false,
  ),
  mergeWaitsChecksReader: change({ kind: "merge-waits", reason: "checks" }, review, false),
  mergeWaitsReview: change({ kind: "merge-waits", reason: "review" }, reviewAndDrop, false),
  mergeWaitsBase: change({ kind: "merge-waits", reason: "base" }, reviewAndDrop, false),
  notMergedAuthor: change({ kind: "not-merged", reason: "refused" }, reviewAndDrop, true),
  notMergedRefusedMerger: change(
    { kind: "not-merged", reason: "refused" },
    reviewMergeAndDrop,
    true,
  ),
  notMergedOtherMerger: change(
    { kind: "not-merged", reason: "refused" },
    reviewMergeAndDrop,
    false,
  ),
  notMergedConflict: change({ kind: "not-merged", reason: "conflict" }, reviewAndDrop, true),
  notMergedCheck: change({ kind: "not-merged", reason: "check failed" }, reviewAndDrop, true),
  notMergedNoRight: change({ kind: "not-merged", reason: "no right" }, reviewAndDrop, true),
  notMergedTurnedOff: change({ kind: "not-merged", reason: "turned off" }, reviewAndDrop, true),
  notMergedNotNow: change({ kind: "not-merged", reason: "not now" }, reviewMergeAndDrop, true),
  notMergedUnknown: change({ kind: "not-merged", reason: "future answer" }, reviewAndDrop, true),
  newerWorkAuthor: {
    standing: { draft: { kind: "ready" }, change: { kind: "newer-work" } },
    may: acceptAndDrop,
    asks: true,
  },
  newerWorkAuthorWorking: {
    standing: { draft: { kind: "working" }, change: { kind: "newer-work" } },
    may: ["drop"],
    asks: false,
    next: { who: "mate", move: "describe" },
  },
  newerWorkMerger: change({ kind: "newer-work" }, reviewAndDrop, false),
  newerWorkReader: change({ kind: "newer-work" }, review, false),
  mergeableAuthor: change(mergeable, reviewMergeAndDrop, true),
  mergeableAuthorMayAsk: {
    ...change(mergeable, ["review", "ask", "drop"], false),
    next: { who: "mergers", move: "merge" },
  },
  mergeableAuthorHasAsked: {
    ...change(mergeable, ["review", "ask", "take-back", "drop"], false),
    next: { who: ["ada"], move: "merge" },
  },
  mergeableAuthorWaitsForSoleMerger: {
    ...change(mergeable, reviewAndDrop, false),
    next: { who: ["ada"], move: "merge" },
  },
  mergeableMergerAsked: change(mergeable, reviewMergeAndDrop, true),
  mergeableOtherMerger: change(mergeable, reviewMergeAndDrop, false),
  mergeableSoleMerger: change(mergeable, reviewMergeAndDrop, true),
  mergeableAutomatedMate: change(mergeable, reviewMergeAndDrop, true),
  mergeableReader: {
    ...change(mergeable, review, false),
    next: { who: "mergers", move: "merge" },
  },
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
  mergeableWithRule: {
    ...change(
      { kind: "mergeable", notes: ["main moved", "checks state"] },
      reviewMergeAndDrop,
      true,
    ),
    acceptedVersion: noticeVersionByRule,
  },

  rebuilding: change({ kind: "rebuilding" }, ["review", "stop", "drop"], false),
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
  previewWork: { repo: "web", part: "web", kind: "work", number: 8 } satisfies HqPreview,
  previewUnpassed: { repo: "web", part: "web", kind: "unpassed" } satisfies HqPreview,
  previewUnknown: { repo: "web", part: "web", kind: "unknown" } satisfies HqPreview,
} as const;

/** A failed Draft whose Mate took HQ's notice of that failure. */
export const failedDraftTold = draft({ kind: "failed", notice: "taken" }, acceptAndDrop, true);

export const failedDraftWaiting = draft({ kind: "failed", notice: "waiting" }, acceptAndDrop, true);

export const readyDraftReader = {
  ...draft({ kind: "ready" }, [], false),
  next: { who: ["dana"], move: "accept" },
} as const;

export const readyNoteColleagueLiterals = {
  readyFirstVersionColleague: draft(firstVersion, [], false),
  readyBuiltWhileWorkingColleague: draft(builtWhileWorking, [], false),
} as const;

export const newerDraftReader = {
  standing: standingLiterals.newerWorkAuthor.standing,
  may: [],
  asks: false,
  next: { who: ["dana"], move: "accept" },
} as const;

export const unknownReadyNoteLiteral = draft(
  { kind: "ready", note: "a later note" },
  acceptAndDrop,
  true,
);

/** An HQ navigation record with the standing supplied by its case. */
export function navigationStandingLiteral(
  number: number,
  title: string,
  answer: Pick<HqNavigationChange, "standing" | "may" | "asks" | "next">,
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

const baseLayout = {
  ...navigationStandingLiteral(6, "Layout", standingLiterals.mergeableReader),
  authorUserId: "u-sam",
};
const declaredBase = { number: baseLayout.number, version: 1 };
const baseFooter = (answer: Required<Pick<HqNavigationChange, "standing" | "may" | "asks">>) => ({
  ...navigationStandingLiteral(7, "Footer", answer),
  ...answer,
});
const combinedDraft = {
  ...navigationStandingLiteral(25, "Phone polish", standingLiterals.ready),
  holds: [
    { number: 21, admitted: "combined" },
    { number: 22, admitted: "combined" },
    { number: 23, admitted: "combined" },
    { number: 24, admitted: "combined" },
  ],
} satisfies HqNavigationChange;
const combinedChildren = (
  [
    [21, "Phone menu"],
    [22, "Phone scroll"],
    [23, "App icon"],
    [24, "Phone taps"],
  ] as const
).map(([number, title]) => ({
  ...navigationStandingLiteral(number, title, {
    ...standingLiterals.ready,
    may: [],
    asks: false,
  }),
  heldBy: combinedDraft.number,
}));

/** Change relations alongside the standing HQ sends for the displayed reader. */
export const baseStandingLiterals = {
  layout: baseLayout,
  baseFirst: { ...baseFooter(standingLiterals.baseFirst), base: declaredBase },
  baseFirstReader: {
    ...baseFooter(standingLiterals.baseFirst),
    base: declaredBase,
    may: review,
  },
  baseNotAcceptedReader: {
    ...baseFooter(standingLiterals.blockedBaseNotAccepted),
    base: declaredBase,
    may: [],
    asks: false,
  },
  baseNotAccepted: {
    ...baseFooter(standingLiterals.blockedBaseNotAccepted),
    base: declaredBase,
  },
  draftBaseDropped: {
    ...baseFooter(standingLiterals.blockedBaseDropped),
    base: declaredBase,
  },
  draftBaseDroppedReader: {
    ...baseFooter(standingLiterals.blockedBaseDropped),
    base: declaredBase,
    may: [],
    asks: false,
  },
  changeBaseDropped: {
    ...baseFooter(standingLiterals.baseDropped),
    base: declaredBase,
    asks: true,
  },
  changeBaseDroppedMerger: {
    ...baseFooter(standingLiterals.baseDropped),
    base: declaredBase,
  },
  changeBaseDroppedReader: {
    ...baseFooter(standingLiterals.baseDropped),
    base: declaredBase,
    may: review,
  },
  holdsOtherWork: {
    ...baseFooter(standingLiterals.blockedHoldsOtherWork),
    holds: [{ number: baseLayout.number, admitted: "none" }],
  },
  holdsOtherWorkReader: {
    ...baseFooter(standingLiterals.blockedHoldsOtherWork),
    holds: [{ number: baseLayout.number, admitted: "none" }],
    may: [],
    asks: false,
  },
  baseNewer: {
    ...baseFooter(standingLiterals.ready),
    base: { ...declaredBase, behind: true },
  },
  without: { ...baseFooter(standingLiterals.mergeableReader), without: [baseLayout.number] },
  noNote: baseFooter(standingLiterals.ready),
  combinedDraft,
  combinedChildren,
} as const satisfies Record<
  string,
  (HqNavigationChange & { readonly authorUserId?: string }) | ReadonlyArray<HqNavigationChange>
>;

export const newWorkStartLiteral = { value: "ask" } as const satisfies HqNewWorkStart;

const sitesAcceptedAt = "2026-11-28T08:15:00+01:00";
const sitesFailedAt = "2026-11-28T08:40:00+01:00";
const sitesRebuiltAt = "2026-11-28T10:02:00+01:00";
const sitesVersion = standingLiterals.previewVersion;
const sitesChange = {
  ...navigationStandingLiteral(sitesVersion.number, "Colours", standingLiterals.mergeableReader),
  mateProjectId: "sprig-wren",
  updatedAt: sitesAcceptedAt,
  acceptedVersion: {
    number: sitesVersion.version,
    head: "a".repeat(40),
    title: "Colours",
    acceptedAt: sitesAcceptedAt,
  },
} satisfies HqNavigationChange;

const sitesBuild = {
  id: "preview-colours",
  repo: sitesChange.repo,
  number: sitesChange.number,
  head: sitesChange.acceptedVersion.head,
  origin: "accept",
  state: "building",
  at: sitesFailedAt,
  steps: [
    { part: "web", phase: "deploy", state: "started" },
    { part: "api", phase: "health", state: "passed" },
    { part: "web", phase: "build", state: "passed" },
    { part: "api", phase: "build", state: "passed" },
    { part: "api", phase: "deploy", state: "passed" },
  ],
} satisfies NonNullable<HqChange["previewBuild"]>;

export const acceptingAlreadyBuiltLiteral = {
  ...standingLiterals.acceptingBuilding,
  previewBuild: {
    ...sitesBuild,
    alreadyBuilt: true,
    steps: [{ part: "web", phase: "health", state: "started" }],
  },
} as const;

const sitesFailedBuild = {
  ...sitesBuild,
  state: "failed",
  steps: [
    { part: "web", phase: "deploy", state: "passed" },
    { part: "api", phase: "health", state: "passed" },
    { part: "web", phase: "health", state: "failed" },
    { part: "web", phase: "build", state: "passed" },
    { part: "api", phase: "build", state: "passed" },
    { part: "api", phase: "deploy", state: "passed" },
  ],
  parts: [
    {
      part: "web",
      stage: "web",
      setup: "dev",
      outcome: "failed",
      phase: "health",
      appVersionId: "preview-unpassed",
      probe: { url: "https://preview.sprig.example", at: sitesFailedAt, status: 503 },
    },
  ],
} satisfies NonNullable<HqChange["previewBuild"]>;

const sitesRebuild = {
  ...sitesBuild,
  id: "rebuild-colours",
  origin: "rebuild",
  version: sitesVersion.version,
  state: "passed",
  at: sitesRebuiltAt,
  steps: [
    { part: "web", phase: "build", state: "passed" },
    { part: "web", phase: "deploy", state: "passed" },
    { part: "web", phase: "health", state: "passed" },
  ],
  parts: [{ part: "web", stage: "web", setup: "dev", outcome: "ok" }],
} satisfies NonNullable<HqChange["previewBuild"]>;

export const rebuildingPreviewLiteral = {
  ...sitesChange,
  ...standingLiterals.rebuilding,
  previewBuild: {
    ...sitesRebuild,
    state: "building",
    steps: [{ part: "web", phase: "build", state: "started" }],
  },
} as const satisfies HqNavigationChange;

const sitesNextVersion = { ...sitesVersion, version: 4 } as const;
const sitesNextChange = {
  ...sitesChange,
  title: "Layout",
  acceptedVersion: {
    number: sitesNextVersion.version,
    head: "b".repeat(40),
    title: "Layout",
    acceptedAt: sitesRebuiltAt,
  },
} satisfies HqNavigationChange;

const sitesWorkPreview = standingLiterals.previewWork;
const sitesWorkBuild = {
  ...sitesBuild,
  id: "work-colours",
  number: sitesWorkPreview.number,
  main: "b".repeat(40),
  origin: "work",
  trigger: "setup_files",
} as const;

export const stoppedWorkBuild = {
  ...sitesWorkBuild,
  state: "stopped",
  steps: [{ part: "appstage", phase: "build", state: "started" }],
} as const satisfies NonNullable<HqChange["previewBuild"]>;

const sitesWorkChange = {
  appId: "sprig",
  repo: sitesWorkPreview.repo,
  number: sitesWorkPreview.number,
  mateProjectId: sitesChange.mateProjectId,
  authorUserId: "dana",
  branch: "colours",
  title: "Colours",
  body: "Use the same colours in the web app and in email.",
  state: "open",
  head: sitesWorkBuild.head,
  hasHead: true,
  mergedSha: null,
  landedHead: null,
  openedAt: sitesAcceptedAt,
  mergedAt: null,
  closedAt: null,
  updatedAt: sitesFailedAt,
  mergeability: "clean",
  behind: false,
  comments: 0,
  revision: { head: sitesWorkBuild.head, text: "colours", state: "ready" },
  versions: [],
  ...standingLiterals.readyBuiltWhileWorking,
  previewBuild: {
    ...sitesWorkBuild,
    state: "passed",
    steps: sitesBuild.steps.map((step) => ({ ...step, state: "passed" as const })),
  },
} satisfies HqChange & HqNavigationChange;

export const sitesStandingLiterals = {
  version: { preview: sitesVersion, change: sitesChange },
  builtOn: {
    preview: sitesVersion,
    change: {
      ...sitesChange,
      ...baseStandingLiterals.baseFirst,
      mateProjectId: sitesChange.mateProjectId,
      acceptedVersion: {
        ...sitesChange.acceptedVersion,
        title: baseStandingLiterals.baseFirst.title,
      },
    },
    related: [baseStandingLiterals.layout],
  },
  without: {
    preview: sitesVersion,
    change: {
      ...baseStandingLiterals.without,
      mateProjectId: sitesChange.mateProjectId,
      updatedAt: sitesAcceptedAt,
      acceptedVersion: {
        ...sitesChange.acceptedVersion,
        title: baseStandingLiterals.without.title,
      },
    },
    related: [baseStandingLiterals.layout],
  },
  next: { preview: sitesNextVersion, change: sitesNextChange },
  birth: { preview: standingLiterals.previewBirth, change: sitesChange },
  work: { preview: sitesWorkPreview, change: sitesWorkChange },
  workColleague: {
    preview: sitesWorkPreview,
    change: { ...sitesWorkChange, ...readyNoteColleagueLiterals.readyBuiltWhileWorkingColleague },
  },
  workBuilding: {
    preview: standingLiterals.previewBirth,
    change: {
      ...sitesWorkChange,
      ...standingLiterals.working,
      revision: { ...sitesWorkChange.revision, state: "working" },
      previewBuild: sitesWorkBuild,
    },
  },
  workFailed: {
    preview: standingLiterals.previewUnpassed,
    change: {
      ...sitesWorkChange,
      ...standingLiterals.working,
      revision: { ...sitesWorkChange.revision, state: "working" },
      previewBuild: {
        ...sitesWorkBuild,
        state: "failed",
        steps: sitesFailedBuild.steps,
        parts: sitesFailedBuild.parts,
      },
    },
  },
  unknown: { preview: standingLiterals.previewUnknown, change: sitesChange },
  building: {
    preview: sitesVersion,
    change: { ...sitesChange, ...standingLiterals.acceptingBuilding, previewBuild: sitesBuild },
  },
  unpassed: {
    preview: standingLiterals.previewUnpassed,
    change: { ...sitesChange, ...standingLiterals.failed, previewBuild: sitesFailedBuild },
  },
  rebuilt: {
    preview: sitesVersion,
    change: { ...sitesChange, previewBuild: sitesRebuild },
  },
} satisfies Record<
  string,
  {
    readonly preview: HqPreview;
    readonly change: HqNavigationChange;
    readonly related?: ReadonlyArray<HqNavigationChange>;
  }
>;

const sitesRepo = {
  name: "dev",
  url: "https://hq.example/git/team/sprig/dev.git",
  mainHead: null,
  updatedAt: sitesAcceptedAt,
} satisfies RepoListEntry;

const sitesDraftChange = {
  appId: "sprig",
  mateProjectId: sitesChange.mateProjectId,
  repo: sitesRepo.name,
  number: 8,
  branch: "feature/extra-page",
  title: "An extra page",
  body: "",
  state: "open",
  head: null,
  mergedSha: null,
  landedHead: null,
  openedAt: sitesAcceptedAt,
  mergedAt: null,
  closedAt: null,
  updatedAt: sitesAcceptedAt,
  mergeability: "unknown",
  behind: false,
  comments: 0,
  ...standingLiterals.working,
} satisfies HqChange;

export const sitesDraftLiterals = { repo: sitesRepo, change: sitesDraftChange };

const sitesDraft = {
  alias: "dev-1",
  pool: "dev",
  part: "web",
  stage: "web",
  branch: sitesDraftChange.branch,
  repo: sitesRepo.url,
  acquiredAt: sitesAcceptedAt,
  state: "held",
  devServers: [
    {
      name: "web",
      status: "running",
      url: "https://draft.sprig.example",
      readAt: sitesAcceptedAt,
    },
  ],
} satisfies ZeropsLease;

export const sitesCopyLiterals = {
  running: [sitesDraft],
  freed: [],
  unsaved: [{ ...sitesDraft, unsaved: { fileCount: 1, unpushedCommits: 0 } }],
} satisfies Record<string, ReadonlyArray<ZeropsLease>>;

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

const runVersion = {
  ...sitesChange.acceptedVersion,
  acceptedAt: "2026-11-21T12:15:00Z",
  main: "c".repeat(40),
  builtTree: "d".repeat(40),
  text: "description-3",
  body: "",
  buildId: "preview-colours",
  latestBuildId: "preview-colours",
  headRef: `refs/changes/${sitesChange.number}/versions/3/head`,
  builtRef: `refs/changes/${sitesChange.number}/versions/3/built`,
  snapshot: {
    services: [{ name: "db", type: "postgresql", version: "16" }],
    vaultDigest: "accepted-vault-digest",
  },
} satisfies NonNullable<HqChange["acceptedVersion"]>;

const runningVersion = {
  id: "run-colours",
  change: sitesChange.number,
  version: runVersion.number,
  commit: runVersion.builtTree,
  person: ZeropsUserId.make("dana"),
  origin: "chat-colours",
  state: "running",
  phase: "start",
  parts: [{ pool: "dev", alias: "dev-2", address: "https://colours.sprig.example" }],
} satisfies ZeropsVersionRun;

const otherRun = {
  ...runningVersion,
  id: "run-layout",
  change: 8,
  person: ZeropsUserId.make("ada"),
  parts: [{ pool: "dev", alias: "dev-3", address: "https://layout.sprig.example" }],
} satisfies ZeropsVersionRun;

const runCheck = {
  snapshot: {
    ...runVersion.snapshot,
    services: [{ name: "db", type: "postgresql", version: "17" }],
  },
  pools: [],
  lockfileDiffers: true,
} satisfies ZeropsRunVersionCheck;

export const runVersionLiterals = {
  version: runVersion,
  change: {
    ...sitesChange,
    appId: "sprig",
    acceptedVersion: runVersion,
    body: "",
    head: runVersion.head,
    landedHead: null,
    mergedSha: null,
    openedAt: runVersion.acceptedAt,
    mergedAt: null,
    closedAt: null,
    mergeability: "clean",
    behind: false,
    comments: 0,
  },
  check: runCheck,
  running: runningVersion,
  starting: { ...runningVersion, state: "starting", phase: "checkout", parts: [] },
  failed: {
    ...runningVersion,
    state: "failed",
    parts: [],
    reason: "The dev server did not answer on its port.",
  },
  otherRun,
  pools: [
    {
      pool: "dev",
      free: 0,
      capacity: 3,
      holders: [
        { kind: "draft", alias: "dev-1", branch: "draft/footer" },
        { kind: "run", alias: "dev-2", run: runningVersion.id },
        { kind: "run", alias: "dev-3", run: otherRun.id },
      ],
    },
  ],
} as const satisfies {
  readonly version: NonNullable<HqChange["acceptedVersion"]>;
  readonly change: HqNavigationChange & HqChange;
  readonly check: ZeropsRunVersionCheck;
  readonly running: ZeropsVersionRun;
  readonly starting: ZeropsVersionRun;
  readonly failed: ZeropsVersionRun;
  readonly otherRun: ZeropsVersionRun;
  readonly pools: ZeropsRunVersionCheck["pools"];
};
const noticeAccepted = {
  ...standingLiterals.mergeableAuthor,
  appId: "app",
  repo: "web",
  number: 1,
  mateProjectId: "mate",
  authorUserId: "dana",
  title: noticeVersion.title,
  body: "",
  head: noticeVersion.head,
  state: "open",
  mergedSha: null,
  landedHead: null,
  openedAt: "2026-01-15T08:00:00.000Z",
  updatedAt: noticeVersion.acceptedAt,
  mergedAt: null,
  closedAt: null,
  mergeability: "clean",
  behind: false,
  comments: 0,
  acceptedVersion: noticeVersion,
  versions: [noticeVersion],
} satisfies HqChange;

const pendingComment = {
  id: "comment-1",
  authorUserId: "sam",
  authorMateProjectId: null,
  body: "Could you increase the contrast of the secondary buttons?",
  createdAt: "2026-01-15T08:12:00.000Z",
} as const satisfies HqChangeComment;

const toldComment = {
  ...pendingComment,
  told: { mateProjectId: "wren", at: "2026-01-15T08:13:00.000Z" },
} as const satisfies HqChangeComment;

const mateReply = {
  id: "comment-2",
  authorUserId: null,
  authorMateProjectId: "wren",
  body: "I increased the contrast in the draft.",
  createdAt: "2026-01-15T08:14:00.000Z",
} as const satisfies HqChangeComment;

export const discussionLiterals = {
  change: {
    ...noticeAccepted,
    ...standingLiterals.mergeableReader,
    mateProjectId: "wren",
    comments: 2,
  },
  pendingComment,
  toldComment,
  mateReply,
  comments: [toldComment, mateReply],
} as const;

const noticeMergedAt = "2026-01-15T08:20:00.000Z";
const noticeMerged = {
  ...noticeAccepted,
  ...standingLiterals.mergedInMate,
  state: "merged",
  mergedSha: "e".repeat(40),
  landedHead: noticeVersion.head,
  closedAt: noticeMergedAt,
  mergedAt: noticeMergedAt,
  updatedAt: noticeMergedAt,
  merge: { id: "merge-1", by: "ada", version: 1, via: "hq", state: "merged" },
} satisfies HqChange;

const noticeAsked = {
  ...noticeAccepted,
  ...standingLiterals.mergeableAuthorHasAsked,
  asked: { userId: "ada", at: "2026-01-15T08:14:00.000Z" },
} satisfies HqChange;

const noticePull = {
  ...noticeAccepted,
  pullRequest: {
    number: 358,
    state: "open",
    url: "https://github.com/example/web/pull/358",
  },
  mergeRoute: { via: "github" },
} satisfies HqChange;

const noticeVersionTwo = {
  ...noticeVersion,
  number: 2,
  acceptedAt: "2026-01-15T08:16:00.000Z",
  head: "d".repeat(40),
  text: "v2-text",
  buildId: "build-2",
  latestBuildId: "build-2",
  headRef: "refs/changes/1/versions/2/head",
  builtRef: "refs/changes/1/versions/2/built",
} satisfies NonNullable<HqChange["acceptedVersion"]>;

const noticeVersionTwoByRule = { ...noticeVersionTwo, byRule: true } as const;

const noticeLaterVersion = {
  ...noticeAccepted,
  head: noticeVersionTwo.head,
  acceptedVersion: noticeVersionTwo,
  versions: [noticeVersionTwo, noticeVersion],
  updatedAt: noticeVersionTwo.acceptedAt,
} satisfies HqChange;

const noticeRefused = {
  ...noticeAccepted,
  ...change({ kind: "not-merged", reason: "conflict" }, reviewMergeAndDrop, true),
  merge: { ...noticeMerged.merge, id: "merge-refused-1", state: "refused" },
  updatedAt: "2026-01-15T08:17:00.000Z",
} satisfies HqChange;

export const changeNoticeLiterals = {
  accepted: noticeAccepted,
  acceptedByRule: {
    ...noticeAccepted,
    ...standingLiterals.mergeableWithRule,
    versions: [noticeVersionByRule],
  },
  asked: noticeAsked,
  askedAgain: {
    ...noticeAsked,
    asked: { userId: "sam", at: "2026-01-15T08:15:00.000Z" },
  },
  laterVersion: noticeLaterVersion,
  pullOpened: noticePull,
  pullUpdated: {
    ...noticeLaterVersion,
    pullRequest: noticePull.pullRequest,
    mergeRoute: noticePull.mergeRoute,
  },
  refused: noticeRefused,
  refusedAgain: {
    ...noticeRefused,
    ...change({ kind: "not-merged", reason: "refused" }, reviewMergeAndDrop, true),
    merge: { ...noticeRefused.merge, id: "merge-refused-2" },
    updatedAt: "2026-01-15T08:18:00.000Z",
  },
  merged: noticeMerged,
  mergedByRule: {
    ...noticeMerged,
    ...standingLiterals.mergedByRule,
    acceptedVersion: noticeVersionByRule,
    versions: [noticeVersionByRule],
  },
  laterVersionMergedByRule: {
    ...noticeMerged,
    ...standingLiterals.mergedByRule,
    head: noticeVersionTwoByRule.head,
    landedHead: noticeVersionTwoByRule.head,
    acceptedVersion: noticeVersionTwoByRule,
    versions: [noticeVersionTwoByRule, noticeVersion],
    merge: { ...noticeMerged.merge, version: noticeVersionTwoByRule.number },
  },
  mergedOnGitHub: {
    ...noticeMerged,
    ...standingLiterals.mergedOnGitHub,
    landedOutside: true,
  },
  closedOnGitHub: {
    ...noticeAccepted,
    ...standingLiterals.droppedOnGitHub,
    state: "closed",
    closedAt: noticeMergedAt,
    updatedAt: noticeMergedAt,
  },
} as const satisfies Record<string, HqChange>;

/** A change the author saw first with its named ask, and later after its Merge. */
export const noticeStackLiterals = {
  changes: [
    {
      ...noticePull,
      ...standingLiterals.mergeableAuthorHasAsked,
      asked: noticeAsked.asked,
    },
    {
      ...noticeMerged,
      merge: { ...noticeMerged.merge, via: "github" },
      pullRequest: { ...noticePull.pullRequest, state: "merged" },
    },
  ] as const satisfies ReadonlyArray<HqChange>,
  people: { ada: { name: "Ada King", called: "Ada K.", clientUserId: "ada-member" } },
  previewFailure: {
    item: {
      id: "preview-failure",
      kind: "notice",
      about: {
        appId: noticeAccepted.appId,
        repo: noticeAccepted.repo,
        number: noticeAccepted.number,
        branch: "colours",
        head: noticeAccepted.head,
        failed: ["preview-build"],
        buildId: "build-2",
      },
    } satisfies MateMessageItem,
    text: '"Colours" did not pass on the Preview: web · build · Type check failed.',
    mateName: "Wren",
  },
} as const;

const overviewHead = "a".repeat(40);
const overviewAt = "2026-01-15T08:15:00.000Z";

const footerFix = {
  repo: "web",
  host: "dev",
  branch: "footer-fix",
  head: overviewHead,
  kind: "lease",
  alias: "one",
  unsaved: 3,
  unpushed: 0,
  at: overviewAt,
} as const satisfies HqMateWork["lines"][number];

const crewCopy = {
  repo: "web",
  host: "crew",
  branch: "crew/rin",
  head: overviewHead,
  kind: "crew-copy",
  path: ".crew/rin",
  holder: { crewmate: { handle: "rin", name: "Rin" } },
  unsaved: 4,
  unpushed: 0,
  writes: "search-box",
  at: overviewAt,
} as const satisfies HqMateWork["lines"][number];
const { writes: _writes, ...idleCopy } = crewCopy;
const searchBox = {
  ...navigationStandingLiteral(2, "Search box", standingLiterals.working),
  branch: "search-box",
} as const;
const coloursReady = navigationStandingLiteral(1, "Colours", standingLiterals.ready);

/** Literal Mate values and their changes, as answered by HQ. */
export const mateWorkLiterals = {
  mate: { face: "sky", madeBy: "dana", standupRequestedBy: null, bornAt: overviewAt },
  footer: { at: overviewAt, lines: [footerFix] },
  list: {
    at: overviewAt,
    lines: [footerFix, crewCopy],
  },
  offline: { at: overviewAt, lines: [footerFix, idleCopy] },
  twoBranches: {
    at: overviewAt,
    lines: [{ ...crewCopy, change: searchBox.number }],
  },
  listChanges: [
    coloursReady,
    navigationStandingLiteral(3, "Layout", standingLiterals.mergeableReader),
    { ...searchBox, ...standingLiterals.mergedInMate, state: "merged" },
  ],
  twoBranchChanges: [coloursReady, searchBox],
  workingDrafts: [navigationStandingLiteral(1, "First page", standingLiterals.working), searchBox],
} as const satisfies {
  readonly mate: Omit<typeof HqNavigationMate.Type, "work">;
  readonly footer: HqMateWork;
  readonly list: HqMateWork;
  readonly offline: HqMateWork;
  readonly twoBranches: HqMateWork;
  readonly listChanges: ReadonlyArray<HqNavigationChange>;
  readonly twoBranchChanges: ReadonlyArray<HqNavigationChange>;
  readonly workingDrafts: ReadonlyArray<HqNavigationChange>;
};

function overviewChange(
  number: number,
  title: string,
  answer: Pick<HqChange, "standing" | "may" | "asks" | "next">,
  fields: Partial<HqChange> = {},
): HqChange {
  return {
    appId: "postcards",
    repo: "web",
    number,
    title,
    mateProjectId: "wren",
    body: "",
    state: "open",
    head: overviewHead,
    mergedSha: null,
    landedHead: null,
    openedAt: overviewAt,
    mergedAt: null,
    closedAt: null,
    updatedAt: overviewAt,
    mergeability: "clean",
    behind: false,
    comments: 0,
    authorUserId: "dana",
    ...answer,
    ...fields,
  };
}

function overviewVersion(title: string): NonNullable<HqChange["acceptedVersion"]> {
  return {
    number: 1,
    head: overviewHead,
    title,
    acceptedAt: overviewAt,
    text: "",
    main: overviewHead,
    builtTree: overviewHead,
    body: "",
    buildId: "preview-build",
    latestBuildId: "preview-build",
    snapshot: { services: [], vaultDigest: "" },
    headRef: "accepted-head",
    builtRef: "accepted-tree",
  };
}

const colours = overviewChange(25, "Colours", standingLiterals.mergeableAuthor, {
  acceptedVersion: overviewVersion("Colours"),
  pullRequest: { number: 25, url: "https://github.example/postcards/web/pull/25", state: "open" },
});
const layout = overviewChange(24, "Layout", standingLiterals.conflictReader, {
  mateProjectId: "lark",
  acceptedVersion: overviewVersion("Layout"),
  authorUserId: "sam",
  mergeability: "conflict",
  pullRequest: { number: 24, url: "https://github.example/postcards/web/pull/24", state: "open" },
});
const footer = overviewChange(26, "Footer", standingLiterals.ready);
const draftWhileWorking = overviewChange(27, "Links", standingLiterals.working);
const spacing = overviewChange(23, "Spacing", standingLiterals.mergeableReader, {
  mateProjectId: "finch",
});
const merged = Array.from({ length: 18 }, (_, index) => {
  const at = `2026-01-${String(index + 1).padStart(2, "0")}T08:15:00.000Z`;
  return overviewChange(
    index + 1,
    ["Colours", "Layout", "Footer"][index % 3] ?? "Colours",
    index === 17 ? standingLiterals.mergedOnGitHub : standingLiterals.mergedInMate,
    { state: "merged", updatedAt: at, mergedAt: at, mergedSha: overviewHead },
  );
});
const settled = [
  ...merged,
  overviewChange(19, "Margin", standingLiterals.mergedAsPartOf, {
    state: "closed",
    landedWith: 18,
  }),
  overviewChange(20, "Heading", standingLiterals.droppedInMate, { state: "closed" }),
];
const overviewDraft = { ...footer, title: "Colours" };
const overviewAccepted = {
  ...colours,
  title: "Layout",
  acceptedVersion: overviewVersion("Layout"),
};
const newerWork = { ...colours, ...standingLiterals.newerWorkAuthor };

const issueTask = {
  id: "task-colours",
  title: "Improve the contrast in the preview",
  source: {
    kind: "github-issue",
    repo: "example/postcards",
    number: 12,
    url: "https://github.com/example/postcards/issues/12",
    title: "Improve the contrast in the preview",
    author: null,
  },
} as const satisfies NonNullable<HqChange["task"]>;

const automatedMate = {
  mateProjectId: "pax",
  authorUserId: null,
  task: issueTask,
} as const;
const automatedAccepted = {
  ...colours,
  ...automatedMate,
  acceptedVersion: { ...overviewVersion("Colours"), byRule: true },
};

export const taskStandingLiterals = {
  mergeableMerger: {
    ...automatedAccepted,
    ...change(mergeable, reviewMergeAndDrop, true),
  },
  mergeableReader: {
    ...automatedAccepted,
    ...change(mergeable, review, false),
  },
  ruleStopped: {
    ...automatedMate,
    ...draft({ kind: "rule-stopped" }, ["try-again", "accept", "drop"], true),
  },
  firstVersion: {
    ...automatedMate,
    ...draft({ kind: "ready", note: "first version" }, acceptAndDrop, true),
  },
  automaticOff: {
    ...automatedMate,
    ...draft({ kind: "ready" }, acceptAndDrop, true),
  },
  withoutTask: { ...colours, ...standingLiterals.mergeableWithRule },
  taken: { ...colours, task: issueTask },
} as const;

/** The same application's HQ page as its readers see it, shared by the overview and its cases. */
export const overviewStandingLiterals = {
  mates: [
    { projectId: "wren", name: "Wren", owner: "dana" },
    { projectId: "finch", name: "Finch", owner: "ari" },
    { projectId: "lark", name: "Lark", owner: "sam" },
  ],
  readers: {
    author: [colours, layout, ...settled],
    conflictAuthor: [
      { ...colours, ...standingLiterals.mergeableReader },
      { ...layout, ...standingLiterals.conflictAuthor },
      ...settled,
    ],
    colleague: [{ ...colours, ...standingLiterals.mergeableReader }, layout, ...settled],
  },
  merger: [
    {
      ...colours,
      ...standingLiterals.mergeableMergerAsked,
      asked: { userId: "ada", at: overviewAt },
    },
    { ...spacing, ...standingLiterals.mergeableOtherMerger },
  ],
  stuck: [layout],
  empty: settled,
  legend: [spacing, colours, layout, draftWhileWorking],
  drafts: [colours, footer, { ...draftWhileWorking, ...standingLiterals.ready }],
  author: [
    overviewDraft,
    { ...overviewAccepted, ...standingLiterals.mergeableAuthorWaitsForSoleMerger },
  ],
  colleague: [
    { ...overviewDraft, ...readyDraftReader },
    { ...overviewAccepted, ...standingLiterals.mergeableReader },
  ],
  newerWork: [newerWork],
  newerWorkColleague: [{ ...newerWork, ...newerDraftReader }],
  // The Board also reads the accepted version from HQs that still send no Rebuild standing.
  rebuilding: [
    { ...colours, ...standingLiterals.rebuilding, standing: { draft: null, change: null } },
  ],
  stuckBranches: [
    { ...colours, ...standingLiterals.sendingDiverged },
    { ...layout, ...standingLiterals.baseDropped },
  ],
  checksAndRebuild: [
    {
      ...colours,
      ...standingLiterals.githubWaitChecks,
      pullRequest: {
        number: 1,
        url: "https://github.example/postcards/web/pull/1",
        state: "open",
        checks: "failing",
      },
    },
    { ...layout, ...standingLiterals.rebuildFailedReader },
  ],
} as const;

/** The same standing in navigation and in an application's detail. */
export function navigationOfOverviewLiteral(change: HqChange): HqNavigationChange {
  const {
    repo,
    number,
    title,
    mateProjectId,
    state,
    head,
    updatedAt,
    standing,
    may,
    asks,
    next,
    asked,
    mergeCandidates,
    acceptedVersion,
    pullRequest,
  } = change;
  return {
    repo,
    number,
    title,
    mateProjectId,
    state,
    hasHead: head !== null,
    updatedAt,
    standing,
    may,
    asks,
    ...(next === undefined ? {} : { next }),
    ...(asked === undefined ? {} : { asked }),
    ...(mergeCandidates === undefined ? {} : { mergeCandidates }),
    ...(acceptedVersion === undefined ? {} : { acceptedVersion }),
    ...(pullRequest === undefined ? {} : { pullRequest }),
  };
}

const menuMateAnswers = [
  ["Wren", [standingLiterals.ready, standingLiterals.failed]],
  ["Finch", [standingLiterals.ready]],
  ["Lark", [standingLiterals.ready, standingLiterals.readyFirstVersion]],
  ["Robin", [standingLiterals.mergeableAuthor]],
  ["Pip", [standingLiterals.mergeableAuthor, standingLiterals.mergeableWithChecks]],
  ["Sora", [standingLiterals.conflictAuthor]],
  ["Swift", [standingLiterals.blockedBaseNotAccepted]],
  ["Tern", [standingLiterals.newerWorkAuthor]],
  ["Dove", [standingLiterals.acceptingBuilding]],
  ["Kestrel", [standingLiterals.mergingClaimed]],
  [
    "Heron",
    [
      {
        ...standingLiterals.mergeableAuthorHasAsked,
        asked: { userId: "ada", at: overviewAt },
      },
    ],
  ],
  ["Linnet", [standingLiterals.githubWaitChecks]],
] as const;

const menuTitles = ["Colours", "Layout", "Footer"] as const;

/** HQ's navigation answers for the menu's two states, and the same Draft for another reader. */
export const menuStandingLiterals = {
  rows: menuMateAnswers.map(([name, answers], row) => ({
    name,
    projectId: name.toLowerCase(),
    changes: answers.map((answer, index) => ({
      ...navigationStandingLiteral(row * 2 + index + 1, menuTitles[index] ?? "Footer", answer),
      mateProjectId: name.toLowerCase(),
      hasHead: answer.standing.change !== null,
    })),
  })),
  application: [
    colours,
    footer,
    { ...draftWhileWorking, ...standingLiterals.ready, mateProjectId: "lark" },
  ],
  colleagueDraft: { ...footer, ...readyDraftReader },
  colleague: {
    failed: draft({ kind: "failed" }, [], false),
    blocked: draft({ kind: "blocked", reason: "base not accepted" }, [], false),
    newerWork: newerDraftReader,
  },
  person: { userId: "ada", called: "Ada K." },
} as const;
