import type { HqPreview } from "@t3tools/shared/hqChanges";
import type { HqMateWork } from "@t3tools/shared/hqStream";
import type { MateFlowChange } from "@t3tools/client-runtime/zerops/projectFlow";
import type { MateStandingLine } from "~/components/zerops/SidebarProjectReview.logic";
import {
  acceptingAlreadyBuiltLiteral,
  baseStandingLiterals,
  failedDraftTold,
  failedDraftWaiting,
  newerDraftReader,
  readyDraftReader,
  rebuildingPreviewLiteral,
  standingFixture,
  theoStandingLiterals,
  type StandingScenario as Scenario,
} from "./harnessKit";
export { standingFixture } from "./harnessKit";
import {
  cutoverChangeLiterals,
  mateWorkLiterals,
  navigationStandingLiteral,
  standingLiterals as hq,
  taskStandingLiterals,
} from "@t3tools/client-runtime/zerops/__fixtures__/overviewStanding";
import { acceptingPreviewBuild as build } from "@t3tools/client-runtime/zerops/__fixtures__/acceptingPreviewBuild";

import { HqEnvironmentId } from "@t3tools/contracts";
import { skippedStageReason } from "@t3tools/client-runtime/zerops/__fixtures__/changeNotices";
import type { AppAddress } from "@t3tools/client-runtime/zerops";
import type { HqNavigationChange, HqNavigationJob } from "@t3tools/shared/hqStream";

import type {
  MateHeaderReview,
  ReleaseWaiting,
} from "~/components/zerops/SidebarProjectReview.logic";
import type { PlaceLine } from "~/components/zerops/projects/projectCard.logic";
import type { NextReleaseView } from "~/components/zerops/system/NextRelease.logic";
import type {
  LineBead,
  LineSegment,
  LineStation,
  ProjectLineView,
} from "~/components/zerops/system/projectLine.logic";
import type { MateWorkTrack } from "~/components/zerops/workTrack/WorkTrack";
import type { TrackChange } from "~/components/zerops/workTrack/workTrack.logic";
import { harnessPlaceVersion } from "./placeSitesFixtures";

const { head } = build;
const revision = { head, text: "words-1", state: "ready" } as const;
const github = {
  number: 358,
  url: "https://github.com/example/site/pull/358",
  state: "open",
} as const;
const asked = { userId: "ada", at: "2026-01-15T08:15:00.000Z" };
const version = {
  number: 1,
  head,
  title: "Colours",
  acceptedAt: "2026-01-15T08:15:00.000Z",
};
const failedBuild = {
  ...build,
  state: "failed",
  parts: [
    { part: "web", setup: "web", stage: "web.example.test", phase: "build", outcome: "failed" },
  ],
} as const;

function colours(
  answer: Parameters<typeof navigationStandingLiteral>[2],
  evidence: Partial<MateFlowChange> = {},
): MateFlowChange {
  return { ...navigationStandingLiteral(1, "Colours", answer), authorUserId: "dana", ...evidence };
}

const draft = colours(hq.ready);
const colleagueDraft = colours(readyDraftReader);
const colleagueLayout = colours(readyDraftReader, { number: 2, title: "Layout" });
const accepting = colours(hq.acceptingBuilding, { revision, previewBuild: build });
const conflict = colours(hq.conflictAuthor, {
  acceptedVersion: version,
  conflictPaths: ["palette.css", "header.css"],
});
const footer = {
  ...navigationStandingLiteral(2, "Footer", hq.mergeableAuthor),
  pullRequest: { ...github, checks: "passing" } as const,
};
const layout = {
  ...navigationStandingLiteral(3, "Layout", hq.mergeableAuthorHasAsked),
  asked,
};
const search = {
  ...navigationStandingLiteral(4, "Search box", hq.conflictAuthor),
  acceptedVersion: version,
  conflictPaths: ["search.ts"],
};
const namedMerger = colours(hq.mergeableMergerAsked, { asked });

function one(label: string, change: MateFlowChange, reader?: string): Scenario {
  return { label, changes: [change], ...(reader === undefined ? {} : { viewerUserId: reader }) };
}

