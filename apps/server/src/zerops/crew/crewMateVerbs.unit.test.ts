import { SessionSubject, ZEROPS_SUBJECT_PREFIX, ZeropsUserId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { TurnPrincipal } from "../ZeropsTurnAdmission.ts";
import { crewMatePress, crewOpenRunLines, crewPlanWords } from "./crewMateVerbs.ts";
import {
  CrewWorld,
  OPTIONS,
  OTHER,
  PERSON,
  home,
  lead,
  newTask,
  writer,
} from "./engine/testing/crewDecideFixture.ts";
import { crewSnapshotOf } from "./engine/project.ts";

const person: TurnPrincipal = {
  kind: "session",
  subject: SessionSubject.make(`${ZEROPS_SUBJECT_PREFIX}u-ada`),
};
const ada = ZeropsUserId.make("u-ada");

// witness: apps/server/src/zerops/crew/crewMateVerbs.ts | if (asker === null || asker.kind !== "session") return { kind: "refused", text: NOBODY_ASKED }; → if (asker === null || asker.kind === "task") return { kind: "refused", text: NOBODY_ASKED };
it("CM68: A Mate stops, finishes or changes its crew only for the person whose own message runs the calling turn: a turn of the crew's report, another Mate's message, a task or a stand-up, or no turn at all, does none of them", () => {
  const others: ReadonlyArray<TurnPrincipal | null> = [
    { kind: "crew", startedBy: ada },
    { kind: "mate", messageId: "m-1", ownerUserId: ada },
    { kind: "task", taskId: "t-1" },
    { kind: "standup", startedBy: ada },
    null,
  ];
  for (const asker of others) {
    for (const verb of [
      { verb: "stop" },
      { verb: "finish" },
      { verb: "change", crewmate: "Ada", check: "npm test" },
    ] as const) {
      expect(crewMatePress(verb, asker, "run-1", []).kind, `${asker?.kind} ${verb.verb}`).toBe(
        "refused",
      );
    }
  }
  expect(crewMatePress({ verb: "stop" }, person, "run-1", [])).toMatchObject({
    kind: "press",
    as: person,
  });
});

// witness: apps/server/src/zerops/crew/crewMateVerbs.ts |   if (verb.verb === "tell" && (verb.own === true || asker?.kind !== "session")) { →   if (verb.verb === "tell" && verb.own === true) {
it("CM-MATETELLS: The Mate tells the lead a fact of its own from the crew's turn, its own wake or the person's turn, as the crew's turn and marked as the Mate's, never as the person's words; a task's or another Mate's turn tells nothing; breaks: a file a builder waits for is ready and the lead hears it only once a person carries it over", () => {
  const told = (asker: TurnPrincipal | null, own?: true) => {
    const press = crewMatePress(
      { verb: "tell", words: "The models are in the copy.", ...(own ? { own } : {}) },
      asker,
      "run-1",
      [],
    );
    return press.kind === "press" && press.press._tag === "tell"
      ? [press.as, press.press.text]
      : press.kind;
  };
  const fact = [
    { kind: "crew", startedBy: ada },
    "From your Mate itself, not from the person, so your goal and plan stand:\n\nThe models are in the copy.",
  ];
  expect([
    told({ kind: "crew", startedBy: ada }),
    told({ kind: "standup", startedBy: ada }),
    told(person, true),
    told({ kind: "task", taskId: "t-1" }),
    told({ kind: "mate", messageId: "m-1", ownerUserId: ada }),
    told(null),
  ]).toEqual([fact, fact, fact, "refused", "refused", "refused"]);
});

// witness: apps/server/src/zerops/crew/crewMateVerbs.ts |   if (verb.verb === "tell" && verb.also !== undefined) { →   if (verb.verb === "tell" && verb.also === null) {
it("CM-MATEALSO: The Mate names, with a fact of its own for the lead, the crewmates it is for, by name or handle; one the crew has not is refused with whom it has, and so are crewmates named with the person's words, which go to the lead alone; breaks: a builder the lead asked something for hears it only once the lead passes it on, or the person's words reach a builder past the lead", () => {
  const roster = [
    { handle: "backend", name: "Pip" },
    { handle: "frontend", name: "Lena" },
  ];
  const told = (also: ReadonlyArray<string>, own?: true) => {
    const press = crewMatePress(
      { verb: "tell", words: "It is in shared.", also, ...(own ? { own } : {}) },
      person,
      "run-1",
      [],
      undefined,
      roster,
    );
    return press.kind === "press" && press.press._tag === "tell" ? press.press.also : press.kind;
  };
  expect([told(["pip", "@frontend"], true), told(["Zed"], true), told(["Pip"])]).toEqual([
    { handles: ["backend", "frontend"], text: "It is in shared." },
    "refused",
    "refused",
  ]);
});

// witness: apps/server/src/zerops/crew/crewMateVerbs.ts | press: { _tag: verb.verb, runId: crewRun }, → press: { _tag: "stop", runId: crewRun },
it("CM69: A Mate's verb is the asking person's own press: telling the lead is Tell the crew with no mentions carrying the person's words, and stop and finish name the run the crew is on and are refused while it has none", () => {
  const tell = crewMatePress(
    { verb: "tell", words: "Keep going with the plan." },
    person,
    null,
    [],
  );
  expect(tell).toMatchObject({ kind: "press", as: person, press: { _tag: "tell", mentions: [] } });
  expect(tell.kind === "press" && tell.press._tag === "tell" ? tell.press.text : "").toContain(
    "Keep going with the plan.",
  );
  expect(crewMatePress({ verb: "stop" }, person, "run-7", [])).toMatchObject({
    press: { _tag: "stop", runId: "run-7" },
  });
  expect(crewMatePress({ verb: "finish" }, person, "run-7", [])).toMatchObject({
    press: { _tag: "finish", runId: "run-7" },
  });
  expect(crewMatePress({ verb: "stop" }, person, null, []).kind).toBe("refused");
  expect(crewMatePress({ verb: "finish" }, person, null, []).kind).toBe("refused");
});

// witness: apps/server/src/zerops/crew/crewMateVerbs.ts | if (crewRun === null && verb.verb === "stop" && upNext !== undefined) { → if (crewRun !== null && verb.verb === "stop" && upNext !== undefined) {
it("CM-GETSRID: Asked by the person, a Mate takes off a crew's task that waits its turn and removes a crew that is not at work; a crew at work is refused with what to do first, and nobody's turn removes one; breaks: \"get rid of the crews\" ends in tools that fail, and the task runs anyway", () => {
  const stop = crewMatePress({ verb: "stop" }, person, null, [], "1798736000000");
  const remove = { verb: "removeCrew" } as const;
  const rested = crewMatePress(remove, person, null, []);
  expect([
    stop.kind === "press" ? stop.press : stop.kind,
    rested.kind === "press" ? rested.press : rested.kind,
    crewMatePress(remove, person, "run-1", []).kind,
    crewMatePress(remove, { kind: "crew", startedBy: ada }, null, []).kind,
    crewMatePress(remove, null, null, []).kind,
  ]).toEqual([
    { _tag: "dropUpNext", key: "1798736000000" },
    { _tag: "removeCrew" },
    "refused",
    "refused",
    "refused",
  ]);
});

// witness: apps/server/src/zerops/crew/crewMateVerbs.ts | const asked = asks.find((ask) => ask.number === verb.piece); → const asked = asks.find((ask) => ask.number !== verb.piece);
it("CM-MATEANSWER: The Mate answers a piece that asked it for its copy in the crew's own turn, as the answer press on that piece for whom the turn runs; a piece that asks it nothing is refused; breaks: the Mate's fix never reaches the builder, or it answers a question only the person may answer", () => {
  const crewTurn: TurnPrincipal = { kind: "crew", startedBy: ada };
  const asks = [{ number: 2, handle: "backend", taskId: "t-2" }];
  const answered = crewMatePress(
    { verb: "answer", piece: 2, words: "Your copy has DATABASE_URL now." },
    crewTurn,
    "run-1",
    asks,
  );
  expect([
    answered.kind === "press" ? [answered.as, answered.press] : answered,
    crewMatePress({ verb: "answer", piece: 3, words: "Done." }, crewTurn, "run-1", asks).kind,
  ]).toEqual([
    [
      crewTurn,
      {
        _tag: "answer",
        handle: "backend",
        taskId: "t-2",
        text: expect.stringContaining("Your copy has DATABASE_URL now."),
      },
    ],
    "refused",
  ]);
});

// witness: apps/server/src/zerops/crew/crewMateVerbs.ts |         asks.length === 0 →         asks.length < 0
it("CM-ANSWERLATE: An answer to a piece that no longer waits for the Mate is refused with the call that still reaches its builder, the Mate's own words to the lead, and the pieces that do wait are named; breaks: the builder went on after its question and the Mate's words reach nobody", () => {
  const late = (asks: ReadonlyArray<{ number: number; handle: string; taskId: string }>) => {
    const press = crewMatePress(
      { verb: "answer", piece: 3, words: "It is set." },
      { kind: "crew", startedBy: ada },
      "run-1",
      asks,
    );
    return press.kind === "refused" ? press.text : press.kind;
  };
  const call =
    "If its builder still needs the words, call crew_tell_lead and name the piece in them: with own true when they are yours, without it when the person asked you to pass them on.";
  expect([late([]), late([{ number: 2, handle: "backend", taskId: "t-2" }])]).toEqual([
    `No piece of the crew waits for your answer now: piece 3 went on without it. ${call}`,
    `Piece 3 doesn't wait for your answer; piece 2 does. ${call}`,
  ]);
});

// witness: apps/server/src/zerops/crew/crewMateVerbs.ts |     if (asker === null || (asker.kind !== "session" && asker.kind !== "crew")) { →     if (asker === null || asker.kind !== "session") {
it("CM-STARTAGAIN: The Mate sends on a start that waited on it to clear a builder's copy from the crew's own turn in its conversation, as well as from the person's, and never from a turn nobody asked for; breaks: the Mate clears the copy the crew asked it to and the start still waits, with nothing the person can press", () => {
  const verb = { verb: "startAgain" } as const;
  const crewTurn: TurnPrincipal = { kind: "crew", startedBy: ada };
  expect([
    crewMatePress(verb, crewTurn, "run-1", []),
    crewMatePress(verb, person, "run-1", []).kind,
    crewMatePress(verb, { kind: "task", taskId: "t-1" }, "run-1", []).kind,
  ]).toEqual([
    { kind: "press", press: { _tag: "startAgain" }, as: crewTurn, done: expect.any(String) },
    "press",
    "refused",
  ]);
});

// witness: apps/server/src/zerops/crew/crewMateVerbs.ts | .filter((dependency) => !crewPieceRead(dependency).finished) → .filter((dependency) => crewPieceRead(dependency).finished)
it("CM76: The Mate reads its crew's plan from the snapshot the crew's card draws: each piece with its state, its crewmate and the pieces it still waits for, and what waits on the person; breaks: asked how the crew stands, the Mate guesses, or says a piece waits on work that already went in", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend"), writer("frontend")));
  w.press({ _tag: "start", ...OPTIONS }, OTHER);
  newTask(w, "backend", "Endpoint");
  w.start("backend");
  newTask(w, "frontend", "Page", PERSON, [w.task(1).id]);
  const view = {
    crews: [],
    nowMs: w.now,
    epoch: 1,
    logins: {},
    devHosts: {},
    memory: {},
    context: {},
  };
  const lines = crewPlanWords(crewSnapshotOf(w.state, view)).split("\n");
  expect([
    lines.find((line) => line.startsWith("- Piece 1 ")),
    lines.find((line) => line.startsWith("- Piece 2 ")),
  ]).toEqual([
    "- Piece 1 “Endpoint”: Backend, working",
    "- Piece 2 “Page”: Frontend, queued, waits for piece 1",
  ]);
});

