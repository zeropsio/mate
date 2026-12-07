import type { CrewAttention, CrewRun, CrewTask } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { ProcessMate, ProcessPerson } from "../work/processSteps.ts";
import { crewOfDraft, crewWorkMenu, crewWorkProcess, type CrewWorkFacts } from "./crewWork.ts";
import { CREW_BROKE_WORDS } from "./phrases.ts";
import { crewSnapshotFixture } from "./testing/fixtures.ts";

const fixture = crewSnapshotFixture();
const lead = { ...fixture.crewmates[0]!, openTaskId: null, queuedTaskIds: [] };
const builder = { ...fixture.crewmates[1]!, openTaskId: null, queuedTaskIds: [] };
const at = (clock: string) => `2026-01-08T${clock}:00.000Z`;
const lark: ProcessMate = { id: "lark", name: "Lark", tint: "violet" };
const dana: ProcessPerson = { id: "dana", name: "Dana" };

const task = (id: string, state: CrewTask["state"], patch: Partial<CrewTask> = {}): CrewTask => ({
  ...fixture.board.tasks[0]!,
  id,
  number: Number(id.replace(/\D/g, "")) || 1,
  state,
  owner: builder.handle,
  source: "lead",
  title: `Piece ${id}`,
  dependsOn: [],
  createdAt: at("09:02"),
  landedAt: state === "landed" ? at("09:04") : null,
  ...patch,
});
const need = (kind: CrewAttention["kind"], patch: Partial<CrewAttention> = {}): CrewAttention => ({
  id: `${kind}:${patch.taskId ?? "crew"}`,
  kind,
  handle: builder.handle,
  taskId: null,
  text: null,
  paths: [],
  host: null,
  at: at("09:03"),
  ...patch,
});
const run = (state: CrewRun["state"], patch: Partial<CrewRun> = {}): CrewRun => ({
  ...fixture.run!,
  state,
  reason: null,
  startedAt: at("09:00"),
  ...patch,
});
const facts = (
  tasks: ReadonlyArray<CrewTask>,
  attention: ReadonlyArray<CrewAttention> = [],
  crewRun: CrewRun = run("running"),
): CrewWorkFacts => ({
  snapshot: crewSnapshotFixture({
    crewmates: [lead, builder],
    board: { tasks },
    attention,
    run: crewRun,
  }),
  ask: null,
  mate: lark,
  owner: dana,
  working: new Set(),
  nowMs: Date.parse(at("09:10")),
});

// witness: packages/client-runtime/src/zerops/crew/crewWork.ts | if (proposed.length > 0) → if (proposed.length > 1)
it("CA37: A run whose lead proposed its plan is the person's plan with every proposed piece and its builder; once accepted Plan stands done and Build holds one row per piece; breaks: the plan waits with no Accept, or a proposed piece is missing from it", () => {
  const proposed = crewWorkProcess(
    facts([task("t1", "proposed")], [need("plan", { handle: lead.handle })]),
  );
  expect(proposed).toMatchObject({
    at: "plan",
    pieces: [{ id: "t1", builder: { id: builder.handle } }],
  });
  const accepted = crewWorkProcess(facts([task("t1", "queued"), task("t2", "working")]));
  expect(accepted).toMatchObject({
    at: "building",
    plan: { at: at("09:02") },
    pieces: [
      { id: "t1", state: "queued" },
      { id: "t2", state: "running" },
    ],
  });
});

// witness: packages/client-runtime/src/zerops/crew/crewWork.ts | return { ...base, state: "review", since }; → return { ...base, state: "running" };
it("CA38: A piece waits on the person where the run's standing places it: a question with its words, a failed check with its reason, a finished piece nobody reviews to accept; the rest build, wait or are in; breaks: a finished piece reads as building and is never accepted", () => {
  const cases = [
    {
      piece: task("t1", "blocked", { question: "Per plant or per order?" }),
      need: need("question", { taskId: "t1", text: "Per plant or per order?" }),
      expected: {
        state: "asks",
        since: at("09:03"),
        questions: [{ text: "Per plant or per order?", choices: [] }],
      },
    },
    {
      piece: task("t1", "rework"),
      need: need("check-failed", { taskId: "t1", text: "the cart shows the fee twice" }),
      expected: { state: "failed", since: at("09:03") },
    },
    {
      piece: task("t1", "review"),
      need: need("review-wait", { taskId: "t1" }),
      expected: { state: "review", since: at("09:03") },
    },
    { piece: task("t1", "working"), need: undefined, expected: { state: "running" } },
    { piece: task("t1", "landed"), need: undefined, expected: { state: "done" } },
  ];
  for (const { piece, need: row, expected } of cases) {
    // A piece still to come keeps the run building, so even a piece in the code stands as a row.
    const work = crewWorkProcess(
      facts([piece, task("t9", "queued")], row === undefined ? [] : [row]),
    );
    expect(work?.at === "building" ? work.pieces?.[0] : work).toMatchObject(expected);
  }
  const failed = crewWorkProcess(
    facts(
      [task("t1", "rework")],
      [need("check-failed", { taskId: "t1", text: "the cart shows the fee twice" })],
    ),
  );
  const reason =
    failed?.at === "building" && failed.pieces?.[0]?.state === "failed"
      ? failed.pieces[0].reason
      : "";
  expect(reason).toContain("fee twice");
});

