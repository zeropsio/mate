import {
  composerStandingStates,
  standingFixture,
  trackStandingStates,
} from "@t3tools/client-runtime/zerops/__fixtures__/mateStanding";
import type { MateStandingLine } from "@t3tools/client-runtime/zerops";

import type { MateHeaderReview } from "~/components/zerops/SidebarProjectReview.logic";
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

/** A made-up plant shop, its Mate Wren (`mate`), and Wren's changes in its one repository. */
const MINE = "mate";

const STAGE: PlaceLine = {
  projectId: "plant-stage",
  kind: "stage",
  name: "stage",
  dot: "running",
  words: ["Typography · merged 08:15"],
  trouble: false,
  addresses: [{ service: "web", url: "https://web-stage.plantshop.example" }],
};
const PRODUCTION: PlaceLine = {
  projectId: "plant-production",
  kind: "production",
  name: "prod",
  dot: "running",
  words: ["Running", "v0.4.1"],
  trouble: false,
  addresses: [{ service: "web", url: "https://plantshop.example" }],
};
const PRODUCTION_RUNS_STAGE: PlaceLine = { ...PRODUCTION, words: ["Running", "v0.4.2"] };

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

function trackOf(input: {
  readonly stage?: boolean;
  readonly production?: PlaceLine | "absent";
  readonly changes?: ReadonlyArray<TrackChange>;
  readonly release?: NextReleaseView;
  /** The change the Preview runs, by its number. */
  readonly onPreview?: number;
  readonly workOnPreview?: number;
  readonly previewHost?: string;
  readonly line: ProjectLineView;
}): MateWorkTrack {
  const stage = input.stage ?? true;
  const production = input.production ?? PRODUCTION;
  const previewHost = input.previewHost ?? PREVIEW_HOST;
  return {
    project: {
      mine: MINE,
      stage: stage ? STAGE : undefined,
      production: production === "absent" ? undefined : production,
      changes: input.changes ?? [],
      release: input.release ?? { kind: "none" },
    },
    line: input.line,
    previewOf: (row) =>
      row.number === input.onPreview
        ? { host: previewHost, url: `https://${previewHost}` }
        : undefined,
    workOnPreview: (row) => row.number === input.workOnPreview,
    onRelease: () => {},
  };
}

/** Wren's Review pill over its rows, as the bar reads it: none while it has made nothing. */
function review(rows: ReadonlyArray<MateStandingLine>): MateHeaderReview | undefined {
  if (rows.length === 0) return undefined;
  const asking = rows.filter((row) => row.asks).length;
  const counted = asking === 0 ? rows.length : asking;
  return {
    rows,
    inventory: undefined,
    word: asking === 0 ? "View" : "Review",
    quiet: asking === 0,
    count: counted > 1 ? counted : undefined,
    label: rows.length > 1 ? "Review Wren's drafts and changes" : `Review ${rows[0]?.title ?? ""}`,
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

export const WORK_TRACK_STATES = {
  nothing: {
    review: review([]),
    track: trackOf({ line: lineOf({ stage: true }) }),
  },
  draft: {
    review: review(ONE_DRAFT),
    track: trackOf({
      line: lineOf({ stage: true, work: [bead(58, "Offer pick-up at the greenhouse", "work")] }),
    }),
  },
  preview: {
    review: review(ONE_PREVIEW),
    track: trackOf({
      onPreview: 58,
      line: lineOf({ stage: true, work: [bead(58, "Offer pick-up at the greenhouse", "waits")] }),
    }),
  },
  firstPreview: {
    review: review(FIRST_PREVIEW),
    track: trackOf({
      workOnPreview: 7,
      onPreview: 7,
      previewHost: "preview.sprig.example",
      line: lineOf({ stage: true, work: [bead(7, "Colours", "waits")] }),
    }),
  },
  five: {
    review: review(FIVE),
    track: trackOf({
      onPreview: 59,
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
    review: review(MANY),
    track: trackOf({
      onPreview: 65,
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
    review: review(ONE_DRAFT),
    track: { ...trackOf({ line: lineOf({ stage: true }) }), project: undefined, line: undefined },
  },
} satisfies Record<
  string,
  { readonly review: ReturnType<typeof review>; readonly track: MateWorkTrack }
>;
