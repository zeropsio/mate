import { expect, it } from "vite-plus/test";
import { ConversationId, wakeId } from "@t3tools/contracts";

import { SESSION_IDLE_MS } from "./decide.sessions.ts";
import {
  fired,
  play,
  prepared,
  running,
  send,
  settled,
  signal,
  T,
  T0,
  turnEnded,
} from "../testing/scene.ts";

const conversation = ConversationId.make("mate");

// witness: apps/server/src/engine/domain/decide.sessions.ts | dueAt: b.now + SESSION_IDLE_MS, → dueAt: b.now,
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

const replaceTools = { _tag: "ReplaceTools" } as const;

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

// witness: apps/server/src/engine/domain/decide.runs.ts | const closeFor = lacks === "tools" && workLives(b.state) ? null : lacks; → const closeFor = lacks;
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