export const composerStandingStates: Readonly<Record<string, Scenario>> = {
  "S-base-first": {
    label: "Merge the base first",
    changes: [baseStandingLiterals.baseFirst],
    related: [baseStandingLiterals.layout],
  },
  "S-blocked-base": {
    label: "Base draft awaits acceptance",
    changes: [baseStandingLiterals.baseNotAccepted],
    related: [baseStandingLiterals.layout],
  },
  "S-base-dropped": {
    label: "Base dropped",
    changes: [baseStandingLiterals.draftBaseDropped],
    related: [baseStandingLiterals.layout],
  },
  "S-blocked-holds": {
    label: "Holds other work",
    changes: [baseStandingLiterals.holdsOtherWork],
    related: [baseStandingLiterals.layout],
  },
  "S-ready": one("Draft ready", draft),
  "S-first": one("First version ready", colours(hq.readyFirstVersion)),
  "S-built": one("Built while working", colours(hq.readyBuiltWhileWorking)),
  "S-after-failure": one("Draft revised after failure", colours(hq.readyAfterFailure)),
  "S-accepting": one("Putting the draft on the Preview", accepting),
  "S-accepting-merge": one(
    "Putting the draft on the Preview, then merging",
    colours(hq.acceptingThenMerges, { revision, previewBuild: build }),
  ),
  "S-accepting-built": one(
    "Checking an already-built draft",
    colours(acceptingAlreadyBuiltLiteral, {
      number: acceptingAlreadyBuiltLiteral.previewBuild.number,
      revision,
      previewBuild: acceptingAlreadyBuiltLiteral.previewBuild,
    }),
  ),
  "S-waiting-offline": one("Waiting for its Mate", { ...accepting, ...hq.acceptingOffline }),
  "S-waiting-stage": one("Waiting for a stage", {
    ...accepting,
    ...hq.acceptingStage,
    next: { who: null, move: "wait-stage", on: { repo: "web", number: 4 } },
  }),
  "S-unavailable": one("A stage did not answer", { ...accepting, ...hq.acceptingUnavailable }),
  "S-failed": one("Preview failed", colours(failedDraftTold, { previewBuild: failedBuild })),
  "S-failed-waiting": one(
    "Preview failure notice waiting",
    colours(failedDraftWaiting, { previewBuild: failedBuild }),
  ),
  "S-rule-stopped": one(
    "Automatic accept stopped",
    colours(hq.ruleStopped, { previewBuild: failedBuild }),
  ),
  "S-sending": one("Sending to GitHub", colours(hq.sendingPending)),
  "S-mergeable": one("Ready to merge", colours(hq.mergeableAuthor)),
  "S-rebuild-preview": one("Rebuild after main moved", colours(hq.mergeableMainMoved)),
  "S-mergeable-automated": {
    ...one(
      "Automated task ready to merge",
      { ...taskStandingLiterals.mergeableMerger, hasHead: true },
      "ada",
    ),
    mateName: "Pax",
    ownerUserId: null,
  },
  "S-mergeable-github": one(
    "Ready to merge on GitHub",
    colours(hq.mergeableWithChecks, { pullRequest: { ...github, checks: "passing" } }),
  ),
  "S-mergeable-task": one(
    "Your change from a task",
    colours(hq.mergeableWithRule, {
      task: taskStandingLiterals.mergeableMerger.task,
      pullRequest: { ...github, checks: "passing" },
    }),
  ),
  "S-mergeable-asked": one("Asked to merge", namedMerger, "ada"),
  "S-mergeable-colleague": one(
    "Another merger was asked",
    colours(hq.mergeableOtherMerger, { asked }),
    "sam",
  ),
  "S-ask-merger": one(
    "May ask a merger",
    colours(hq.mergeableAuthorMayAsk, { mergeCandidates: ["ada", "sam"] }),
  ),
  "S-waits-mergers": one("Waits for a merger", colours(hq.mergeableAuthorHasAsked, { asked })),
  "S-github-checks": one(
    "GitHub checks running",
    colours(hq.githubWaitChecks, { pullRequest: { ...github, checks: "pending" } }),
  ),
  "S-github-checks-failed": one(
    "GitHub checks failed",
    colours(hq.githubWaitChecks, { pullRequest: { ...github, checks: "failing" } }),
  ),
  "S-github-review": one(
    "Needs a GitHub review",
    colours(hq.githubWaitReview, { pullRequest: github }),
  ),
  "S-conflict": one("Author sees a conflict", conflict),
  "S-conflict-waiting": one("Conflict notice waiting", { ...conflict, ...hq.conflictWaiting }),
  "S-conflict-told": one("Mate was told about the conflict", { ...conflict, ...hq.conflictTold }),
  "S-conflict-other": one(
    "Colleague sees a conflict",
    { ...conflict, ...hq.conflictReader },
    "sam",
  ),
  "S-rebuild-failed": one(
    "Rebuild failed",
    colours(hq.rebuildFailedAuthor, {
      previewBuild: { ...failedBuild, origin: "rebuild", version: 1 },
    }),
  ),
  "S-preview-not-yet": one("Not on the Preview yet", cutoverChangeLiterals.author),
  "S-preview-not-yet-colleague": one(
    "Not on the Preview yet, colleague",
    cutoverChangeLiterals.colleague,
    "sam",
  ),
  "S-preview-not-yet-list": {
    label: "A change waiting for its first Preview with other work",
    changes: [cutoverChangeLiterals.author, layout],
  },
  "S-newer-work": one(
    "New draft after accepting",
    colours(hq.newerWorkAuthor, { acceptedVersion: version }),
  ),
  "S-newer-work-other": one(
    "New draft with an earlier version on the Preview",
    colours(newerDraftReader, { acceptedVersion: version }),
    "sam",
  ),
  "S-merging": one("Merging", colours(hq.mergingClaimed)),
  "S-merge-waits": one(
    "Merges when ready",
    colours(hq.mergeWaitsChecks, {
      acceptedVersion: version,
      pullRequest: { ...github, checks: "pending" },
    }),
  ),
  "S-merge-waits-unread": one(
    "Merges when ready, checks unread",
    colours(hq.mergeWaitsChecks, {
      acceptedVersion: version,
      pullRequest: github,
    }),
  ),
  "S-not-merged": one(
    "Automatic merge ended",
    colours(hq.notMergedCheck, {
      acceptedVersion: version,
      pullRequest: { ...github, checks: "failing" },
    }),
  ),
  "S-many-drafts": {
    label: "Two drafts",
    changes: [draft, navigationStandingLiteral(2, "Layout", hq.ready)],
  },
  "S-many-changes": { label: "Two changes", changes: [colours(hq.mergeableAuthor), footer] },
  "S-many-mixed": { label: "One draft and two changes", changes: [accepting, footer, layout] },
  "S-waits-four": {
    label: "Four wait: a draft, two not on the Preview yet, a conflict",
    changes: [
      { ...draft, number: 20, title: "Gift cards at checkout" },
      { ...cutoverChangeLiterals.author, number: 18, title: "Opening hours on the contact page" },
      { ...cutoverChangeLiterals.author, number: 17, title: "Newsletter signup in the footer" },
      search,
    ],
  },
  "S-many-quiet": {
    label: "Three open",
    changes: [accepting, layout, { ...footer, ...hq.sendingBehind }],
  },
  "S-many-more": {
    label: "Five open",
    changes: [
      { ...accepting, ...hq.acceptingOffline },
      footer,
      layout,
      search,
      navigationStandingLiteral(5, "Cards", hq.ready),
    ],
  },
  "S-colleague": one("Colleague's draft", colleagueDraft, "sam"),
  "S-colleague-merger": {
    label: "A colleague's draft and a change to merge",
    changes: [namedMerger, colleagueLayout],
    viewerUserId: "ada",
  },
  "S-theo": {
    label: "Theo has one draft asking",
    changes: theoStandingLiterals.waiting,
    mateName: "Theo",
  },
  "S-theo-after": {
    label: "Theo has two drafts asking",
    changes: theoStandingLiterals.settled,
    mateName: "Theo",
  },
};

