import type { CrewAttention, CrewRun, CrewRunEndReceipt, CrewTask } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { crewReportEnd } from "./crewReport.logic.ts";
import { type CrewRunLineCrew, crewRunLineState, crewRunStanding } from "./crewRunLine.logic.ts";

const KEY = "card-1";
const STARTED = "2026-11-27T18:00:00.000Z";

const run = (state: CrewRun["state"], ask: string | undefined = KEY): CrewRun => ({
  id: "run-1",
  state,
  reason: null,
  reasonDetail: null,
  startedBy: "u-dana",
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
it("AK8: A crew run card whose run is on stands on what waits on the person first — the lead's plan waiting for Start by its proposed tasks, a crewmate's question, what broke — then on who works and on which of the run's own tasks, and an ended run on how it ended; a run the card did not start stands on nothing; breaks: the line says the crew is at work while the lead holds for the person's Start, or counts another run's tasks", () => {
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
    finished: { kind: "ended", stopped: false },
  });
});

// witness: apps/web/src/components/ask/crewRunLine.logic.ts | (run?.ask === key && report !== null && run.id !== report.run); → (run?.ask === key && report !== null && run.id === report.run);
it("AK23: A crew run card's line, once its run's end report arrived in the conversation, says how the run ended in the report's own words and tone, whichever run the crew is on since, until the card's press starts the crew again; breaks: the line says Finished while its report says the run stopped with work left, or an earlier run's report stands for the run the card started again", () => {
  const report: CrewRunEndReceipt = {
    run: "run-1",
    ask: KEY,
    end: { kind: "not-finished", holding: [{ task: "Search: the box", copy: "Theo" }] },
    landed: ["Task 2"],
  };
  const tasks = [task(2, "theo", "landed"), task(3, "theo", "working")];
  const line = (latest: CrewRun) =>
    crewRunLineState({
      key: KEY,
      run: latest,
      crew: crew(tasks),
      report,
      working: new Set(["theo"]),
      mateName: "Wren",
    });
  const told = crewReportEnd(report, "Wren");
  const said = (latest: CrewRun) => {
    const state = line(latest);
    return state === null ? null : { tone: state.tone, words: state.words === told.verdict };
  };
  expect({
    ended: said(run("finished")),
    anotherCardsRun: said({ ...run("running", "card-2"), id: "run-2" }),
    startedAgain: said({ ...run("running"), id: "run-2" }),
  }).toEqual({
    ended: { tone: "stopped", words: true },
    anotherCardsRun: { tone: "stopped", words: true },
    startedAgain: { tone: "working", words: false },
  });
});
