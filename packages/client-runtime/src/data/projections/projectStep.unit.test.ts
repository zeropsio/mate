import type { NeedsYouItem } from "../index.ts";
import { expect, it } from "vite-plus/test";

import type { PlaceRowRead, PlaceRowsRead } from "./place/index.ts";
import { projectStepOf, type ProjectStepFacts } from "./project/projectStep.ts";

const row = (fields: Partial<PlaceRowRead>): PlaceRowRead => ({
  id: "production",
  kind: "production",
  name: "Production",
  state: { word: "Live", tone: "success", moving: false },
  version: "v1.0.6",
  change: undefined,
  when: undefined,
  why: undefined,
  cause: undefined,
  raw: undefined,
  addresses: [],
  addressCount: 0,
  noAddress: undefined,
  git: undefined,
  page: "production",
  projectId: undefined,
  action: undefined,
  ...fields,
});

const places = (...rows: ReadonlyArray<PlaceRowRead>): PlaceRowsRead => ({
  read: "known",
  rows,
  failed: false,
});

const failed = row({
  state: { word: "Deploy failed", tone: "danger", moving: false },
  cause: "Production couldn't deploy v1.0.7, so v1.0.6 still runs.",
});

const release = {
  known: true,
  offered: true,
  refused: false,
  count: 1,
  inFlight: null,
  suggestion: "v0.1.5",
  failed: null,
  says: null,
  releasers: null,
  asked: null,
  putLiveBy: null,
  fromRoot: false,
  hidden: false,
} as const;

const waitingTask = {
  kind: "work",
  appId: "kanboard",
  projectId: "tam",
  ask: { kind: "answer", since: "2026-12-08T13:00:00Z" },
  sourceKey: "t:task-1",
  card: { title: "Add a 404 page", conversations: [] },
} as const satisfies NeedsYouItem;
const readyChange = {
  ...waitingTask,
  ask: { kind: "accept", since: "2026-12-08T13:02:00Z" },
  sourceKey: "c:kanboard:4",
  card: { title: "Redesign the Kanban board", conversations: [] },
} as const satisfies NeedsYouItem;

const calm: ProjectStepFacts = {
  places: places(row({})),
  offers: "known",
  readOnly: false,
  release: { ...release, offered: false, count: 0 },
  carried: [],
  waits: [],
};

// witness: packages/client-runtime/src/data/projections/project/projectStep.ts | if (failing !== undefined) return failing; → if (failing !== undefined && !releasing) return failing;
it("PJ327: A project's next step puts a failing place before a release ready to go live, and a change ready to try before a task that waits, each opening its own sheet on the Board; breaks: a failed Production hides behind a waiting release", () => {
  const step = (facts: Partial<ProjectStepFacts>) => {
    const read = projectStepOf({ ...calm, ...facts });
    return read.kind === "step" ? [read.step.kind, read.step.target] : [read.kind];
  };
  expect([
    step({ places: places(failed), release, waits: [waitingTask] }),
    step({ waits: [waitingTask, readyChange] }),
    step({ waits: [waitingTask] }),
    step({}),
  ]).toEqual([
    ["failing", { kind: "place", key: "production" }],
    ["ready", { kind: "board", work: "c:kanboard:4" }],
    ["board", { kind: "board", work: "t:task-1" }],
    ["none"],
  ]);
});

// witness: packages/client-runtime/src/data/projections/project/projectStep.ts | action: `Release ${named}`, → action: "Review release",
it("PJ328: A release ready to go live is the step that names its version, its press Release with that version opens the release's review, and its line names the one change it brings; breaks: the step's button says another verb than Release", () => {
  const read = projectStepOf({
    ...calm,
    release,
    carried: [{ number: 16, title: "Show the current year in the footer" }],
  });
  expect(read).toEqual({
    kind: "step",
    step: {
      kind: "release",
      title: "v0.1.5 is ready to go live",
      line: "It brings #16 Show the current year in the footer.",
      action: "Release v0.1.5",
      target: { kind: "release" },
    },
  });
});

// witness: packages/client-runtime/src/data/projections/project/projectStep.ts | if (facts.readOnly) return NONE; → if (facts.readOnly && waits?.length === 0) return NONE;
it("PJ329: A reader who may change nothing gets no next step, even where a place failed or a change waits; breaks: a Reader is offered a press HQ refuses", () => {
  expect(
    projectStepOf({
      ...calm,
      readOnly: true,
      places: places(failed),
      release,
      waits: [readyChange],
    }).kind,
  ).toBe("none");
});

// witness: packages/client-runtime/src/data/projections/project/projectStep.ts | if (waits === undefined || (releasing && carried === undefined)) return READING; → if (waits === undefined) return READING;
it("PJ330: The next step is held while the places, the reader's offers, the waits or the release's changes are read, never a guess from a part; breaks: a step flips from one press to another as the reads land", () => {
  expect([
    projectStepOf({ ...calm, places: { read: "reading", rows: [], failed: false } }).kind,
    projectStepOf({ ...calm, offers: "reading" }).kind,
    projectStepOf({ ...calm, waits: undefined }).kind,
    projectStepOf({ ...calm, release, carried: undefined }).kind,
    projectStepOf({ ...calm, release, carried: [] }).kind,
  ]).toEqual(["reading", "reading", "reading", "reading", "step"]);
});
