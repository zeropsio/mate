import { BootId, RunId, type ChatImageAttachment, type RunEnd } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import {
  CrewWorld,
  OPTIONS,
  OTHER,
  PERSON,
  finish,
  home,
  landIt,
  lead,
  newTask,
  reader,
  writer,
} from "./testing/crewDecideFixture.ts";
import { UNATTENDED_MS } from "./decide.land.ts";
import { LEAD_WAKE_SPACING_MS } from "./decide.run.ts";
import { crewNeedsYou } from "./project.ts";
import { type KeptWords, type MemberRecord, openTaskOf, waitsSilently } from "./state.ts";

/** When the refused plan renews: three days on. */
const RENEWS = Date.parse("2026-10-11T03:00:00.000Z");
const USED_UP = {
  kind: "usage-limit",
  resetsAt: RENEWS,
  driver: "claudeAgent",
  window: "7-day",
} as const;

const PICTURE = {
  type: "image",
  id: "img-1",
  name: "screen.png",
  mimeType: "image/png",
  sizeBytes: 2048,
} as unknown as ChatImageAttachment;

const START = { _tag: "start", ...OPTIONS } as const;

const sends = (w: CrewWorld, handle: string) =>
  w.delivered.flatMap((entry) =>
    entry.handle === handle && entry.command._tag === "Send" ? [entry.command] : [],
  );
const pictures = (w: CrewWorld, handle: string) =>
  sends(w, handle).map((command) => command.attachments?.length ?? 0);

const says = (w: CrewWorld, handle: string, text: string) =>
  w.press({ _tag: "message", handle, text, attachments: [PICTURE] });

/** The refused plan renews and the crew's own wake for it fires. */
const renews = (w: CrewWorld, login = "claudeAgent") => {
  w.now = RENEWS;
  w.fire("usage-renews", login);
};

/** A run whose builder is at work on its piece, its lead on another login. */
const atWork = () => {
  const w = new CrewWorld();
  w.apply(home({ ...lead(), login: "codex" }, writer("backend")));
  w.press(START, OTHER);
  w.quiet();
  newTask(w, "backend", "Credits");
  w.start("backend");
  return w;
};

const refused = (w: CrewWorld, handle: string) => {
  w.end(handle, USED_UP);
  if (w.pending("crew.checkpoint", handle) !== undefined) w.checkpoint(handle);
};

