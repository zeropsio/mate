import type { MateMessageItem, ZeropsLease } from "@t3tools/contracts";
import type {
  HqAcceptedChangeStanding,
  HqChange,
  HqChangeComment,
  HqChangePress,
  HqChangeRepo,
  HqDraftStanding,
  HqRun,
  RepoListEntry,
} from "@t3tools/shared/hqChanges";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";
import type { HqWorkAsk } from "@t3tools/shared/hqWork";
import type { HqMateWork, HqNavigationChange, HqNavigationMate } from "@t3tools/shared/hqStream";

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
const needsMateUpdate = { kind: "ready", note: "needs a Mate update" } as const;
const recipeRepos = [changeRepoLiteral(RECIPE_REPO, "e".repeat(40))];

export const cutoverPreviewBuild = {
  id: "preview-1",
  number: 1,
  repos: [{ repo: "web", head: "a".repeat(40) }],
  origin: "rebuild",
  version: 1,
  state: "unavailable",
  reason: "not on the Preview before go-live",
  at: "2026-01-15T08:15:00.000Z",
} as const satisfies NonNullable<HqNavigationChange["previewBuild"]>;

const noticeVersionRepo = {
  repo: "web",
  head: "b".repeat(40),
  main: "a".repeat(40),
  builtTree: "c".repeat(40),
  headRef: "refs/changes/1/versions/1/head",
  builtRef: "refs/changes/1/versions/1/built",
};
const noticeVersion = {
  number: 1,
  title: "Colours",
  acceptedAt: "2026-01-15T08:10:00.000Z",
  repos: [noticeVersionRepo],
  body: "",
  text: "v1-text",
  buildId: "build-1",
  latestBuildId: "build-1",
  snapshot: { services: [], vaultDigest: "vault" },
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
  acceptingUnavailable: draft(
    { kind: "accepting", reason: "unavailable", retryAt: "2026-01-15T08:21:00.000Z" },
    stopAndDrop,
    false,
  ),
  // HQ's stage check of a described revision (a Preview build of origin `describe`): Accept waits.
  checkingBuilding: {
    ...draft({ kind: "checking", reason: "building" }, stopAndDrop, false),
    next: { who: "mate", move: "build-preview" },
  },
  checkingOffline: draft(
    { kind: "checking", reason: "waiting", wait: "offline" },
    stopAndDrop,
    false,
  ),
  failed: draft({ kind: "failed" }, acceptAndDrop, true),
  stageCheckFailed: {
    ...draft({ kind: "failed" }, ["drop"], false),
    next: { who: "mate", move: "describe" },
  },
  ruleStopped: draft({ kind: "rule-stopped" }, acceptAndDrop, true),
  ruleStoppedWithResume: draft({ kind: "rule-stopped" }, ["accept", "try-again", "drop"], true),
  blockedBaseNotAccepted: draft({ kind: "blocked", reason: "base not accepted" }, ["drop"], true),
  blockedBaseDropped: draft({ kind: "blocked", reason: "base dropped" }, ["drop"], true),
  blockedHoldsOtherWork: draft({ kind: "blocked", reason: "holds other work" }, ["drop"], true),
  ready: draft({ kind: "ready" }, acceptAndDrop, true),
  readyAcceptFirst: draft({ kind: "ready" }, ["accept", "accept-merge", "drop"], true),
  readyMergeFirst: draft({ kind: "ready" }, ["accept-merge", "accept", "drop"], true),
  readyFirstVersion: draft(firstVersion, acceptAndDrop, true),
  readyNeedsMateUpdate: draft(needsMateUpdate, ["drop"], false),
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
  conflictWith: change({ kind: "conflict", with: 12 }, ["review", "ask-mate", "drop"], true),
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
  // HQ holds only a recipe change for setup: its recipe repository's, with no Draft side.
  mergeWaitsSetup: {
    ...change({ kind: "merge-waits", reason: "setup", with: null }, reviewMergeAndDrop, false),
    repos: recipeRepos,
  },
  mergeWaitsSetupWith: {
    ...change({ kind: "merge-waits", reason: "setup", with: 12 }, reviewMergeAndDrop, false),
    repos: recipeRepos,
    next: { who: null, move: "wait-setup" },
  },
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
  mainMoved: change({ kind: "main-moved", repo: "api" }, ["review", "rebuild", "drop"], true),
  mainMovedMerger: change(
    { kind: "main-moved", repo: "api" },
    ["review", "rebuild-merge", "rebuild", "drop"],
    true,
  ),
  mergeableWithChecks: change(
    { kind: "mergeable", notes: ["checks state"] },
    reviewMergeAndDrop,
    true,
  ),
  mergeableWithRule: {
    ...change({ kind: "mergeable", notes: ["checks state"] }, reviewMergeAndDrop, true),
    acceptedVersion: noticeVersionByRule,
  },

  rebuilding: change({ kind: "rebuilding" }, ["review", "stop", "drop"], false),
  rechecking: change({ kind: "rebuilding", repo: "api" }, ["review", "stop", "drop"], false),
  unknownDraft: draft({ kind: "unknown" }, [], false),
  unknownChange: change({ kind: "unknown" }, [], false),
  blockedGitHubDisconnected: {
    ...change({ kind: "blocked", reason: "GitHub disconnected" }, review, true),
    next: { who: "structure-writers", move: "reconnect" },
  },
  /** GitHub deleted the repository (or put it out of the app's reach): disconnect it. */
  blockedGitHubGone: {
    ...change({ kind: "blocked", reason: "GitHub disconnected" }, review, true),
    next: { who: "structure-writers", move: "disconnect" },
  },
  /** GitHub archived the repository: unarchive it there, or disconnect it. */
  blockedGitHubArchived: {
    ...change({ kind: "blocked", reason: "GitHub disconnected" }, review, true),
    next: { who: "structure-writers", move: "unarchive" },
  },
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
} as const;

