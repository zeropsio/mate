import { expect, it } from "@effect/vitest";
import { effectId, RequestId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as Conversations from "../Conversations.ts";
import type { Command } from "../domain/command.ts";
import { initialState } from "../domain/state.ts";
import * as EngineSignals from "../EngineSignals.ts";
import { EngineStore, makeEngineStore } from "../store/EngineStore.ts";
import {
  T0,
  conversation,
  drive,
  ended,
  opened,
  prepared,
  r,
  send,
  sent,
  signal,
  sqliteWithEngineTables,
  turn,
} from "../testing/fixtures.ts";
import { readConversationView, readMateTurn } from "./conversationView.ts";

const engine = Conversations.layer().pipe(
  Layer.provideMerge(
    Layer.mergeAll(Layer.effect(EngineStore, makeEngineStore()), EngineSignals.layer),
  ),
  Layer.provideMerge(sqliteWithEngineTables),
);

/** A Claude session, whose long context the engine compacts itself once a turn ended. */
const openedClaude: Command = {
  _tag: "EffectSettled",
  effectId: effectId(r(1), "session.open", 1),
  outcome: {
    kind: "ok",
    value: {
      sessionId: "s1",
      driver: "claudeAgent",
      model: null,
      nativeRef: "native-1",
      capabilities: { steer: false },
    },
  },
};

const endedWith = (run: number, usedTokens: number) =>
  signal({
    kind: "turn-ended",
    turn: turn(run),
    outcome: { kind: "completed" },
    source: "agent",
    context: {
      usedTokens,
      maxTokens: 1_000_000,
      autoCompactWindow: 400_000,
      autoCompactThreshold: 367_000,
    },
  });

// witness: apps/server/src/engine/read/conversationView.ts | json_extract(trigger_json, '$.cause') = 'compaction' → json_extract(trigger_json, '$.cause') = 'compacted'
it.effect(
  "RS33: A conversation's last ended run is its latest turn, never the compaction the engine ran itself after that turn; breaks: every compaction leaves a result nobody can see, so its Mate reads unread for good",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const answered = yield* drive(
        store,
        initialState(conversation),
        [
          send("Stop the thumbnail flashing"),
          prepared(1),
          openedClaude,
          sent(1),
          endedWith(1, 320_000),
        ],
        T0,
      );
      const compacted = yield* drive(
        store,
        answered.state,
        [prepared(2), sent(2), endedWith(2, 90_000)],
        T0 + 60_000,
      );
      expect(compacted.state.runs[r(2)]).toMatchObject({ state: "ended", maintenance: true });
      const view = yield* readConversationView(conversation);
      expect(view?.lastEnded).toMatchObject({ id: r(1), endedAt: T0 });
    }).pipe(Effect.provide(engine)),
);

// witness: apps/server/src/engine/read/conversationView.ts | WHERE c.owner_kind = 'conversation' AND ${sql.in("r.state", WORKING_STATES)}) AS working_since, → WHERE c.owner_kind = 'conversation') AS working_since,
it.effect(
  "RS34: The Mate reads a run working from a conversation's run admission until its turn ended, except while it waits on its person, and none before any run or after the last ended; breaks: zcp puts a dev pool to sleep under a working turn, or never lets a pool sleep once one turn ran",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const running = Effect.map(readMateTurn, (turn) => turn.running);
      const before = yield* running;
      const asked = yield* drive(store, initialState(conversation), [send("Fix the footer")], T0);
      const admitted = yield* running;
      yield* drive(store, asked.state, [prepared(1), opened(1), sent(1), ended(1)], T0 + 1_000);
      const after = yield* running;
      expect({ before, admitted, after }).toStrictEqual({
        before: false,
        admitted: true,
        after: false,
      });
    }).pipe(Effect.provide(engine)),
);

// witness: apps/server/src/engine/read/conversationView.ts | (SELECT MAX(r.ended_at) FROM engine_run r → (SELECT MAX(r.admitted_at) FROM engine_run r
it.effect(
  "RS35: The Mate's turn is dated by its record alone: while a run works, by the newest working run's admission, and with none working or waiting, by the newest run's end, so a restarted server dates it as the last one did; breaks: every Mate restart starts each dev pool's quiet hour again",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const asked = yield* drive(store, initialState(conversation), [send("Fix the footer")], T0);
      const answered = yield* drive(
        store,
        asked.state,
        [prepared(1), opened(1), sent(1), ended(1)],
        T0 + 300_000,
      );
      const settled = yield* readMateTurn;
      yield* drive(store, answered.state, [send("Now the header")], T0 + 600_000);
      const again = yield* readMateTurn;
      expect({ settled, again }).toStrictEqual({
        settled: { running: false, at: T0 + 300_000 },
        again: { running: true, at: T0 + 600_000 },
      });
    }).pipe(Effect.provide(engine)),
);

