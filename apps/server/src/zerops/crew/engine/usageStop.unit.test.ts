import { expect, it } from "vite-plus/test";

import {
  CrewWorld,
  OPTIONS,
  OTHER,
  PERSON,
  home,
  lead,
  newTask,
  reader,
  writer,
} from "./testing/crewDecideFixture.ts";
import { UNATTENDED_MS } from "./decide.land.ts";
import { crewNeedsYou } from "./project.ts";

/** When the Codex plan's weekly window renews: six days on. */
const RENEWS = Date.parse("2026-10-14T10:00:00.000Z");

const CREW = [lead(), writer("backend"), writer("frontend", { host: "webdev", login: "codex" })];

/**
 * A run that stops at 80%, its builder on Codex at work on its piece when the Codex plan reads
 * 85%; its builder on Claude has no work yet.
 */
const codexAtStop = () => {
  const w = new CrewWorld();
  w.apply(home(...CREW));
  w.press({ _tag: "start", ...OPTIONS, stopAtUsagePercent: 80 }, OTHER);
  w.quiet();
  newTask(w, "frontend", "Navigation");
  w.start("frontend");
  w.tell({ _tag: "Gauge", login: "codex", windows: [{ percent: 85, resetsAt: RENEWS }] });
  w.quiet();
  return w;
};

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | const held = membersInOrder(b.state).filter((member) => member.login === login); → const held = membersInOrder(b.state).filter((member) => member.login !== login);
it("CD-STOPLOGIN: A login whose plan reaches the run's usage stop holds only the crewmates on it: their running turns stop, owing their pieces a carry-on, while a crewmate on another login gets its piece and the run keeps running; breaks: one crewmate's plan at its stop froze a whole crew whose other plans had room", () => {
  const w = codexAtStop();
  newTask(w, "backend", "Credits");
  w.start("backend");
  expect([
    w.state.run?.state,
    w.controls("frontend").includes("Stop"),
    w.state.members.frontend?.carryOn !== null,
    w.controls("backend").includes("Stop"),
    w.turns("backend"),
  ]).toEqual(["running", true, true, false, ["task"]]);
});

