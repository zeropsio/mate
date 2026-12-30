import { expect, it } from "vite-plus/test";
import {
  type ConversationAgent,
  ConversationId,
  effectId,
  ProviderInstanceId,
  wakeId,
} from "@t3tools/contracts";

import { PREPARED_IDLE_MS, SESSION_IDLE_MS } from "./decide.sessions.ts";
import {
  ended,
  fired,
  opened,
  play,
  prepared,
  r,
  running,
  send,
  sent,
  settled,
  signal,
  T,
  T0,
  turnEnded,
} from "../testing/scene.ts";

const conversation = ConversationId.make("mate");

// witness: apps/server/src/engine/domain/decide.sessions.ts | idleMs = SESSION_IDLE_MS → idleMs = 0
it("ED97: A session with nothing to do is closed after its idle time, unless background work keeps it busy or an admission cancels the wait", () => {
  const idle = play([...running, turnEnded]);
  expect(idle.state.wakes[wakeId(conversation, "session-idle", "s1")]?.dueAt).toBe(
    T0 + SESSION_IDLE_MS,
  );
  const busy = play([...running, turnEnded, send("again")]);
  expect(busy.events.filter((e) => e._tag === "WakeCancelled")).toMatchObject([
    { wakeId: wakeId(conversation, "session-idle", "s1") },
  ]);
  const idleFired = fired("session-idle", "s1", T0 + SESSION_IDLE_MS);
  const closed = play([...running, turnEnded, idleFired]);
  expect(closed.effects).toMatchObject([{ kind: "session.close", payload: { reason: "idle" } }]);
  const kept = play([
    ...running,
    turnEnded,
    idleFired,
    settled("s1", "session.close", { kind: "ok", value: { kept: true } }),
  ]);
  expect(kept.state.session?.id).toBe("s1");
  expect(kept.events.map((e) => e._tag)).toEqual(["EffectOutcomeRecorded", "WakeArmed"]);
});

// witness: apps/server/src/engine/domain/decide.ts | return closeSession(b, command.reason); → return closeSession(b, "idle");
it("ED98: Signing out closes the conversation's session", () => {
  const scene = play([...running, turnEnded, { _tag: "CloseSession", reason: "signed-out" }]);
  expect(scene.effects).toMatchObject([
    { kind: "session.close", payload: { reason: "signed-out" } },
  ]);
});

const writing = { _tag: "PrepareSession" } as const;
const agent: ConversationAgent = {
  instanceId: ProviderInstanceId.make("claude"),
  driver: "claude",
  model: "test-model",
  profile: { kind: "mate" },
};
const idleClosed = [
  { _tag: "AssignAgent", agent } as const,
  ...running,
  turnEnded,
  fired("session-idle", "s1", T0 + SESSION_IDLE_MS),
  settled("s1", "session.close", { kind: "ok" }),
];
const at = T0 + SESSION_IDLE_MS;

// witness: apps/server/src/engine/domain/decide.runs.ts | return owner !== undefined && owner.state !== "ended"; → return owner === undefined || owner.state !== "ended";
it("ED-WRITING: Writing after a pause starts the conversation's session before the message is sent, once, and the message goes on it, or on one of its own where that start failed; breaks: the first message after a pause waits for the agent's process to start, or starts a second one.", () => {
  const paused = play(idleClosed).state;
  expect(paused.session).toBeNull();
  const asked = play([{ command: writing, at }], paused);
  expect(asked.effects).toMatchObject([
    { kind: "session.open", runId: null, payload: { runId: null, resume: "native-1" } },
  ]);
  const id = asked.effects[0]!.effectId;
  expect(play([{ command: writing, at }], asked.state).effects).toEqual([]);
  const told = play(
    [
      { command: send("next"), at },
      { command: prepared(2), at },
    ],
    asked.state,
  );
  expect(told.effects).toEqual([]);
  const open = opened(1, { session: "s2" });
  if (open._tag !== "EffectSettled") throw new Error("not a settlement");
  const ready = play([{ command: { ...open, effectId: id }, at }], told.state);
  expect(ready.effects).toMatchObject([
    { kind: "provider.send", payload: { runId: r(2), sessionId: "s2" } },
  ]);
  const failed = { kind: "failed", reason: "It did not start." } as const;
  const own = play(
    [{ command: { _tag: "EffectSettled", effectId: id, outcome: failed }, at }],
    told.state,
  );
  expect(own.effects).toMatchObject([
    { kind: "session.open", effectId: effectId(r(2), "session.open", 1), payload: { runId: r(2) } },
  ]);
});

// witness: apps/server/src/engine/domain/decide.effects.ts | armIdle(b, PREPARED_IDLE_MS); → armIdle(b);
it("ED-WRITINGIDLE: A session started for a message never sent closes after minutes, and writing on keeps it; breaks: every conversation someone began to write in holds an agent's process for half an hour.", () => {
  const asked = play([...idleClosed, { command: writing, at }]);
  const open = opened(1, { session: "s2" });
  if (open._tag !== "EffectSettled") throw new Error("not a settlement");
  const ready = play(
    [{ command: { ...open, effectId: asked.effects[0]!.effectId }, at }],
    asked.state,
  );
  const wake = wakeId(conversation, "session-idle", "s2");
  expect(ready.state.wakes[wake]?.dueAt).toBe(at + PREPARED_IDLE_MS);
  const later = play([{ command: writing, at: at + 90_000 }], ready.state);
  expect(later.effects).toEqual([]);
  expect(later.state.wakes[wake]?.dueAt).toBe(at + 90_000 + PREPARED_IDLE_MS);
  const over = at + 90_000 + PREPARED_IDLE_MS;
  expect(play([fired("session-idle", "s2", over)], later.state).effects).toMatchObject([
    { kind: "session.close", payload: { reason: "idle" } },
  ]);
});

