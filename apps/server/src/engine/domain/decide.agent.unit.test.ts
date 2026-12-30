import { expect, it } from "vite-plus/test";
import { SessionId, type Principal } from "@t3tools/contracts";

import { fold } from "./evolve.ts";
import type { Command } from "./command.ts";
import {
  admittedAgain,
  atWork,
  stop,
  note,
  ended,
  opened,
  play,
  prepared,
  r,
  running,
  send,
  settled,
  signal,
  T,
  turnEnded,
} from "../testing/scene.ts";

const ana: Principal = { kind: "person", subject: "ana" };
const sentTurn = (run: number) =>
  settled(r(run), "provider.send", { kind: "ok", value: { providerTurnId: `t${run}` } });
const sessionClosed = (session = "s1") => settled(session, "session.close", { kind: "ok" });

const agent = {
  instanceId: "claude-ana",
  driver: "claudeAgent",
  model: "opus",
  profile: { kind: "mate" },
} as const;
const assign: Command = { _tag: "AssignAgent", agent };
/** The session opened as asked: the instance and model the engine asked for. */
const openedAs = (
  run: number,
  asked: { readonly instanceId: string; readonly model: string | null },
) =>
  settled(r(run), "session.open", {
    kind: "ok",
    value: {
      sessionId: "s1",
      driver: "claudeAgent",
      model: asked.model,
      nativeRef: "native-1",
      capabilities: { steer: false },
      requestedModel: asked.model,
      instanceId: asked.instanceId,
    },
  });
const generationOf = (steps: ReadonlyArray<Command>) =>
  (play(steps).effects[0]?.payload as { readonly generation?: number } | undefined)?.generation;

// witness: apps/server/src/engine/domain/evolve.ts | model: event.agent.model, → model: state.model,
it("ED87: A conversation given its agent runs that agent's model and opens sessions on its instance", () => {
  const { state, log } = play([assign, send("go")]);
  expect(state.agent).toEqual(agent);
  expect(state.model).toBe("opus");
  expect(log.find((e) => e._tag === "AgentAssigned")).toMatchObject({ agent, by: ana });
  const scene = play([assign, send("go"), prepared(1)]);
  expect(scene.effects[0]).toMatchObject({
    kind: "session.open",
    payload: { instanceId: "claude-ana", driver: "claudeAgent", model: "opus" },
  });
});

// witness: apps/server/src/engine/domain/evolve.ts | (state.agent.instanceId !== event.agent.instanceId || → (state.agent.model !== event.agent.model ||
it("ED88: A conversation given another instance of its driver rotates its session before the next message and opens a fresh native session; a model switch resumes its own", () => {
  const rotated = play([
    assign,
    send("go"),
    prepared(1),
    openedAs(1, { instanceId: "claude-ana", model: "opus" }),
    ended(1),
    { _tag: "AssignAgent", agent: { ...agent, instanceId: "claude-bo" } },
    send("next"),
    prepared(2),
  ]);
  expect(rotated.effects).toMatchObject([{ kind: "session.close", payload: { reason: "model" } }]);
  expect(generationOf([assign, send("go"), prepared(1)])).toBe(1);
  expect(
    generationOf([assign, { _tag: "SwitchModel", model: "sonnet" }, send("go"), prepared(1)]),
  ).toBe(1);
  expect(
    generationOf([
      assign,
      { _tag: "AssignAgent", agent: { ...agent, instanceId: "claude-bo" } },
      send("go"),
      prepared(1),
    ]),
  ).toBe(2);
});