export const pillStandingStates: Readonly<Record<string, Scenario>> = {
  "P-hidden": one("Only a working draft", colours(hq.working)),
  "P-view": one("View one change", colours(hq.sendingPending)),
  "P-review": one("Review one draft", draft),
  "P-review-3": {
    label: "Three items ask",
    changes: [draft, footer, search, layout],
  },
  "P-colleague": {
    label: "A colleague's drafts",
    changes: [colleagueDraft, colleagueLayout],
    viewerUserId: "sam",
  },
};

/** A Mate's open changes, numbered and titled, each with HQ's answer for it. */
const changesOf = (
  changes: ReadonlyArray<
    readonly [number, string, Parameters<typeof navigationStandingLiteral>[2]]
  >,
): ReadonlyArray<MateFlowChange> =>
  changes.map(([number, title, answer]) => ({
    ...navigationStandingLiteral(number, title, answer),
    ...(answer.standing?.change == null
      ? {}
      : { acceptedVersion: { ...version, title, number: 2 } }),
  }));

const trackVersion = (number: number): HqPreview => ({
  kind: "version",
  repo: "web",
  part: "web",
  number,
  version: 2,
});

const trackBuilding = {
  ...navigationStandingLiteral(58, "Offer pick-up at the greenhouse", hq.acceptingBuilding),
  revision: { head, text: "pick-up-description", state: "ready" },
  previewBuild: {
    ...build,
    id: "preview-pick-up",
    number: 58,
    at: "2026-12-01T10:42:00.000Z",
  },
} as const satisfies MateFlowChange;

