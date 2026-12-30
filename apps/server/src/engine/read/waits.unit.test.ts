import { expect, it } from "@effect/vitest";
import {
  BootId,
  type ConversationAgent,
  type ItemFrom,
  type Principal,
  ProviderInstanceId,
} from "@t3tools/contracts";

import { SESSION_IDLE_MS } from "../domain/decide.sessions.ts";
import {
  T0,
  atWork,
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
  turnEnded,
} from "../testing/scene.ts";
import { headerOf } from "../wire/EngineWire.ts";

const ben: Principal = { kind: "person", subject: "ben" };
const crew = (held: boolean) => ({
  command: { _tag: "HoldForCrew", held } as const,
  by: { kind: "engine" } as const,
});
const agent: ConversationAgent = {
  instanceId: ProviderInstanceId.make("claude"),
  driver: "claude",
  model: "test-model",
  profile: { kind: "mate" },
};
const boot = {
  _tag: "Recovered",
  bootId: BootId.make("next"),
  cutEffects: [],
  unstartedEffects: [],
} as const;
const limit = (resetsAt: number | null) => signal({ kind: "usage-limit", resetsAt });
const waits = (...steps: Parameters<typeof play>) => headerOf(play(...steps).state).waits;
const bens = (text: string) => ({ command: send(text), by: ben });

// witness: apps/server/src/engine/read/waits.ts | if (state.archived) return → if (false) return
it("RS-WAITS-HELD: Every waiting message says what holds it, whichever came first: the archive before a limit, a limit before the crew, the crew before the work and the messages ahead; breaks: a message an archive holds reads as next in line", () => {
  const archive = { _tag: "Archive" } as const;
  const two = [send("One"), bens("Two")];
  const reset = T0 + 60_000;
  expect(waits([crew(true), ...two])).toEqual([
    { runId: r(1), on: "crew", until: null },
    { runId: r(2), on: "crew", until: null },
  ]);
  for (const steps of [
    [...running, limit(reset), crew(true)],
    [...running, crew(true), limit(reset)],
  ])
    expect(waits([...steps, bens("Two")])).toEqual([{ runId: r(2), on: "limit", until: reset }]);
  expect(waits([...running, bens("Two"), limit(null)])).toEqual([
    { runId: r(2), on: "limit", until: null },
  ]);
  expect(waits([crew(true), ...two, archive])).toEqual([
    { runId: r(1), on: "restore", until: null },
    { runId: r(2), on: "restore", until: null },
  ]);
});

// witness: apps/server/src/engine/read/waits.ts | { ahead: row.ahead } → { ahead: 1 }
it("RS-WAITS-AHEAD: A message behind others counts them in the engine's order, one that goes in the same turn as another waits for what that one waits for, and the first waits for the current work; breaks: the page counts only the bubbles it holds", () => {
  expect(waits([...running, bens("Two"), send("Three"), bens("Four")])).toEqual([
    { runId: r(2), on: "work", until: null },
    { runId: r(3), on: "messages", until: null, ahead: 1 },
    { runId: r(4), on: "messages", until: null, ahead: 2 },
  ]);
  expect(waits([...running, bens("Two"), send("Three"), send("Also")])).toEqual([
    { runId: r(2), on: "work", until: null },
    { runId: r(3), on: "messages", until: null, ahead: 1 },
    { runId: r(4), on: "messages", until: null, ahead: 1 },
  ]);
});

// witness: apps/server/src/engine/domain/decide.queue.ts | ...state.queue.filter((id) => newWorkWaits(state, id)), →
it("RS-WAITS-CUT: New work waits for the work a restart cut, though nothing runs yet; breaks: a task's brief says nothing of why it stands", () => {
  const from: ItemFrom = { kind: "task", taskId: "t1", title: "Paint the shed" } as never;
  const scene = play([...running, atWork(), send("Paint the shed", { from }), boot]);
  expect(headerOf(scene.state).waits).toEqual([{ runId: r(2), on: "work", until: null }]);
});

// witness: apps/server/src/engine/read/waits.ts | return ready && opening(state, run.id) → return opening(state, run.id)
it("RS-WAITS-OPENING: A message let in names its agent only while the agent's session is on its way, a preparation nothing explains says nothing, and one a restart cut says it goes again; breaks: the page guesses why nothing happens", () => {
  expect(waits([send()])).toEqual([]);
  expect(waits([send(), prepared(1)])).toEqual([{ runId: r(1), on: "agent", until: null }]);
  expect(waits([send(), prepared(1), opened(1)])).toEqual([]);
  expect(waits([send(), prepared(1), opened(1), sent(1)])).toEqual([]);
  // A session opened as its person wrote says nothing of a message still being checked.
  const written = play([
    { _tag: "AssignAgent", agent },
    ...running,
    turnEnded,
    fired("session-idle", "s1", T0 + SESSION_IDLE_MS),
    settled("s1", "session.close", { kind: "ok" }),
    { _tag: "PrepareSession" },
    bens("Two"),
  ]).state;
  expect(headerOf(written).waits).toEqual([]);
  expect(waits([prepared(2)], written)).toEqual([{ runId: r(2), on: "agent", until: null }]);
  expect(waits([...running, bens("Two"), boot])).toEqual([
    { runId: r(1), on: "restart", until: null },
    { runId: r(2), on: "work", until: null },
  ]);
});

// witness: apps/server/src/engine/wire/EngineWire.ts | steerTaken: state.session.capabilities.steerTaken === true, → steerTaken: true,
it("RS-PICKUP: The header says whether the session's driver reports what its agent takes; breaks: a page promises a read nobody will ever report", () => {
  const session = (steerTaken?: boolean) =>
    headerOf(
      play([
        send(),
        prepared(1),
        opened(1, { steer: true, ...(steerTaken === undefined ? {} : { steerTaken }) }),
      ]).state,
    ).session?.steerTaken;
  expect([session(true), session(false), session()]).toEqual([true, false, false]);
});