// witness: apps/server/src/engine/domain/evolve.ts | new Set(["model", "settings", "tools", "login"]) → new Set(["settings", "tools", "login"])
it("ED89: A model switch closes the session that does not fit before anything is sent, and the next session opens rotating from it", () => {
  const closing = play([
    ...running,
    turnEnded,
    { _tag: "SwitchModel", model: "opus" },
    send("with opus"),
    prepared(2),
  ]);
  expect(closing.effects).toMatchObject([
    { kind: "session.close", lane: "close", payload: { reason: "model" } },
  ]);
  const next = play([
    ...running,
    turnEnded,
    { _tag: "SwitchModel", model: "opus" },
    send("with opus"),
    prepared(2),
    sessionClosed(),
    opened(2, { session: "s2" }),
  ]);
  expect(next.events.find((e) => e._tag === "SessionOpened")).toMatchObject({ rotatedFrom: "s1" });
});

const mate = {
  instanceId: "claude",
  driver: "claudeAgent",
  model: "opus",
  profile: { kind: "mate" },
} as const;
const choose = (instanceId: string, driver: string, resumes = false): Command => ({
  _tag: "ChooseAgent",
  instanceId,
  driver,
  model: "m2",
  resumes,
});
const started: ReadonlyArray<Command> = [
  { _tag: "AssignAgent", agent: mate },
  send("go"),
  prepared(1),
  opened(1),
  sentTurn(1),
  ended(1),
];

// witness: apps/server/src/engine/domain/decide.settings.ts | if (settings.on !== undefined) chooseAgent → if (settings.on === undefined) chooseAgent
it("ED-SENDSETTINGS: A message that carries the person's agent and mode sets them in its own step, before it is taken, and runs on them; a message refused sets nothing; breaks: the tab set the agent and mode as commands of their own before the message, and a send refused or a tab closed after them left them changed with no message", () => {
  const settings = {
    on: { instanceId: "codex", driver: "codex", model: "m2", resumes: false },
    runtimeMode: "approval-required",
  } as const;
  const taken = play([...started, send("next", { settings })]);
  expect(taken.decision._tag).toBe("Accept");
  expect(taken.state.agent).toMatchObject({ instanceId: "codex", model: "m2" });
  expect(taken.state.runtimeMode).toBe("approval-required");
  const tags = taken.events.map((event) => event._tag);
  expect(tags.indexOf("AgentAssigned")).toBeLessThan(tags.indexOf("ItemOpened"));
  const refused = play([...started, send("  ", { settings })]);
  expect(refused.decision._tag).not.toBe("Accept");
  expect(refused.state.agent?.instanceId).toBe("claude");
});

// witness: apps/server/src/engine/domain/decide.settings.ts | const keepsThread = carried && current.driver === command.driver && command.resumes; → const keepsThread = carried && command.resumes;
it("ED90: Before the conversation starts a person may pick any agent; after it started, another driver, or an instance whose sessions do not resume the old one's, takes it over, and its next run opens a session on a new thread", () => {
  const before = play([
    { _tag: "AssignAgent", agent: mate },
    choose("codex", "codex"),
    send("go"),
    prepared(1),
  ]);
  expect(before.effects).toMatchObject([
    { kind: "session.open", payload: { instanceId: "codex", driver: "codex", model: "m2" } },
  ]);
  expect(before.state.agent?.profile).toEqual({ kind: "mate" });
  expect(before.log.some((e) => e._tag === "ItemOpened" && e.body.kind === "marker")).toBe(false);
  for (const pick of [choose("codex", "codex", true), choose("claude-2", "claudeAgent")]) {
    const taken = play([...started, pick]);
    expect(taken.events).toMatchObject([
      {
        _tag: "AgentAssigned",
        agent: { instanceId: pick._tag === "ChooseAgent" ? pick.instanceId : "" },
        brief: true,
      },
    ]);
    expect(taken.state.threadGeneration).toBe(2);
  }
});

