import { deployedVersion, mateStandingRows } from "@t3tools/client-runtime/zerops";
import {
  navigationStandingLiteral,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { expect, it } from "vite-plus/test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { trackPreview, WORK_TRACK_STATES } from "~/design/work-track.fixtures";
import { harnessPlaceVersion } from "~/design/placeSitesFixtures";
import { formatShortTimestamp } from "~/timestampFormat";
import type { PlaceLine } from "./projects/projectCard.logic";
import { HeaderReviewDoor } from "./SidebarProjectReview";
import { mateHeaderReview } from "./SidebarProjectReview.logic";
import { placeActivatedAt } from "./system/applicationPlaces.logic";
import { WorkTrackBody } from "./workTrack/WorkTrack";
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
const draft = (number: number) => ({ repository: "web", number, kind: "draft" as const });
const accepted = (number: number) => ({ repository: "web", number, kind: "change" as const });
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
  stage: places.stage,
  production: places.production,
  changes,
  release: { kind: "ready", title: "", facts: [], verb: "Review release" } as const,
});

// witness: apps/web/src/components/zerops/SidebarProjectReview.tsx | {listed ? ( → {asks ? (
it("MN298: The header hides the work pill for seed-only or undescribed work and reads View on quiet described work; breaks: a historical merge takes the place of open work waiting on GitHub", () => {
  const track = {
    project: project([landed({ kind: "on-stage" })]),
    line: undefined,
    onRelease: undefined,
  };
  const header = (review: ReturnType<typeof mateHeaderReview>) =>
    renderToStaticMarkup(createElement(HeaderReviewDoor, { groupId: "app", review, track }));
  const reader = { mateName: "Wren", person: () => undefined, clock: () => "" };
  const rows = mateStandingRows(
    [navigationStandingLiteral(7, "Colour palette", standingLiterals.working)],
    reader,
  );
  expect(header(undefined)).toBe("");
  expect(rows).toHaveLength(1);
  expect(mateHeaderReview(rows, "Wren")).toBeUndefined();
  const quiet = rows.map((row) => ({ ...row, phraseKey: "github-wait-checks" as const }));
  expect(header(mateHeaderReview(quiet, "Wren"))).toContain("View Colour palette");
  expect(header(mateHeaderReview(quiet, "Wren"))).toContain(">View<");
});

// witness: apps/web/src/components/zerops/workTrack/workTrack.logic.ts | if (rows.length > 0) return { word: "Draft", at: 0, here: true }; → if (rows.length > 0 && project?.changes.length === 0) return { word: "Draft", at: 0, here: true };
it("MN297: The track shows open work before past results, places Drafts running on the Preview there, and counts merged changes that still wait for production; breaks: a release takes the place of an open Draft", () => {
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
        rows: [draft(9), draft(8)],
        previews: [
          trackPreview(
            { kind: "work", title: "Labels" },
            { kind: "work", repo: "web", part: "web", number: 8 },
          ),
        ],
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
        rows: [draft(9), accepted(8)],
        notDraftYet: false,
        project: project([landed({ kind: "on-stage" }), landed({ kind: "on-stage" }, "moss")]),
      },
      expected: {
        face: { kind: "reached", word: "Preview" },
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
    expect({
      face: track.face,
      stops: track.stops.map((stop) => [stop.id, stop.rows.map((row) => row.number), stop.release]),
    }).toEqual(expected);
  }
});

// witness: apps/web/src/components/zerops/workTrack/workTrack.logic.ts | `version ${String(has.version)}`, → `version ${String(has.change.number)}`,
it("MN301: The Preview address names the version actually running there, including work before Accept and a failed deployment; breaks: a released change's running version is replaced by the number of the change", () => {
  const states = WORK_TRACK_STATES;
  const clock = (at: string) => formatShortTimestamp(at, "24-hour");
  for (const [state, title, words, host] of [
    [states.draft, undefined, "nothing accepted yet", "preview-web.plantshop.example"],
    [states.firstPreview, "Colours", "built while working · not accepted", "preview.sprig.example"],
    [
      states.preview,
      "Offer pick-up at the greenhouse",
      `version 2 · accepted ${clock("2026-12-01T10:42:00.000Z")}`,
      "preview-web.plantshop.example",
    ],
    [
      states.quietWithHistory,
      "Show opening hours",
      `version 2 · accepted ${clock("2026-12-01T10:42:00.000Z")}`,
      "preview-web.plantshop.example",
    ],
    [
      states.previewFailed,
      undefined,
      `did not pass · ${clock("2026-12-01T11:05:00.000Z")}`,
      "preview-web.plantshop.example",
    ],
  ] as const) {
    const track = workTrack({
      rows: state.review?.rows ?? [],
      notDraftYet: false,
      project: state.track.project,
      previews: state.track.previews,
    });
    expect(track.stops.find((stop) => stop.id === "preview")?.previews).toMatchObject([
      { title, words, address: { host, url: `https://${host}` } },
    ]);
  }
});

// witness: apps/web/src/components/zerops/workTrack/WorkTrack.tsx | const facts = view?.addressLine.slice(1).join(" · "); → const facts = view?.addressLine.slice(1, 2).join(" · ");
it("MN309: The track's Production address keeps the active release and its activation time on one line", () => {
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
    previews: track.previews,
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