const stop = (w: CrewWorld) => {
  w.press({ _tag: "stop", runId: w.state.run!.id }, OTHER);
  w.quiet();
};

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | turn !== null && !saysWords(turn) → turn !== null && saysWords(turn)
it("CD-STOPQUEUED: Stop cancels a goal queued until the lead's usage limit resets and leaves the person's message queued", () => {
  const w = new CrewWorld().apply(home(lead(), writer("backend")));
  toLead(w, "Check the plan.");
  w.run("lead");
  refused(w, "lead");
  w.press({ ...START, goal: "Add credits" }, OTHER);
  w.quiet();
  const goal = RunId.make("queued-goal");
  w.settle("crew.deliver", "lead", { runId: goal });
  toLead(w, "Which files changed?");
  w.settle("crew.deliver", "lead", { runId: RunId.make("queued-message") });
  stop(w);
  const stopped = w.delivered.flatMap(({ command }) =>
    command._tag === "Stop" ? [command.runId] : [],
  );
  renews(w);
  expect([stopped, w.turns("lead")]).toEqual([[goal], ["message", "goal", "message"]]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | if (member !== undefined) stopTurn(b, member, runId); → if (member?.active?.runId === runId) stopTurn(b, member, runId);
it("CD-STOPLINK: Stop cancels a pending goal once when either the receipt or the conversation first identifies its run", () => {
  for (const first of ["receipt", "conversation"]) {
    const w = new CrewWorld().apply(home(lead(), writer("backend")));
    toLead(w, "Check the plan.");
    w.run("lead");
    refused(w, "lead");
    w.press({ ...START, goal: "Add credits" }, OTHER);
    w.quiet();
    toLead(w, "Which files changed?");
    stop(w);
    if (first === "conversation") renews(w);
    const goal = first === "receipt" ? RunId.make("queued-goal") : w.run("lead", false);
    if (first === "receipt") w.settle("crew.deliver", "lead", { runId: goal });
    w.settle("crew.deliver", "lead", { runId: RunId.make("queued-message") });
    const stopped = w.delivered.flatMap(({ command }) =>
      command._tag === "Stop" ? [command.runId] : [],
    );
    expect(stopped, first).toEqual([goal]);
    if (first === "conversation") expect(w.state.members.lead!.active?.stopped).toBe(true);
  }
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | limit.stopped === true || turn.purpose === "lead-wake" → turn.purpose === "lead-wake"
it("CD-STOPNOREPLAY: A turn the plan refused before the person stopped the run, or as they stopped it, doesn't go again when the plan renews: its piece stands stopped as the run's others do, and goes on with the run they start next; breaks: a stopped crew starts working by itself days later", () => {
  const before = atWork();
  refused(before, "backend");
  stop(before);
  const during = atWork();
  stop(during);
  refused(during, "backend");
  const seen = [before, during].map((w) => {
    renews(w);
    w.advance(UNATTENDED_MS * 2);
    const stopped = [w.turns("backend"), crewNeedsYou(w.state, w.now).map((row) => row.kind)];
    w.press(START, OTHER);
    w.quiet();
    return [...stopped, w.turns("backend")];
  });
  const expected = [["task"], [], ["task", "continue"]];
  expect(seen).toEqual([expected, expected]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | const { stopped: _stopped, ...limit } = row.limit; → const limit = row.limit;
it("CD-STOPPRESSED: The person who continues a refused crewmate on another login after their Stop has its turn go again, also when that plan refuses it too and renews after an update; breaks: Continue on is a button that does nothing once the run is stopped, or whose turn an update takes back", () => {
  const after = (handle: "backend" | "lead") => {
    const w = new CrewWorld();
    w.apply(home(lead(), writer("backend")));
    w.press({ ...START, goal: "Add credits" }, OTHER);
    w.quiet();
    if (handle === "backend") {
      w.run("lead");
      w.end("lead");
      newTask(w, "backend", "Credits");
      w.start("backend");
    } else w.run("lead");
    refused(w, handle);
    stop(w);
    w.press(
      { _tag: "continueOn", handle, login: "codex" },
      PERSON,
      home(
        handle === "lead" ? { ...lead(), login: "codex" } : lead(),
        writer("backend", handle === "backend" ? { login: "codex" } : {}),
      ),
    );
    w.quiet();
    const continued = w.turns(handle).length;
    if (continued !== 2) return [continued];
    // Refused again on that login: the turn is newer than the Stop, across an update too.
    w.run(handle);
    refused(w, handle);
    w.tell({ _tag: "Recovered", bootId: BootId.make("boot-2") });
    renews(w, "codex");
    w.quiet();
    return [continued, w.turns(handle).length];
  };
  expect([after("backend"), after("lead")]).toEqual([
    [2, 3],
    [2, 3],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | } else if (limit.turn !== null) { → } else if (limit.turn !== null && limit.stopped === true) {
it("CD-REFUSEDWORDS: A person's words and picture in a turn the plan refused reach the crewmate with its next turn when that turn doesn't go again, to a builder and to the lead, after a Stop and after a pause; breaks: the person wrote to the crew and nobody ever read it", () => {
  const heard = (handle: string, how: "stop" | "pause") => {
    const w = new CrewWorld();
    w.apply(home(lead(), writer("backend", { login: "codex" })));
    w.press({ ...START, goal: "Add credits" }, OTHER);
    w.quiet();
    w.run("lead");
    w.end("lead");
    newTask(w, "backend", "Credits");
    w.start("backend");
    w.end("backend");
    w.checkpoint("backend");
    if (handle === "backend") {
      w.run("backend");
      w.end("backend");
      w.checkpoint("backend");
    }
    while (
      w.effects.some(
        (effect) =>
          effect.payload.kind === "crew.deliver" &&
          effect.payload.handle === "lead" &&
          effect.payload.command._tag === "Send",
      )
    ) {
      w.run("lead");
      w.end("lead");
    }
    says(w, handle, "Use the blue one.");
    w.run(handle);
    w.end(handle, { ...USED_UP, resetsAt: null });
    if (handle === "backend") w.checkpoint("backend");
    const before = sends(w, handle).length;
    if (how === "stop") stop(w);
    else {
      w.press({ _tag: "pause", runId: w.state.run!.id }, OTHER);
      w.quiet();
    }
    w.press(how === "stop" ? START : { _tag: "resume", runId: w.state.run!.id }, OTHER);
    w.quiet();
    // A stopped run's turn doesn't go again: the lead's next one takes what the person wrote.
    if (how === "stop" && handle === "lead") {
      w.press({ _tag: "message", handle, text: "And the header?", attachments: [] });
    }
    const after = sends(w, handle).slice(before);
    return [
      after.filter((command) => command.text.includes("Use the blue one.")).length,
      after.flatMap((command) => command.attachments ?? []).length,
    ];
  };
  expect([
    heard("backend", "stop"),
    heard("lead", "stop"),
    heard("backend", "pause"),
    heard("lead", "pause"),
  ]).toEqual([
    [1, 1],
    [1, 1],
    [1, 1],
    [1, 1],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts |             startWaits(b.state, member, task) →             false
it("CD-RESETHELD: A piece whose copy was being reset as its login reached the run's usage stop, or as its run paused, sends no first turn until that hold ends, and starts then; breaks: a piece starts past the usage the person allowed", () => {
  const preparing = (by: "person" | "lead") => {
    const w = new CrewWorld();
    w.apply(home(lead(), writer("backend", { login: "codex" })));
    w.press({ ...START, stopAtUsagePercent: 80 }, OTHER);
    w.quiet();
    if (by === "person") newTask(w, "backend", "Credits");
    else {
      w.run("lead");
      w.tool("lead", {
        tool: "propose",
        plan: [{ owner: "backend", title: "Credits", brief: "Credits." }],
      });
    }
    return w;
  };
  const ready = (w: CrewWorld) => {
    if (w.pending("crew.lane.reset", "backend") === undefined) return;
    w.settle("crew.lane.reset", "backend", { _tag: "ready", resetTo: null });
  };
  const stopped = preparing("person");
  stopped.tell({ _tag: "Gauge", login: "codex", windows: [{ percent: 85, resetsAt: RENEWS }] });
  ready(stopped);
  const paused = preparing("lead");
  paused.press({ _tag: "pause", runId: paused.state.run!.id }, OTHER);
  ready(paused);
  const held = [stopped.turns("backend"), paused.turns("backend")];
  renews(stopped, "codex");
  ready(stopped);
  paused.press({ _tag: "resume", runId: paused.state.run!.id }, OTHER);
  ready(paused);
  expect([...held, stopped.turns("backend"), paused.turns("backend")]).toEqual([
    [],
    [],
    ["task"],
    ["task"],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | limit.stopped === true || turn.purpose === "lead-wake" || waits → limit.stopped === true
it("CD-WAKEREFUSED: The lead's turn on a crewmate's question that the plan refused is the lead's again once the plan renews, and its reply is the answer, while the crewmate that asked gets no turn of the lead's; breaks: the builder reads the card that asks its lead to answer it", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend", { login: "codex" })));
  w.press(START, OTHER);
  w.quiet();
  w.run("lead");
  newTask(w, "backend", "Credits");
  w.start("backend");
  w.end("lead");
  w.tool("backend", {
    tool: "report",
    input: { status: "blocked", summary: "?", question: "CZK or EUR?", needs: "person" },
  });
  w.end("backend");
  w.checkpoint("backend");
  w.run("lead");
  refused(w, "lead");
  renews(w);
  const asked = [
    w.turns("backend"),
    sends(w, "lead").filter((command) => command.text.includes("CZK or EUR?")).length,
  ];
  w.run("lead");
  w.says("lead", "EUR.");
  w.end("lead");
  expect([...asked, w.turns("backend")]).toEqual([["task"], 2, ["task", "answer"]]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | if (wake.kind === "told") return heardTold(b, wake); → if (wake.kind === "told") return;
it("CD-TOLDREFUSED: What a crewmate told its lead stays unheard until a turn of the lead's that carries it completes, and is told once; breaks: the plan refuses the lead's turn and what its builder wrote is gone", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend", { login: "codex" })));
  w.press(START, OTHER);
  w.quiet();
  w.run("lead");
  newTask(w, "backend", "Credits");
  w.start("backend");
  w.end("lead");
  const tells = (summary: string) =>
    w.tool("backend", { tool: "report", input: { status: "progress", summary, tellLead: true } });
  tells("The API has no currency.");
  w.quiet();
  w.run("lead");
  refused(w, "lead");
  renews(w);
  // First the piece at work for three days, then what its builder told.
  w.run("lead");
  w.end("lead");
  w.advance(LEAD_WAKE_SPACING_MS).fire("lead-wake", w.state.run!.id);
  w.run("lead");
  tells("It has one after all.");
  w.end("lead");
  w.run("lead");
  w.end("lead");
  const told = sends(w, "lead").flatMap((command) => {
    const words = ["The API has no currency.", "It has one after all."].filter((each) =>
      command.text.includes(each),
    );
    return words.length === 0 ? [] : [words];
  });
  expect(told).toEqual([
    ["The API has no currency."],
    ["The API has no currency."],
    ["It has one after all."],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.turns.ts | : { sent: { text, card }, attachments }; → : { sent: { text, card }, attachments: [] };
it("CD-PICTUREKEPT: The picture of a person's message goes with that message's turn again: after the plan refused it, after its session didn't resume, after a restart cut it before it reached the agent, and as the first turn of a piece that waited for its copy; breaks: the crewmate reads about a picture it never got", () => {
  const messaged = (end: (w: CrewWorld) => void, reached = true) => {
    const w = new CrewWorld();
    w.apply(home(writer("backend")));
    says(w, "backend", "Like this.");
    w.settle("crew.lane.reset", "backend", { _tag: "ready", resetTo: null });
    w.run("backend", reached);
    end(w);
    w.quiet();
    return pictures(w, "backend");
  };
  const waited = new CrewWorld();
  waited.apply(home(writer("backend")));
  says(waited, "backend", "Like this.");
  waited.settle("crew.lane.reset", "backend", { _tag: "frozen" });
  waited.settle("crew.lane.reset", "backend", { _tag: "ready", resetTo: null });
  expect([
    messaged((w) => {
      refused(w, "backend");
      renews(w);
    }),
    messaged((w) => {
      w.end("backend", { kind: "failed", reason: "gone", next: null }, { detail: "resume-failed" });
    }, false),
    messaged((w) => {
      w.end("backend", { kind: "cut-by-restart", continuedBy: null });
    }, false),
    pictures(waited, "backend"),
  ]).toEqual([[1, 1], [1, 1], [1, 1], [1]]);
});

// witness: apps/server/src/zerops/crew/engine/evolve.ts | ? row.limit === undefined && row.operation?.status !== "interrupted" → ? row.operation?.status !== "interrupted"
it("CD-LEFTLIMIT: A crewmate taken off the crew takes its usage-limit row with it, so the plan's renewal frees the others on its login; breaks: every crewmate on that login is held for good and nothing the person presses frees them", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.press({ ...START, goal: "Add credits" }, OTHER);
  w.quiet();
  w.run("lead");
  refused(w, "lead");
  w.apply(home(writer("backend")));
  newTask(w, "backend", "Credits");
  if (w.pending("crew.lane.reset", "backend") !== undefined) {
    w.settle("crew.lane.reset", "backend", { _tag: "ready", resetTo: null });
  }
  expect([w.state.attention.map((row) => row.id), w.turns("backend")]).toEqual([[], ["task"]]);
});

// witness: apps/server/src/zerops/crew/engine/decide.advance.ts |   takeRenewals(b); →   void takeRenewals;
it("CD-RENEWSLATE: A renewal that came while the crew was away is taken by the first thing the crew hears after it, once, and its own wake then finds nothing left; breaks: a restart over the renewal cancels its wake and the crew is held for good", () => {
  const w = atWork();
  refused(w, "backend");
  w.now = RENEWS + 1;
  w.tell({ _tag: "Gauge", login: "codex", windows: [] });
  const first = w.turns("backend").length;
  w.fire("usage-renews", "claudeAgent");
  expect([first, w.turns("backend").length, w.armed("usage-renews")]).toEqual([2, 2, []]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | waits || alreadyBuilt → waits
it("CD-BUILTRENEWAL: When a plan renews after a piece is built, the builder keeps unread words for its next turn and gets no second assignment", () => {
  const w = atWork();
  w.quiet();
  w.press({ _tag: "message", handle: "backend", text: "Keep the footer.", attachments: [] });
  w.joins("backend");
  w.tool("backend", { tool: "report", input: { status: "done", summary: "Done." } });
  refused(w, "backend");
  w.mergeAndCheck("backend");
  renews(w);
  const renewed = w.turns("backend");
  w.press({ _tag: "message", handle: "backend", text: "Check it.", attachments: [] });
  const next = sends(w, "backend").at(-1)!;
  expect([w.task(1).state, renewed, next.text]).toEqual([
    "ready",
    ["task", "message"],
    "Keep the footer.\n\nCheck it.",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.turns.ts |   BUILT_STATES.has(task.state) || →   true ||
it("CD-RENEWSBUSY: A plan that renews while its refused builder's piece merges or lands leaves the crew going: the piece finishes that step, every builder's news and the person's presses are taken, and what the turn said waits for the builder's next turn; breaks: every input of the crew is refused for good, also after a restart", () => {
  const busy = (step: "merging" | "landing", away: boolean) => {
    const w = new CrewWorld();
    w.apply(
      home(
        { ...lead(), login: "codex" },
        writer("backend"),
        writer("frontend", { host: "webdev", login: "codex" }),
      ),
    );
    w.press(START, OTHER);
    w.quiet();
    newTask(w, "backend", "Credits");
    w.start("backend");
    newTask(w, "frontend", "Page");
    w.start("frontend");
    w.end("backend");
    w.checkpoint("backend");
    while (w.pending("crew.deliver", "backend") !== undefined) {
      w.run("backend");
      w.end("backend");
      w.checkpoint("backend");
    }
    says(w, "backend", "Use the blue one.");
    w.run("backend");
    w.tool("backend", { tool: "report", input: { status: "done", summary: "Done." } });
    refused(w, "backend");
    if (step === "landing") {
      w.mergeAndCheck("backend");
      w.press({ _tag: "land", taskId: w.task(1).id });
    }
    const stood = w.task(1).state;
    const sent = sends(w, "backend").length;
    const answers: Array<string | undefined> = [];
    const heard = () => answers.push(w.rejection());
    if (away) w.now = RENEWS + 1;
    else {
      renews(w);
      heard();
    }
    w.end("frontend");
    heard();
    w.checkpoint("frontend");
    heard();
    w.press({ _tag: "message", handle: "frontend", text: "Go on.", attachments: [] });
    heard();
    w.tell({ _tag: "Recovered", bootId: BootId.make("boot-2") });
    heard();
    if (step === "merging") w.mergeAndCheck("backend");
    else w.settle("crew.land", "backend", { _tag: "landed", commit: "c".repeat(40) });
    heard();
    const resent = sends(w, "backend").length - sent;
    if (step === "merging") says(w, "backend", "And the footer.");
    const next = sends(w, "backend").at(-1)!;
    return [
      stood,
      answers.filter((reason) => reason !== undefined),
      resent,
      w.task(1).state,
      step === "merging"
        ? [
            ...(next.text.match(/Use the blue one\.|And the footer\./gu) ?? []),
            next.attachments?.length,
          ]
        : null,
    ];
  };
  const merged = ["merging", [], 0, "ready", ["Use the blue one.", "And the footer.", 2]];
  const landed = ["landing", [], 0, "landed", null];
  expect([
    busy("merging", false),
    busy("merging", true),
    busy("landing", false),
    busy("landing", true),
  ]).toEqual([merged, merged, landed, landed]);
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts | wakeWaiters(b, done, member); → void wakeWaiters;
it("CD-WAITSERVICES: A builder that named the piece it waits for goes on once that piece lands, whichever service it lands on and whether its own turn has ended by then, but not once a person stopped that turn, and no builder that named another piece does; breaks: a builder was told its next turn starts by itself and waits for good", () => {
  const waiting = (ended: "before" | "after" | "stopped") => {
    const w = new CrewWorld();
    w.apply(
      home(
        writer("backend"),
        writer("frontend", { host: "webdev" }),
        writer("docs", { host: "docsdev" }),
      ),
    );
    w.press(START, OTHER);
    w.quiet();
    for (const [handle, title] of [
      ["backend", "Endpoint"],
      ["frontend", "Page"],
      ["docs", "Guide"],
    ] as const) {
      newTask(w, handle, title);
      w.start(handle);
    }
    const waitsFor = (handle: string, after: ReadonlyArray<number>) =>
      w.tool(handle, { tool: "report", input: { status: "progress", summary: "Ready.", after } });
    const turnEnds = (handle: string) => {
      w.end(handle);
      w.checkpoint(handle);
    };
    waitsFor("frontend", [1]);
    waitsFor("docs", [2]);
    turnEnds("docs");
    if (ended === "before") turnEnds("frontend");
    finish(w, "backend");
    landIt(w, 1);
    if (ended === "after") turnEnds("frontend");
    if (ended === "stopped") {
      w.end("frontend", { kind: "stopped", by: OTHER });
      w.checkpoint("frontend");
    }
    return [w.turns("frontend"), w.turns("docs"), waitsSilently(w.task(3))];
  };
  const goesOn = [["task", "continue"], ["task"], true];
  expect([waiting("before"), waiting("after"), waiting("stopped")]).toEqual([
    goesOn,
    goesOn,
    [["task"], ["task"], true],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.land.ts | wakeWaiters(b, done, null, CLOSED_WAIT); → void wakeWaiters;
it("CD-WAITCLOSED: A builder that named the piece it waits for goes on once that piece closes with no code to land, on that piece's service as on another, told so, but not once a person stopped it; breaks: nothing is left to land, and the builder waits for good", () => {
  const waiting = (host: string, ended: "waits" | "stopped") => {
    const w = new CrewWorld();
    w.apply(home(writer("backend"), writer("frontend", { host })));
    w.press(START, OTHER);
    w.quiet();
    for (const [handle, title] of [
      ["backend", "Endpoint"],
      ["frontend", "Page"],
    ] as const) {
      newTask(w, handle, title);
      w.start(handle);
    }
    w.tool("frontend", {
      tool: "report",
      input: { status: "progress", summary: "Ready.", after: [1] },
    });
    w.end("frontend", ended === "waits" ? undefined : { kind: "stopped", by: OTHER });
    w.checkpoint("frontend");
    finish(w, "backend");
    w.press({ _tag: "land", taskId: w.task(1).id });
    w.settle("crew.land", "backend", { _tag: "nothing" });
    const told = sends(w, "frontend").at(-1)?.text ?? "";
    return [w.task(1).state, w.turns("frontend"), told.includes("closed with no code")];
  };
  const goesOn = ["answered", ["task", "continue"], true];
  expect([
    waiting("appdev", "waits"),
    waiting("webdev", "waits"),
    waiting("appdev", "stopped"),
  ]).toEqual([goesOn, goesOn, ["answered", ["task"], false]]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | .filter((task) => task.leftByStop === true) → .filter((task) => task.state === "queued")
it("CD-RESTARTBRIEF: Starting again tells the lead which agreed pieces never started, without reviving discarded work or adding it to a new goal", () => {
  const again = (fresh: boolean) => {
    const w = new CrewWorld().apply(home(lead(), writer("backend")));
    w.press({ ...START, goal: "Update checkout" }, OTHER);
    w.quiet();
    w.run("lead");
    w.tool("lead", {
      tool: "propose",
      plan: ["Prices", "Receipts", "Coupons"].map((title) => ({
        owner: "backend",
        title,
        brief: `Update ${title}.`,
      })),
    });
    w.end("lead");
    w.press({ _tag: "discard", taskId: w.task(3).id });
    stop(w);
    w.settle("crew.lane.reset", "backend", { _tag: "ready", resetTo: null });
    const before = sends(w, "lead").length;
    w.press(fresh ? { ...START, goal: "Add search" } : START, OTHER);
    w.quiet();
    return heardSince(w, "lead", before, [
      "Update Prices",
      "Update Receipts",
      "Update Coupons",
      "Add search",
    ]);
  };
  expect([again(false), again(true)]).toEqual([
    ["Update Prices", "Update Receipts"],
    ["Add search"],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | b.emit({ _tag: "LeadUpdated", set: { questions: {} } }); → void 0;
it("CD-NEWGOALLEAD: A new goal after a Stop leaves the question the stopped run's lead had asked behind, so the new run finishes, while a run started again with neither goal nor plan still holds it; breaks: the new run never finishes for a question that was about another goal", () => {
  const stopped = () => {
    const w = new CrewWorld();
    w.apply(home(lead(), reader("reviewer")));
    w.press({ ...START, goal: "Add credits" }, OTHER);
    w.quiet();
    w.run("lead");
    w.tool("lead", {
      tool: "report",
      input: { status: "blocked", summary: "?", question: "CZK or EUR?", needs: "person" },
    });
    w.end("lead");
    stop(w);
    return w;
  };
  const again = stopped();
  again.press(START, OTHER);
  const anew = stopped();
  anew.press({ ...START, goal: "Colour the header" }, OTHER);
  expect([Object.keys(again.state.lead.questions), Object.keys(anew.state.lead.questions)]).toEqual(
    [["lead"], []],
  );
});

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts | keepSaid(b, member.handle, taskId, turn, active === null ? orderEnded : active.stopped); → void turn;
it("CD-UNREADSTOP: A person's words and picture in a turn that a pause or a Stop ended before its agent read it, by itself or with a restart, go with the crewmate's next turn, and after a Stop start none; breaks: the person wrote to the crew just before they stopped it and nobody ever read it", () => {
  const unread = (how: "stop" | "pause", end: "stopped" | "cut") => {
    const w = atWork();
    w.end("backend");
    w.checkpoint("backend");
    while (w.pending("crew.deliver", "backend") !== undefined) {
      w.run("backend");
      w.end("backend");
      w.checkpoint("backend");
    }
    says(w, "backend", "Use the blue one.");
    w.run("backend", false);
    w.press({ _tag: how, runId: w.state.run!.id }, OTHER);
    w.end(
      "backend",
      end === "stopped"
        ? { kind: "stopped", by: OTHER }
        : { kind: "cut-by-restart", continuedBy: null },
    );
    if (w.pending("crew.checkpoint", "backend") !== undefined) w.checkpoint("backend");
    w.quiet();
    const before = sends(w, "backend").length;
    w.press(how === "stop" ? START : { _tag: "resume", runId: w.state.run!.id }, OTHER);
    w.quiet();
    const after = sends(w, "backend");
    return [
      after.slice(0, before).filter((each) => each.text.includes("blue one")).length,
      after.slice(before).filter((each) => each.text.includes("blue one")).length,
      after.slice(before).flatMap((each) => each.attachments ?? []).length,
    ];
  };
  const kept = [1, 1, 1];
  expect([
    unread("stop", "stopped"),
    unread("stop", "cut"),
    unread("pause", "stopped"),
    unread("pause", "cut"),
  ]).toEqual([kept, kept, kept, kept]);
});

// witness: apps/server/src/zerops/crew/engine/decide.turns.ts | return { text: texts.filter( → return { text: said.map(({ text }) => text).filter(
it("CD-OWNPICTURE: Each message of a turn keeps its own picture under its own words: the message of a piece whose crewmate's job changed beside the piece's own picture, the words an unread turn left beside the next message, and those that waited with a turn the plan refused; breaks: the agent changes the second picture's page after what the person said of the first", () => {
  const shows = (w: CrewWorld, words: string) =>
    w.press({
      _tag: "message",
      handle: "backend",
      text: `${words}:\n[Picture 1]`,
      attachments: [{ ...PICTURE, id: words } as ChatImageAttachment],
    });
  const ends = (w: CrewWorld) => {
    w.end("backend");
    w.checkpoint("backend");
  };
  /** The last turn's files, and which of them each message's label names. */
  const read = (w: CrewWorld) => {
    const { text, attachments = [] } = sends(w, "backend").at(-1)!;
    const named = [...text.matchAll(/^(\w+):\n\[Picture (\d+)\]$/gmu)].map(
      ([, words, n]) => `${words} ${attachments[Number(n) - 1]?.id}`,
    );
    return [attachments.map(({ id }) => id), named];
  };
  const opened = () => {
    const w = new CrewWorld();
    w.apply(home(writer("backend")));
    shows(w, "First");
    w.settle("crew.lane.reset", "backend", { _tag: "ready", resetTo: null });
    w.run("backend");
    return w;
  };
  const changed = opened();
  ends(changed);
  changed.apply(home(writer("backend", { job: "Owns the pages too." })));
  shows(changed, "Second");

  // Their second message ends unread, so it goes with the third.
  const unread = () => {
    const w = atWork();
    ends(w);
    w.quiet();
    while (w.pending("crew.deliver", "backend") !== undefined) {
      w.run("backend");
      ends(w);
    }
    shows(w, "Second");
    w.run("backend", false);
    w.press({ _tag: "pause", runId: w.state.run!.id }, OTHER);
    w.end("backend", { kind: "stopped", by: OTHER });
    if (w.pending("crew.checkpoint", "backend") !== undefined) w.checkpoint("backend");
    w.quiet();
    shows(w, "Third");
    return w;
  };
  const beside = unread();
  const again = unread();
  again.run("backend");
  refused(again, "backend");
  again.press({ _tag: "resume", runId: again.state.run!.id }, OTHER);
  renews(again);
  again.quiet();

  expect([changed, beside, again].map(read)).toEqual([
    [["First", "Second"], ["Second Second"]],
    [
      ["Second", "Third"],
      ["Second Second", "Third Third"],
    ],
    [
      ["Second", "Third"],
      ["Second Second", "Third Third"],
    ],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.turns.ts | card: withSaid(sent.card, older, newer), → card: sent.card,
it("CD-CARDSAID: A card of the crew's holds a person's words that go with it apart, without the lines that stand for their pictures, and none of the crew's own orders to its agent; breaks: 'carry on with your piece' stands in the conversation as somebody's message, or the person's words are gone from it", () => {
  const opened = () => {
    const w = new CrewWorld();
    w.apply(home(writer("backend")));
    w.press({ _tag: "message", handle: "backend", text: "First", attachments: [] });
    w.settle("crew.lane.reset", "backend", { _tag: "ready", resetTo: null });
    w.run("backend");
    w.end("backend");
    w.checkpoint("backend");
    return w;
  };
  const owed = (w: CrewWorld, set: Partial<MemberRecord>) => {
    const { backend } = w.state.members;
    const members = { ...w.state.members, backend: { ...backend!, ...set } };
    w.state = { ...w.state, members };
  };
  const said = (w: CrewWorld) => sends(w, "backend").at(-1)!.card?.said;
  const taskId = (w: CrewWorld) => openTaskOf(w.state, "backend")!.id;

  const changed = opened();
  const landed = { handle: "max", number: 7, title: "Dates" };
  owed(changed, { landedMeanwhile: [{ taskId: taskId(changed), ...landed }] });
  changed.apply(home(writer("backend", { job: "Owns the pages too." })));
  changed.press({
    ...{ _tag: "message", handle: "backend", text: "Make it blue:\n[Picture 1]" },
    attachments: [PICTURE],
  });
  expect(sends(changed, "backend").at(-1)!.text).toContain("Meanwhile @max's piece 7");
  const blue = { text: "Make it blue:", pictures: 1, files: 0 };
  expect(said(changed)).toEqual(blue);
  // Its agent never read them: they wait as the person's words, not as the crew's card.
  changed.run("backend", false);
  changed.end("backend", { kind: "stopped", by: { kind: "engine" } });
  const waits = changed.state.members.backend!.kept?.find((each) => each.said === "person");
  expect(waits?.wrote).toEqual(blue);

  // Words that waited are older than the message: the card has them in the order its agent reads.
  const waited = opened();
  owed(waited, { kept: [{ taskId: null, text: "Make it red", said: "person" }] });
  waited.apply(home(writer("backend", { job: "Owns the pages too." })));
  waited.press({ _tag: "message", handle: "backend", text: "No, blue", attachments: [] });
  expect(said(waited)?.text).toBe("Make it red\n\nNo, blue");
  expect(sends(waited, "backend").at(-1)!.text).toMatch(/Make it red[^]*No, blue/u);

  const goesOn = (kept: ReadonlyArray<KeptWords>) => {
    const w = atWork();
    w.press({ _tag: "pause", runId: w.state.run!.id }, OTHER);
    w.end("backend", { kind: "stopped", by: OTHER });
    if (w.pending("crew.checkpoint", "backend") !== undefined) w.checkpoint("backend");
    w.quiet();
    owed(w, { landedMeanwhile: [{ taskId: taskId(w), ...landed }], kept });
    w.press({ _tag: "resume", runId: w.state.run!.id }, OTHER);
    expect(sends(w, "backend").at(-1)!.card?.kind).toBe("continue");
    return said(w);
  };
  expect(goesOn([])).toBeUndefined();
  expect(
    goesOn([
      { taskId: null, text: "The crew's own order" },
      { taskId: null, text: "And bigger", said: "person" },
      { ...waits!, taskId: null },
    ]),
  ).toEqual({ text: "And bigger\n\nMake it blue:", pictures: 1, files: 0 });
});

// witness: apps/server/src/zerops/crew/engine/decide.turns.ts | const text = saysWords(turn) || (goal && !stopped) ? turn.text : heard; → const text = saysWords(turn) || goal ? turn.text : heard;
it("CD-ORDERENDS: A run's goal its lead never read ends with the run's Stop or a new goal and goes on after a pause, while the person's words said with it wait for the lead's next turn, before newer ones; breaks: a word to the lead starts the work the person stopped", () => {
  const goals = (how: "refused" | "unread" | "held", then: "message" | "goal" | "resume") => {
    const w = new CrewWorld();
    w.apply(home(lead(), writer("backend", { login: "codex" })));
    w.press({ ...START, goal: "Add credits" }, OTHER);
    w.quiet();
    w.run("lead", how === "refused");
    if (how === "refused") {
      refused(w, "lead");
      // Their words go at once, and the plan refuses them too.
      w.press({ _tag: "message", handle: "lead", text: "Make it blue.", attachments: [] });
      w.run("lead");
      refused(w, "lead");
    }
    const runId = w.state.run!.id;
    w.press({ _tag: then === "resume" || how === "held" ? "pause" : "stop", runId }, OTHER);
    if (how !== "refused") w.end("lead", { kind: "stopped", by: OTHER });
    if (how === "held") w.press({ _tag: "stop", runId }, OTHER);
    w.quiet();
    renews(w);
    w.quiet();
    const before = sends(w, "lead").length;
    if (then === "resume") w.press({ _tag: "resume", runId }, OTHER);
    if (then === "goal") w.press({ ...START, goal: "Add coupons" }, OTHER);
    if (then === "message") {
      w.press({ _tag: "message", handle: "lead", text: "And the header?", attachments: [] });
    }
    w.quiet();
    const text = sends(w, "lead")
      .slice(before)
      .map((command) => command.text)
      .join("\n");
    return ["Make it blue.", "And the header?", "Add credits", "Add coupons"]
      .filter((words) => text.includes(words))
      .toSorted((one, other) => text.indexOf(one) - text.indexOf(other));
  };
  expect([
    goals("refused", "message"),
    goals("refused", "goal"),
    goals("unread", "message"),
    goals("unread", "goal"),
    goals("held", "message"),
    goals("unread", "resume"),
  ]).toEqual([
    ["Make it blue.", "And the header?"],
    ["Make it blue.", "Add coupons"],
    ["And the header?"],
    ["Add coupons"],
    ["And the header?"],
    ["Add credits"],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.turns.ts | keepRefusedWords(b, member.handle); → void keepRefusedWords;
it("CD-LASTSAID: A person's words the plan refused go with their next message, before it and once; breaks: the crewmate reads the older words after the newer ones and does what the person took back", () => {
  const w = atWork();
  w.end("backend");
  w.checkpoint("backend");
  w.quiet();
  while (w.pending("crew.deliver", "backend") !== undefined) {
    w.run("backend");
    w.end("backend");
    w.checkpoint("backend");
  }
  const before = sends(w, "backend").length;
  const writes = (text: string) =>
    w.press({ _tag: "message", handle: "backend", text, attachments: [] });
  writes("Make it blue.");
  w.run("backend");
  refused(w, "backend");
  writes("Make it red.");
  w.run("backend");
  w.end("backend");
  w.checkpoint("backend");
  renews(w);
  w.quiet();
  const texts = sends(w, "backend")
    .slice(before)
    .map((command) => command.text);
  expect([texts[1], texts.filter((text) => text.includes("blue")).length]).toEqual([
    "Make it blue.\n\nMake it red.",
    2,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | task.state === "blocked" || !takesTurn(task) → !takesTurn(task)
it("CD-ASKSTILL: A piece that asked something in the turn the plan then refused still asks it after a pause and Resume, and as its plan renews; breaks: the question is gone and the builder goes on without the answer", () => {
  const asks = (goesOn: "resume" | "renews") => {
    const w = atWork();
    w.tool("backend", {
      tool: "report",
      input: { status: "blocked", summary: "?", question: "CZK or EUR?", needs: "person" },
    });
    w.end("backend", { ...USED_UP, resetsAt: goesOn === "resume" ? null : RENEWS });
    w.checkpoint("backend");
    if (goesOn === "renews") renews(w);
    else {
      const runId = w.state.run!.id;
      w.press({ _tag: "pause", runId }, OTHER);
      w.press({ _tag: "resume", runId }, OTHER);
    }
    w.quiet();
    return [w.task(1).state, w.turns("backend")];
  };
  expect([asks("resume"), asks("renews")]).toEqual([
    ["blocked", ["task"]],
    ["blocked", ["task"]],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts | turn?.purpose === "lead-wake" && → turn?.purpose === "task" &&
it("CD-WAKEHELD: A wake of the lead's a restart cut before it was read, while its plan gives nothing, comes again once the plan renews, and once; breaks: the lead is never woken for its builder's question", () => {
  const w = new CrewWorld();
  w.apply(
    home(lead(), writer("backend", { login: "codex" }), writer("frontend", { host: "webdev" })),
  );
  w.press(START, OTHER);
  w.quiet();
  w.run("lead");
  newTask(w, "backend", "Credits");
  w.start("backend");
  newTask(w, "frontend", "Page");
  w.start("frontend");
  w.end("lead");
  w.tool("backend", {
    tool: "report",
    input: { status: "blocked", summary: "?", question: "CZK or EUR?", needs: "person" },
  });
  w.end("backend");
  w.checkpoint("backend");
  w.run("lead", false);
  refused(w, "frontend");
  w.end("lead", { kind: "cut-by-restart", continuedBy: null });
  w.quiet();
  const asked = () =>
    sends(w, "lead").reduce((sum, { text }) => sum + text.split("CZK or EUR?").length - 1, 0);
  const held = asked();
  renews(w);
  w.quiet();
  // First the piece at work for three days, then its builder's question.
  w.run("lead");
  w.end("lead");
  w.advance(LEAD_WAKE_SPACING_MS).fire("lead-wake", w.state.run!.id);
  if (w.pending("crew.deliver", "lead") !== undefined) {
    w.run("lead");
    w.says("lead", "EUR.");
    w.end("lead");
  }
  expect([held, asked(), w.turns("backend")]).toEqual([1, 2, ["task", "answer"]]);
});

/** A lead at rest whose plan refused "Make it red.", in a running run. */
const redRefused = () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend", { login: "codex" })));
  w.press(START, OTHER);
  w.quiet();
  w.run("lead");
  w.end("lead");
  newTask(w, "backend", "Credits");
  w.start("backend");
  toLead(w, "Make it red.");
  w.run("lead");
  refused(w, "lead");
  return w;
};
const toLead = (w: CrewWorld, text: string) => {
  w.press({ _tag: "message", handle: "lead", text, attachments: [] });
  w.quiet();
};
/** Which of `words` the turns sent since `before` say, in their order, each as often as said. */
const heardSince = (w: CrewWorld, handle: string, before: number, words: ReadonlyArray<string>) => {
  const text = sends(w, handle)
    .slice(before)
    .map((command) => command.text)
    .join("\n");
  return words
    .flatMap((each) =>
      [...text.matchAll(new RegExp(each, "gu"))].map(({ index }) => ({ each, index })),
    )
    .toSorted((one, other) => one.index - other.index)
    .map(({ each }) => each);
};

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts | if (sent !== undefined) keepAlong(b → if (sent === undefined) keepAlong(b
it("CD-RODEALONG: A person's older words that went with a newer message wait for the crewmate's next turn when that one ends before its agent read it: refused at admission, failed to start, never delivered, or stopped by the person, which takes back only the stopped message; breaks: one message fails in the chat and an older one nobody was told of is gone with it", () => {
  const words = ["Make it red", "And blue border", "Go on"];
  const after = (ends: (w: CrewWorld) => void) => {
    const w = redRefused();
    toLead(w, "And blue border.");
    const before = sends(w, "lead").length;
    ends(w);
    w.quiet();
    renews(w);
    w.quiet();
    toLead(w, "Go on.");
    return heardSince(w, "lead", before, words);
  };
  const unread = (end: Parameters<CrewWorld["end"]>[1]) => (w: CrewWorld) => {
    w.run("lead", false);
    w.end("lead", end);
  };
  expect([
    after((w) => w.refuse("lead", "Claude is signed out.")),
    after(unread({ kind: "failed", reason: "The agent did not start.", next: null } as never)),
    after((w) => void w.fail("crew.deliver", "lead", "gone")),
    after(unread({ kind: "stopped", by: PERSON })),
  ]).toEqual(Array.from({ length: 4 }, () => ["Make it red", "Go on"]));
});

// witness: apps/server/src/zerops/crew/engine/decide.turns.ts | principal.kind !== "person" ? {} : { own } → principal.kind !== "person" ? {} : {}
it("CD-OWNWORDS: A person's message that takes older words along names what they wrote of it, and the agent still gets the whole; one that goes alone names nothing; breaks: the chat gives its author back words the crew keeps and says again itself", () => {
  const w = redRefused();
  const alone = sends(w, "lead").at(-1);
  toLead(w, "And blue border.");
  const both = sends(w, "lead").at(-1);
  expect(both?.text).toContain("Make it red.");
  expect(both?.text).toContain("And blue border.");
  expect([alone?.own, both?.own]).toEqual([
    undefined,
    { text: "And blue border.", attachments: [] },
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.turns.ts | ? crewFor(record.principal) → ? record.principal
it("CD-CREWSTOP: When a person stops or pauses the crew, the crew stops each turn on their behalf so chat leaves unread words with the crew", () => {
  for (const action of ["stop", "pause"] as const) {
    const w = atWork();
    w.press({ _tag: action, runId: w.state.run!.id }, PERSON);
    const stop = w.effects.find(
      ({ payload }) =>
        payload.kind === "crew.deliver" &&
        payload.handle === "backend" &&
        payload.command._tag === "Stop",
    );
    expect(stop?.payload).toMatchObject({ principal: { kind: "crew", startedBy: "user-1" } });
  }
});

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts | const taken = event._tag === "ItemClosed"; → const taken = false;
it("CD-STEERUNREAD: A person's message steered into a turn whose agent didn't take it before that turn ended reaches the crewmate once, with the turn that goes again or the next one, and one its agent took isn't said again; what the person stopped or the chat says failed is theirs; breaks: the person adds a word to the work under way and nobody ever reads it, or it comes back in a later run", () => {
  const TAKEN = { takenAt: 1 };
  const after = (end: "stop" | "pause" | "restart" | "crash" | "limit" | "person", said = {}) => {
    const w = new CrewWorld();
    w.apply(home(lead(), writer("backend", { login: "codex" })));
    w.press({ ...START, goal: "Add credits" }, OTHER);
    w.quiet();
    w.run("lead");
    toLead(w, "Prices in CZK.");
    w.joins("lead", said);
    const before = sends(w, "lead").length;
    if (end === "stop" || end === "pause") w.press({ _tag: end, runId: w.state.run!.id }, OTHER);
    w.end(
      "lead",
      {
        stop: { kind: "stopped", by: OTHER } as const,
        pause: { kind: "stopped", by: OTHER } as const,
        restart: { kind: "cut-by-restart", continuedBy: null } as const,
        crash: { kind: "crashed", reason: "gone" } as const,
        limit: USED_UP,
        person: { kind: "stopped", by: PERSON } as const,
      }[end],
    );
    w.quiet();
    if (end === "limit") {
      stop(w);
      renews(w);
      w.press({ ...START, goal: "Add invoices" }, OTHER);
      w.quiet();
    }
    const cut = w.state.attention.find((row) => row.operation !== undefined);
    if (cut !== undefined)
      w.press({ _tag: "operationContinue", handle: "lead", operationId: cut.id });
    toLead(w, "Go on.");
    return heardSince(w, "lead", before, ["Prices in CZK", "Go on"]);
  };
  const once = ["Prices in CZK", "Go on"];
  expect([
    after("stop"),
    after("pause"),
    after("restart"),
    after("crash"),
    after("limit"),
    after("person"),
    after("stop", { state: "refused" }),
    after("stop", TAKEN),
    after("restart", TAKEN),
    after("limit", TAKEN),
  ]).toEqual([once, once, once, once, once, ["Go on"], ["Go on"], ["Go on"], ["Go on"], ["Go on"]]);
});

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts | if (takenAt === undefined && active.stopped === true) { → if (active.stopped === true && false) {
it("CD-STEERCLOSED: When the crew stops a builder, it flags messages that closed without confirmed pickup and never resends them automatically; breaks: the builder can miss the last instruction without anyone knowing", () => {
  for (const [delivery, warnings] of [
    [{}, ["Use blue"]],
    [{ takenAt: 1 }, []],
    [{ state: "refused" }, []],
  ] as const) {
    const w = atWork();
    says(w, "backend", "Use blue");
    stop(w);
    w.joins("backend", delivery, "ItemClosed");
    w.end("backend", { kind: "stopped", by: OTHER });
    w.checkpoint("backend", false);
    const rows = crewNeedsYou(w.state, w.now).filter((row) => row.kind === "delivery-failed");
    expect(rows.map((row) => row.text)).toEqual(
      warnings.map((word) => expect.stringContaining(word)),
    );
    expect(rows.some((row) => row.retry)).toBe(false);
    const before = sends(w, "backend").length;
    says(w, "backend", "Go on");
    expect(heardSince(w, "backend", before, ["Use blue", "Go on"])).toEqual(["Go on"]);
  }
});

// witness: apps/server/src/zerops/crew/engine/decide.turns.ts | if (words.said !== "person" || about?.state === "discarded") return "dropped"; → return "dropped";
it("CD-LANDEDWORDS: A person's words kept for a built piece reach its builder with the next turn once that piece landed, before what they write then, and end with it when the person dropped it; breaks: the person lands the piece and what they wrote just before is gone, or is read as the newer wish", () => {
  const after = (then: "land" | "drop") => {
    const w = new CrewWorld();
    w.apply(home(writer("backend")));
    w.press(START, OTHER);
    w.quiet();
    newTask(w, "backend", "Credits");
    w.start("backend");
    finish(w, "backend");
    w.quiet();
    says(w, "backend", "Make the button blue.");
    w.run("backend", false);
    stop(w);
    w.end("backend", { kind: "stopped", by: OTHER });
    if (w.pending("crew.checkpoint", "backend") !== undefined) w.checkpoint("backend", false);
    w.quiet();
    if (then === "land") landIt(w, 1);
    else {
      w.press({ _tag: "discard", taskId: w.task(1).id });
      w.settle("crew.lane.keep", "backend", { _tag: "kept" });
    }
    w.quiet();
    w.settleAll("crew.lane.reset", () => true, { _tag: "ready", resetTo: null });
    const before = sends(w, "backend").length;
    w.press({ _tag: "message", handle: "backend", text: "Now the footer.", attachments: [] });
    if (w.pending("crew.lane.reset", "backend") !== undefined)
      w.settle("crew.lane.reset", "backend", { _tag: "ready", resetTo: null });
    const heard = heardSince(w, "backend", before, ["Make the button blue", "Now the footer"]);
    return [w.task(1).state, [...new Set(heard)]];
  };
  expect([after("land"), after("drop")]).toEqual([
    ["landed", ["Make the button blue", "Now the footer"]],
    ["discarded", ["Now the footer"]],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.turns.ts | const persons = saysWords(turn) && turn.principal → const persons = turn.principal
it("CD-LANDEDFILES: A picture a person gave with a piece ends with that piece once it landed; breaks: the builder gets an old icon with an unrelated ask and builds from it", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  w.press(START, OTHER);
  w.quiet();
  says(w, "backend", "Draw this icon.");
  w.start("backend");
  refused(w, "backend");
  stop(w);
  w.press({ _tag: "landNow", taskId: w.task(1).id });
  w.checkpoint("backend");
  w.mergeAndCheck("backend");
  landIt(w, 1);
  w.quiet();
  renews(w);
  w.quiet();
  const footer = { ...PICTURE, id: "img-2" } as ChatImageAttachment;
  w.press({ _tag: "message", handle: "backend", text: "Now the footer.", attachments: [footer] });
  if (w.pending("crew.lane.reset", "backend") !== undefined)
    w.settle("crew.lane.reset", "backend", { _tag: "ready", resetTo: null });
  const brought = sends(w, "backend")
    .at(-1)
    ?.attachments?.map(({ id }) => id);
  expect([w.task(1).state, brought]).toEqual(["landed", ["img-2"]]);
});

/** The lead's usage-limit row as a Mate before the stopped mark and the kept words wrote it. */
const asBefore = (w: CrewWorld, text?: string) => {
  w.state = {
    ...w.state,
    attention: w.state.attention.map((row) => {
      if (row.limit === undefined || row.limit.turn === null) return row;
      const { stopped: _stopped, ...limit } = row.limit;
      const { along: _along, ...turn } = row.limit.turn;
      return { ...row, limit: { ...limit, turn: text === undefined ? turn : { ...turn, text } } };
    }),
  };
};

// witness: apps/server/src/zerops/crew/engine/decide.host.ts | leaveOldRefused(b); → void leaveOldRefused;
it("CD-OLDLIMIT: A turn the plan refused before the Mate's update, whose run was stopped then, doesn't go when the plan renews, and the person's answers inside an old wake of the lead's still reach it, once; breaks: a stopped crew starts its old goal by itself after an update, or the lead decides what the person already answered", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend", { login: "codex" })));
  w.press({ ...START, goal: "Add credits" }, OTHER);
  w.quiet();
  w.run("lead");
  refused(w, "lead");
  stop(w);
  asBefore(w);
  w.tell({ _tag: "Recovered", bootId: BootId.make("boot-2") });
  renews(w);
  w.quiet();
  const stopped = w.turns("lead").length;

  const old = redRefused();
  const row = old.state.attention.find((each) => each.limit !== undefined)!;
  old.state = {
    ...old.state,
    attention: old.state.attention.map((each) =>
      each.id !== row.id
        ? each
        : {
            ...each,
            limit: {
              ...each.limit!,
              turn: {
                ...each.limit!.turn!,
                purpose: "lead-wake",
                card: { kind: "question" } as never,
                text: "",
              },
            },
          },
    ),
  };
  asBefore(
    old,
    "A piece waits.\n\nMeanwhile the person answered your crew; their answers decide:\n- @backend asked on piece 1: CZK?\n  The person answered: Euros.",
  );
  const before = sends(old, "lead").length;
  renews(old);
  old.quiet();
  toLead(old, "Go on.");
  expect([stopped, heardSince(old, "lead", before, ["A piece waits", "Euros", "Go on"])]).toEqual([
    1,
    ["Euros", "Go on"],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | if (b.state.run?.state === "paused") stopRun(b, b.state.run.id); →
it("CD-STARTOVERPAUSED: A run started while the crew's own one is paused ends that one, as its Stop does, and works in its place; one that works still refuses the start; breaks: a run paused by a signed-out agent keeps every new card from starting until the person finds its Stop", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.press({ _tag: "start", ...OPTIONS, ask: "first" }, OTHER);
  w.quiet();
  w.press({ _tag: "start", ...OPTIONS, ask: "second" }, OTHER);
  const atWork = [w.state.run?.ask, w.rejection()];
  w.press({ _tag: "pause", runId: w.state.run!.id }, OTHER);
  w.quiet();
  w.press({ _tag: "start", ...OPTIONS, ask: "third" }, OTHER);
  expect([atWork, w.state.run?.ask, w.state.run?.state]).toEqual([
    ["first", "wrong-state"],
    "third",
    "running",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts |   event.crew ?? →   undefined ??
it("CD-LEFTBYENGINE: What the crew sends again of an unread turn is what its crewmate's conversation says, whoever stopped it: the whole message, only what rode with it, or nothing; breaks: the crew and the message's author both send it, or neither does", () => {
  const after = (crew: { read: boolean; takes: "words" | "along" | "nothing" }) => {
    const w = redRefused();
    toLead(w, "And blue border.");
    const before = sends(w, "lead").length;
    w.run("lead", false);
    w.end("lead", { kind: "stopped", by: OTHER }, { crew });
    toLead(w, "Go on.");
    return heardSince(w, "lead", before, ["Make it red", "And blue border", "Go on"]);
  };
  expect([
    after({ read: false, takes: "words" }),
    after({ read: false, takes: "along" }),
    after({ read: true, takes: "nothing" }),
  ]).toEqual([["Make it red", "And blue border", "Go on"], ["Make it red", "Go on"], ["Go on"]]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | ...(dropped ? { dropped: true as const } : {}) → ...(dropped ? {} : {})
it("CD-DROPPEDSTOP: The Stop of a piece its person discards says its words are not the crew's, and a run's Stop says they are; breaks: what the person wrote with a piece they dropped goes to the crewmate with another, or stands nowhere", () => {
  const stops = (w: CrewWorld) =>
    w.delivered.flatMap(({ command }) =>
      command._tag === "Stop" ? [command.dropped === true] : [],
    );
  const discarded = atWork();
  discarded.press({ _tag: "discard", taskId: discarded.task(1).id });
  const stopped = atWork();
  stop(stopped);
  expect([stops(discarded), stops(stopped)]).toEqual([[true], [false]]);
});

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts |   if (event.end.kind === "folded") { →   if (false) {
it("CD-FOLDEDWORDS: A message folded into a later run is that run's to answer for: read there it is not said again, and unread it goes again; breaks: the crewmate reads it twice, or never", () => {
  const w = new CrewWorld();
  w.apply(home(reader("reviewer")));
  says(w, "reviewer", "Use the blue one.");
  w.run("reviewer", false);
  const { conversationId } = w.state.members.reviewer!;
  w.end("reviewer", { kind: "folded", into: RunId.make(`${conversationId}/r/9`) });
  expect(Object.values(w.state.deliveries).map(({ runId, folded }) => [runId, folded])).toEqual([
    [`${conversationId}/r/9`, true],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts | const taken = event._tag === "ItemClosed"; → const taken = event._tag === "ItemClosed" || body.delivery.takenAt !== undefined;
it("CD-PUTOFF: A message the crewmate took and put off to a turn of its own goes with its next turn when the crew stopped that one before it was read; breaks: the chat says the crew sends it again and nobody does", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend", { login: "codex" })));
  w.press({ ...START, goal: "Add credits" }, OTHER);
  w.quiet();
  w.run("lead");
  toLead(w, "Prices in CZK.");
  w.joins("lead", { takenAt: 1 });
  w.putsOff("lead");
  const before = sends(w, "lead").length;
  w.end("lead", { kind: "stopped", by: { kind: "engine" } });
  w.quiet();
  toLead(w, "Go on.");
  expect(heardSince(w, "lead", before, ["Prices in CZK", "Go on"])).toEqual([
    "Prices in CZK",
    "Go on",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts | if (!whole && takes !== "nothing") { → if (!whole && takes !== "nothing" && !cutLeadMessage) {
it("CD-LEADCUTSTEER: A message steered unread into the lead's turn on a person's words that a restart cut goes with the lead's next turn, once, after the cut turn's own words when the person continues it, and alone when they write on; breaks: the older words come last and undo the newer, or the chat says the crew sends it again, and it waits for a press nobody was told of or is gone", () => {
  const after = (continues: boolean) => {
    const w = new CrewWorld();
    w.apply(home(lead(), writer("backend", { login: "codex" })));
    toLead(w, "Make it red.");
    w.run("lead");
    toLead(w, "And blue border.");
    w.joins("lead");
    const before = sends(w, "lead").length;
    w.end("lead", { kind: "cut-by-restart", continuedBy: null });
    w.quiet();
    const cutRow = w.state.attention.find((row) => row.operation !== undefined)!;
    if (continues) w.press({ _tag: "operationContinue", handle: "lead", operationId: cutRow.id });
    toLead(w, "Go on.");
    return heardSince(w, "lead", before, ["Make it red", "And blue border", "Go on"]);
  };
  expect([after(true), after(false)]).toEqual([
    ["Make it red", "And blue border", "Go on"],
    ["And blue border", "Go on"],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts | [...linked, ...deliveriesOfRun(b.state, into)] → linked
it("CD-FOLDEDBOTH: Two messages that waited and went as one turn are both read once its agent had that turn, and wait both, in their order, when it had not, after the crew's Stop and after a restart; breaks: the crewmate gets the second one twice, or the newer before the older", () => {
  const after = (reached: boolean, end: RunEnd) => {
    const w = new CrewWorld();
    w.apply(home(lead(), writer("backend", { login: "codex" })));
    w.press({ ...START, goal: "Add credits" }, OTHER);
    w.quiet();
    w.run("lead");
    // Its turn takes no more words: each goes as a turn of its own.
    for (const text of ["Make it red.", "And blue border."]) toLead(w, text);
    for (const _ of [1, 2]) w.fail("crew.deliver", "lead", "gone");
    w.end("lead");
    w.run("lead", false);
    w.run("lead", reached, true);
    const before = sends(w, "lead").length;
    w.end("lead", end);
    w.quiet();
    const cutRow = w.state.attention.find((row) => row.operation !== undefined);
    if (cutRow !== undefined)
      w.press({ _tag: "operationContinue", handle: "lead", operationId: cutRow.id });
    toLead(w, "Go on.");
    return heardSince(w, "lead", before, ["Make it red", "And blue border", "Go on"]);
  };
  const stopped = { kind: "stopped", by: { kind: "engine" } } as const;
  const cut = { kind: "cut-by-restart", continuedBy: null } as const;
  const all = ["Make it red", "And blue border", "Go on"];
  expect([stopped, cut].map((end) => [after(true, end), after(false, end)])).toEqual([
    [["Go on"], all],
    [["Go on"], all],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.home.ts | const endsTurn = choice === "now" || moves; → const endsTurn = choice === "now";
it("CD-MOVEMIDTURN: A crewmate moved to another account in the middle of a turn has that turn stopped and goes on with it there at once: the lead with its goal, a wake however lately it was woken, or a person's words, a builder with its piece; breaks: the turn lives on with its tools gone, what it asks the person is lost, and the crew stands still", () => {
  const SECOND = { login: "claudeAgent-second" };
  const moved = (handle: "lead" | "backend", during: "goal" | "wake" | "words" | "piece") => {
    const w = new CrewWorld();
    w.apply(home(lead(), writer("backend")));
    w.press({ ...START, goal: "Add credits" }, OTHER);
    w.quiet();
    w.run("lead");
    if (during !== "goal") w.end("lead");
    w.quiet();
    if (during === "wake") w.run("lead");
    if (during === "words") {
      w.run("lead");
      w.end("lead");
      w.press({ _tag: "message", handle: "lead", text: "Keep it small.", attachments: [] }, PERSON);
      w.quiet();
      w.run("lead");
    }
    if (during === "piece") {
      newTask(w, "backend", "Credits");
      w.start("backend");
    }
    const before = { turns: w.turns(handle).length, controls: w.controls(handle).length };
    w.press(
      { _tag: "jobSave", handle, apply: "fresh" },
      PERSON,
      home(
        handle === "lead" ? { ...lead(), ...SECOND } : lead(),
        writer("backend", handle === "backend" ? SECOND : {}),
      ),
    );
    w.end(handle, { kind: "stopped", by: { kind: "engine" } });
    if (during === "piece") w.checkpoint("backend");
    w.quiet();
    return [
      w.controls(handle).slice(before.controls).includes("Stop"),
      w.turns(handle).slice(before.turns),
      sends(w, handle).at(-1)?.text.includes("Keep it small."),
    ];
  };
  expect({
    goal: moved("lead", "goal"),
    wake: moved("lead", "wake"),
    words: moved("lead", "words"),
    piece: moved("backend", "piece"),
  }).toEqual({
    goal: [true, ["goal"], false],
    wake: [true, ["message"], false],
    words: [true, ["message"], true],
    piece: [true, ["continue"], false],
  });
});