// witness: apps/server/src/zerops/crew/engine/state.ts |   loginHold(state, member.login) !== null || →   false ||
it("CD-STOPKEEPS: The lead's message to a crewmate its login's usage stop holds starts no turn; it reaches the crewmate with the turn that carries its piece on once the plan renews; breaks: a crewmate held at its plan's stop works on its lead's messages and spends the plan past the stop", () => {
  const w = codexAtStop();
  w.tool("lead", { tool: "message", input: { handle: "frontend", text: "Use the shared nav." } });
  w.end("frontend", { kind: "stopped", by: { kind: "engine" } });
  w.checkpoint("frontend");
  const held = w.turns("frontend");
  w.now = RENEWS;
  w.fire("usage-renews", "codex");
  const last = w.delivered.findLast(
    (entry) => entry.handle === "frontend" && entry.command._tag === "Send",
  )?.command;
  expect([
    held,
    w.turns("frontend"),
    last?._tag === "Send" && last.text.includes("Use the shared nav."),
  ]).toEqual([["task"], ["task", "continue"], true]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | (window) => window.resetsAt === null || window.resetsAt > b.now, → (window) => window.resetsAt === null || window.resetsAt >= b.now,
it("CD-STOPRENEWS: A piece the usage stop interrupted waits while its login is held and goes on by itself once the plan's window renews, with nobody pressing anything; breaks: a crew held at its stop stayed held days after the plan renewed until someone pressed Keep going", () => {
  const w = codexAtStop();
  w.end("frontend", { kind: "stopped", by: { kind: "engine" } });
  w.checkpoint("frontend");
  const before = w.turns("frontend");
  const armed = w.armed("usage-renews");
  w.now = RENEWS;
  w.fire("usage-renews", "codex");
  expect([armed, w.turns("frontend").slice(before.length)]).toEqual([
    [{ key: "codex", dueAt: RENEWS }],
    ["continue"],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/state.ts | if (stop === null || run?.pastStop?.includes(login) === true) return null; → if (stop === null || (run?.pastStop?.length ?? 0) > 0) return null;
it("CD-PASSSTOP: Keep going on a login at the run's usage stop lets that login's crewmates go on past it, while a crewmate on another login whose plan then reaches the stop is still held and the run keeps its stop; breaks: Keep going turned the stop off for every plan for the rest of the run", () => {
  const w = codexAtStop();
  w.end("frontend", { kind: "stopped", by: { kind: "engine" } });
  w.checkpoint("frontend");
  newTask(w, "backend", "Credits");
  w.start("backend");
  const before = w.turns("frontend").length;
  w.press({ _tag: "passStop", runId: w.state.run!.id, login: "codex" }, OTHER);
  w.tell({ _tag: "Gauge", login: "claudeAgent", windows: [{ percent: 90, resetsAt: RENEWS }] });
  expect([
    w.turns("frontend").slice(before),
    w.controls("backend").includes("Stop"),
    w.state.run?.options.stopAtUsagePercent,
  ]).toEqual([["continue"], true, 80]);
});

// witness: apps/server/src/zerops/crew/engine/project.ts | return stopped === null || nowMs - stopped.since < UNATTENDED_MS || heldOwner(state, task) → return stopped === null || nowMs - stopped.since < UNATTENDED_MS
it("CD-STOPONEROW: Four crewmates held on one login make one row for the login naming all four, and the pieces the stop interrupted raise no row of their own however long they wait; breaks: each crewmate's held piece became its own Needs-you row beside the limit", () => {
  const w = new CrewWorld();
  w.apply(
    home(lead(), writer("backend"), writer("frontend", { host: "webdev" }), reader("reviewer")),
  );
  w.press({ _tag: "start", ...OPTIONS, stopAtUsagePercent: 80 }, OTHER);
  w.quiet();
  newTask(w, "backend", "Credits");
  newTask(w, "frontend", "Navigation");
  w.start("backend");
  w.start("frontend");
  w.tell({ _tag: "Gauge", login: "claudeAgent", windows: [{ percent: 82, resetsAt: RENEWS }] });
  w.end("backend", { kind: "stopped", by: { kind: "engine" } });
  w.checkpoint("backend");
  w.end("frontend", { kind: "stopped", by: { kind: "engine" } });
  w.checkpoint("frontend");
  w.advance(UNATTENDED_MS * 2);
  expect(
    crewNeedsYou(w.state, w.now).map((row) => [row.kind, row.limit?.handles, row.limit?.percent]),
  ).toEqual([["usage-limit", ["lead", "backend", "frontend", "reviewer"], 82]]);
});

// witness: apps/server/src/zerops/crew/engine/decide.home.ts | carryOn: existing?.carryOn ?? null, → carryOn: null,
it("CD-STOPMOVE: Crewmates the usage stop held, moved to another login by one press, each go on there with the piece the stop interrupted; breaks: the moved crewmates sat idle on the new login with their stopped pieces left behind", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend"), writer("frontend", { host: "webdev" })));
  w.press({ _tag: "start", ...OPTIONS, stopAtUsagePercent: 80 }, OTHER);
  w.quiet();
  newTask(w, "backend", "Credits");
  newTask(w, "frontend", "Navigation");
  w.start("backend");
  w.start("frontend");
  w.tell({ _tag: "Gauge", login: "claudeAgent", windows: [{ percent: 85, resetsAt: RENEWS }] });
  w.end("backend", { kind: "stopped", by: { kind: "engine" } });
  w.checkpoint("backend");
  w.end("frontend", { kind: "stopped", by: { kind: "engine" } });
  w.checkpoint("frontend");
  const before = { backend: w.turns("backend").length, frontend: w.turns("frontend").length };
  w.press(
    {
      _tag: "continueOn",
      handle: "backend",
      login: "codex",
      alongside: [{ handle: "frontend", login: "codex" }],
    },
    PERSON,
    home(
      lead(),
      writer("backend", { login: "codex" }),
      writer("frontend", { host: "webdev", login: "codex" }),
    ),
  );
  w.quiet();
  expect([
    w.state.members.backend?.login,
    w.state.members.frontend?.login,
    w.turns("backend").slice(before.backend),
    w.turns("frontend").slice(before.frontend),
  ]).toEqual(["codex", "codex", ["continue"], ["continue"]]);
});