/** The HQ Preview evidence for Wren's track. */
export const trackPreviewBuilds = {
  building: trackBuilding,
  checking: {
    ...trackBuilding,
    previewBuild: {
      ...trackBuilding.previewBuild,
      alreadyBuilt: true,
      steps: acceptingAlreadyBuiltLiteral.previewBuild.steps,
    },
  },
  watching: { ...trackBuilding, ...hq.acceptingBuildingReader },
  waiting: {
    ...trackBuilding,
    ...hq.acceptingUnavailable,
    previewBuild: { ...trackBuilding.previewBuild, state: "queued", steps: [] },
  },
  rebuilding: {
    ...rebuildingPreviewLiteral,
    title: "A newer draft",
    previewBuild: { ...rebuildingPreviewLiteral.previewBuild, steps: build.steps },
  },
  failed: {
    ...trackBuilding,
    ...failedDraftTold,
    asks: false,
    previewBuild: {
      ...trackBuilding.previewBuild,
      state: "failed",
      parts: [
        {
          part: "web",
          setup: "web",
          stage: "preview-web.plantshop.example",
          outcome: "failed",
          phase: "deploy",
          reason: "The service did not answer",
        },
      ],
    },
  },
} as const satisfies Record<string, MateFlowChange>;

/** Wren's open changes in a made-up plant shop, for its top bar's track. */
export const trackStandingStates = {
  oneDraft: {
    label: "One Draft",
    changes: changesOf([[58, "Offer pick-up at the greenhouse", hq.ready]]),
  },
  onePreview: {
    label: "One on the Preview",
    changes: changesOf([[58, "Offer pick-up at the greenhouse", hq.mergeableAuthor]]),
    previews: [trackVersion(58)],
  },
  acrossStops: {
    label: "Drafts and changes on the Preview",
    changes: changesOf([
      [61, "Show the care guide on every plant", hq.ready],
      [60, "Let people save a wish list", hq.working],
      [59, "Send a reminder to water", hq.mergeableAuthor],
      [57, "Sort the shop by light", hq.githubWaitChecks],
    ]),
    previews: [trackVersion(59)],
  },
  threeDrafts: {
    label: "Three Drafts",
    changes: changesOf([
      [63, "Add a gift note at checkout", hq.working],
      [62, "Show stock per greenhouse", hq.working],
      [61, "Show the care guide on every plant", hq.acceptingBuilding],
    ]),
  },
  many: {
    label: "Five Drafts and three accepted changes",
    changes: changesOf([
      [70, "Add a gift note at checkout", hq.ready],
      [69, "Show stock per greenhouse", hq.working],
      [68, "Let people save a wish list", hq.working],
      [67, "Show the care guide on every plant", hq.ready],
      [66, "Offer a plant subscription", hq.working],
      [65, "Send a reminder to water", hq.mergeableAuthor],
      [64, "Sort the shop by light", hq.githubWaitChecks],
      [63, "Translate the shop to German", hq.mergeableAuthor],
    ]),
    previews: [trackVersion(65)],
  },
} satisfies Record<string, Scenario>;