// witness: apps/server/src/zerops/crew/crewMateVerbs.ts | return !discarded || (leftByStop && run === null); → return !discarded;
it("CM-LEFTPIECES: The plan of a stopped crew names the agreed pieces nobody had started, and none of them once another run is on, nor one the person dropped; breaks: the Mate tells its person that nothing is left", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  w.press({ _tag: "start", ...OPTIONS }, OTHER);
  w.quiet();
  newTask(w, "backend", "Endpoint");
  w.start("backend");
  newTask(w, "backend", "Page");
  newTask(w, "backend", "Footer");
  w.press({ _tag: "discard", taskId: w.task(3).id });
  const later = () =>
    crewPlanWords(
      crewSnapshotOf(w.state, {
        crews: [],
        nowMs: w.now,
        epoch: 1,
        logins: {},
        devHosts: {},
        memory: {},
        context: {},
      }),
    )
      .split("\n")
      .filter((line) => /^- Piece [23] /u.test(line));
  w.press({ _tag: "stop", runId: w.state.run!.id }, OTHER);
  w.quiet();
  const stopped = later();
  w.press({ _tag: "start", ...OPTIONS }, OTHER);
  w.quiet();
  expect([stopped, later()]).toEqual([
    ["- Piece 2 “Page”: Backend, not started when its run stopped"],
    [],
  ]);
});