export const newerDraftReader = {
  standing: standingLiterals.newerWorkAuthor.standing,
  may: [],
  asks: false,
  next: { who: ["dana"], move: "accept" },
} as const;

/**
 * An HQ navigation record with the standing supplied by its case, joined with the Work verdict its
 * detail record carries (navigation carries none).
 */
export function navigationStandingLiteral(
  number: number,
  title: string,
  answer: Pick<HqNavigationChange, "standing" | "may" | "asks" | "next">,
): HqNavigationChange & Pick<HqChange, "work"> {
  const since = "2026-01-15T08:15:00.000Z";
  const move = answer.next?.move;
  const kind: HqWorkAsk["kind"] =
    move === "accept" ||
    move === "accept-merge" ||
    move === "merge" ||
    move === "rebuild" ||
    move === "reconnect" ||
    move === "disconnect" ||
    move === "unarchive" ||
    move === "ask-mate"
      ? move
      : "review";
  const lifecycle = answer.standing?.change?.kind;
  return {
    number,
    repos: [{ repo: "web", hasHead: true }],
    title,
    mateProjectId: "mate",
    state: "open",
    updatedAt: since,
    work: {
      key: `c:${number}`,
      title,
      state:
        lifecycle === "dropped"
          ? "ended"
          : lifecycle === "merged"
            ? "merged"
            : answer.standing?.draft != null
              ? "making"
              : "checked",
      stands: null,
      ask: answer.asks ? { kind, since } : null,
    },
    ...answer,
  };
}

