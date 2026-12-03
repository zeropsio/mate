import { mateStandingRows, type ChangePlacement } from "@t3tools/client-runtime/zerops";
import {
  changeNoticeLiterals,
  navigationStandingLiteral,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { HqEnvironmentId } from "@t3tools/contracts";
import type { HqNavigationJob } from "@t3tools/shared/hqStream";
import { expect, it } from "vite-plus/test";

import { harnessPlaceVersion } from "~/design/placeSitesFixtures";
import type { PlaceLine } from "./projects/projectCard.logic";
import { workTrack, type TrackChange, type WorkTrackInput } from "./workTrack/workTrack.logic";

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
    "pill",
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
    "pill",
    undefined,
    [{ kind: "version", repo: "web", part: "web", number: observed, version: 1 }],
  )[0]!;
const landed = (where: TrackChange["where"], mateProjectId = "wren"): TrackChange => ({
  open: false,
  where,
  pull: { kind: "code", mateProjectId },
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

// witness: apps/web/src/components/zerops/workTrack/workTrack.logic.ts | if (placed.draft) return { word: PHASE_WORDS.draft, at: 0, here: true }; → if (placed.draft && project?.changes.length === 0) return { word: PHASE_WORDS.draft, at: 0, here: true };
it("MN297: The track shows open work before past results, places Drafts running on the Preview there, and counts merged changes that still wait for production; breaks: a release takes the place of an open Draft", () => {
  const cases = [
    {
      input: { rows: [draft(3), draft(2), draft(1)], notDraftYet: false, project: project([]) },
      expected: {
        face: { kind: "reached", word: "Working on" },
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
        face: { kind: "reached", word: "Checked" },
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
        face: { kind: "reached", word: "Checked" },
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
        face: { kind: "reached", word: "Checked" },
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
        face: { kind: "reached", word: "Working on" },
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
        face: { kind: "reached", word: "Merged" },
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

const stageMerge = {
  kind: "code",
  mateProjectId: "wren",
  repository: "web",
  number: 58,
  title: "Sort invoices by date",
  mergeCommitSha: "b".repeat(40),
} as const;

const stageDeploy = {
  id: "stage-pick-up",
  kind: "deploy",
  service: "web",
  sha: null,
  ref: stageMerge.mergeCommitSha,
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

function stageProject(job: HqNavigationJob, mate = "wren"): WorkTrackInput["project"] {
  const stageId = HqEnvironmentId.make("stage");
  return {
    ...project([landed({ kind: "merged" })]),
    mine: mate,
    ladder: { mainStages: [{ id: stageId }], production: "mate" },
    stage: {
      place: stage,
      deploys: {
        merged: [stageMerge],
        environment: { id: stageId, tier: "stage", jobs: [job] },
      },
    },
  };
}

const failedDeploy = {
  ...stageDeploy,
  state: "failed",
  reason: "Service failed its health check",
} as const;

// witness: apps/web/src/components/zerops/workTrack/workTrack.logic.ts | : stageBuilds.length > 0 → : stageBuilds.length > 1
it("MN328: The Work bubble can mark an active Stage build after the last open change merges", () => {
  const model = workTrack({ rows: [], project: stageProject(stageDeploy), notDraftYet: false });
  expect(model.face).toMatchObject({ kind: "building", word: "Building" });
  expect(model.dots).toContainEqual({ id: "stage", dot: "here" });
});

// witness: apps/web/src/components/zerops/workTrack/workTrack.logic.ts | if (change.kind !== "code" || change.mateProjectId !== project.mine) return []; → if (change.kind !== "code") return [];
it("MN329: The Work bubble marks Stage failure for its Mate’s changes", () => {
  const model = workTrack({ rows: [], project: stageProject(failedDeploy), notDraftYet: false });
  expect(model.face.kind).toBe("failed");
  expect(model.dots).toContainEqual({ id: "stage", dot: "here" });
  const colleague = workTrack({
    rows: [],
    project: stageProject(failedDeploy, "colleague"),
    notDraftYet: false,
  });
  expect(colleague.face.kind).toBe("none");
});

// witness: packages/client-runtime/src/zerops/changeStatus.ts | failureLabel: BUILD_SUMMARY_WORDS.stage.failed → failureLabel: "Did not pass"
it("MN340: The Work bubble names a failed deploy of a merged change as Stage did not take it", () => {
  const model = workTrack({ rows: [], project: stageProject(failedDeploy), notDraftYet: false });
  expect(model.face).toEqual({ kind: "failed", word: "Stage did not take it" });
});
