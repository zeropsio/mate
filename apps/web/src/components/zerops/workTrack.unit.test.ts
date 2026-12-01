import { expect, it } from "vite-plus/test";

import type { PlaceLine } from "./projects/projectCard.logic";
import { workTrack, type TrackChange } from "./workTrack/workTrack.logic";

const stage: PlaceLine = {
  projectId: "stage",
  kind: "stage",
  name: "stage",
  dot: "running",
  words: ["Running", "v0.4.2"],
  trouble: false,
  addresses: [{ service: "web", url: "https://web-stage.shop.example" }],
};
const production: PlaceLine = {
  ...stage,
  projectId: "prod",
  kind: "production",
  name: "prod",
  words: ["Running", "v0.4.1"],
};
const draft = (number: number) => ({ number, kind: "draft" as const });
const accepted = (number: number) => ({ number, kind: "change" as const });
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

// witness: apps/web/src/components/zerops/workTrack/workTrack.logic.ts | if (mine.some((change) => change.where?.kind === "released" && change.where.live)) → if (mine.some((change) => change.where?.kind === "released" && !change.where.live))
it("MN297: A Mate's track lists each open change under its stop, a Draft under Draft until it runs on Preview, and an accepted change under Preview, counts what production does not run on the last stop before it, and names the furthest stop its work reached; breaks: a Mate whose work is live reads On stage, or the Preview says it is empty while a Draft runs there", () => {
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
        workOnPreview: (row: { readonly number: number }) => row.number === 8,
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
        face: { kind: "reached", word: "On stage" },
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
        face: { kind: "reached", word: "Live" },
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
