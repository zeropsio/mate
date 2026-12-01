import { skippedStageReason } from "@t3tools/client-runtime/zerops/__fixtures__/changeNotices";
import {
  composerStandingStates,
  standingFixture,
  trackPreviewBuilds,
  trackStandingStates,
} from "@t3tools/client-runtime/zerops/__fixtures__/mateStanding";
import type { AppAddress, MateStandingLine } from "@t3tools/client-runtime/zerops";
import type { HqNavigationChange, HqNavigationJob } from "@t3tools/shared/hqStream";

import type {
  MateHeaderReview,
  ReleaseWaiting,
} from "~/components/zerops/SidebarProjectReview.logic";
import type { MatePreview } from "~/components/zerops/SidebarProjectSites.logic";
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

/** A made-up plant shop, its Mate Wren (`mate`), and Wren's changes in its one repository. */
const MINE = "mate";
const PRODUCTION_SINCE = "2026-12-01T07:15:00.000Z";

const STAGE: PlaceLine = {
  projectId: "plant-stage",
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

const merged = (where: TrackChange["where"], mateProjectId = MINE): TrackChange => ({
  open: false,
  where,
  pull: { kind: "code", mateProjectId },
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

export const trackPreview = (
  standing: MatePreview["standing"],
  observation?: MatePreview["observation"],
  host = PREVIEW_HOST,
): MatePreview => ({
  key: host,
  kind: "preview",
  service: "web",
  url: `https://${host}`,
  standing,
  observation,
});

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

const previewVersion = (
  number: number,
  title: string,
  version = 2,
  at = "2026-12-01T10:42:00.000Z",
) => ({
  preview: trackPreview(
    {
      kind: "version",
      has: {
        phraseKey: "preview-version",
        title,
        version,
        at,
        change: {
          repo: "web",
          number,
          disposition: "not-merged",
          mainMoved: false,
          earlierVersions: true,
          build: undefined,
        },
      },
    },
    { kind: "version", repo: "web", part: "web", number, version },
  ),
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
  readonly stageDeploys?: NonNullable<MateWorkTrack["project"]>["stageDeploys"];
  readonly release?: NextReleaseView;
  readonly preview?: MatePreview;
  readonly previewAddress?: AppAddress | undefined;
  readonly line: ProjectLineView;
}): MateWorkTrack {
  const stage = input.stage ?? true;
  const production = input.production ?? PRODUCTION;
  return {
    project: {
      mine: MINE,
      stage: stage ? STAGE : undefined,
      production: production === "absent" ? undefined : production,
      changes: input.changes ?? [],
      stageDeploys: input.stageDeploys,
      release: input.release ?? { kind: "none" },
    },
    line: input.line,
    previews: input.preview === undefined ? [] : [input.preview],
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
const FIRST_PREVIEW = standingFixture(composerStandingStates["S-first"]!).rows.map((row) => ({
  ...row,
  number: 7,
}));
const FIVE = rows("acrossStops");
const THREE_DRAFTS = rows("threeDrafts");
const MANY = rows("many");

function previewBuildTrack(change: HqNavigationChange, asks?: string) {
  const { rows, mateName } = standingFixture({ label: change.title, changes: [change] });
  const accepted = change.acceptedVersion;
  const failed = change.previewBuild?.state === "failed";
  const previewFacts =
    accepted === undefined
      ? {
          preview: trackPreview(
            failed
              ? { kind: "unpassed", failed: true, at: "2026-12-01T11:05:00.000Z" }
              : { kind: "birth" },
          ),
          previewAddress: failed
            ? trackPreviewAddress(["Preview", "did not pass", "11:05"])
            : undefined,
        }
      : previewVersion(change.number, accepted.title, accepted.number, accepted.acceptedAt);
  return {
    review: review(rows, asks),
    track: {
      ...trackOf({
        ...previewFacts,
        line: lineOf({ stage: true, work: [bead(change.number, change.title)] }),
      }),
      previewRead: { mateName, changes: [change] },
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
  return {
    review: review([]),
    track: trackOf({
      changes: [merged({ kind: "merged" })],
      stageDeploys: { merged: [STAGE_MERGE], jobs: [job] },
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
      ...previewVersion(58, "Offer pick-up at the greenhouse"),
      line: lineOf({ stage: true, work: [bead(58, "Offer pick-up at the greenhouse", "waits")] }),
    }),
  },
  firstPreview: {
    review: review(FIRST_PREVIEW, "1 draft waits for you"),
    track: trackOf({
      preview: trackPreview(
        { kind: "work", title: "Colours" },
        { kind: "work", repo: FIRST_PREVIEW[0]!.repository, part: "web", number: 7 },
        "preview.sprig.example",
      ),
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
      ...previewVersion(56, "Show opening hours"),
      changes: [merged({ kind: "released", tag: "v0.4.1", live: true })],
      line: lineOf({ stage: true }),
    }),
  },
  five: {
    review: review(FIVE, "1 draft and 1 change wait for you"),
    track: trackOf({
      ...previewVersion(59, "Send a reminder to water"),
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
      ...previewVersion(65, "Send a reminder to water"),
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
