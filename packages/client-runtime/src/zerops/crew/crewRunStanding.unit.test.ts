import { type CrewAttention, CrewRun, type CrewTask } from "@t3tools/contracts";
import { clockWords } from "@t3tools/shared/dateWords";
import type { CrewDigest } from "@t3tools/shared/mateLink";
import * as Exit from "effect/Exit";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";

import {
  crewAsking,
  crewDigestSeat,
  crewFacesOf,
  crewPieceStory,
  crewPiecesCounted,
  crewRunRead,
  crewRunPieceWords,
  crewRunStanding,
  crewCreateHeld,
  crewStartHeld,
  crewWaitLine,
  type CrewDetailedStanding,
  type CrewRunDetail,
} from "./crewRunStanding.ts";
import { crewLeadJudges } from "./crewPieceStands.ts";
import { crewInCodeWord, crewNeedSentence, formatCrewDuration } from "./phrases.ts";
import { crewSnapshotFixture } from "./testing/fixtures.ts";

const fixture = crewSnapshotFixture();
const lead = { ...fixture.crewmates[0]!, openTaskId: null };
const builder = { ...fixture.crewmates[1]!, openTaskId: null };
const baseRun = fixture.run!;
const at = (hours: string) => `2026-01-08T${hours}:00.000Z`;
const task = (
  number: number,
  state: CrewTask["state"],
  patch: Partial<CrewTask> = {},
): CrewTask => ({
  ...fixture.board.tasks[0]!,
  id: `piece-${number}`,
  number,
  state,
  owner: builder.handle,
  title: "Keep the API working",
  createdAt: at("09:02"),
  landedAt: state === "landed" ? at("09:04") : null,
  ...patch,
});
const need = (kind: CrewAttention["kind"], patch: Partial<CrewAttention> = {}): CrewAttention => ({
  id: kind,
  kind,
  handle: builder.handle,
  taskId: null,
  text: null,
  paths: [],
  host: null,
  at: at("09:00"),
  ...patch,
});
const crew = (tasks: ReadonlyArray<CrewTask> = [], attention: ReadonlyArray<CrewAttention> = []) =>
  crewSnapshotFixture({
    crewmates: [lead, builder],
    board: { ...fixture.board, tasks },
    attention,
  });