// witness: apps/server/src/engine/domain/evolve.ts | context: newThread ? null : state.context, → context: state.context,
it("ED-THREADGAUGE: An agent that takes the conversation over on a new thread starts with no context reading, while one that resumes the old thread keeps it; breaks: the meter shows the old agent's window as the new agent's, frozen until its first reading", () => {
  const context = { usedTokens: 66_000, maxTokens: 200_000 };
  const read: ReadonlyArray<Command> = [
    ...started.slice(0, -1),
    signal({
      kind: "turn-ended",
      turn: T(1),
      outcome: { kind: "completed" },
      source: "agent",
      context,
    }),
  ];
  expect(play(read).state.context).toEqual(context);
  expect(play([...read, choose("agy", "antigravity")]).state.context).toBeNull();
  expect(play([...read, choose("claude-2", "claudeAgent", true)]).state.context).toEqual(context);
});

const turnEndedOn = (session: string, run: number): Command => ({
  _tag: "ProviderSignals",
  sessionId: SessionId.make(session),
  signals: [{ kind: "turn-ended", turn: T(run), outcome: { kind: "completed" }, source: "agent" }],
});

// witness: apps/server/src/engine/domain/evolve.ts |   const switched = state.lastRunDriver !== null && state.lastRunDriver !== session.driver; →   const switched = state.lastRunDriver !== session.driver;
it("ED-RUNAGENT: Each run records the agent it ran on, its session's driver, and says it switched where the run before it ran on another; the first run and a run on the same agent do not; breaks: a turn's head names the agent it ran on only while the turn before it is loaded", () => {
  const again = play([...started, send("again"), prepared(2), sentTurn(2)]);
  expect([again.state.runs[r(1)]?.agent, again.state.runs[r(2)]?.agent]).toEqual([
    { driver: "claude", switched: false },
    { driver: "claude", switched: false },
  ]);
  const taken = play([
    ...started,
    choose("codex", "codex"),
    send("next"),
    prepared(2),
    sessionClosed(),
    settled(r(2), "session.open", {
      kind: "ok",
      value: {
        sessionId: "s2",
        driver: "codex",
        model: "m2",
        nativeRef: "native-2",
        capabilities: { steer: false },
        requestedModel: "m2",
        instanceId: "codex",
      },
    }),
  ]);
  expect(taken.state.runs[r(2)]?.agent).toEqual({ driver: "codex", switched: true });
});

// witness: apps/server/src/engine/domain/decide.runs.ts | delivery === "delivered" && → delivery === "steered" &&
it("ED137: The agent that takes a started conversation over is sent a brief of the record before the run's message, recorded as context, with each send until a run starts with it and never after; breaks: the new agent starts blind, or every message repeats the brief", () => {
  const taken = [...started, choose("codex", "codex"), send("next"), prepared(2), sessionClosed()];
  expect(play(taken).effects).toMatchObject([
    { kind: "session.open", payload: { instanceId: "codex", generation: 2, brief: true } },
  ]);
  const briefed = [
    ...taken,
    settled(r(2), "session.open", {
      kind: "ok",
      value: {
        sessionId: "s2",
        driver: "codex",
        model: "m2",
        nativeRef: "native-2",
        capabilities: { steer: false },
        requestedModel: "m2",
        instanceId: "codex",
        brief: "Person: go",
      },
    }),
  ];
  const opening = play(briefed);
  expect(opening.events).toContainEqual(
    expect.objectContaining({
      _tag: "ItemOpened",
      body: { kind: "context", notes: ["Person: go"] },
    }),
  );
  expect(opening.effects).toMatchObject([
    { kind: "provider.send", payload: { sessionId: "s2", text: "Person: go\n\nnext" } },
  ]);
  const afterwards = play([
    ...briefed,
    sentTurn(2),
    turnEndedOn("s2", 2),
    send("third"),
    prepared(3),
  ]);
  expect(afterwards.effects).toMatchObject([
    { kind: "provider.send", payload: { sessionId: "s2", text: "third" } },
  ]);
});