// witness: apps/server/src/zerops/crew/crewMateVerbs.ts | : ["Calls refused in this run:", ...crewRefusedLines(engine.refused)]), → : []),
it("CM-PLANCHECK: The Mate reads each builder's check and the calls refused in the run beside the plan; breaks: the Mate cannot say why a piece stopped, or changes a check it never saw", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  const words = crewPlanWords(
    crewSnapshotOf(w.state, {
      crews: [],
      nowMs: w.now,
      epoch: 1,
      logins: {},
      devHosts: {},
      memory: {},
      context: {},
    }),
    {
      checks: { lead: null, backend: "npm test" },
      refused: [{ who: "Backend", tool: "zerops_deploy", said: "A deploy is not yours." }],
    },
  );
  expect([
    words.includes("checked with: npm test"),
    words.includes("Backend, zerops_deploy: A deploy is not yours."),
  ]).toEqual([true, true]);
});

// witness: apps/server/src/zerops/crew/crewMateVerbs.ts |           crewRun === null →           crewRun !== null
it("CM-NORUN: With no run on, work the person has the Mate tell the lead is answered with the card that starts the crew, and the lead's plan reads as waiting for that run; breaks: the lead plans a piece nothing starts, the Mate says it is under way, and nobody is asked to start the crew", () => {
  const told = (run: string | null) => {
    const press = crewMatePress({ verb: "tell", words: "Add an About page." }, person, run, []);
    return press.kind === "press" ? press.done : press.kind;
  };
  expect([told(null).includes("crew_card"), told("run-1").includes("crew_card")]).toEqual([
    true,
    false,
  ]);

  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.press({ _tag: "tell", text: "Add an About page.", mentions: [] }, PERSON);
  w.run("lead");
  w.tool("lead", {
    tool: "propose",
    plan: [{ owner: "backend", title: "About page", brief: "Add /about." }],
  });
  const said = w.reply()?.text ?? "";
  w.end("lead");
  const view = {
    crews: [],
    nowMs: w.now,
    epoch: 1,
    logins: {},
    devHosts: {},
    memory: {},
    context: {},
  };
  expect([
    w.turns("backend"),
    said.includes(
      "none of it starts until the person presses Start in the Crew tab or gives the crew a task",
    ),
    crewPlanWords(crewSnapshotOf(w.state, view)).split("\n")[0],
  ]).toEqual([
    [],
    true,
    "No run is on, and the lead's plan starts only in one: piece 1 waits until a run starts: draw the crew run crew_card gives you, whose press starts it.",
  ]);
});

