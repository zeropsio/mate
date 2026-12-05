import { mateStandingRows } from "./SidebarProjectReview.logic";
import { deployedVersion, type ChangePlacement } from "@t3tools/client-runtime/zerops";
import {
  changeNoticeLiterals,
  navigationStandingLiteral,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { expect, it } from "vite-plus/test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { WORK_TRACK_STATES } from "~/design/work-track.fixtures";
import { harnessPlaceVersion } from "~/design/placeSitesFixtures";
import { formatShortTimestamp } from "~/timestampFormat";
import type { PlaceLine } from "./projects/projectCard.logic";
import { HeaderReviewDoor } from "./SidebarProjectReview";
import { mateHeaderReview } from "./SidebarProjectReview.logic";
import { placeActivatedAt } from "./system/applicationPlaces.logic";
import { WorkTrackBody, type MateWorkTrack } from "./workTrack/WorkTrack";
import { workTrack, type TrackChange } from "./workTrack/workTrack.logic";

const stage: PlaceLine = {
  projectId: "stage",
  kind: "stage",
  name: "stage",
  dot: "running",
  words: ["Running"],
  trouble: false,
  addresses: [],
};
const production: PlaceLine = {
  ...stage,
  projectId: "prod",
  kind: "production",
  name: "prod",
  ...harnessPlaceVersion({
    role: "production",
    release: "v0.4.1",
    name: undefined,
    projectId: "prod",
    versionKey: "v0.4.1",
    addresses: [],
  }),
};
const reader = { mateName: "Wren", person: () => undefined, clock: () => "" };
const draft = (number: number, previews?: ChangePlacement["previews"]) =>
  mateStandingRows(
    [navigationStandingLiteral(number, "A draft", standingLiterals.ready)],
    reader,
    undefined,
    previews,
  )[0]!;
const accepted = (number: number, observed = number) =>
  mateStandingRows(
    [
      {
        ...navigationStandingLiteral(number, "A change", standingLiterals.mergeableReader),
        acceptedVersion: changeNoticeLiterals.accepted.acceptedVersion,
      },
    ],
    reader,
    undefined,
    [{ kind: "version", repo: "web", part: "web", number: observed, version: 1 }],
  )[0]!;
const landed = (where: NonNullable<TrackChange["where"]>, mateProjectId = "wren"): TrackChange => ({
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
const project = (
  changes: ReadonlyArray<TrackChange>,
  places: { readonly stage?: PlaceLine; readonly production?: PlaceLine } = { stage, production },
) => ({
  mine: "wren",
  stage: places.stage === undefined ? undefined : { place: places.stage },
  production: places.production,
  changes,
  release: { kind: "ready", title: "", facts: [], verb: "Review release" } as const,
});

// witness: apps/web/src/components/zerops/SidebarProjectReview.tsx | const listed = review !== undefined && rows.length > 0 && (asks || !buildFace); → const listed = review !== undefined && rows.length > 0 && asks;
it("MN452: The header hides the work pill for seed-only or undescribed work and reads View on quiet described work; breaks: a historical merge takes the place of open work waiting on GitHub", () => {
  const track = {
    project: project([landed({ kind: "on-stage" })]),
    line: undefined,
    onRelease: undefined,
  };
  const header = (review: ReturnType<typeof mateHeaderReview>) =>
    renderToStaticMarkup(createElement(HeaderReviewDoor, { groupId: "app", review, track }));
  const rows = mateStandingRows(
    [navigationStandingLiteral(7, "Colour palette", standingLiterals.working)],
    reader,
  );
  expect(header(undefined)).toBe("");
  expect(rows).toHaveLength(1);
  expect(mateHeaderReview(rows, "Wren")).toBeUndefined();
  const quiet = mateStandingRows(
    [navigationStandingLiteral(7, "Colour palette", standingLiterals.githubWaitChecks)],
    reader,
  );
  expect(header(mateHeaderReview(quiet, "Wren"))).toContain('aria-label="View Colour palette"');
  expect(header(mateHeaderReview(quiet, "Wren"))).toContain(">View<");
});

// witness: apps/web/src/components/zerops/workTrack/workTrack.logic.ts | if (placed.draft) return { word: "Draft", at: 0, here: true }; → if (placed.draft && project?.changes.length === 0) return { word: "Draft", at: 0, here: true };
it("MN450: The track shows open work before past results, places Drafts running on the Preview there, and counts merged changes that still wait for production; breaks: a release takes the place of an open Draft", () => {
  const cases = [
    {
      input: { rows: [draft(3), draft(2), draft(1)], notDraftYet: false, project: project([]) },
      expected: {
        face: { kind: "reached", word: "Draft" },
        stops: [
          ["draft", [3, 2, 1], undefined],
          ["preview", [], undefined],
          ["stage", [], undefined],
          ["production", [], undefined],
        ],
      },
    },
    {
      input: {
        rows: [draft(9), draft(8, [{ kind: "work", repo: "web", part: "web", number: 8 }])],
        notDraftYet: false,
        project: project([]),
      },
      expected: {
        face: { kind: "reached", word: "Preview" },
        stops: [
          ["draft", [9], undefined],
          ["preview", [8], undefined],
          ["stage", [], undefined],
          ["production", [], undefined],
        ],
      },
    },
    {
      input: {
        rows: [draft(9), accepted(8), accepted(10, 8)],
        notDraftYet: false,
        project: project([landed({ kind: "on-stage" }), landed({ kind: "on-stage" }, "moss")]),
      },
      expected: {
        face: { kind: "reached", word: "Preview" },
        unplaced: [10],
        stops: [
          ["draft", [9], undefined],
          ["preview", [8], undefined],
          ["stage", [], { words: "2 merged since v0.4.1", verb: "Review release" }],
          ["production", [], undefined],
        ],
      },
    },
    {
      input: {
        rows: [accepted(8)],
        notDraftYet: false,
        project: project([
          landed({ kind: "released", tag: "v0.4.1", live: true }),
          landed({ kind: "on-stage" }),
        ]),
      },
      expected: {
        face: { kind: "reached", word: "Preview" },
        stops: [
          ["draft", [], undefined],
          ["preview", [8], undefined],
          ["stage", [], { words: "1 merged since v0.4.1", verb: "Review release" }],
          ["production", [], undefined],
        ],
      },
    },
    {
      input: {
        rows: [draft(10)],
        notDraftYet: false,
        project: project([landed({ kind: "released", tag: "v0.4.1", live: true })]),
      },
      expected: {
        face: { kind: "reached", word: "Draft" },
        stops: [
          ["draft", [10], undefined],
          ["preview", [], undefined],
          ["stage", [], undefined],
          ["production", [], undefined],
        ],
      },
    },
    {
      input: {
        rows: [],
        notDraftYet: false,
        project: project([landed({ kind: "waits-for-production" })], { production }),
      },
      expected: {
        face: { kind: "reached", word: "in main" },
        stops: [
          ["draft", [], undefined],
          ["preview", [], undefined],
          ["production", [], { words: "1 merged since v0.4.1", verb: "Review release" }],
        ],
      },
    },
    {
      input: {
        rows: [],
        notDraftYet: false,
        project: project([landed({ kind: "on-stage" }, "moss")]),
      },
      expected: {
        face: { kind: "none" },
        stops: [
          ["draft", [], undefined],
          ["preview", [], undefined],
          ["stage", [], { words: "1 merged since v0.4.1", verb: "Review release" }],
          ["production", [], undefined],
        ],
      },
    },
    {
      input: { rows: [accepted(8)], notDraftYet: false, project: undefined },
      expected: {
        face: { kind: "held" },
        stops: [
          ["draft", [], undefined],
          ["preview", [8], undefined],
        ],
      },
    },
  ];
  for (const { input, expected } of cases) {
    const track = workTrack(input);
    const { unplaced = [], ...expectedAtStops } = expected;
    expect(track.unplaced.map(({ number }) => number)).toEqual(unplaced);
    expect({
      face: track.face,
      stops: track.stops.map((stop) => [stop.id, stop.rows.map((row) => row.number), stop.release]),
    }).toEqual(expectedAtStops);
  }
});

// witness: apps/web/src/components/zerops/workTrack/workTrack.logic.ts | address: offered(preview) ? { host, url } : undefined, → address: !offered(preview) ? { host, url } : undefined,
it("MN451: The pill's Preview stop shows the address owner's version line and links only to an offered Preview.", () => {
  const states = WORK_TRACK_STATES;
  for (const [state, hasLink] of [
    [states.draft, false],
    [states.firstPreview, true],
    [states.preview, true],
    [states.quietWithHistory, true],
    [states.previewFailed, true],
  ] as const) {
    const [preview] = state.track.previewAddresses ?? [];
    const track = workTrack({
      rows: state.review?.rows ?? [],
      notDraftYet: false,
      project: state.track.project,
      previewAddresses: state.track.previewAddresses,
    });
    expect(preview).toBeDefined();
    expect(track.stops.find((stop) => stop.id === "preview")?.previews).toEqual([
      {
        key: preview!.key,
        words: preview!.line.slice(1).join(" · "),
        address: hasLink ? { host: preview!.host, url: preview!.url } : undefined,
      },
    ]);
  }
});

// witness: apps/web/src/components/zerops/workTrack/WorkTrack.tsx | const facts = view?.addressLine.slice(1).join(" · "); → const facts = view?.addressLine.slice(1, 2).join(" · ");
it("MN453: The track's Production address keeps the active release and its activation time on one line", () => {
  const { review, track } = WORK_TRACK_STATES.five;
  const activatedAt = "2026-12-01T07:15:00.000Z";
  const laterServiceDeploy = "2026-12-01T08:30:00.000Z";
  const sitesTime = placeActivatedAt(
    {
      state: "known",
      value: { kind: "running", activatedAt, version: deployedVersion("v0.4.1") },
      asOf: { ordinal: 1, atMs: Date.parse(activatedAt) },
      coverage: "complete",
      freshness: { kind: "live" },
    },
    laterServiceDeploy,
  );
  expect(sitesTime).toBe(activatedAt);
  expect(placeActivatedAt(undefined, laterServiceDeploy)).toBe(laterServiceDeploy);
  const model = workTrack({
    rows: review?.rows ?? [],
    notDraftYet: false,
    project: track.project,
  });
  const markup = renderToStaticMarkup(
    createElement(WorkTrackBody, {
      model,
      line: track.line,
      onOpenRow: () => {},
      onOpenChange: () => {},
      onRelease: track.onRelease,
    }),
  );
  const production = markup.match(/data-zerops-track-stop="production"[^>]*>(.*?)<\/li>/u)?.[1];
  const clock = formatShortTimestamp(activatedAt, "24-hour").padStart(5, "0");
  expect(production).toContain(`>· v0.4.1 · ${clock}<`);
  expect(production).toContain('href="https://plantshop.example"');
});

type HeaderState = {
  readonly review: ReturnType<typeof mateHeaderReview>;
  readonly track: MateWorkTrack;
};

function modelOf({ review, track }: HeaderState) {
  return workTrack({
    rows: review?.rows ?? [],
    notDraftYet: false,
    project: track.project,
  });
}

const headerOf = (state: HeaderState) =>
  renderToStaticMarkup(createElement(HeaderReviewDoor, { groupId: "app", ...state }));

// witness: apps/web/src/components/zerops/SidebarProjectReview.tsx | const mine = review !== undefined || buildFace; → const mine = review !== undefined;
it("MN456: Stage progress keeps the pill available after the last open change merges", () => {
  for (const state of [WORK_TRACK_STATES.stageDeploying, WORK_TRACK_STATES.stageWaiting]) {
    expect(state.review).toBeUndefined();
    expect(headerOf(state)).toContain('data-zerops-surface="sidebar-project-review"');
    const model = modelOf(state);
    expect(model.face.kind).toBe("building");
    expect(model.dots).toContainEqual({ id: "stage", dot: "here" });
    expect(model.stops.find((stop) => stop.id === "stage")?.builds[0]?.status.press).toBe(
      "See progress",
    );
  }
});

// witness: apps/web/src/components/zerops/workTrack/workTrack.logic.ts | if (change.kind !== "code" || change.mateProjectId !== project.mine) return []; → if (change.kind !== "code") return [];
it("MN457: Only a Stage failure for this Mate can turn its pill red and offer See why", () => {
  const { review, track } = WORK_TRACK_STATES.stageFailed;
  const model = modelOf({ review, track });
  const project = track.project!;
  const stageDeploys = project.stage!.deploys!;
  const reason = stageDeploys.environment.jobs[0]!.reason!;
  const change = stageDeploys.merged[0]!;
  const build = model.stops.find((stop) => stop.id === "stage")?.builds[0];
  expect(model.face.kind).toBe("failed");
  expect(build?.status.build).toMatchObject({ kind: "failed", reason });
  expect(build?.change).toMatchObject({ repository: change.repository, number: change.number });
  expect(build?.status.press).toBe("See why");
  const colleague = modelOf({
    review,
    track: { ...track, project: { ...project, mine: "colleague" } },
  });
  expect(colleague.face.kind).toBe("none");
});

// witness: apps/web/src/components/zerops/SidebarProjectReview.tsx | rows.length > 0 && (asks || !buildFace) → rows.length > 0 && !buildFace
it("MN458: A review asked of this reader keeps the Review pill over a failed build", () => {
  const state = WORK_TRACK_STATES.previewFailedReview;
  const model = modelOf(state);
  expect(model.face.kind).toBe("failed");
  expect(headerOf(state)).toContain(`aria-label="${state.review?.label}"`);
});