const { writes: _writes, ...idleCopy } = mateWorkLiterals.list.lines[1];
const coloursReady = navigationStandingLiteral(1, "Colours", hq.ready);

/** Literal Mate values and their changes, as answered by HQ. */
export const historicalMateWork = {
  ...mateWorkLiterals,
  offline: { at: mateWorkLiterals.list.at, lines: [mateWorkLiterals.list.lines[0], idleCopy] },
  listChanges: [
    coloursReady,
    navigationStandingLiteral(3, "Layout", hq.mergeableReader),
    { ...mateWorkLiterals.workingDrafts[1], ...hq.mergedInMate, state: "merged" },
  ],
  twoBranchChanges: [coloursReady, mateWorkLiterals.workingDrafts[1]],
} as const satisfies {
  readonly mate: typeof mateWorkLiterals.mate;
  readonly footer: HqMateWork;
  readonly list: HqMateWork;
  readonly offline: HqMateWork;
  readonly twoBranches: HqMateWork;
  readonly listChanges: ReadonlyArray<MateFlowChange>;
  readonly twoBranchChanges: ReadonlyArray<MateFlowChange>;
  readonly workingDrafts: ReadonlyArray<MateFlowChange>;
};

/** A made-up plant shop, its Mate Wren (`mate`), and Wren's changes in its one repository. */
const MINE = "mate";
const STAGE_ID = HqEnvironmentId.make("plant-stage");
const PRODUCTION_SINCE = "2026-12-01T07:15:00.000Z";

const STAGE: PlaceLine = {
  projectId: STAGE_ID,
  kind: "stage",
  name: "stage",
  dot: "running",
  words: ["Running"],
  trouble: false,
  ...harnessPlaceVersion({
    role: "stage",
    title: "Typography",
    at: PRODUCTION_SINCE,
    name: undefined,
    projectId: "plant-stage",
    versionKey: "typography",
    addresses: [{ service: "web", url: "https://web-stage.plantshop.example" }],
  }),
};
const production = (release: string): PlaceLine => ({
  projectId: "plant-production",
  kind: "production",
  name: "prod",
  dot: "running",
  words: ["Running"],
  trouble: false,
  ...harnessPlaceVersion({
    role: "production",
    release,
    at: PRODUCTION_SINCE,
    name: undefined,
    projectId: "plant-production",
    versionKey: release,
    addresses: [{ service: "web", url: "https://plantshop.example" }],
  }),
});
const PRODUCTION = production("v0.4.1");
const PRODUCTION_RUNS_STAGE = production("v0.4.2");

const RELEASE_READY: NextReleaseView = {
  kind: "ready",
  title: "2 changes ready for production",
  facts: [],
  verb: "Review release",
};

const merged = (where: NonNullable<TrackChange["where"]>, mateProjectId = MINE): TrackChange => ({
  open: false,
  where,
  pull: {
    kind: "code",
    mateProjectId,
    work: {
      key: "c:web:1",
      state: where.kind === "released" && where.live ? "live" : "merged",
      stands: { stage: where.kind === "on-stage", release: null, reason: null, liveIn: null },
    },
  },
});

/** A change of Wren's on the line, in its tint. */
const bead = (number: number, title: string, mark?: LineBead["mark"]): LineBead => ({
  key: `web#${String(number)}`,
  tint: "sky",
  mark,
  title,
  line: "Wren",
  pull: undefined,
});

function segment(
  key: LineSegment["key"],
  track: LineSegment["track"],
  beads: ReadonlyArray<LineBead>,
  caption = "",
): LineSegment {
  const words = caption === "" ? [] : [{ text: caption, tone: "dim" as const }];
  // A compact line says only a count of what is not this Mate's; the stage's words it leaves out.
  const short = key === "stage" ? [] : words;
  return { key, track, beads, more: 0, caption: words, short, label: key, held: false };
}