// witness: apps/server/src/zerops/crew/crewMateVerbs.ts |   login?.agent === undefined ? "its agent" : ZEROPS_AGENT_NAMES[login.agent]; →   login?.label ?? "its agent";
it("CM-READMODELS: The Mate reads each crewmate's agent, model and effort, and of a usage limit its agent's plan, how much of it is left and when it renews, never whose login it is; breaks: asked which model a crewmate runs on or why the crew stands, the Mate guesses, or names another person's account", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("frontend", { login: "codex_eva", model: "gpt-5.5" })));
  w.press({ _tag: "start", ...OPTIONS, stopAtUsagePercent: 80 }, OTHER);
  w.quiet();
  const renews = Date.parse("2026-10-14T10:00:00.000Z");
  w.tell({ _tag: "Gauge", login: "codex_eva", windows: [{ percent: 85, resetsAt: renews }] });
  const words = crewPlanWords(
    crewSnapshotOf(w.state, {
      crews: [],
      nowMs: w.now,
      epoch: 1,
      logins: { frontend: { id: "codex_eva", label: "eva@example.com", agent: "codex" } },
      devHosts: {},
      memory: {},
      context: {},
    }),
  ).split("\n");
  expect([
    words.find((line) => line.startsWith("- Frontend (")),
    words.find((line) => line.includes("usage-limit")),
    words.some((line) => line.includes("eva")),
  ]).toEqual([
    "- Frontend (@frontend, writer): Codex, gpt-5.5",
    "- Frontend: usage-limit: 15% of Codex's plan is left; the crew stops at 20%; it renews at 2026-10-14T10:00:00.000Z. The person can move the work to another agent on the crew's card, or press Keep going there",
    false,
  ]);
});

