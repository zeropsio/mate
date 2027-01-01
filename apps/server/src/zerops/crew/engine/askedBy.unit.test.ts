import { expect, it } from "vite-plus/test";
import { BootId, Principal, SessionSubject, ZeropsUserId } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { atWork, opened, play, prepared, r, send, sent } from "../../../engine/testing/scene.ts";
import { crewMatePress, crewPrincipal } from "../crewMateVerbs.ts";
import {
  CrewWorld,
  OPTIONS,
  OTHER,
  PERSON,
  home,
  lead,
  newTask,
  reader,
} from "./testing/crewDecideFixture.ts";
import { LEAD_WAKE_SPACING_MS } from "./decide.run.ts";

const crew = (askedBy: string | null) => ({ kind: "crew", startedBy: "user-1", askedBy }) as const;
const start = { _tag: "start", ...OPTIONS, from: { conversationId: "main" } } as const;
const world = () => new CrewWorld().apply(home(lead(), reader("review")));
const decode = Schema.decodeUnknownSync(Principal);
const runAs = (by: Principal | undefined) =>
  play([{ command: send(), by: decode(by) }]).state.runs[r(1)]?.askedBy;
const steered = (by: Principal | undefined) =>
  play([
    { command: send(), by: PERSON },
    prepared(1),
    opened(1, { steer: true }),
    sent(1),
    atWork(),
    { command: { _tag: "Steer", runId: r(1), text: "Check again" }, by: decode(by) },
  ]).state.runs[r(1)]?.askedBy;