/** Wren's line: its work before `main`, what goes to the stage, what waits for production. */
function lineOf(input: {
  readonly stage: boolean;
  readonly production?: "solid" | "absent";
  readonly work?: ReadonlyArray<LineBead>;
  readonly toProduction?: ReadonlyArray<LineBead>;
  readonly release?: LineSegment["track"];
}): ProjectLineView {
  const stations: LineStation[] = [
    { kind: "mates", name: "Wren's work", node: "solid" },
    { kind: "main", name: "main", node: "solid" },
    ...(input.stage ? [{ kind: "stage" as const, name: "Stage", node: "solid" as const }] : []),
    { kind: "production", name: "Production", node: input.production ?? "solid" },
  ];
  return {
    stations,
    segments: [
      segment("work", "solid", input.work ?? []),
      ...(input.stage ? [segment("stage", "auto", [], "deploys by itself")] : []),
      segment(
        "release",
        input.production === "absent" ? "none" : (input.release ?? "solid"),
        input.toProduction ?? [],
      ),
    ],
  };
}

const PREVIEW_HOST = "preview-web.plantshop.example";

const trackPreviewAddress = (
  line: ReadonlyArray<string>,
  answers: AppAddress["answers"] = "serves",
  host = PREVIEW_HOST,
): AppAddress => ({
  key: host,
  kind: "preview",
  place: "preview",
  host,
  url: `https://${host}`,
  mate: { projectId: MINE, name: "Wren" },
  answers,
  tab: "Preview · Wren",
  line,
  versionKey: undefined,
});

const previewVersion = (title: string, version = 2, at = "2026-12-01T10:42:00.000Z") => ({
  previewAddress: trackPreviewAddress([
    "Preview",
    title,
    `version ${version}`,
    `accepted ${at.slice(11, 16)}`,
  ]),
});

function trackOf(input: {
  readonly stage?: boolean;
  readonly production?: PlaceLine | "absent";
  readonly changes?: ReadonlyArray<TrackChange>;
  readonly stageDeploys?: NonNullable<NonNullable<MateWorkTrack["project"]>["stage"]>["deploys"];
  readonly release?: NextReleaseView;
  readonly previewAddress?: AppAddress | undefined;
  readonly line: ProjectLineView;
}): MateWorkTrack {
  const stage = input.stage ?? true;
  const production = input.production ?? PRODUCTION;
  return {
    project: {
      mine: MINE,
      ladder: {
        mainStages: stage ? [{ id: STAGE_ID }] : [],
        production: production === "absent" ? "none" : "mate",
      },
      stage: stage ? { place: STAGE, deploys: input.stageDeploys } : undefined,
      production: production === "absent" ? undefined : production,
      changes: input.changes ?? [],
      release: input.release ?? { kind: "none" },
    },
    line: input.line,
    previewAddresses: input.previewAddress === undefined ? [] : [input.previewAddress],
    onRelease: () => {},
  };
}

/** Wren's Review pill over its rows, as the bar reads it: none while it has made nothing. */
function review(
  rows: ReadonlyArray<MateStandingLine>,
  words?: string,
): MateHeaderReview | undefined {
  if (rows.length === 0) return undefined;
  const asks = rows.filter((row) => row.asks);
  const quiet = words === undefined;
  const count = quiet ? rows.length : asks.length;
  return {
    rows,
    inventory: undefined,
    word: quiet ? "View" : "Review",
    quiet,
    count: quiet && count === 1 ? undefined : count,
    label: words ?? "View Wren's work",
    waiting: words === undefined ? undefined : { words, queue: asks.length > 1 ? asks : [] },
  };
}

const rows = (scenario: keyof typeof trackStandingStates) =>
  standingFixture(trackStandingStates[scenario]).rows;
const ONE_DRAFT = rows("oneDraft");
const ONE_PREVIEW = rows("onePreview");
const firstPreview = composerStandingStates["S-first"]!;
const FIRST_PREVIEW = standingFixture({
  ...firstPreview,
  changes: firstPreview.changes.map((change) => ({ ...change, number: 7 })),
  previews: [{ kind: "work", repo: "web", part: "web", number: 7 }],
}).rows;
const FIVE = rows("acrossStops");
const THREE_DRAFTS = rows("threeDrafts");
const MANY = rows("many");