// witness: apps/server/src/zerops/crew/crewMateVerbs.ts |   if (run !== null) { →   if (crew.run !== null) { const run = crew.run;
it("CM-OPENRUN: Every turn of a Mate hears each of its crews' open runs, also one the person started from the Board: the crew, its task and what it waits on the person for, as its card says it, and that it tells the lead at once what changed on its side; a run that ended is heard no more; breaks: asked about its open work, the Mate denies its own crew's run, or names one long over, or a crew builds on a service the Mate has moved", () => {
  const w = new CrewWorld();
  w.apply({ ...home(lead(), writer("backend")), leadAsksFirst: true });
  w.press({
    _tag: "start",
    ...OPTIONS,
    from: { conversationId: "mate-thread", task: "t-board" },
    goal: "Space shooter",
  });
  w.quiet();
  w.run("lead");
  w.tool("lead", {
    tool: "propose",
    plan: [{ owner: "backend", title: "Ship hull", brief: "Ship hull." }],
  });
  const view = { crews: [], epoch: 1, logins: {}, devHosts: {}, memory: {}, context: {} };
  const open = crewOpenRunLines([crewSnapshotOf(w.state, { ...view, nowMs: w.now })]);
  w.press({ _tag: "stop", runId: w.state.run!.id });
  const ended = crewOpenRunLines([crewSnapshotOf(w.state, { ...view, nowMs: w.now })]);
  expect([
    [
      "Game team",
      "Space shooter",
      "t-board",
      "Accept Lead's plan",
      "crew_tell_lead and own",
    ].filter((fact) => !open.join("\n").includes(fact)),
    ended,
  ]).toEqual([[], []]);
});

// witness: apps/server/src/zerops/crew/crewMateVerbs.ts | const missed = crew.missedTurn?.why; → const missed = undefined;
it("CM-MISSEDSTART: A Mate hears of a crew whose start waited for its turn and could not begin that it did not start, and why; breaks: the person waits for a crew the Mate believes is on its way", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.tell(
    {
      _tag: "Press",
      press: { _tag: "start", ...OPTIONS, goal: "Space shooter" },
      door: { refusal: null },
      otherAtWork: true,
    },
    OTHER,
  );
  w.press({ _tag: "removeCrewmate", handle: "lead", discardUnlanded: false });
  w.tell({ _tag: "YourTurn" }, { kind: "engine" });
  const view = { crews: [], epoch: 1, logins: {}, devHosts: {}, memory: {}, context: {} };
  const lines = crewOpenRunLines([crewSnapshotOf(w.state, { ...view, nowMs: w.now })]);
  expect(
    ["could not start", "needs a lead"].filter((fact) => !lines.join().includes(fact)),
  ).toEqual([]);
});

// witness: apps/server/src/zerops/crew/crewMateVerbs.ts |         : "begun and not done, and its builder has no turn running now"; →         : null;
it("CM-STUCK: A Mate hears of a stuck crew that it is stuck, in every turn's line and in its plan: a blocked piece with its question and who has it, and a piece whose builder ended its turns with no report as one nobody works on; breaks: asked what is open, the Mate says its crew is working while nobody of it is", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.press({ _tag: "start", ...OPTIONS }, PERSON);
  w.quiet();
  newTask(w, "backend", "Endpoint");
  w.start("backend");
  const view = { crews: [], epoch: 1, logins: {}, devHosts: {}, memory: {}, context: {} };
  const heard = () => {
    const crew = crewSnapshotOf(w.state, { ...view, nowMs: w.now });
    return {
      line: crewOpenRunLines([crew])[0],
      piece: crewPlanWords(crew)
        .split("\n")
        .find((line) => line.startsWith("- Piece 1 ")),
    };
  };
  const working = heard();
  w.tool("backend", {
    tool: "report",
    input: { status: "blocked", summary: "?", question: "Which database?" },
  });
  w.end("backend");
  w.checkpoint("backend");
  const blocked = heard();
  w.press({ _tag: "answer", handle: "backend", taskId: w.task(1).id, text: "Postgres." });
  for (let turn = 0; turn < 2; turn += 1) {
    w.run("backend");
    w.end("backend");
    w.checkpoint("backend");
  }
  // The question's own wake of the lead, answered before it came.
  w.run("lead");
  w.end("lead");
  const silent = heard();
  expect([working.piece, working.line]).toEqual([
    "- Piece 1 “Endpoint”: Backend, working",
    expect.stringContaining("at work now: Backend"),
  ]);
  const question = "blocked, it waits for its lead: “Which database?”";
  expect(blocked).toEqual({
    line: expect.stringContaining(`piece 1 is ${question}`),
    piece: `- Piece 1 “Endpoint”: Backend, ${question}`,
  });
  const nobody = "begun and not done, and its builder has no turn running now";
  expect(silent).toEqual({
    line: expect.stringContaining(`nobody is working on it now`),
    piece: `- Piece 1 “Endpoint”: Backend, ${nobody}`,
  });
});