const run = (state: CrewRun["state"] = "running", patch: Partial<CrewRun> = {}): CrewRun => ({
  ...baseRun,
  state,
  startedAt: at("09:00"),
  ...patch,
});
const detail = (
  snapshot: CrewRunDetail["snapshot"],
  patch: Partial<CrewRunDetail> = {},
): CrewRunDetail => ({
  snapshot,
  mateName: "Fen",
  nowMs: Date.parse(at("09:05")),
  clock: "24-hour",
  working: new Set(),
  meter: "mixed",
  acts: true,
  canFix: () => true,
  ...patch,
});
const proposal = { ask: "next", proposes: true };
const starting = { ask: proposal.ask, draft: { number: 3 }, waiting: 1 };
const lateCopy = need("draft-refused", { ask: proposal.ask, text: "The builder's copy is late" });

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | let phase: CrewCardPhase | null = card?.proposes === true ? "proposed" : null; → let phase: CrewCardPhase | null = card?.proposes === true ? "unavailable" : null;
it("CA12: A card can propose its run while the crew read is still arriving", () => {
  expect(crewRunStanding(detail(null, { card: proposal }), null).phase).toBe("proposed");
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |   } else if (card?.proposes === true && card.picks === true) { →   } else if (card?.proposes === true && card.picks === undefined) {
it("CA-RUNPICKS: A crew-run card that cannot tell which of the Mate's crews it is for offers no Start until the person picks one, read or not; breaks: Start gives the task to a crew the Mate never meant", () => {
  const picks = { ...proposal, picks: true as const };
  expect([
    crewRunStanding(detail(null, { card: picks }), null).phase,
    crewRunStanding(detail(crew(), { card: picks }), null).phase,
  ]).toEqual(["unavailable", "unavailable"]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | snapshot.status === "off" || snapshot.status === "none" → snapshot.status === "none"
it("CA13: A proposal is unavailable once the Mate says its crew mode is turned off", () => {
  const snapshot = crewSnapshotFixture({ ...crew(), status: "off" });
  expect(crewRunStanding(detail(snapshot, { card: proposal }), null).phase).toBe("unavailable");
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | } else if (reading.open) { → } else if (reading.paused) {
it("CA14: Another card cannot start the crew while its current run is already at work", () => {
  const other = run("running", { ask: "earlier-card" });
  expect(crewRunStanding(detail(crew(), { card: proposal }), other).phase).toBe("elsewhere");
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | starting !== undefined && (card === undefined || starting.ask === card.ask) → starting !== undefined && starting.ask === card?.ask
it("CA15: The crew's current standing follows a new start while its builders' copies arrive", () => {
  const snapshot = crewSnapshotFixture({ ...crew(), starting });
  expect(crewRunStanding(detail(snapshot), run("finished")).phase).toBe("starting");
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | phase = late?.text != null && withMate === undefined ? "late" : "starting"; → phase = late?.text != null && withMate === undefined ? "refused" : "starting";
it("CA16: A start still waiting for its Draft shows a late copy rather than a refused start", () => {
  const snapshot = crewSnapshotFixture({ ...crew([], [lateCopy]), starting });
  expect(crewRunStanding(detail(snapshot, { card: proposal }), null).phase).toBe("late");
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |     say = withMate === undefined ? →     say = withMate !== undefined ?
it("CA-START-WITH-MATE: A start waiting on its Mate to clear a builder's copy says the Mate clears earlier work first, by its name and with no handle or commit, never a late copy, even beside one, and asks nothing of the reader; breaks: the card says a copy is late, or that the person must land work only the Mate can reach", () => {
  const held = {
    ...starting,
    held: [
      {
        handle: builder.handle,
        text: "Waits for your Mate to land or discard Ivo's work (edits not committed).",
      },
    ],
  };
  const standing = crewRunStanding(
    detail(crewSnapshotFixture({ ...crew([], [lateCopy]), starting: held }), { card: proposal }),
    null,
  );
  expect([standing.phase, standing.say, standing.waits]).toEqual([
    "starting",
    "Fen is clearing earlier work first",
    null,
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | if (refused?.text != null) { → if (refused?.text != null && snapshot.starting !== undefined) {
it("CA17: A proposal whose Draft refused to start its copies carries that refusal", () => {
  const snapshot = crew([], [lateCopy]);
  const standing = crewRunStanding(detail(snapshot, { card: proposal }), null);
  expect(standing.phase).toBe("refused");
  expect(standing.say).toBe(lateCopy.text);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | else if (hasPieces) phase = "running"; → else if (!hasPieces || hasPieces) phase = "running";
it("CA18: A running crew with no pieces yet is still planning", () => {
  expect(crewRunStanding(detail(crew()), run()).phase).toBe("planning");
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | else if (hasPieces) phase = "running"; → else if (hasPieces) phase = "planning";
it("CA19: A run with pieces is under way and counts the time since its last working reading", () => {
  const standing = crewRunStanding(
    detail(crew([task(12, "working")])),
    run("running", {
      elapsedMs: 120_000,
      countingFrom: at("09:00"),
    }),
  );
  expect(standing.phase).toBe("running");
  expect(standing.limits.elapsedMs).toBe(420_000);
  expect(standing.limits.parts.map((part) => part.kind)).toEqual(["plan"]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | else if (reading.paused) phase = "paused"; → else if (reading.paused) phase = "running";
it("CA20: A person's pause keeps the run paused at its recorded time", () => {
  const standing = crewRunStanding(
    detail(crew()),
    run("paused", { reason: "person", elapsedMs: 120_000 }),
  );
  expect(standing.phase).toBe("paused");
  expect(standing.limits.elapsedMs).toBe(120_000);
});

const encodeRun = Schema.encodeUnknownExit(CrewRun);
const decodeRun = Schema.decodeUnknownExit(CrewRun);

// witness: packages/contracts/src/zeropsCrew.ts | Schema.Literals(["person", "budget", "time", "usage", "refused"]) → Schema.Literals(["person", "usage", "refused"])
it("CA-PASTLIMIT: A past run paused at the spend or time limit or the usage stop it was started with still crosses the wire and reads as paused, saying why, with Resume its way on; breaks: a Mate whose last run stopped at a limit no run has any more shows no crew until a new run starts, or offers a Keep going that goes nowhere", () => {
  const read = (["budget", "time", "usage"] as const).map((reason) => {
    const sent = encodeRun(run("paused", { reason }));
    const back = Exit.isSuccess(sent) ? decodeRun(sent.value) : sent;
    if (!Exit.isSuccess(back)) return { reason, reads: false };
    const standing = crewRunStanding(detail(crew()), back.value);
    return {
      reason,
      reads: true,
      phase: standing.phase,
      waits: standing.waits?.kind,
      saysWhy: standing.waits?.detail != null,
      press: standing.mode.press?.kind,
    };
  });
  expect(read).toEqual([
    {
      reason: "budget",
      reads: true,
      phase: "paused",
      waits: "paused",
      saysWhy: true,
      press: "resume",
    },
    {
      reason: "time",
      reads: true,
      phase: "paused",
      waits: "paused",
      saysWhy: true,
      press: "resume",
    },
    {
      reason: "usage",
      reads: true,
      phase: "paused",
      waits: "paused",
      saysWhy: true,
      press: "resume",
    },
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | else if (reading.phase === "wrapping-up") phase = "finishing"; → else if (reading.phase === "wrapping-up") phase = "planning";
it("CA22: A run finishing stays busy without asking the person to start or resume it", () => {
  const standing = crewRunStanding(detail(crew()), run("finishing"));
  expect(standing.phase).toBe("finishing");
  expect(standing.board.busy).toBe(true);
  expect(standing.waits).toBeNull();
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | landing: active?.options.landing ?? "person", → landing: phase === "wrapping-up" ? "person" : active?.options.landing ?? "person",
it("CA-FINISHLANDS: While a run its lead lands wraps up, its pieces stay the lead's to judge and to land, its clock counts on and its crew's line keeps Stop; breaks: every piece reads as the person's to accept for as long as the push takes", () => {
  const leads = run("finishing", {
    options: { ...baseRun.options, landing: "lead" },
    countingFrom: at("09:05"),
  });
  const reading = crewRunRead({ run: leads });
  const piece = task(12, "review");
  const standing = crewRunStanding(
    detail({ ...crew([piece]), run: leads }, { boardAction: () => "review" }),
    leads,
  );
  expect({
    lands: reading.landing === "person",
    judges: crewLeadJudges(piece, reading, []),
    waits: standing.waits,
    counts: reading.countingFrom === leads.countingFrom,
    press: standing.mode.press?.kind,
  }).toEqual({
    lands: false,
    judges: true,
    waits: null,
    counts: true,
    press: "stop",
  });
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | phase = reading.stopped ? "stopped" : "ended"; → phase = "ended";
it("CA23: A stopped run keeps its pieces without saying it finished", () => {
  const standing = crewRunStanding(detail(crew([task(12, "queued")])), run("stopped"));
  expect(standing.phase).toBe("stopped");
  expect(standing.progress).toMatchObject({ total: 1 });
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | phase = reading.stopped ? "stopped" : "ended"; → phase = "stopped";
it("CA24: A completed run has ended even when its last piece is still shown", () => {
  const standing = crewRunStanding(detail(crew([task(12, "landed")])), run("finished"));
  expect(standing.phase).toBe("ended");
  expect(standing.progress).toMatchObject({ inCode: 1, total: 1 });
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | if (running && planRow !== undefined) return wait({ kind: "plan" }, { need: planRow }); → if (running && planRow !== undefined && review === undefined) return wait({ kind: "plan" }, { need: planRow });
it("CA25: The run first offers its lead's plan when a piece also waits for review", () => {
  const snapshot = crew([task(12, "ready")], [need("plan", { handle: lead.handle })]);
  const standing = crewRunStanding(detail(snapshot), run());
  expect(standing.waits).toMatchObject({ kind: "plan", count: 2, face: lead.handle });
  expect(standing.strip).toMatchObject({ kind: "run", waits: standing.waits });
});

// witness: packages/client-runtime/src/zerops/crew/crewPieceStands.ts | if (at === "waiting-on-you") return "review"; → if (at === "landed") return "review";
it("CA26: The person can review a piece held back by their own edits even in a run its lead or its check lands", () => {
  const piece = task(12, "waiting-on-you");
  const snapshot = crew([piece], [need("landing-wait", { taskId: piece.id })]);
  for (const landing of ["lead", "check"] as const) {
    const standing = crewRunStanding(
      detail(snapshot, { boardAction: () => "review" }),
      run("running", { options: { ...baseRun.options, landing } }),
    );
    expect(standing.waits).toMatchObject({
      kind: "review",
      taskId: piece.id,
      face: builder.handle,
    });
    expect(standing.board.pieces[0]).toMatchObject({ task: piece, order: 0, review: true });
  }
});

// witness: packages/client-runtime/src/zerops/crew/crewPieceStands.ts | if (crewLeadJudges(task, run, needs)) return "lead-reviews"; → if (false) return "lead-reviews";
it("CA-LEADREVIEWS: In a run its lead lands, a built piece is the lead's to judge, named on the run's card and waiting on nobody, also before the lead's turn for it starts; once the Mate passes it on, it is the reader's to review; breaks: the run's card asks the owner to review a piece the lead is about to judge, or leaves one the lead never took waiting for nobody", () => {
  const piece = task(12, "review");
  const leads = run("running", { options: { ...baseRun.options, landing: "lead" } });
  const seen = (needs: ReadonlyArray<CrewAttention>) => {
    const snapshot = { ...crew([piece], needs), run: leads };
    const standing = crewRunStanding(detail(snapshot, { boardAction: () => "review" }), leads);
    const placed = standing.pieces.find((each) => each.task.id === piece.id)!;
    const { place, words } = crewRunPieceWords(
      placed,
      snapshot,
      "Fen",
      Date.parse(at("14:30")),
      "24-hour",
      null,
      false,
    );
    return { kind: placed.kind, place, words, waits: standing.waits?.kind };
  };
  expect(seen([])).toEqual({
    kind: "checking",
    place: "Lead reviews",
    words: `${lead.displayName} is reviewing it`,
    waits: undefined,
  });
  expect(seen([need("review-wait", { taskId: piece.id })])).toMatchObject({
    kind: "ready",
    waits: "review",
  });
});

// witness: packages/client-runtime/src/zerops/crew/crewPieceStands.ts | (run.landing === "lead" && at === "ready" && !has("ready-to-land")); → false;
it("CA-LANDSITSELF: In a run its lead lands, a piece the lead let in lands by itself and is nobody's to review while it waits its turn; where the Mate owes it a press, it is the reader's; breaks: a builder whose copy could not reach its Draft showed 1 to review with an Accept that landed nothing, in place of what held it", () => {
  const piece = task(12, "ready");
  const leads = run("running", { options: { ...baseRun.options, landing: "lead" } });
  const waits = (needs: ReadonlyArray<CrewAttention>) =>
    crewRunStanding(detail(crew([piece], needs), { boardAction: () => "review" }), leads).waits;
  expect(waits([])).toBeNull();
  expect(waits([need("ready-to-land", { taskId: piece.id })])).toMatchObject({
    kind: "review",
    taskId: piece.id,
  });
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | ...row((need) => need.kind === "question"), → ...row((need) => need.kind === "landing-wait"),
it("CA27: A builder's question takes the run's person to that builder before a question from the lead", () => {
  const piece = task(12, "blocked");
  const builderQuestion = need("question", {
    taskId: piece.id,
    text: "Which port should this use?",
  });
  const leadQuestion = need("question", { id: "lead-question", handle: lead.handle });
  const standing = crewRunStanding(detail(crew([piece], [leadQuestion, builderQuestion])), run());
  expect(standing.waits).toMatchObject({
    kind: "asks",
    face: builder.handle,
    count: 2,
    needId: builderQuestion.id,
  });
  expect(standing.rows.find((row) => row.handle === builder.handle)?.needs[0]?.need).toBe(
    builderQuestion,
  );
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | if (running && leftIdle?.handle != null) → if (running && leftIdle?.handle == null)
it("CA-NOTHINGPLANNED: A run whose lead planned nothing, with nothing else under way, waits on the person at its lead with the lead's last words; breaks: the run card says the crew is planning forever while its lead waits for the person", () => {
  const idle = need("nothing-planned", {
    handle: lead.handle,
    text: "The read-only command was denied.",
  });
  const standing = crewRunStanding(detail(crew([], [idle])), run());
  expect(standing.waits).toMatchObject({ kind: "idle", face: lead.handle, needId: idle.id });
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | if (running && leftUnfinished?.handle != null) → if (running && leftUnfinished?.handle == null)
it("CA-FINISHLEFT: A run whose work all landed and whose lead did not finish it waits on the person at its lead with the lead's last words; breaks: the card says the lead finishes the run while its finish was refused and nothing moves", () => {
  const left = need("finish-left", {
    handle: lead.handle,
    text: "The landed branch head moved.",
  });
  const standing = crewRunStanding(detail(crew([], [left])), run());
  expect(standing.waits).toMatchObject({ kind: "unfinished", face: lead.handle, needId: left.id });
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | failure.need?.kind === "check-failed" ? "fails" : "stuck" → failure.need?.kind === "check-failed" ? "stuck" : "fails"
it("CA28: A failing check with a way forward asks about the failed piece", () => {
  const piece = task(12, "checking");
  const problem = need("check-failed", { taskId: piece.id, text: "The types disagree" });
  const snapshot = crew([piece], [problem]);
  expect(crewRunStanding(detail(snapshot), run()).waits).toMatchObject({
    kind: "fails",
    taskId: piece.id,
    face: builder.handle,
  });
  expect(crewRunStanding(detail(snapshot, { canFix: () => false }), run()).waits).toBeNull();
});

// witness: packages/client-runtime/src/zerops/crew/crewPieceStands.ts | if (broke || at === "parked") return "broke"; → if (broke) return "broke";
it("CA29: A parked piece needs help even when there is no separate attention row", () => {
  const piece = task(12, "parked");
  expect(crewRunStanding(detail(crew([piece])), run()).waits).toMatchObject({
    kind: "stuck",
    taskId: piece.id,
    face: builder.handle,
  });
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | if (crewNeedKind(need) === "agent-refused" && need.text !== null) → if (crewNeedKind(need) === "parked" && need.text !== null)
it("CA-REFUSEDNAMES: A piece its builder's agent refused is said under the builder's name with the agent's reason, never led by the piece's title alone; breaks: the card reads 'API: free usage limit reached', which looks like the app's API failing", () => {
  const piece = task(12, "parked", { title: "API" });
  const refused = need("parked", {
    taskId: piece.id,
    text: "Free usage limit reached. Switch models.",
    agentRefused: true,
  });
  const say = crewRunStanding(detail(crew([piece], [refused])), run()).say ?? "";
  expect([
    say.startsWith(builder.displayName),
    say.toLowerCase().includes("free usage limit"),
  ]).toEqual([true, true]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | (piece) => crewPieceRead(piece.task).stage === "blocked" && piece.task.waitsFor === "mate", → (piece) => crewPieceRead(piece.task).stage === "blocked" && piece.task.waitsFor !== "mate",
it("CA-WAITSMATE: A builder whose copy waits for its Mate is said quietly under its name and the Mate's, with nothing waiting on the reader; breaks: the crew's card says nothing while a builder is blocked, or puts the Mate's work to the person", () => {
  const piece = task(12, "blocked", { waitsFor: "mate", question: "Give my copy a DATABASE_URL." });
  const standing = crewRunStanding(detail(crew([piece])), run());
  expect([
    standing.waits,
    standing.say?.startsWith(builder.displayName),
    standing.say?.includes("Fen"),
  ]).toEqual([null, true, true]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | if (atIt?.heldForUpdate === true) return CREW_PROCESS_WORDS.pieceHeld(mateName); → if (atIt?.heldForUpdate !== true) return CREW_PROCESS_WORDS.pieceHeld(mateName);
it("CA-HELDWORDS: A started piece whose builder's next turn waits for its Mate's update says on the run's card that it waits for that update, and says nothing of it once the update lets the builder go; breaks: the card leaves a piece looking built on while the update holds its builder's turn, or blames an update that holds nothing", () => {
  const piece = task(12, "working");
  const place = (heldForUpdate: boolean) => {
    const held = {
      ...builder,
      openTaskId: piece.id,
      ...(heldForUpdate ? { heldForUpdate: true as const } : {}),
    };
    const snapshot = crewSnapshotFixture({ ...crew([piece]), crewmates: [lead, held] });
    const standing = crewRunStanding(detail(snapshot), run());
    const placed = standing.pieces.find((each) => each.task.id === piece.id)!;
    return crewRunPieceWords(placed, snapshot, "Fen", 0, "24-hour", null, false).place;
  };
  expect([place(true), place(false)]).toEqual(["Waits for Fen's update", "Started"]);
});

// witness: packages/client-runtime/src/zerops/crew/crewPieceStands.ts | const judge = task.state === "review" ? task.reviewing?.[0] : undefined; → const judge = undefined;
it("CA-WAITSFORBUILDER: A piece held by another piece names whose move that one is, begun or not, until it is in: who builds it, and once it is built who judges it; where that is its own crewmate it names nobody; breaks: the crew's list says only that it started, or that it waits for a builder who finished long ago, and nobody can tell what holds it", () => {
  const said = (
    state: CrewTask["state"],
    first: CrewTask["state"],
    owner = "nobody",
    judge?: string,
  ) => {
    const on = task(11, first, judge === undefined ? {} : { reviewing: [judge] });
    const piece = task(12, state, { owner, dependsOn: [on.id] });
    const snapshot = crewSnapshotFixture({ ...crew([on, piece]), crewmates: [lead, builder] });
    const standing = crewRunStanding(detail(snapshot), run());
    const placed = standing.pieces.find((each) => each.task.id === piece.id)!;
    const { place, words } = crewRunPieceWords(placed, snapshot, "Fen", 0, "24-hour", null, false);
    return [place, words];
  };
  const waits = `Waits for ${builder.displayName}`;
  expect([
    said("working", "working"),
    said("working", "landed"),
    said("queued", "working"),
    said("queued", "working", builder.handle),
    said("queued", "review", "nobody", lead.handle),
    said("queued", "review", lead.handle, lead.handle),
  ]).toEqual([
    [waits, null],
    ["Started", null],
    ["Up next", waits],
    ["Up next", null],
    ["Up next", `Waits for ${lead.displayName}`],
    ["Up next", null],
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewPieceStands.ts | task.waitsForWord === true ? crewmates.find((mate) => mate.kind === "lead") : undefined; → undefined;
it("CA-WAITSFORLEAD: A begun piece whose builder waits for its lead's word says it waits for the lead, by name; one whose builder is only between two turns says it started; breaks: a finished piece the lead holds back reads as started, and the crew looks stuck", () => {
  const place = (fields: Partial<CrewTask>) => {
    const piece = task(12, "working", { owner: "nobody", ...fields });
    const snapshot = crewSnapshotFixture({ ...crew([piece]), crewmates: [lead, builder] });
    const placed = crewRunStanding(detail(snapshot), run()).pieces[0]!;
    return crewRunPieceWords(placed, snapshot, "Fen", 0, "24-hour", null, false).place;
  };
  expect([place({ waitsForWord: true }), place({})]).toEqual([
    `Waits for ${lead.displayName}`,
    "Started",
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | wait({ kind: "copy" }, { face: brokenCopy.handle }) → wait({ kind: "copy" })
it("CA30: A broken builder copy names that builder when the run has no earlier need", () => {
  const copy = {
    ...builder,
    lane: { ...builder.lane!, state: "failed" as const, detail: "Copy setup failed" },
  };
  const snapshot = crewSnapshotFixture({ ...crew(), crewmates: [lead, copy] });
  const standing = crewRunStanding(detail(snapshot), run());
  expect(standing.waits).toMatchObject({ kind: "copy", face: builder.handle });
  expect(standing.rows[1]?.mark).toBe("failed");
  const digest = {
    crewmates: [lead, builder].map((mate) => ({
      handle: mate.handle,
      displayName: mate.displayName,
      tint: mate.tint,
      lead: mate.handle === lead.handle,
      threadId: mate.currentThreadId,
      threadKind: null,
      loginKey: null,
    })),
    attention: [(({ id, kind, handle }) => ({ id, kind, handle }))(need("copy-missing"))],
    readyTasks: [],
    personLands: true,
  } satisfies CrewDigest;
  const menu = crewRunStanding({ overview: digest, current: true, mine: true }, null);
  expect(menu?.seats[1]?.mark).toBe("failed");
  expect(menu?.need).toMatchObject({ kind: "ask", crewmate: builder.displayName });
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | if (!acts) return null; → if (!acts && phase !== "paused") return null;
it("CA31: Only the person who can run a paused crew is asked to carry it on", () => {
  const paused = run("paused", { reason: "person" });
  const snapshot = crew();
  expect(crewRunStanding(detail(snapshot), paused).waits?.kind).toBe("paused");
  expect(crewRunStanding(detail(snapshot, { acts: false }), paused).waits).toBeNull();
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | row: failure.need === undefined ? null : crewNeedKind(failure.need), → row: failure.need === undefined ? null : failure.need.kind,
it("CA-WAITLINE: A crew's card on the Crew tab says what its run waits on the reader for in the words the run's card asks it — its lead's plan to accept, a builder's model to change, the crewmates a login holds, before its lead's plan, the finish left to the reader — with how many more wait beside it, a review's pieces counted in its words once; breaks: the Crew tab shows a crew held at its stop, or waiting for its finish, as only at work, or asks for a plan the held lead cannot build while its card asks to move it, or says a piece is stuck where the reader must change a builder's model", () => {
  const line = (standing: CrewDetailedStanding) =>
    standing.waits === null ? null : crewWaitLine(standing.waits);
  const refusedPiece = task(12, "parked");
  const refused = need("parked", { taskId: refusedPiece.id, agentRefused: true, text: "No." });
  const landed = [task(12, "landed"), task(13, "landed")];
  expect([
    line(crewRunStanding(detail(crew([], [need("plan", { handle: null })])), run())),
    line(crewRunStanding(detail(crew([refusedPiece], [refused])), run())),
    line(
      crewRunStanding(
        detail(
          crew(
            [],
            [
              need("plan", { handle: null }),
              need("usage-limit", {
                handle: lead.handle,
                limit: {
                  login: lead.login.id,
                  resetsAt: null,
                  percent: 85,
                  stop: 80,
                  handles: [lead.handle, builder.handle],
                },
              }),
            ],
          ),
        ),
        run(),
      ),
    ),
    line(
      crewRunStanding(detail(crew(landed, [need("finish-left", { handle: lead.handle })])), run()),
    ),
    line(crewRunStanding(detail(crew([task(12, "ready"), task(13, "ready")])), run())),
  ]).toEqual([
    { words: "Accept Lead's plan", more: 0 },
    { words: "Change Backend's model", more: 0 },
    { words: "2 wait on Claude Code's plan", more: 1 },
    { words: "Finish Lead's run", more: 0 },
    { words: "Review Backend's work and 1 more piece", more: 0 },
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | (need.limit?.handles ?? [need.handle]).map((handle) => ({ → [need.handle].map((handle) => ({
it("CA-HELDMARKS: Every crewmate a login's plan holds is marked as waiting, not only the first its row names; breaks: three crewmates stand still and two of them look free", () => {
  const held = need("usage-limit", {
    handle: lead.handle,
    limit: { login: lead.login.id, resetsAt: null, handles: [lead.handle, builder.handle] },
  });
  expect([...crewAsking([held], crew([]).crewmates)]).toEqual([lead.handle, builder.handle]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | { face: late?.handle, need: late }, late?.at, 1 → { need: late }, late?.at, 1
it("CA33: A late start asks about the named builder and dates that builder's wait", () => {
  const snapshot = crewSnapshotFixture({ ...crew([], [lateCopy]), starting });
  const standing = crewRunStanding(detail(snapshot), null);
  expect(standing.waits).toMatchObject({
    kind: "late",
    needId: lateCopy.id,
    count: 1,
    face: builder.handle,
    waited: formatCrewDuration(300_000),
  });
});

// witness: packages/client-runtime/src/zerops/crew/crewPieceStands.ts | tasks: work.tasks.flatMap((id) => byId.get(id) ?? []), → tasks,
it("CA34: The card, its head and the Board draw the pieces and the count the Mate says, and work out neither; breaks: the card counts a piece of another run, or another number than the Mate says", () => {
  const historical = task(11, "landed", { createdAt: at("08:00"), landedAt: at("08:30") });
  const carried = task(12, "landed", { createdAt: at("08:00"), landedAt: at("09:04") });
  const answered = task(13, "answered");
  const queued = task(14, "queued");
  const snapshot = {
    ...crew([queued, carried, historical, answered]),
    work: {
      run: baseRun.id,
      tasks: [carried.id, answered.id, queued.id],
      counted: [carried.id, queued.id],
      done: 1,
      proposed: 0,
    },
  };
  const standing = crewRunStanding(detail(snapshot, { boardAction: () => null }), run());
  expect(standing.pieces.map(({ task, lane }) => [task.id, lane])).toEqual([
    [carried.id, "code"],
    [answered.id, "off"],
    [queued.id, "plan"],
  ]);
  expect(standing.progress).toMatchObject({
    inCode: 1,
    total: 2,
    words: crewInCodeWord(1, 2, "Fen"),
  });
  expect(standing.strip?.kind === "quiet" && standing.strip.progress).toBe(standing.progress);
  expect(standing.board.pieces.map(({ task }) => task.id)).toEqual([
    queued.id,
    carried.id,
    answered.id,
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |     (need) => need.taskId === task.id && REVIEW_WAIT.has(need.kind), →     (need) => REVIEW_WAIT.has(need.kind),
it("CA52: A piece's sheet times its Worked step from its latest attempt's start to when it came to be accepted, and tells its history oldest first from its own moments; breaks: another piece's wait to be accepted ends this one's Worked step, so it reads built before it was", () => {
  const names = { builder: "Edda", lead: "Nell", mate: "Lark", person: "you" };
  const piece = task(2, "review", {
    source: "lead",
    createdAt: at("14:03"),
    acceptedAt: at("14:04"),
    startedAt: at("14:05"),
  });
  const story = crewPieceStory(
    piece,
    [
      need("review-wait", { id: "other", taskId: "piece-1", at: at("14:10") }),
      need("review-wait", { id: "this", taskId: "piece-2", at: at("14:16") }),
    ],
    names,
  );
  const landed = crewPieceStory(
    task(3, "landed", { source: "you", startedAt: at("09:03") }),
    [],
    names,
  );
  expect([story, landed]).toEqual([
    {
      builtMs: 11 * 60_000,
      history: [
        { words: "Planned by Nell", at: at("14:03") },
        { words: "Accepted into the plan", at: at("14:04") },
        { words: "Built by Edda", at: at("14:16") },
      ],
    },
    {
      builtMs: 60_000,
      history: [
        { words: "Given by you", at: at("09:02") },
        { words: "Added to Lark's code", at: at("09:04") },
      ],
    },
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |       at: verdict?.at, →       at: undefined,
it("CA-SENTBACK: A piece's history tells each reviewer's verdict at its time, a send-back it was built again after among them; breaks: a piece sent back and rebuilt reads as built once, its send-back left out", () => {
  const names = { builder: "Edda", lead: "Nell", mate: "Lark", person: "you" };
  const story = crewPieceStory(
    task(2, "ready", { source: "lead", createdAt: at("14:03"), startedAt: at("14:20") }),
    [need("ready-to-land", { id: "this", taskId: "piece-2", at: at("14:30") })],
    names,
    [
      {
        reviewer: "Wren",
        verdict: { verdict: "reject", note: "The sky jumps.", at: at("14:15") },
      },
      { reviewer: "Wren", verdict: { verdict: "accept", note: "" } },
    ],
  );
  expect(story.history).toEqual([
    { words: "Planned by Nell", at: at("14:03") },
    { words: "Sent back by Wren", at: at("14:15") },
    { words: "Built by Edda", at: at("14:30") },
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |   return total > 1 ? { done, total, →   return total > 0 ? { done, total,
it("CA57: A run's pieces are counted only where it has more than one: a run of one piece, building or in, and a run with none have no count; breaks: a run of one piece shows an empty meter and 0/1 beside its building piece, then a full one and 1/1", () => {
  expect([
    crewPiecesCounted(0, 1),
    crewPiecesCounted(1, 1),
    crewPiecesCounted(0, 0),
    crewPiecesCounted(0, 2),
    crewPiecesCounted(3, 3),
    crewPiecesCounted(1, 4, 2),
  ]).toEqual([
    null,
    null,
    null,
    { done: 0, total: 2 },
    { done: 3, total: 3 },
    { done: 1, total: 4, review: 2 },
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | const ofOtherCrew = (id: string) => id.includes("/"); → const ofOtherCrew = (id: string) => id.includes("#");
it("CA-OTHERCREW: The menu and Needs you name another crew's piece and row by that crew's crewmate, whose ids the Mate prefixes with its crew, though its task id and its kind repeat this crew's; breaks: Needs you says Review the first crew's lead's work, and the menu says that lead needs you, for another crew's builder's piece", () => {
  const seat = (mate: typeof lead) => ({
    handle: mate.handle,
    displayName: mate.displayName,
    tint: mate.tint,
    lead: mate.handle === lead.handle,
    threadId: null,
    threadKind: null,
    loginKey: null,
  });
  const digest = {
    crewmates: [seat(lead), seat(builder)],
    attention: [
      { id: "crew-b/ready-to-land:task-1", kind: "ready-to-land", handle: "kai", crew: "crew-b" },
    ],
    readyTasks: [
      { id: "crew-b/task-1", owner: "kai" },
      { id: "task-1", owner: builder.handle },
    ],
    personLands: true,
    others: [{ handle: "kai", displayName: "Kai", tint: "sky", lead: false }],
  } satisfies CrewDigest;
  const menu = crewRunStanding({ overview: digest, current: true, mine: true }, null);
  expect({
    need: menu?.need?.crewmate,
    ready: menu?.ready.map((task) => task.seat.name),
    leadMark: menu?.seats[0]?.mark,
    row:
      menu === undefined ? null : crewDigestSeat(menu, "kai", "crew-b/ready-to-land:task-1")?.name,
  }).toEqual({ need: "Kai", ready: ["Kai", builder.displayName], leadMark: null, row: "Kai" });
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |       chatNeeds ? "needs" : "idle", →       "idle",
it("CA-OTHERCHAT: A question in the conversation of another crew's crewmate is named by them and drawn on their face for who may answer it, and on nobody's for a colleague; breaks: the menu says a crewmate asks while their face stands at rest, or Needs you reads a handle for a name", () => {
  const digest = {
    crewmates: [
      {
        handle: lead.handle,
        displayName: lead.displayName,
        tint: lead.tint,
        lead: true,
        threadId: null,
        threadKind: null,
        loginKey: null,
      },
    ],
    attention: [],
    readyTasks: [],
    personLands: true,
    others: [{ handle: "writer", displayName: "Writer", tint: "sky", lead: false }],
    waits: [
      { id: "second/writer", crew: "second", kind: "chat", handle: "writer", since: at("09:00") },
    ],
  } satisfies CrewDigest;
  const read = (mine: boolean) => {
    const menu = crewRunStanding({ overview: digest, current: true, mine }, null);
    return {
      row: menu?.waits[0]?.seat.name,
      asks: menu?.others.map((seat) => [seat.state, seat.chatNeeds]),
    };
  };
  expect([read(true), read(false)]).toEqual([
    { row: "Writer", asks: [["needs", true]] },
    { row: undefined, asks: [["idle", false]] },
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |     const base = chatNeeds ? "needs" : said === "needs" || said === "working" ? "idle" : said; →     const base = said;
it("CA-SHAREDWAIT: A shared seat shows the other crew's wait, even when its own chat says otherwise. An empty list clears the ask; breaks: a second crew's question goes unseen or a stale chat keeps asking", () => {
  const seat = {
    handle: "writer",
    displayName: "Writer",
    tint: "sky",
    lead: false,
    threadId: null,
    loginKey: null,
  };
  const read = (threadKind: "idle" | "input", waits: CrewDigest["waits"]) => {
    const overview = {
      crewmates: [{ ...seat, threadKind }],
      attention: [],
      readyTasks: [],
      personLands: true,
      ...(waits === undefined ? {} : { waits }),
    };
    const menu = crewRunStanding({ overview, mine: true, current: true }, null);
    return [menu?.seats[0]?.state, menu?.need?.kind, menu?.waits.map((wait) => wait.kind)];
  };
  const shared = { crew: "second", handle: "writer", since: at("09:00") };
  const chat = { ...shared, id: "second/writer", kind: "chat" };
  const piece = {
    ...shared,
    id: "second/ready-to-land:t",
    kind: "ready-to-land",
    task: "second/t",
  };
  expect([
    read("idle", [{ ...shared, id: "second/question:t", kind: "question" }]),
    read("idle", [piece, chat]),
    read("input", []),
    read("input", undefined),
  ]).toEqual([
    ["needs", "ask", ["row"]],
    ["needs", "ask", ["ready", "chat"]],
    ["idle", undefined, []],
    ["needs", "ask", ["chat"]],
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |     ? (standing.others.find(named) ?? standing.seats.find(named)) →     ? standing.others.find(named)
it("CA-SAMEMATE: Another crew's row naming a crewmate this crew also seats, whom the Mate sends once, is named by that crewmate with its own face; breaks: Needs you reads a lowercase handle under the Mate's face for a builder two crews share", () => {
  const seat = (mate: typeof lead) => ({
    handle: mate.handle,
    displayName: mate.displayName,
    tint: mate.tint,
    lead: mate.handle === lead.handle,
    threadId: null,
    threadKind: null,
    loginKey: null,
  });
  const digest = {
    crewmates: [seat(lead), seat(builder)],
    attention: [
      { id: "crew-b/stalled:task-2", kind: "stalled", handle: builder.handle, crew: "crew-b" },
    ],
    readyTasks: [],
    personLands: true,
  } satisfies CrewDigest;
  const menu = crewRunStanding({ overview: digest, current: true, mine: true }, null);
  const named =
    menu === undefined ? undefined : crewDigestSeat(menu, builder.handle, "crew-b/stalled:task-2");
  expect([named?.name, named?.tint]).toEqual([builder.displayName, builder.tint]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | if (held !== undefined && (running || phase === "paused")) → if (held !== undefined && phase === "paused")
it("CA-USEDUP: A crewmate whose agent's plan is used up is what a running run waits on, before the lead's plan, on its own face; breaks: the run's card says Planning while its lead sits at a limit for days, with an amber dot that says nothing", () => {
  const usedUp = need("usage-limit", {
    id: "usage-limit:lead",
    handle: lead.handle,
    limit: { login: "claudeAgent", resetsAt: at("23:00") },
  });
  const standing = crewRunStanding(
    detail(crew([task(1, "proposed", { source: "lead" })], [need("plan"), usedUp])),
    run(),
  );
  expect([
    standing.waits?.kind,
    standing.waits?.face,
    standing.waits?.needId,
    standing.roster.find((face) => face.handle === lead.handle)?.state,
  ]).toEqual(["held", lead.handle, "usage-limit:lead", "asks"]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | if (hold !== undefined && !working.has(handle)) → if (hold !== undefined)
it("CA-WORKSATLIMIT: A crewmate whose turn runs is drawn at work though its plan's last refusal still stands, and one at rest on that plan is held; breaks: the bar shows a crew at rest while its lead works for the reader", () => {
  const usedUp = need("usage-limit", {
    handle: lead.handle,
    limit: { login: "codex", resetsAt: null, handles: [lead.handle, builder.handle] },
  });
  const standing = crewRunStanding(
    detail(crew([task(1, "working")], [usedUp]), { working: new Set([lead.handle]) }),
    run(),
  );
  expect(
    [lead, builder].map(
      ({ handle }) => standing.roster.find((face) => face.handle === handle)?.state,
    ),
  ).toEqual(["working", "asks"]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |   const offMain = inDraft ? null : (snapshot?.landing?.refusal ?? null); →   const offMain = snapshot?.landing?.refusal ?? null;
it("CA-STARTHELD: A start in no Draft is held, before any press, on the crew's own word that a builder's dev service is off main, the verdict its start press and the Crew tab read; a start that names a Draft is not, and a crew that says nothing holds none; breaks: a card offers a Start the crew will refuse, or holds a start in a Draft on a verdict that is not about it", () => {
  const offMain = crewSnapshotFixture({
    run: null,
    landing: { hosts: [{ host: "appdev", branch: "footer" }], refusal: "appdev isn't on main" },
  });
  const onMain = crewSnapshotFixture({
    run: null,
    landing: { hosts: [{ host: "appdev", branch: "main" }], refusal: null },
  });
  expect([
    crewStartHeld(offMain, "card-a", false),
    crewStartHeld(offMain, "card-a", true),
    crewStartHeld(onMain, "card-a", false),
    crewStartHeld(null, "card-a", false),
  ]).toEqual([{ kind: "offMain", refusal: "appdev isn't on main" }, null, null, null]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |   return failure?.reason === "off-main" && failure.detail !== null →   return failure?.reason === "wrong-state" && failure.detail !== null
it("CA-CREATEHELD: A crew still to be made whose create and start the crew refused for where its run lands is held off main on the crew's own words, as a standing crew's start is; any other refusal, or none, holds nothing; breaks: the card ends a refused create in a bare error with no way to ask the Mate to move the dev service", () => {
  expect([
    crewCreateHeld({ reason: "off-main", detail: "appdev isn't on main" }),
    crewCreateHeld({ reason: "wrong-state", detail: "the run is running" }),
    crewCreateHeld({ reason: null, detail: "The Mate went away." }),
    crewCreateHeld(null),
  ]).toEqual([{ kind: "offMain", refusal: "appdev isn't on main" }, null, null, null]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |     if (working.has(handle) && !upNextOnly(onPlan, handle) && digest.current !== false) →     if (working.has(handle) && digest.current !== false)
it("CA-UPNEXTFACE: A crewmate whose turn still runs while its piece waits its turn is drawn at rest, as its row says Up next; one at a piece works; breaks: a reviewer's face spins on the card's line-up while its review's row says Up next", () => {
  const reviewer = {
    ...builder,
    handle: "reviewer",
    displayName: "Reviewer",
    kind: "reader" as const,
  };
  const tasks = [
    task(1, "review"),
    task(2, "queued", { owner: reviewer.handle, reviews: "piece-1" }),
  ];
  const snapshot = crewSnapshotFixture({
    crewmates: [lead, builder, reviewer],
    board: { ...fixture.board, tasks },
  });
  const standing = crewRunStanding(
    detail(snapshot, { working: new Set([reviewer.handle]) }),
    run(),
  );
  const atReview = crewRunStanding(
    detail(
      crewSnapshotFixture({
        crewmates: [lead, builder, reviewer],
        board: { ...fixture.board, tasks: [tasks[0]!, { ...tasks[1]!, state: "working" }] },
      }),
      { working: new Set([reviewer.handle]) },
    ),
    run(),
  );
  const faceOf = (each: CrewDetailedStanding) =>
    each.roster.find((face) => face.handle === reviewer.handle)?.state;
  expect([
    standing.pieces.find((piece) => piece.task.id === "piece-2")?.kind,
    faceOf(standing),
    faceOf(atReview),
  ]).toEqual(["next", "idle", "working"]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |     (piece.kind === "checking" && piece.task.reviews !== undefined) →     false
it("CA-VERDICTFACE: A reviewer whose turn hands its verdict in while its next review waits is drawn at work, as the piece's row says it reviews; a builder whose own piece is judged while its next waits rests; breaks: the card says a reviewer reviews beside its face at rest", () => {
  const reviewer = {
    ...builder,
    handle: "reviewer",
    displayName: "Reviewer",
    kind: "reader" as const,
  };
  const tasks = [
    task(1, "review", { reviewing: [reviewer.handle] }),
    task(2, "merging", { owner: reviewer.handle, reviews: "piece-1" }),
    task(3, "queued", { owner: reviewer.handle, reviews: "piece-4" }),
    task(4, "queued"),
  ];
  const snapshot = crewSnapshotFixture({
    crewmates: [lead, builder, reviewer],
    board: { ...fixture.board, tasks },
  });
  const working = new Set([builder.handle, reviewer.handle]);
  const standing = crewRunStanding(detail(snapshot, { working }), run());
  expect([
    [reviewer, builder].map(
      ({ handle }) => standing.roster.find((face) => face.handle === handle)?.state,
    ),
    [...crewFacesOf({ ...snapshot, run: run() }, working)],
  ]).toEqual([["working", "idle"], [reviewer.handle]]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |     if (working.has(handle) && !upNextOnly(onPlan, handle) && digest.current !== false) →     if (working.has(handle) && phase !== "paused")
it("CA-PAUSEDTURN: A crewmate whose turn still runs while its run was just paused is drawn at work, and one with no turn rests; breaks: a face on the card rests while its crewmate works and the menu says so", () => {
  const snapshot = crewSnapshotFixture({
    crewmates: [lead, builder],
    board: { ...fixture.board, tasks: [task(1, "working")] },
  });
  const standing = crewRunStanding(
    detail(snapshot, { working: new Set([builder.handle]) }),
    run("paused"),
  );
  expect(
    [builder, lead].map(
      ({ handle }) => standing.roster.find((face) => face.handle === handle)?.state,
    ),
  ).toEqual(["working", "idle"]);
});

/** A builder on Codex, held with its login at the run's usage stop until the plan renews. */
const onCodex = { ...builder, login: { id: "codex", label: "Codex", agent: "codex" as const } };
const renews = "2026-01-14T09:00:00.000Z";
const atStop = need("usage-limit", {
  id: "usage-limit:codex",
  handle: onCodex.handle,
  limit: { login: "codex", resetsAt: renews, percent: 85, stop: 80, handles: [onCodex.handle] },
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |       if (!workingNow && held !== undefined) return line(CREW_PULSE_WORDS.limit, "stop"); →       if (workingNow && held !== undefined) return line(CREW_PULSE_WORDS.limit, "stop");
it("CA-HELDCREW: A run whose login at its usage stop holds some crewmates reads as working while the others work, and as at its limit once nobody works, every crewmate it holds asking on its face; breaks: a crew working with five of six crewmates read as stopped, or one held whole read as waiting on you", () => {
  const snapshot = crewSnapshotFixture({
    crewmates: [lead, onCodex],
    board: { ...fixture.board, tasks: [task(12, "working")] },
    attention: [atStop],
  });
  const partly = crewRunStanding(detail(snapshot, { working: new Set([lead.handle]) }), run());
  const wholly = crewRunStanding(detail(snapshot), run());
  const face = (standing: CrewDetailedStanding, handle: string) =>
    standing.roster.find((each) => each.handle === handle)?.state;
  expect([
    partly.mode.words,
    face(partly, lead.handle),
    face(partly, onCodex.handle),
    wholly.mode.words,
    wholly.waits?.kind,
  ]).toEqual(["Working on its own", "working", "asks", "At its limit", "held"]);
});

// witness: packages/client-runtime/src/zerops/crew/phrases.ts | : `${held}. It renews ${when}`; → : held;
it("CA-LIMITWORDS: A login's usage-limit row names the plan of the agent its crewmates run on, how much of it is left, the crew's stop and when the plan renews, and a plan used up at its own limit says so with its renewal; breaks: the card said At its limit, of your Claude plan, for a crewmate on Codex, and never when it renews", () => {
  const crewOf = { board: fixture.board, hosts: fixture.hosts, crewmates: [lead, onCodex] };
  const usedUp = { ...atStop, limit: { login: "codex", resetsAt: renews } };
  const until = clockWords(renews, "dayTime", "24-hour");
  expect([
    crewNeedSentence(atStop, crewOf, "Fen", "24-hour"),
    crewNeedSentence(usedUp, crewOf, "Fen", "24-hour"),
  ]).toEqual([
    `15% of Codex's plan is left; the crew stops at 20%. It renews ${until}.`,
    `Codex's plan is used up until ${until}.`,
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |     !(card.report.end.kind === "not-finished" && ownRun !== null && reading.active !== null); →     true;
it("CA-REPORTSTOPS: A run whose end report says it did not finish stands as it did until the crew's own frame has stopped it, and is stopped from then on; one its report says finished has ended at once; breaks: a stopped run's card folds to its row and a second later opens again, larger, on the piece the stop left to review", () => {
  const phase = (
    state: CrewRun["state"],
    end: NonNullable<NonNullable<CrewRunDetail["card"]>["report"]>["end"],
  ) => {
    const own = run(state, { ask: proposal.ask });
    return crewRunStanding(
      detail(crewSnapshotFixture({ ...crew([task(1, "working")]), run: own }), {
        card: { ...proposal, report: { run: own.id, end } },
      }),
      own,
    ).phase;
  };
  expect([
    phase("running", { kind: "not-finished", holding: [] }),
    phase("stopped", { kind: "not-finished", holding: [] }),
    phase("running", { kind: "no-draft" }),
  ]).toEqual(["running", "stopped", "ended"]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | const phase = valid ? word : older; → const phase = older;
it("CA-RUNWORD: The Mate's wrapping-up word governs the card before any piece appears", () => {
  const running = run("running", { countingFrom: at("09:00") });
  const wrapping = { ...crew(), run: running, phase: "wrapping-up" as const, open: true };
  const standing = crewRunStanding(detail(wrapping), running);
  expect(standing.phase).toBe("finishing");
  expect([standing.board.busy, standing.mode.press?.kind]).toEqual([true, "stop"]);
  const paused = run("paused");
  const ended = run("finished", { ask: "before" });
  for (const [phase, open, frame] of [
    ["none", false, { run: ended }],
    ["up-next", false, { run: ended, upNext: { at: at("09:00") } }],
    ["starting", true, { run: ended, starting }],
    ["running", true, { run: running }],
    ["paused", true, { run: paused }],
    ["wrapping-up", true, { run: running }],
    ["paused-wrapping-up", true, { run: paused }],
  ] as const) {
    const read = crewRunRead({ ...frame, phase, open });
    expect([read.phase, read.open, read.known]).toEqual([phase, open, true]);
  }
  const held = { ...crew(), run: paused, phase: "paused-wrapping-up" as const, open: true };
  const pause = crewRunStanding(detail(held), paused);
  expect([pause.phase, pause.board.busy, pause.mode.press?.kind]).toEqual([
    "paused",
    false,
    "resume",
  ]);
  const setup = { ...crew(), run: ended, starting, phase: "starting" as const, open: true };
  const current = crewRunStanding(detail(setup), ended);
  expect([current.phase, current.ownRun, current.ownStart]).toEqual(["starting", null, starting]);
  expect(
    crewRunStanding(detail(setup, { card: { ask: "before", proposes: false } }), ended).phase,
  ).toBe("ended");
  for (const frame of [
    { ...wrapping, phase: "unknown" },
    { ...wrapping, phase: "none", open: false },
    { ...wrapping, open: false },
    { ...crew(), run: running, open: true },
  ] as const) {
    const fallback = crewRunStanding(detail(frame), running);
    expect([fallback.phase, fallback.active, fallback.mode.press]).toEqual([
      "planning",
      true,
      null,
    ]);
  }
});