function previewBuildTrack(change: HqNavigationChange, asks?: string) {
  const { rows } = standingFixture({ label: change.title, changes: [change] });
  const accepted = change.acceptedVersion;
  const failed = change.previewBuild?.state === "failed";
  const previewFacts =
    accepted === undefined
      ? {
          previewAddress: failed
            ? trackPreviewAddress(["Preview", "did not pass", "11:05"])
            : undefined,
        }
      : previewVersion(accepted.title, accepted.number, accepted.acceptedAt);
  return {
    review: review(rows, asks),
    track: {
      ...trackOf({
        ...previewFacts,
        line: lineOf({ stage: true, work: [bead(change.number, change.title)] }),
      }),
      onStop: () => Promise.resolve(),
    },
  };
}

const STAGE_MERGE = {
  kind: "code",
  mateProjectId: MINE,
  repository: "web",
  number: 58,
  title: trackPreviewBuilds.building.title,
  mergeCommitSha: "b".repeat(40),
} as const;
const STAGE_DEPLOY = {
  id: "stage-pick-up",
  kind: "deploy",
  service: "web",
  sha: null,
  ref: STAGE_MERGE.mergeCommitSha,
  state: "building",
  cause: "merge",
  reason: null,
  appVersionId: null,
  processId: null,
  requestedBy: null,
  at: "2026-12-01T10:52:00.000Z",
  endedAt: null,
  supersededBy: null,
} as const satisfies HqNavigationJob;

function stageBuildTrack(job: HqNavigationJob) {
  const failed = job.state === "failed" || job.state === "skipped";
  const work = {
    key: `c:web:${STAGE_MERGE.number}`,
    state: "merged",
    stands: null,
    busy: failed ? [] : ["stage"],
    failed: failed ? ["stage"] : [],
  } as const;
  return {
    review: review([]),
    track: trackOf({
      changes: [merged({ kind: "merged" })],
      stageDeploys: {
        merged: [{ ...STAGE_MERGE, work }],
        environment: { id: STAGE_ID, tier: "stage", jobs: [job] },
      },
      line: lineOf({ stage: true, toProduction: [bead(STAGE_MERGE.number, STAGE_MERGE.title)] }),
    }),
  };
}