const cutoverChange = {
  ...navigationStandingLiteral(1, "Colours", standingLiterals.rebuildFailedAcceptAgain),
  acceptedVersion: {
    number: 1,
    title: "Colours",
    heads: { web: cutoverPreviewBuild.repos[0].head },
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

const sitesAcceptedAt = "2026-11-28T08:15:00+01:00";
const sitesFailedAt = "2026-11-28T08:40:00+01:00";
const sitesRebuiltAt = "2026-11-28T10:02:00+01:00";
const sitesVersion = { number: 7, version: 3 } as const;
const sitesChange = {
  ...navigationStandingLiteral(sitesVersion.number, "Colours", standingLiterals.mergeableReader),
  mateProjectId: "sprig-wren",
  updatedAt: sitesAcceptedAt,
  acceptedVersion: {
    number: sitesVersion.version,
    heads: { web: "a".repeat(40) },
    title: "Colours",
    acceptedAt: sitesAcceptedAt,
  },
} satisfies HqNavigationChange;

const sitesBuild = {
  id: "preview-colours",
  number: sitesChange.number,
  repos: [{ repo: "web", head: sitesChange.acceptedVersion.heads.web }],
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
      repo: "web",
      part: "web",
      setup: "web",
      role: "changed",
      service: "webc7",
      outcome: "failed",
      phase: "health",
      appVersionId: "preview-unpassed",
      probe: { url: "http://webc7:3000", at: sitesFailedAt, status: 503 },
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
  parts: [
    {
      repo: "web",
      part: "web",
      setup: "web",
      role: "changed",
      service: "webc7",
      address: "https://webc7-a001-3000.prg1.zerops.app",
      outcome: "ok",
    },
  ],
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
    heads: { web: "b".repeat(40) },
    title: "Layout",
    acceptedAt: sitesRebuiltAt,
  },
} satisfies HqNavigationChange;

/** An Accept build stopped while its first part was building. */
export const stoppedAcceptBuild = {
  ...sitesBuild,
  id: "accept-colours",
  repos: [{ repo: "web", head: sitesChange.acceptedVersion.heads.web, main: "b".repeat(40) }],
  state: "stopped",
  steps: [{ part: "appstage", phase: "build", state: "started" }],
} as const satisfies NonNullable<HqChange["previewBuild"]>;

/** Colours' preview of the part it touches, as its Mate's runs report names it. */
const sitesPreviewRun = {
  slot: "preview",
  repo: "web",
  part: "webstage",
  host: "webc7",
  change: sitesChange.number,
  role: "changed",
  commit: sitesChange.acceptedVersion.heads.web,
  address: "https://webc7-a001-3000.prg1.zerops.app",
  state: "running",
} as const satisfies HqRun;

/**
 * Colours' preview and the change it runs for: HQ's `open` is that preview while its latest
 * Accepted version is the change's current revision.
 */
export const sitesStandingLiterals = {
  version: {
    run: sitesPreviewRun,
    change: {
      ...sitesChange,
      open: { slot: "preview", address: sitesPreviewRun.address, state: "running" },
    },
  },
  builtOn: {
    run: sitesPreviewRun,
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
    run: sitesPreviewRun,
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
  next: { run: sitesPreviewRun, change: sitesNextChange },
  building: {
    run: { ...sitesPreviewRun, state: "building" },
    change: { ...sitesChange, ...standingLiterals.acceptingBuilding, previewBuild: sitesBuild },
  },
  unpassed: {
    run: { ...sitesPreviewRun, state: "failed" },
    change: { ...sitesChange, ...standingLiterals.failed, previewBuild: sitesFailedBuild },
  },
  rebuilt: {
    run: sitesPreviewRun,
    change: { ...sitesChange, previewBuild: sitesRebuild },
  },
} satisfies Record<
  string,
  {
    readonly run: HqRun;
    readonly change: HqNavigationChange;
    readonly related?: ReadonlyArray<HqNavigationChange>;
  }
>;

const sitesRepo = {
  role: "project",
  name: "dev",
  url: "https://hq.example/git/team/sprig/dev.git",
  mainHead: null,
  updatedAt: sitesAcceptedAt,
} satisfies RepoListEntry;

const sitesDraftChange = {
  appId: "sprig",
  mateProjectId: sitesChange.mateProjectId,
  number: 8,
  repos: [changeRepoLiteral(sitesRepo.name, null)],
  branch: "feature/extra-page",
  title: "An extra page",
  body: "",
  state: "open",
  openedAt: sitesAcceptedAt,
  mergedAt: null,
  closedAt: null,
  updatedAt: sitesAcceptedAt,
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

/**
 * The detail record HQ answers for a change navigation lists: the one that carries its Work
 * verdict, at the same revision.
 */
export function changeDetailLiteral(
  change: HqNavigationChange & Pick<HqChange, "work" | "authorUserId">,
  appId = "app",
): HqChange {
  const { acceptedVersion: _summary, repos, ...fields } = change;
  return {
    ...fields,
    appId,
    body: "",
    repos: repos.map(({ repo, hasHead, ...rest }) => ({
      ...changeRepoLiteral(repo, hasHead ? "a".repeat(40) : null),
      ...rest,
    })),
    openedAt: change.updatedAt,
    mergedAt: null,
    closedAt: null,
    comments: 0,
  };
}

/** One repository of a change HQ details, open and not yet judged against its `main`. */
export function changeRepoLiteral(repo: string, head: string | null): HqChangeRepo {
  return { repo, head, mergedSha: null, landedHead: null, mergeability: "unknown", behind: false };
}

/** A navigation row's summary of a detail's Accepted version: its heads by repository. */
export const versionSummaryLiteral = ({
  repos,
  number,
  title,
  acceptedAt,
  byRule,
}: NonNullable<HqChange["acceptedVersion"]>) => ({
  number,
  title,
  acceptedAt,
  heads: Object.fromEntries(repos.map(({ repo, head }) => [repo, head])),
  ...(byRule === undefined ? {} : { byRule }),
});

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

/** Colours' latest Accepted version, as HQ's change detail holds it. */
export const sitesAcceptedVersion = {
  number: sitesChange.acceptedVersion.number,
  title: sitesChange.acceptedVersion.title,
  acceptedAt: "2026-11-21T12:15:00Z",
  repos: [
    {
      repo: "web",
      head: sitesChange.acceptedVersion.heads.web,
      main: "c".repeat(40),
      builtTree: "d".repeat(40),
      headRef: `refs/changes/${sitesChange.number}/versions/3/head`,
      builtRef: `refs/changes/${sitesChange.number}/versions/3/built`,
    },
  ],
  text: "description-3",
  body: "",
  buildId: "preview-colours",
  latestBuildId: "preview-colours",
  snapshot: {
    services: [{ name: "db", type: "postgresql", version: "16" }],
    vaultDigest: "accepted-vault-digest",
  },
} satisfies NonNullable<HqChange["acceptedVersion"]>;
const noticeRepo: HqChangeRepo = {
  ...changeRepoLiteral("web", noticeVersionRepo.head),
  mergeability: "clean",
};
const noticeAccepted = {
  ...standingLiterals.mergeableAuthor,
  appId: "app",
  number: 1,
  repos: [noticeRepo],
  mateProjectId: "mate",
  authorUserId: "dana",
  title: noticeVersion.title,
  body: "",
  state: "open",
  openedAt: "2026-01-15T08:00:00.000Z",
  updatedAt: noticeVersion.acceptedAt,
  mergedAt: null,
  closedAt: null,
  comments: 0,
  acceptedVersion: noticeVersion,
  versions: [versionSummaryLiteral(noticeVersion)],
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
const noticeMergedRepo: HqChangeRepo = {
  ...noticeRepo,
  mergedSha: "e".repeat(40),
  landedHead: noticeVersionRepo.head,
};
const noticeMergeRepo = {
  repo: "web",
  via: "hq",
  state: "merged",
  mergedSha: "e".repeat(40),
} as const;
const noticeMerged = {
  ...noticeAccepted,
  ...standingLiterals.mergedInMate,
  state: "merged",
  repos: [noticeMergedRepo],
  closedAt: noticeMergedAt,
  mergedAt: noticeMergedAt,
  updatedAt: noticeMergedAt,
  merge: {
    id: "merge-1",
    by: "ada",
    version: 1,
    state: "merged",
    repos: [noticeMergeRepo],
  },
} satisfies HqChange;

const noticeAsked = {
  ...noticeAccepted,
  ...standingLiterals.mergeableAuthorHasAsked,
  asked: { userId: "ada", at: "2026-01-15T08:14:00.000Z" },
} satisfies HqChange;

const noticePullRequest = {
  number: 358,
  state: "open",
  url: "https://github.com/example/web/pull/358",
} as const;
const noticePull = {
  ...noticeAccepted,
  repos: [{ ...noticeRepo, pullRequest: noticePullRequest, mergeRoute: { via: "github" } }],
} satisfies HqChange;

const noticeVersionTwoRepo = {
  ...noticeVersionRepo,
  head: "d".repeat(40),
  headRef: "refs/changes/1/versions/2/head",
  builtRef: "refs/changes/1/versions/2/built",
};
const noticeVersionTwo = {
  ...noticeVersion,
  number: 2,
  acceptedAt: "2026-01-15T08:16:00.000Z",
  repos: [noticeVersionTwoRepo],
  text: "v2-text",
  buildId: "build-2",
  latestBuildId: "build-2",
} satisfies NonNullable<HqChange["acceptedVersion"]>;

const noticeLaterVersion = {
  ...noticeAccepted,
  repos: [{ ...noticeRepo, head: noticeVersionTwoRepo.head }],
  acceptedVersion: noticeVersionTwo,
  versions: [versionSummaryLiteral(noticeVersionTwo), versionSummaryLiteral(noticeVersion)],
  updatedAt: noticeVersionTwo.acceptedAt,
} satisfies HqChange;

export const changeNoticeLiterals = {
  accepted: noticeAccepted,
  acceptedByRule: {
    ...noticeAccepted,
    ...standingLiterals.mergeableWithRule,
    versions: [versionSummaryLiteral(noticeVersionByRule)],
  },
  laterVersion: noticeLaterVersion,
  merged: noticeMerged,
  mergedByRule: {
    ...noticeMerged,
    ...standingLiterals.mergedByRule,
    acceptedVersion: noticeVersionByRule,
    versions: [versionSummaryLiteral(noticeVersionByRule)],
  },
  mergedOnGitHub: {
    ...noticeMerged,
    ...standingLiterals.mergedOnGitHub,
    repos: [{ ...noticeMergedRepo, landedOutside: true }],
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
      merge: { ...noticeMerged.merge, repos: [{ ...noticeMergeRepo, via: "github" }] },
      repos: [{ ...noticeMergedRepo, pullRequest: { ...noticePullRequest, state: "merged" } }],
    },
  ] as const satisfies ReadonlyArray<HqChange>,
  people: { ada: { name: "Ada King", called: "Ada K.", clientUserId: "ada-member" } },
  previewFailure: {
    item: {
      id: "preview-failure",
      kind: "notice",
      about: {
        appId: noticeAccepted.appId,
        repo: noticeRepo.repo,
        number: noticeAccepted.number,
        branch: "colours",
        head: noticeVersionRepo.head,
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
const searchBox = {
  ...navigationStandingLiteral(2, "Search box", standingLiterals.working),
  branch: "search-box",
} as const;

/** Literal Mate values and their changes, as answered by HQ. */
export const mateWorkLiterals = {
  mate: { face: "sky", madeBy: "dana", standupRequestedBy: null, bornAt: overviewAt },
  footer: { at: overviewAt, lines: [footerFix] },
  list: {
    at: overviewAt,
    lines: [footerFix, crewCopy],
  },
  twoBranches: {
    at: overviewAt,
    lines: [{ ...crewCopy, change: searchBox.number }],
  },
  workingDrafts: [navigationStandingLiteral(1, "First page", standingLiterals.working), searchBox],
} as const satisfies {
  readonly mate: Omit<typeof HqNavigationMate.Type, "work">;
  readonly footer: HqMateWork;
  readonly list: HqMateWork;
  readonly twoBranches: HqMateWork;
  readonly workingDrafts: ReadonlyArray<HqNavigationChange>;
};

function overviewChange(
  number: number,
  title: string,
  answer: Pick<HqChange, "standing" | "may" | "asks" | "next">,
  fields: Partial<HqChange> = {},
  repo: Partial<HqChangeRepo> = {},
): HqChange {
  return {
    appId: "postcards",
    number,
    repos: [{ ...changeRepoLiteral("web", overviewHead), mergeability: "clean", ...repo }],
    title,
    mateProjectId: "wren",
    body: "",
    state: "open",
    openedAt: overviewAt,
    mergedAt: null,
    closedAt: null,
    updatedAt: overviewAt,
    comments: 0,
    authorUserId: "dana",
    ...answer,
    ...fields,
  };
}

function overviewVersion(title: string): NonNullable<HqChange["acceptedVersion"]> {
  return {
    number: 1,
    repos: [
      {
        repo: "web",
        head: overviewHead,
        main: overviewHead,
        builtTree: overviewHead,
        headRef: "accepted-head",
        builtRef: "accepted-tree",
      },
    ],
    title,
    acceptedAt: overviewAt,
    text: "",
    body: "",
    buildId: "preview-build",
    latestBuildId: "preview-build",
    snapshot: { services: [], vaultDigest: "" },
  };
}

const colours = overviewChange(
  25,
  "Colours",
  standingLiterals.mergeableAuthor,
  { acceptedVersion: overviewVersion("Colours") },
  {
    pullRequest: { number: 25, url: "https://github.example/postcards/web/pull/25", state: "open" },
  },
);
const layout = overviewChange(
  24,
  "Layout",
  standingLiterals.conflictReader,
  { mateProjectId: "lark", acceptedVersion: overviewVersion("Layout"), authorUserId: "sam" },
  {
    mergeability: "conflict",
    pullRequest: { number: 24, url: "https://github.example/postcards/web/pull/24", state: "open" },
  },
);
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
    { state: "merged", updatedAt: at, mergedAt: at },
    { mergedSha: overviewHead },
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
  ruleStoppedWithReady: [footer, { ...draftWhileWorking, ...standingLiterals.ruleStopped }],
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
  rebuilding: [{ ...colours, ...standingLiterals.rebuilding }],
  stuckBranches: [
    { ...colours, ...standingLiterals.sendingDiverged },
    { ...layout, ...standingLiterals.baseDropped },
  ],
  checksAndRebuild: [
    {
      ...colours,
      ...standingLiterals.githubWaitChecks,
      // HQ names a failed required check; the pull request's aggregate decides nothing.
      standing: {
        ...standingLiterals.githubWaitChecks.standing,
        change: {
          kind: "github-wait",
          reason: "checks",
          requiredChecks: [{ repo: "web", name: "build", state: "failed" }],
        },
      },
      repos: [
        {
          ...changeRepoLiteral("web", overviewHead),
          mergeability: "clean",
          pullRequest: {
            number: 1,
            url: "https://github.example/postcards/web/pull/1",
            state: "open",
            checks: "failing",
          },
        },
      ],
    },
    { ...layout, ...standingLiterals.rebuildFailedReader },
  ],
} as const;

/** The same standing in navigation and in an application's detail. */
export function navigationOfOverviewLiteral(change: HqChange): HqNavigationChange {
  const {
    repos,
    number,
    title,
    mateProjectId,
    state,
    updatedAt,
    standing,
    may,
    asks,
    next,
    asked,
    mergeCandidates,
    acceptedVersion,
  } = change;
  return {
    number,
    repos: repos.map(({ repo, head, pullRequest }) => ({
      repo,
      hasHead: head !== null,
      ...(pullRequest === undefined ? {} : { pullRequest }),
    })),
    title,
    mateProjectId,
    state,
    updatedAt,
    standing,
    may,
    asks,
    ...(next === undefined ? {} : { next }),
    ...(asked === undefined ? {} : { asked }),
    ...(mergeCandidates === undefined ? {} : { mergeCandidates }),
    ...(acceptedVersion === undefined
      ? {}
      : { acceptedVersion: versionSummaryLiteral(acceptedVersion) }),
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
      repos: [{ repo: "web", hasHead: answer.standing.change !== null }],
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
