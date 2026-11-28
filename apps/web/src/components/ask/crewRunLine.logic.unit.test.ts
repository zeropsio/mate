import type { CrewAttention, CrewRun, CrewTask } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { type CrewRunLineCrew, crewRunStanding } from "./crewRunLine.logic.ts";

const KEY = "card-1";
const STARTED = "2026-11-27T18:00:00.000Z";

const run = (state: CrewRun["state"], ask: string | undefined = KEY): CrewRun => ({
  id: "run-1",
  state,
  reason: null,
  reasonDetail: null,
  startedBy: "u-ales",
  startedAt: STARTED,
  ...(ask === undefined ? {} : { ask }),
  elapsedMs: 0,
  spentUsd: 0,
  usagePercent: null,
  options: {
    budgetUsd: "unlimited",
    timeLimitHours: 2,
    stopAtUsagePercent: null,
    landing: "lead",
    devGrant: false,
    leadMayStart: false,
  },
});

const task = (
  number: number,
  owner: string,
  state: CrewTask["state"],
  createdAt = "2026-11-27T18:01:00.000Z",
): CrewTask => ({
  id: `task-${number}`,
  number,
  title: `Task ${number}`,
  owner,
  state,
  source: "lead",
  createdBy: null,
  createdAt,
  dependsOn: [],
  fresh: false,
  brief: "",
  doneWhen: "",
  note: null,
  attempts: 0,
  reason: null,
  question: null,
  waitingOn: [],
  diffStat: null,
  report: null,
  check: null,
  review: null,
  landedCommit: null,
  landedAt: null,
  delivered: false,
});

const row = (kind: CrewAttention["kind"], handle: string, text: string | null): CrewAttention => ({
  id: `row-${kind}`,
  kind,
  handle,
  taskId: null,
  text,
  paths: [],
  host: null,
  at: "2026-11-27T18:05:00.000Z",
});

const crew = (
  tasks: ReadonlyArray<CrewTask>,
  attention: ReadonlyArray<CrewAttention> = [],
): CrewRunLineCrew => ({
  crewmates: [
    { handle: "ines", displayName: "Ines", kind: "lead" },
    { handle: "theo", displayName: "Theo", kind: "writer" },
    { handle: "mira", displayName: "Mira", kind: "reader" },
  ],
  board: { tasks },
  hosts: [],
  attention,
});

const NOBODY: ReadonlySet<string> = new Set();

// witness: apps/web/src/components/ask/crewRunLine.logic.ts | (candidate) => WAITS.has(candidate.kind) || BROKE.has(candidate.kind), → (candidate) => BROKE.has(candidate.kind),
it("AK+1: A crew run card whose run is on stands on what waits on the person first — the lead's plan waiting for Start by its proposed tasks, a crewmate's question, what broke — then on who works and on which of the run's own tasks, and an ended run on how it ended and what of it landed; a run the card did not start stands on nothing; breaks: the line says the crew is at work while the lead holds for the person's Start, or counts another run's tasks", () => {
  const at = (
    state: CrewRun["state"],
    tasks: ReadonlyArray<CrewTask>,
    attention: ReadonlyArray<CrewAttention> = [],
    working: ReadonlySet<string> = NOBODY,
    ask: string | undefined = KEY,
  ) => crewRunStanding({ key: KEY, run: run(state, ask), crew: crew(tasks, attention), working });
  const earlier = task(1, "theo", "landed", "2026-11-27T17:00:00.000Z");
  expect({
    anotherRun: at("running", [], [], new Set(["theo"]), "card-2"),
    leadHolds: at(
      "running",
      [earlier, task(2, "theo", "proposed")],
      [row("plan", "ines", null)],
      new Set(["ines"]),
    ),
    asks: at(
      "running",
      [task(2, "mira", "blocked")],
      [row("question", "mira", " Can Theo keep it up? ")],
    ),
    broke: at(
      "running",
      [task(2, "mira", "queued")],
      [row("cant-start", "mira", "Invalid params")],
    ),
    building: at(
      "running",
      [earlier, task(2, "theo", "landed"), task(3, "theo", "working"), task(4, "mira", "queued")],
      [row("review-wait", "theo", null)],
      new Set(["theo"]),
    ),
    alone: at("running", [task(2, "theo", "working")], [], new Set(["theo"])),
    between: at("running", [task(2, "theo", "review")]),
    finished: at("finished", [earlier, task(2, "theo", "landed"), task(3, "mira", "parked")]),
  }).toEqual({
    anotherRun: null,
    leadHolds: { kind: "start", titles: ["Task 2"] },
    asks: { kind: "asks", who: "Mira", question: "Can Theo keep it up?" },
    broke: {
      kind: "needs",
      who: "Mira",
      row: row("cant-start", "mira", "Invalid params"),
      broke: true,
    },
    building: {
      kind: "working",
      who: [{ handle: "theo", displayName: "Theo", kind: "writer" }],
      at: { n: 2, of: 3 },
    },
    alone: {
      kind: "working",
      who: [{ handle: "theo", displayName: "Theo", kind: "writer" }],
      at: null,
    },
    between: { kind: "between" },
    finished: { kind: "ended", stopped: false, landed: 1 },
  });
});