// witness: apps/server/src/engine/domain/decide.runs.ts | if (brief === null || brief === "due" || !told.hearsWhere(run)) return text; → if (brief === null || brief === "due" || run.maintenance) return text;
it("ED-COMMAND-BRIEF: A slash command to the agent that takes a conversation over goes alone, and the brief waits for the next message; breaks: Compact context after a switch starts ordinary work, or the new agent never hears what was said before it", () => {
  const compact = [
    ...started,
    choose("codex", "codex"),
    send("/compact"),
    prepared(2),
    sessionClosed(),
    settled(r(2), "session.open", {
      kind: "ok",
      value: {
        sessionId: "s2",
        driver: "codex",
        model: "m2",
        nativeRef: "native-2",
        capabilities: { steer: false },
        requestedModel: "m2",
        instanceId: "codex",
        brief: "Person: go",
      },
    }),
  ];
  expect(play(compact).effects).toMatchObject([{ payload: { text: "/compact" } }]);
  const next = [...compact, sentTurn(2), turnEndedOn("s2", 2), send("next"), prepared(3)];
  expect(play(next).effects).toMatchObject([{ payload: { text: "Person: go\n\nnext" } }]);
});

// witness: apps/server/src/engine/domain/evolve.ts | state.runs[event.runId]?.briefed === true ? "due" → state.runs[event.runId]?.briefed === true ? null
it("ED-UNHEARD-BRIEF: A message that goes again because its agent showed nothing of it takes the brief it went with along; breaks: the agent that takes the conversation over answers it blind", () => {
  const taken = [...started, choose("codex", "codex"), send("next"), prepared(2), sessionClosed()];
  const briefedOpen = settled(r(2), "session.open", {
    kind: "ok",
    value: {
      sessionId: "s2",
      driver: "codex",
      model: "m2",
      nativeRef: "native-2",
      capabilities: { steer: false },
      requestedModel: "m2",
      instanceId: "codex",
      brief: "Person: go",
    },
  });
  const recovered: Command = { _tag: "Recovered", bootId: "boot-2" as never, cutEffects: [] };
  const again = play([...taken, briefedOpen, sentTurn(2), recovered, admittedAgain(2)]);
  expect(again.effects).toMatchObject([{ kind: "session.open", payload: { brief: true } }]);
});

// witness: apps/server/src/engine/domain/decide.settings.ts | keepsThread: true → keepsThread: false
it("ED91: After the conversation started, an instance of its driver whose sessions resume the old one's carries the thread over", () => {
  const steps = [...started, choose("claude-2", "claudeAgent", true), send("next"), prepared(2)];
  const scene = play(steps);
  expect(scene.state.threadGeneration).toBe(1);
  expect(scene.effects).toMatchObject([{ kind: "session.close", payload: { reason: "model" } }]);
  expect(play([...steps, sessionClosed()]).effects).toMatchObject([
    {
      kind: "session.open",
      payload: { instanceId: "claude-2", generation: 1, resume: "native-1", rotateFrom: "s1" },
    },
  ]);
});