// witness: packages/client-runtime/src/zerops/crew/crewWork.ts | (row) => row.kind === "question" && row.taskId === null && row.handle === leadRow?.handle, → (row) => row.kind === "question" && row.taskId !== null && row.handle === leadRow?.handle,
it("CA39: The lead's own question for the person is a need of the step at work, under Plan while it plans and at the top of Build while pieces are built; breaks: the lead waits on the person and the card offers nothing to answer", () => {
  const asks = need("question", { handle: lead.handle, text: "One flat fee or per item?" });
  const expected = {
    needs: [{ kind: "question", asker: { id: lead.handle }, question: { id: asks.id } }],
  };
  expect(crewWorkProcess(facts([], [asks]))).toMatchObject({ at: "planning", ...expected });
  expect(crewWorkProcess(facts([task("t1", "working")], [asks]))).toMatchObject({
    at: "building",
    ...expected,
  });
});

// witness: packages/client-runtime/src/zerops/crew/crewWork.ts |       return null; →       return { ...work, at: "opening" };
it("CA40: A run paused, at its limit, stopped or ended is no moment of the task's card, and one finishing is the Mate opening its Draft; breaks: a paused run's card offers presses the crew cannot act on", () => {
  const tasks = [task("t1", "working")];
  for (const crewRun of [
    run("paused", { reason: "person" }),
    run("paused", { reason: "budget" }),
    run("stopped"),
    run("finished"),
  ])
    expect(crewWorkProcess(facts(tasks, [], crewRun))).toBeNull();
  expect(crewWorkProcess(facts(tasks, [], run("finishing")))).toMatchObject({ at: "opening" });
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |     inCode === total && →     inCode > 0 &&
it("CA56: A running run with every piece in its Mate's code and nothing asked is built and waits for its finish: its lead's, with the person's Finish behind ··· as the way out, or with no lead the person's own step; one with a piece still to come builds on; breaks: Build spins with every piece in and nothing on the card ends the run", () => {
  const may = { stop: true, finish: true };
  const led = crewWorkProcess(facts([task("t1", "landed"), task("t2", "landed")]));
  const building = crewWorkProcess(facts([task("t1", "landed"), task("t2", "working")]));
  const leaderless = crewWorkProcess({
    ...facts([task("t1", "landed")]),
    snapshot: crewSnapshotFixture({
      crewmates: [builder],
      board: { tasks: [task("t1", "landed")] },
      attention: [],
      run: run("running"),
    }),
  });
  expect([
    [led?.at, led?.at === "opening" ? led.finish : undefined, crewWorkMenu(led, may)],
    [building?.at, crewWorkMenu(building, may)],
    [
      leaderless?.at,
      leaderless?.at === "opening" ? leaderless.finish : undefined,
      crewWorkMenu(leaderless, may),
    ],
  ]).toEqual([
    ["opening", "lead", ["finish", "stop"]],
    ["building", ["stop"]],
    ["opening", "person", ["stop"]],
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewWork.ts |     worked.number !== draft.number → false
it("CA41: A Draft the crew's last run worked in is built by that crew, its lead and builders, and any other Draft, or one no run named, by its Mate alone; breaks: a Draft the Mate built alone is credited to the crew, or the crew's own Draft names only the Mate", () => {
  const worked = run("finished", { draft: { repo: "app", number: 12, branch: "gift-wrap" } });
  const crewOf = (crewRun: CrewRun, draft: { repo: string; number: number }) =>
    crewOfDraft(facts([], [], crewRun).snapshot, draft)?.builders.map((seat) => seat.id) ?? null;
  expect([
    crewOf(worked, { repo: "app", number: 12 }),
    crewOf(worked, { repo: "app", number: 13 }),
    crewOf(worked, { repo: "api", number: 12 }),
    crewOf(run("finished"), { repo: "app", number: 12 }),
  ]).toEqual([[builder.handle], null, null, null]);
});

// witness: packages/client-runtime/src/zerops/crew/crewWork.ts |               choices: need?.choices ?? [], →               choices: [],
it("CA42: A question offers the person the answers its asker gave to pick from, a crewmate's and the lead's alike, and none where the asker gave none; breaks: the asker's choices never reach the card", () => {
  const choices = ["Per plant", "Per order"];
  const asked = (row: CrewAttention) => {
    const work = crewWorkProcess(facts([task("t1", "blocked")], [row]));
    return work?.at === "building"
      ? {
          piece:
            work.pieces?.[0]?.state === "asks" ? work.pieces[0].questions?.at(-1)?.choices : null,
          lead: work.needs?.[0]?.kind === "question" ? work.needs[0].question.choices : null,
        }
      : null;
  };
  expect(asked(need("question", { taskId: "t1", text: "Per plant?", choices }))).toEqual({
    piece: choices,
    lead: null,
  });
  expect(asked(need("question", { taskId: "t1", text: "Per plant?" }))).toEqual({
    piece: [],
    lead: null,
  });
  expect(
    asked(need("question", { handle: lead.handle, text: "One flat fee?", choices })),
  ).toMatchObject({ lead: choices });
});

// witness: packages/client-runtime/src/zerops/crew/crewWork.ts |     .map((piece) => piece.task.acceptedAt ?? piece.task.createdAt) →     .map((piece) => piece.task.createdAt)
it("CA43: The plan stands from when the person accepted it, a piece's last answered question stands on it as it builds on, and a piece in the code took from its attempt's start to its landing; each falls back where its record is missing; breaks: the plan reads the time its lead wrote it after the person accepted it", () => {
  const answered = { question: "Per plant or per order?", answer: "Per order", at: at("09:05") };
  const work = crewWorkProcess(
    facts([
      task("t1", "working", { acceptedAt: at("09:03"), answered }),
      task("t2", "landed", { acceptedAt: at("09:03"), startedAt: at("09:01") }),
    ]),
  );
  expect(work).toMatchObject({
    at: "building",
    plan: { at: at("09:03") },
    pieces: [
      {
        id: "t1",
        state: "running",
        questions: [{ text: answered.question, answer: { choice: "Per order", at: at("09:05") } }],
      },
      { id: "t2", state: "done", tookMs: 3 * 60_000 },
    ],
  });
  const bare = crewWorkProcess(facts([task("t1", "working"), task("t2", "landed")]));
  const pieces = bare?.at === "building" ? (bare.pieces ?? []) : [];
  expect({
    plan: bare?.at === "building" ? bare.plan : null,
    questions: pieces[0]?.questions,
    tookMs: pieces[1]?.state === "done" ? pieces[1].tookMs : null,
  }).toEqual({ plan: { at: at("09:02") }, questions: undefined, tookMs: undefined });
});

// witness: packages/client-runtime/src/zerops/crew/phrases.ts |       return { word: CREW_BROKE_WORDS[kind], detail: said(row.text) }; →       return { word: CREW_BROKE_WORDS["check-failed"], detail: said(row.text) };
it("CA58: A stopped piece's row says what happened, a failed check only where its check failed and a builder whose turn ended without a report stopped mid-way, and its box says why without saying it again; breaks: a builder that stopped mid-way reads Check failed though no check ran", () => {
  const stopped = (row: CrewAttention) => {
    const work = crewWorkProcess(facts([task("t1", "rework")], [row]));
    const piece = work?.at === "building" ? work.pieces?.[0] : undefined;
    return piece?.state === "failed" ? [piece.word, piece.reason] : null;
  };
  expect([
    stopped(need("stalled", { taskId: "t1", text: "its turn ended without a report" })),
    stopped(need("check-failed", { taskId: "t1", text: "the cart shows the fee twice" })),
  ]).toEqual([
    [CREW_BROKE_WORDS.stalled, "Its turn ended without a report."],
    [CREW_BROKE_WORDS["check-failed"], "The cart shows the fee twice."],
  ]);
});