// witness: apps/server/src/engine/read/conversationView.ts | { kind: "person", opening: true, fromPerson: true, kept: true, ...where }, → { kind: "person", opening: true, fromPerson: true, ...where },
it.effect(
  "RS-ASK-WITHDRAWN: A message its person took back while it waited is no ask of theirs: the conversation's latest ask stays the message before it; breaks: the menu row keeps showing words the person took back",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const working = yield* drive(
        store,
        initialState(conversation),
        [send("Fix the footer"), prepared(1), opened(1), sent(1), send("Keep it short")],
        T0,
      );
      yield* drive(store, working.state, [{ _tag: "Withdraw", runId: r(2) }], T0 + 1_000);
      const view = yield* readConversationView(conversation);
      expect({
        lastPerson: view?.lastPerson?.text,
        latestAsk: view?.latestAsk?.text,
      }).toStrictEqual({ lastPerson: "Fix the footer", latestAsk: "Fix the footer" });
    }).pipe(Effect.provide(engine)),
);

/** The running turn asks the person to approve a command: the run waits on their answer. */
const approvalAsked = signal({
  kind: "request-opened",
  turn: turn(1),
  key: "approve-1",
  ask: { kind: "approval", requestKind: "command", detail: "rm -rf dist" },
});

// witness: apps/server/src/engine/read/conversationView.ts | const WORKING_STATES = ["admitted", "sending", "running"] as const; → const WORKING_STATES = ["admitted", "sending", "running", "waiting"] as const;
it.effect(
  "RS36: A run waiting on its person's answer leaves no turn working, dated from when it began waiting, and the answer that resumes it starts one, dated from its resumption; breaks: a question nobody answers holds every dev pool of the Mate awake for days",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const asked = yield* drive(store, initialState(conversation), [send("Clean the build")], T0);
      const working = yield* drive(
        store,
        asked.state,
        [prepared(1), opened(1), sent(1)],
        T0 + 1_000,
      );
      const waits = yield* drive(store, working.state, [approvalAsked], T0 + 60_000);
      expect(waits.state.runs[r(1)]?.state).toBe("waiting");
      const waiting = yield* readMateTurn;
      const request = Object.keys(waits.state.requests)[0];
      if (request === undefined) return yield* Effect.die("the approval opened no request");
      yield* drive(
        store,
        waits.state,
        [
          {
            _tag: "Answer",
            requestId: RequestId.make(request),
            answer: "accept",
            summary: "Allowed",
          },
        ],
        T0 + 7_200_000,
      );
      const resumed = yield* readMateTurn;
      expect({ waiting, resumed }).toStrictEqual({
        waiting: { running: false, at: T0 + 60_000 },
        resumed: { running: true, at: T0 + 7_200_000 },
      });
    }).pipe(Effect.provide(engine)),
);

// witness: apps/server/src/engine/read/conversationView.ts | : state.runs[activeRun.id]?.stopAsked != null → : state.closing?.reason === "stop"
it.effect(
  "RS-STOP-NEXT: A Stop is in force on the run it was asked of, never on the next run a message starts while the stopped session still closes; breaks: the next turn opens reading Stopping",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const stopping = yield* drive(
        store,
        initialState(conversation),
        [
          send("Fix the footer"),
          prepared(1),
          opened(1),
          sent(1),
          { _tag: "Stop" },
          { _tag: "Stop" },
        ],
        T0,
      );
      expect(stopping.state.closing?.reason).toBe("stop");
      const asked = yield* readConversationView(conversation);
      yield* drive(store, stopping.state, [ended(1), send("Now the header")], T0 + 1_000);
      const next = yield* readConversationView(conversation);
      expect({ asked: asked?.stopping, next: next?.stopping }).toStrictEqual({
        asked: true,
        next: undefined,
      });
    }).pipe(Effect.provide(engine)),
);