// witness: apps/server/src/engine/domain/evolve.ts | if (event.recoverFirst === true) → if (event.recoverFirst === undefined)
it("ED-STOP-CONTEXT: A stopped first prompt without a saved exchange opens a fresh thread with history while an evidenced thread survives a restart", () => {
  const boot: Command = { _tag: "Recovered", bootId: "boot" as never, cutEffects: [] };
  const cut = ended(1, { kind: "interrupted" });
  for (const finish of [
    [boot],
    [cut, boot],
    [stop(), sessionClosed(), boot],
    [signal({ kind: "session-exited", reason: "gone" }), boot],
  ]) {
    const steps = [...running, stop(), ...finish, send("next"), prepared(2)];
    expect(play(steps).effects).toMatchObject([
      {
        kind: "session.open",
        payload: {
          generation: 2,
          resume: null,
          rotateFrom: null,
          brief: true,
          recovery: { runId: r(1) },
        },
      },
    ]);
    const next = [
      ...steps,
      settled(r(2), "session.open", {
        kind: "ok",
        value: {
          sessionId: "s2",
          model: null,
          driver: "claude",
          nativeRef: "new",
          capabilities: { steer: false },
          brief: "",
        },
      }),
    ];
    expect(play(next).effects).toMatchObject([
      { kind: "provider.send", payload: { recovery: { runId: r(1) } } },
    ]);
    expect(play([...next, sentTurn(2)]).events.some((e) => e._tag === "BriefGiven")).toBe(true);
    const refused = settled(r(2), "provider.send", { kind: "failed", reason: "refused" });
    expect(play([...next, refused]).state.recovery?.runId).toBe(r(1));
  }
  const compact = [
    ...running,
    stop(),
    boot,
    send("/compact"),
    prepared(2),
    settled(r(2), "session.open", {
      kind: "ok",
      value: {
        sessionId: "s2",
        model: null,
        driver: "claude",
        nativeRef: "new",
        capabilities: { steer: false },
        brief: "",
      },
    }),
  ];
  expect(play(compact).effects[0]?.payload).not.toHaveProperty("recovery");
  const after = play([...compact, sentTurn(2), turnEndedOn("s2", 2), send("next"), prepared(3)]);
  expect(after.effects).toMatchObject([
    { kind: "provider.send", payload: { recovery: { runId: r(1) } } },
  ]);
  const blank = signal({
    kind: "item-opened",
    turn: T(1),
    key: "a",
    by: { kind: "mate" },
    body: { ...note("a"), text: "" },
  });
  const words = signal({ kind: "item-updated", turn: T(1), key: "a", body: note("a") });
  for (const evidence of [
    [atWork()],
    [blank, words],
    [
      signal({
        kind: "request-opened",
        turn: T(1),
        key: "q",
        ask: { kind: "approval", requestKind: "command", detail: "run" },
      }),
    ],
  ]) {
    expect(play([...running, ...evidence, stop(), cut, boot]).state.threadGeneration).toBe(1);
    expect(
      play([
        ...running,
        ...evidence,
        turnEnded,
        boot,
        send("again"),
        prepared(2),
        opened(2),
        sentTurn(2),
        stop(),
        boot,
      ]).state.threadGeneration,
    ).toBe(1);
  }
  const synthetic = signal({
    kind: "item-closed",
    turn: T(1),
    key: "a",
    body: note("a"),
    synthetic: true,
  });
  expect(play([...running, blank, synthetic, stop(), cut]).state.threadGeneration).toBe(2);
  const folded = play([
    ...running,
    send("first"),
    send("second"),
    turnEnded,
    prepared(3),
    sentTurn(3),
    stop(),
    boot,
  ]);
  expect(folded.state.recovery?.items).toEqual([`${r(2)}/i/1`, `${r(3)}/i/1`]);
});

// witness: apps/server/src/engine/domain/evolve.ts | event._tag === "ItemClosed" && event.primary === undefined → false
it("ED-STOP-LEGACY: A legacy closure that changes a blank note cannot prove the thread was saved; breaks: a restart resumes a missing thread", () => {
  const before = play([
    ...running,
    signal({
      kind: "item-opened",
      turn: T(1),
      key: "a",
      by: { kind: "mate" },
      body: { ...note("a"), text: "" },
    }),
  ]).state;
  const closed = play(
    [signal({ kind: "item-closed", turn: T(1), key: "a", body: note("a"), synthetic: true })],
    before,
  );
  const legacy = closed.events.map((event) => {
    if (event._tag !== "ItemClosed") return event;
    const { primary: _, ...rest } = event;
    return rest;
  });
  const restarted = play(
    [
      stop(),
      { _tag: "Recovered", bootId: "boot" as never, cutEffects: [] },
      send("next"),
      prepared(2),
    ],
    fold(before, legacy),
  );
  expect(restarted.effects).toMatchObject([
    { kind: "session.open", payload: { generation: 2, resume: null } },
  ]);
});