// witness: apps/server/src/engine/domain/decide.runs.ts | if (state.archived || state.heldBy → if (state.heldBy
it("ED-WRITINGNOT: Writing starts nothing in a conversation that never ran, is archived or works already; breaks: an agent's process starts where no message can use it.", () => {
  expect(play([{ _tag: "AssignAgent", agent }, writing]).effects).toEqual([]);
  expect(play([...running, writing]).effects).toEqual([]);
  expect(play([...idleClosed, { _tag: "Archive" }, writing]).effects).toEqual([]);
});

const replaceTools = { _tag: "ReplaceTools" } as const;

// witness: apps/server/src/engine/domain/decide.sessions.ts | reason === "signed-out" && mayKeepBusySession(closing.reason) → reason === "signed-out" && closing.reason === "tools"
it("ED-SIGNOUTBUSY: Signing out closes a busy session even when an idle or tools check keeps it", () => {
  const signOut = { _tag: "CloseSession", reason: "signed-out" } as const;
  for (const check of [fired("session-idle", "s1", T0 + SESSION_IDLE_MS), replaceTools]) {
    const asked = play([...running, turnEnded, check, signOut]);
    expect(asked.effects).toMatchObject([
      { kind: "session.close", payload: { sessionId: "s1", reason: "signed-out" } },
    ]);
    const kept = play(
      [signOut, settled("s1", "session.close", { kind: "ok", value: { kept: true } })],
      asked.state,
    );
    expect(kept.state.closing?.effectId).toBe(asked.effects[0]!.effectId);
    const closed = play([settled("s1", "session.close", { kind: "ok" }, 2)], kept.state);
    expect(closed.state.session).toBeNull();
  }
});

// witness: apps/server/src/engine/domain/decide.sessions.ts | if (b.state.queue.length > 0 || b.state.activeRunId !== null) return; → if (b.state.queue.length > 0) return;
it("ED-TOOLS: Replaced tools close a session at rest at once and a busy one only after its turn ends, never under it", () => {
  const atRest = play([...running, turnEnded, replaceTools]);
  expect(atRest.effects).toMatchObject([{ kind: "session.close", payload: { reason: "tools" } }]);
  const busy = play([...running, replaceTools]);
  expect(busy.effects).toEqual([]);
  expect(busy.state.session?.id).toBe("s1");
  const after = play([...running, replaceTools, turnEnded]);
  expect(after.effects).toMatchObject([{ kind: "session.close", payload: { reason: "tools" } }]);
});

// witness: apps/server/src/engine/domain/decide.runs.ts | (kept || agentOwes(b.state) || isAutoCompaction(run)) → (kept || isAutoCompaction(run))
it("ED-TOOLSWORK: Replaced tools never end the agent's background work: its session stays and the next run goes on it", () => {
  const work = signal({
    kind: "work-upserted",
    work: "w1",
    origin: T(1),
    workKind: "shell",
    status: "running",
    title: "watch",
  });
  const kept = play([...running, work, replaceTools, turnEnded, send("next"), prepared(2)]);
  expect(kept.log.some((e) => e._tag === "SessionClosing")).toBe(false);
  expect(kept.effects).toMatchObject([{ kind: "provider.send" }]);
  expect(kept.state.session?.id).toBe("s1");
});

// witness: apps/server/src/engine/domain/decide.runs.ts | (kept || agentOwes(b.state) || isAutoCompaction(run)) → (kept || agentOwes(b.state))
it("ED-TOOLSCOMPACT: A compaction due when a turn ends on replaced tools compacts that session, which closes for the new tools only after it; breaks: the compaction is stopped unsent and the next ask runs on the uncompacted context.", () => {
  const started = play([...running]).state;
  const claude = { ...started, session: { ...started.session!, driver: "claudeAgent" } };
  const nearCompaction = signal({
    kind: "turn-ended",
    turn: T(1),
    outcome: { kind: "completed" },
    source: "agent",
    context: { usedTokens: 320_000, maxTokens: 1_000_000, autoCompactThreshold: 367_000 },
  });
  const compacting = play([replaceTools, nearCompaction, prepared(2)], claude);
  expect(compacting.effects).toMatchObject([
    { kind: "provider.send", payload: { runId: r(2), sessionId: "s1", text: "/compact" } },
  ]);
  const compacted = play([replaceTools, nearCompaction, prepared(2), sent(2), ended(2)], claude);
  expect(compacted.state.runs[r(2)]?.end).toEqual({ kind: "completed" });
  expect(compacted.effects).toMatchObject([
    { kind: "session.close", payload: { reason: "tools" } },
  ]);
});