// witness: apps/server/src/engine/domain/askedBy.ts | return principal.askedBy ?? null; → return null;
it("CD-CR-ASKED-1: A crew turn and its words in a running turn keep the same asker", () => {
  const w = world();
  w.press(start, crew("user-1"));
  const by = w.lastTurnAs("lead");
  expect([runAs(by), steered(by)]).toEqual(["user-1", "user-1"]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | askedBy: askerOf(as), → askedBy: userOf(as),
it("CD-CR-ASKED-2: A crew started from a comment has no asker even when it runs on a person's sign-in", () => {
  const w = world();
  w.press(start, crew(null));
  expect(w.state.run).toMatchObject({ startedBy: "user-1", askedBy: null });
  expect(runAs(w.lastTurnAs("lead"))).toBeNull();
});

// witness: apps/server/src/zerops/crew/crewMateVerbs.ts | { askedBy: asker.askedBy } → { askedBy: asker.startedBy }
it("CD-CR-ASKED-3: A scheduled tell clears the crew's asker through the reviewer's question to the Mate", () => {
  const w = world();
  w.press(start);
  w.run("lead");
  const wake = { kind: "standup", startedBy: ZeropsUserId.make("user-1"), askedBy: null } as const;
  const tell = crewMatePress({ verb: "tell", words: "Check again" }, wake, w.state.run!.id, []);
  if (tell.kind !== "press" || tell.as.kind !== "crew") throw new Error("Missing tell");
  w.press(tell.press, tell.as);
  expect(steered(w.lastTurnAs("lead"))).toBeNull();
  w.joins("lead", { takenAt: w.now });
  w.tool("lead", {
    tool: "propose",
    plan: [{ owner: "review", title: "Check", brief: "Read it", reviews: "none" }],
  });
  expect(runAs(w.lastTurnAs("review"))).toBeNull();
  w.press({ _tag: "message", handle: "lead", text: "Continue", attachments: [] });
  expect(w.state.run?.askedBy).toBeNull();
  expect(w.task(1).askedBy).toBeNull();
  w.end("lead");
  w.run("review");
  w.tool("review", {
    tool: "report",
    input: { status: "blocked", summary: "Which copy?", question: "Which copy?", needs: "mate" },
  });
  const ask = w.delivered.find(({ handle, command }) => handle === null && command._tag === "Send");
  expect(ask?.command._tag === "Send" && ask.command.principal).toMatchObject({ askedBy: null });
  w.end("review");
  w.advance(LEAD_WAKE_SPACING_MS);
  for (const due of w.armed("lead-wake")) w.fire("lead-wake", due.key);
  expect(w.turns("lead").length).toBeGreaterThan(2);
  expect(runAs(w.lastTurnAs("lead"))).toBeNull();
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | askedBy: askerOf(as), → askedBy: null,
it("CD-CR-ASKED-4: Start on a proposed card records the person who presses it", () => {
  const w = new CrewWorld();
  const definition = { ...home(lead(), reader("review")), ask: "card" };
  w.press(
    { _tag: "apply", start: { ask: "card", from: start.from, options: OPTIONS } },
    { kind: "person", subject: "zerops-user:user-2" },
    definition,
  );
  expect(w.state.run?.askedBy).toBe("user-2");
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | upNext.askedBy ?? null → askerOf(b.envelope.principal)
it("CD-CR-ASKED-5: Up next keeps the recorded asker across a restart", () => {
  const w = world();
  w.tell(
    {
      _tag: "Press",
      press: { ...start, goal: "Check" },
      door: { refusal: null },
      otherAtWork: true,
    },
    OTHER,
  );
  const next = new CrewWorld();
  next.state = JSON.parse(JSON.stringify(w.state));
  next.tell({ _tag: "YourTurn" }, { kind: "engine" });
  expect(next.state.run?.askedBy).toBe("user-2");
  expect(runAs(next.lastTurnAs("lead"))).toBe("user-2");
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | const next = afterWords(current, open.createdBy, asker); → const next = current;
it("CD-CR-ASKED-6: A colleague's message clears the asker of the builder's turn and its continuation", () => {
  const w = world();
  w.press(start);
  w.run("lead");
  w.tool("lead", {
    tool: "propose",
    plan: [{ owner: "review", title: "Check", brief: "Read it", reviews: "none" }],
  });
  w.run("review");
  expect(runAs(w.lastTurnAs("review"))).toBe("user-1");
  w.press({ _tag: "message", handle: "review", text: "Check again", attachments: [] }, OTHER);
  expect(steered(w.lastTurnAs("review"))).toBeNull();
  w.joins("review", { takenAt: w.now });
  w.end("review", { kind: "cut-by-restart", continuedBy: null });
  expect(w.turns("review").length).toBeGreaterThan(2);
  expect(runAs(w.lastTurnAs("review"))).toBeNull();
  expect(w.state.run?.askedBy).toBe("user-1");
  expect(w.task(1).askedBy).toBeNull();
  w.press({ _tag: "message", handle: "review", text: "Go on", attachments: [] });
  expect(w.task(1).askedBy).toBe("user-1");
  w.press({ _tag: "message", handle: "lead", text: "Check again", attachments: [] }, OTHER);
  expect(w.task(1).askedBy).toBeNull();
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | withAsker(crewAs(run), askerOver(run, tasksOfRun(b.state, run))) → crewAs({ startedBy: run.startedBy })
it("CD-CR-ASKED-7: The report opens a conversation turn for the crew's asker even if somebody else stops it", () => {
  const w = world();
  w.press(start, crew("user-2"));
  w.press({ _tag: "stop", runId: w.state.run!.id });
  const report = w.delivered.find(
    ({ handle, command }) => handle === null && command._tag === "Send",
  )?.command;
  if (report?._tag !== "Send" || report.card === null) throw new Error("Missing report");
  const scene = play([
    { command: send(report.text, { card: report.card }), by: decode(report.principal) },
  ]);
  expect(scene.state.runs[r(1)]?.askedBy).toBe("user-2");
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | withAsker(crewAs(run), askerOver(run, tasksOfRun(b.state, run))) → crewAs({ ...run, askedBy: run.startedBy })
it("CD-CR-ASKED-8: A crew record without an asker gives its report none", () => {
  const w = world();
  w.press(start);
  const { askedBy: _, ...old } = w.state.run!;
  w.state = JSON.parse(JSON.stringify({ ...w.state, run: old }));
  w.press({ _tag: "stop", runId: old.id });
  const report = w.delivered.find(
    ({ handle, command }) => handle === null && command._tag === "Send",
  )?.command;
  expect(report?._tag === "Send" && report.principal).toMatchObject({ askedBy: null });
});

// witness: apps/server/src/engine/domain/askedBy.ts | if (principal.askedBy !== undefined) return principal.askedBy; → if (principal.askedBy != null) return principal.askedBy;
it("CD-CR-ASKED-10: Words relayed after a run lost its asker keep the session but give the lead no asker", () => {
  const w = world();
  const by = { kind: "session", subject: SessionSubject.make("user-1"), askedBy: null } as const;
  const tell = crewMatePress({ verb: "tell", words: "Check again" }, by, null, []);
  if (tell.kind !== "press") throw new Error("Missing tell");
  w.press(tell.press, crewPrincipal(tell.as));
  expect(w.lastTurnAs("lead")?.kind).toBe("person");
  expect(runAs(w.lastTurnAs("lead"))).toBeNull();
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | current === asker || current === null || asker === recordedPersonId(giver ?? "") ? asker : null; → asker;
it("CD-CR-ASKED-11: An answer from another run's asker continues a blocked piece without an asker", () => {
  const w = world();
  w.press(start);
  w.run("lead");
  w.tool("lead", {
    tool: "propose",
    plan: [{ owner: "review", title: "Check", brief: "Read it", reviews: "none" }],
  });
  w.run("review");
  w.tool("review", {
    tool: "report",
    input: { status: "blocked", summary: "Which copy?", question: "Which copy?", needs: "mate" },
  });
  w.end("review");
  w.press(
    { _tag: "answer", handle: "review", taskId: w.task(1).id, text: "The first copy" },
    crew("user-2"),
  );
  expect(runAs(w.lastTurnAs("review"))).toBeNull();
});

const planned = (w: CrewWorld) => {
  w.run("lead");
  w.tool("lead", {
    tool: "propose",
    plan: [{ owner: "review", title: "Check", brief: "Read it", reviews: "none" }],
  });
};
const said = (handle: string, text = "Go on") =>
  ({ _tag: "message", handle, text, attachments: [] }) as const;
/** The crew of a person, its builder at work, then left to nobody by a colleague's words. */
const nobodys = () => {
  const w = world();
  w.press(start);
  planned(w);
  w.run("review");
  w.press(said("review"), OTHER);
  w.joins("review", { takenAt: w.now });
  w.end("lead");
  return w;
};

// witness: apps/server/src/zerops/crew/engine/decide.turns.ts | : withAsker(by, task.askedBy ?? null) → : withAsker(by, runOn(state)?.askedBy ?? null)
it("CD-CR-ASKED-12: A begun piece keeps its own asker when somebody starts a run over it; breaks: Start turns a colleague's piece into the starter's", () => {
  const w = world();
  newTask(w, "review", "Read it", OTHER);
  w.run("review");
  w.press(start);
  w.end("review");
  expect(w.turns("review").length).toBeGreaterThan(1);
  expect(w.lastTurnAs("review")).toMatchObject({ askedBy: "user-2" });
  expect(w.state.run?.askedBy).toBe("user-1");
});

// witness: apps/server/src/zerops/crew/engine/decide.turns.ts | : withAsker(by, task.askedBy ?? null) → : withAsker(by, runOn(state)?.askedBy ?? null)
it("CD-CR-ASKED-13: Resume leaves a piece that belongs to nobody as it is; breaks: a press makes a colleague's work its presser's", () => {
  const w = nobodys();
  w.press({ _tag: "pause", runId: w.state.run!.id });
  w.end("review", { kind: "cut-by-restart", continuedBy: null });
  w.press({ _tag: "resume", runId: w.state.run!.id });
  expect(w.turns("review").length).toBeGreaterThan(2);
  expect(w.task(1).askedBy).toBeNull();
  expect(runAs(w.lastTurnAs("review"))).toBeNull();
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | current === asker || current === null || asker === recordedPersonId(giver ?? "") ? asker : null; → current === asker ? asker : null;
it("CD-CR-ASKED-14: A person's own words to a crewmate make its piece theirs from then on; breaks: a colleague's one message takes the piece from its owner for good", () => {
  const w = nobodys();
  w.end("review");
  w.press(said("review"));
  expect(w.task(1).askedBy).toBe("user-1");
  expect(runAs(w.lastTurnAs("review"))).toBe("user-1");
  w.run("review");
  w.end("review", { kind: "cut-by-restart", continuedBy: null });
  expect(runAs(w.lastTurnAs("review"))).toBe("user-1");
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | || asker === recordedPersonId(giver ?? "") ? asker → ? asker
it("CD-CR-ASKED-15: One message brings a piece back to the person it was made for after a colleague wrote twice; breaks: they have to write twice as well", () => {
  const w = nobodys();
  w.press(said("review"), OTHER);
  w.end("review");
  w.press(said("review"));
  expect(w.task(1).askedBy).toBe("user-1");
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | const working = member.active !== null; → const working = member.active === undefined;
it("CD-CR-ASKED-16: A person's words make the lead's next turn theirs, and neither its running one nor the begun pieces; breaks: work a colleague gave comes back as the owner's", () => {
  const w = nobodys();
  w.press(said("lead"), OTHER);
  w.run("lead");
  w.press(said("lead"));
  expect(w.state.run?.askedBy).toBeNull();
  w.joins("lead", { takenAt: w.now });
  w.end("lead");
  w.press(said("lead"));
  expect(w.state.run?.askedBy).toBe("user-1");
  expect(runAs(w.lastTurnAs("lead"))).toBe("user-1");
  expect(w.task(1).askedBy).toBeNull();
});

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts | mixAsker(b, piece, leadAsker(b)); → void piece;
it("CD-CR-ASKED-17: A lead that works for nobody leaves the piece it writes to nobody's; breaks: a colleague reaches the owner's builder through the lead", () => {
  const w = nobodys();
  w.press(said("lead"), OTHER);
  w.run("lead");
  w.press(said("review"));
  w.joins("review", { takenAt: w.now });
  w.end("review");
  w.press(said("review"));
  w.run("review");
  expect(w.task(1).askedBy).toBe("user-1");
  w.tool("lead", { tool: "message", input: { handle: "review", text: "Do it so" } });
  expect(w.task(1).askedBy).toBeNull();
  expect(steered(w.lastTurnAs("review"))).toBeNull();
});

// witness: apps/server/src/zerops/crew/engine/decide.advance.ts | ...(planned ? { askedBy: run.askedBy ?? null } : {}) → ...{}
it("CD-CR-ASKED-18: Start gives its starter the pieces planned and not begun; breaks: the plan a person starts works for whoever talked it over", () => {
  const w = world();
  w.press(said("lead"), OTHER);
  planned(w);
  w.end("lead");
  expect(w.task(1).askedBy).toBe("user-2");
  w.press(start);
  expect(w.task(1).askedBy).toBe("user-1");
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | pieces.every((piece) => piece.askedBy === run.askedBy) → pieces.length >= 0
it("CD-CR-ASKED-19: What nobody's piece wakes the lead for is nobody's, and so is the report of a run with one; breaks: a colleague's words come back through a report as the owner's", () => {
  const w = nobodys();
  w.tool("review", {
    tool: "report",
    input: { status: "blocked", summary: "Which?", question: "Which?" },
  });
  w.end("review");
  w.advance(LEAD_WAKE_SPACING_MS);
  for (const due of w.armed("lead-wake")) w.fire("lead-wake", due.key);
  expect(w.state.run?.askedBy).toBe("user-1");
  expect(runAs(w.lastTurnAs("lead"))).toBeNull();
  w.press({ _tag: "stop", runId: w.state.run!.id });
  const report = w.delivered.findLast(
    ({ handle, command }) => handle === null && command._tag === "Send",
  )?.command;
  expect(report?._tag === "Send" && report.principal).toMatchObject({ askedBy: null });
});

// witness: apps/server/src/zerops/crew/engine/decide.turns.ts | return !mixed && (run === undefined → return (run === undefined
it("CD-CR-ASKED-22: A lead's turn that brings a colleague's answer is nobody's, whichever piece wakes it; breaks: their decision reaches the owner's computer through the next piece the lead gives", () => {
  const w = new CrewWorld().apply(home(lead(), reader("review"), reader("check")));
  w.press(start);
  w.run("lead");
  w.tool("lead", {
    tool: "propose",
    plan: ["review", "check"].map((owner) => ({
      owner,
      title: owner,
      brief: "Read it",
      reviews: "none" as const,
    })),
  });
  w.end("lead");
  w.run("review");
  w.run("check");
  w.tool("review", {
    tool: "report",
    input: { status: "blocked", summary: "Which?", question: "Which?" },
  });
  w.end("review");
  w.advance(LEAD_WAKE_SPACING_MS);
  for (const due of w.armed("lead-wake")) w.fire("lead-wake", due.key);
  w.run("lead");
  w.end("lead");
  w.press({ _tag: "answer", handle: "review", taskId: w.task(1).id, text: "The Mac" }, OTHER);
  expect(w.state.lead.heard).toHaveLength(1);
  w.tool("check", {
    tool: "report",
    input: { status: "blocked", summary: "And?", question: "And?" },
  });
  w.end("check");
  w.advance(LEAD_WAKE_SPACING_MS);
  for (const due of w.armed("lead-wake")) w.fire("lead-wake", due.key);
  expect(w.state.lead.heard).toHaveLength(0);
  expect(w.task(2).askedBy).toBe("user-1");
  expect(runAs(w.lastTurnAs("lead"))).toBeNull();
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | const principal = withAsker(active.principal, null); → const { principal } = active;
it("CD-CR-ASKED-23: A colleague's words in the turn of a lead with no run on leave what it hands on to nobody; breaks: they reach the owner's builder through the lead", () => {
  const w = world();
  newTask(w, "review", "Read it");
  w.run("review");
  w.press(said("lead"));
  w.run("lead");
  w.press(said("lead"), OTHER);
  expect(w.task(1).askedBy).toBe("user-1");
  w.tool("lead", { tool: "message", input: { handle: "review", text: "Do it so" } });
  expect(w.task(1).askedBy).toBeNull();
  expect(steered(w.lastTurnAs("review"))).toBeNull();
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | mixAsker(b, task, askerOf(as)); → void as;
it("CD-CR-ASKED-20: Another person's change to a piece that waits leaves it to nobody; breaks: a colleague writes the brief the owner's computer runs", () => {
  const w = world();
  w.press(said("lead"));
  planned(w);
  w.press({ _tag: "taskEdit", taskId: w.task(1).id, brief: "Something else" }, OTHER);
  expect(w.task(1).askedBy).toBeNull();
});

// witness: apps/server/src/zerops/crew/engine/decide.turns.ts | withAsker(by, task.askedBy ?? null) → by
it("CD-CR-ASKED-21: Continue sends a turn again as whose piece it is; breaks: words recorded before a colleague spoke go again as the owner's", () => {
  const w = new CrewWorld().apply(home(reader("review")));
  const cut = { kind: "cut-by-restart", continuedBy: null } as const;
  w.press(said("review"));
  w.run("review");
  w.end("review", cut);
  w.tell({ _tag: "Recovered", bootId: BootId.make("boot-2") }, { kind: "engine" });
  w.refuse("review", "The login is signed out.");
  const row = w.state.attention.find(({ operation }) => operation?.turn !== undefined)!;
  w.state = {
    ...w.state,
    tasks: { ...w.state.tasks, [w.task(1).id]: { ...w.task(1), askedBy: null } },
  };
  w.press({ _tag: "operationContinue", handle: "review", operationId: row.id });
  expect(runAs(w.lastTurnAs("review"))).toBeNull();
});