export const WORK_TRACK_STATES = {
  nothing: {
    review: review([]),
    track: trackOf({ line: lineOf({ stage: true }) }),
  },
  draft: {
    review: review(ONE_DRAFT, "1 draft waits for you"),
    track: trackOf({
      previewAddress: trackPreviewAddress(["Preview", "nothing accepted yet"], "empty"),
      line: lineOf({ stage: true, work: [bead(58, "Offer pick-up at the greenhouse", "work")] }),
    }),
  },
  preview: {
    review: review(ONE_PREVIEW, "1 change waits for you"),
    track: trackOf({
      ...previewVersion("Offer pick-up at the greenhouse"),
      line: lineOf({ stage: true, work: [bead(58, "Offer pick-up at the greenhouse", "waits")] }),
    }),
  },
  firstPreview: {
    review: review(FIRST_PREVIEW, "1 draft waits for you"),
    track: trackOf({
      previewAddress: trackPreviewAddress(
        ["Preview", "Colours", "built while working", "not accepted"],
        "serves",
        "preview.sprig.example",
      ),
      line: lineOf({ stage: true, work: [bead(7, "Colours", "waits")] }),
    }),
  },
  previewBuilding: previewBuildTrack(trackPreviewBuilds.building),
  previewChecking: previewBuildTrack(trackPreviewBuilds.checking),
  previewBuildingReader: previewBuildTrack(trackPreviewBuilds.watching),
  previewWaiting: previewBuildTrack(trackPreviewBuilds.waiting),
  previewRebuilding: previewBuildTrack(trackPreviewBuilds.rebuilding),
  previewFailed: previewBuildTrack(trackPreviewBuilds.failed),
  previewFailedReview: previewBuildTrack(
    { ...trackPreviewBuilds.failed, asks: true },
    "1 draft waits for you",
  ),
  previewFailedRelease: {
    ...previewBuildTrack(trackPreviewBuilds.failed),
    release: { waiting: 2, atLeast: false },
  },
  stageDeploying: stageBuildTrack(STAGE_DEPLOY),
  stageWaiting: stageBuildTrack({ ...STAGE_DEPLOY, state: "queued" }),
  stageFailed: stageBuildTrack({
    ...STAGE_DEPLOY,
    state: "skipped",
    reason: skippedStageReason,
  }),
  quietWithHistory: {
    review: review(ONE_DRAFT.map((row) => ({ ...row, asks: false, button: "View" }))),
    track: trackOf({
      ...previewVersion("Show opening hours"),
      changes: [merged({ kind: "released", tag: "v0.4.1", live: true })],
      line: lineOf({ stage: true }),
    }),
  },
  five: {
    review: review(FIVE, "1 draft and 1 change wait for you"),
    track: trackOf({
      ...previewVersion("Send a reminder to water"),
      changes: [merged({ kind: "on-stage" }), merged({ kind: "on-stage" }, "colleague")],
      release: RELEASE_READY,
      line: lineOf({
        stage: true,
        release: "ready",
        work: [
          bead(60, "Let people save a wish list", "work"),
          bead(57, "Sort the shop by light"),
          bead(61, "Show the care guide on every plant", "waits"),
          bead(59, "Send a reminder to water", "waits"),
        ],
        toProduction: [bead(56, "Show opening hours")],
      }),
    }),
  },
  threeDrafts: {
    review: review(THREE_DRAFTS),
    track: trackOf({
      line: lineOf({
        stage: true,
        work: [
          bead(63, "Add a gift note at checkout", "work"),
          bead(62, "Show stock per greenhouse", "work"),
          bead(61, "Show the care guide on every plant", "work"),
        ],
      }),
    }),
  },
  many: {
    review: review(MANY, "2 drafts and 2 changes wait for you"),
    track: trackOf({
      ...previewVersion("Send a reminder to water"),
      changes: [
        merged({ kind: "on-stage" }),
        merged({ kind: "on-stage" }),
        merged({ kind: "on-stage" }, "colleague"),
      ],
      release: { ...RELEASE_READY, title: "3 changes ready for production" },
      line: lineOf({
        stage: true,
        release: "ready",
        work: [
          bead(69, "Show stock per greenhouse", "work"),
          bead(68, "Let people save a wish list", "work"),
          bead(66, "Offer a plant subscription", "work"),
          bead(64, "Sort the shop by light"),
          bead(70, "Add a gift note at checkout", "waits"),
          bead(67, "Show the care guide on every plant", "waits"),
          bead(65, "Send a reminder to water", "waits"),
          bead(63, "Translate the shop to German", "waits"),
        ],
        toProduction: [bead(56, "Show opening hours"), bead(55, "Add a plant finder")],
      }),
    }),
  },
  release: {
    review: review([]),
    track: trackOf({
      changes: [merged({ kind: "on-stage" }), merged({ kind: "on-stage" }, "colleague")],
      release: RELEASE_READY,
      line: lineOf({ stage: true, release: "ready", toProduction: [bead(58, "Offer pick-up")] }),
    }),
  },
  live: {
    review: review([]),
    track: trackOf({
      production: PRODUCTION_RUNS_STAGE,
      changes: [merged({ kind: "released", tag: "v0.4.2", live: true })],
      line: lineOf({ stage: true }),
    }),
  },
  noStage: {
    review: review([]),
    track: trackOf({
      stage: false,
      changes: [merged({ kind: "waits-for-production" })],
      release: { ...RELEASE_READY, title: "1 change ready for production" },
      line: lineOf({ stage: false, release: "ready", toProduction: [bead(58, "Offer pick-up")] }),
    }),
  },
  unread: {
    review: review(ONE_DRAFT, "1 draft waits for you"),
    track: { ...trackOf({ line: lineOf({ stage: true }) }), project: undefined, line: undefined },
  },
} satisfies Record<
  string,
  {
    readonly review: ReturnType<typeof review>;
    readonly track: MateWorkTrack;
    readonly release?: ReleaseWaiting;
  }
>;
