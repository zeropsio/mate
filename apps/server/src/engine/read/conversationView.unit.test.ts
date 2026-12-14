import { expect, it } from "@effect/vitest";
import {
  CommandId,
  crewOwnerId,
  effectId,
  EffectId,
  RequestId,
  type Principal,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";
import { TestClock } from "effect/testing";

import * as Conversations from "../Conversations.ts";
import type { Command } from "../domain/command.ts";
import { initialState } from "../domain/state.ts";
import * as EngineSignals from "../EngineSignals.ts";
import { OwnerDomains } from "../owners.ts";
import { crewDomain, type CrewOwnerCommand } from "../../zerops/crew/engine/CrewOwner.ts";
import { home, writer } from "../../zerops/crew/engine/crewDecideFixture.ts";
import type { CrewState } from "../../zerops/crew/engine/state.ts";
import { EngineStore, makeEngineStore } from "../store/EngineStore.ts";
import {
  T0,
  ana,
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

const crew = crewOwnerId("main");
const ENGINE: Principal = { kind: "engine" };
let crewCommands = 0;
const crewEnvelope = (command: CrewOwnerCommand, principal: Principal) => ({
  commandId: CommandId.make(`crew-${(crewCommands += 1)}`),
  conversationId: crew,
  principal,
  command,
});

/** A crew home applied: the crew asks to tell its crewmate and to make its copy. */
const applied: CrewOwnerCommand = {
  _tag: "Press",
  press: { _tag: "apply" },
  door: { refusal: null },
  home: home(writer("ana")),
};

/** Decides and commits each crew input in turn, as the crew's actor would. */
const driveCrew = Effect.fnUntraced(function* (
  state: CrewState,
  inputs: ReadonlyArray<readonly [CrewOwnerCommand, Principal]>,
  now: number,
) {
  const store = (yield* EngineStore).owner(crewDomain);
  let current = state;
  for (const [command, principal] of inputs) {
    const envelope = crewEnvelope(command, principal);
    ({ state: current } = yield* store.commit({
      envelope,
      decision: crewDomain.decide(current, envelope, now),
      state: current,
      now,
    }));
  }
  return current;
});

/** Every effect the crew asked for and has not recorded, settled as its worker answered it. */
const crewWorkDone = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const asked = yield* sql<{ readonly effect_id: string; readonly kind: string }>`
    SELECT effect_id, kind FROM engine_effect WHERE owner_kind = 'crew' AND state = 'pending'
  `;
  return asked.map(({ effect_id, kind }): readonly [CrewOwnerCommand, Principal] => [
    {
      _tag: "EffectSettled",
      effectId: EffectId.make(effect_id),
      outcome: { kind: "ok", value: kind === "crew.lane.create" ? { _tag: "ready" } : {} },
    },
    ENGINE,
  ]);
});

// witness: apps/server/src/engine/read/conversationView.ts | WHERE f.owner_kind = 'crew' AND → WHERE f.owner_kind = 'conversation' AND
it.effect(
  "RS-CREW-WORK: A crew's own work on a copy reads as a turn working from when the crew asks for it until it records its outcome, with no crewmate's turn running; breaks: a landing pressed after the dev pools slept meets a stopped pool, and only starting the pools by hand gets it through",
  () =>
    Effect.gen(function* () {
      const running = Effect.map(readMateTurn, (turn) => turn.running);
      const before = yield* running;
      const asked = yield* driveCrew(crewDomain.initial(crew), [[applied, ana]], T0);
      const working = yield* running;
      yield* driveCrew(asked, yield* crewWorkDone, T0 + 60_000);
      const after = yield* running;
      expect({ before, working, after }).toStrictEqual({
        before: false,
        working: true,
        after: false,
      });
    }).pipe(Effect.provide(engine)),
);

// witness: apps/server/src/engine/read/conversationView.ts | AND e.type = 'EffectOutcomeRecorded' → AND e.type = 'EffectAsked'
it.effect(
  "RS-CREW-DATED: A crew's work dates the Mate's turn by its record: while in flight by the crew's newest ask, and once every outcome is recorded by the newest of them; breaks: a dev pool sleeps within the hour after a crew worked on it, or each restart starts its quiet hour again",
  () =>
    Effect.gen(function* () {
      const asked = yield* driveCrew(crewDomain.initial(crew), [[applied, ana]], T0);
      const working = yield* readMateTurn;
      yield* driveCrew(asked, yield* crewWorkDone, T0 + 60_000);
      const settled = yield* readMateTurn;
      expect({ working, settled }).toStrictEqual({
        working: { running: true, at: T0 },
        settled: { running: false, at: T0 + 60_000 },
      });
    }).pipe(Effect.provide(engine)),
);

const crewEngine = Conversations.layer().pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      Layer.effect(EngineStore, makeEngineStore()),
      EngineSignals.layer,
      Layer.succeed(OwnerDomains, [crewDomain]),
    ),
  ),
  Layer.provideMerge(sqliteWithEngineTables),
);

// witness: apps/server/src/engine/Conversations.ts | (outboxChanged ? turnMoved : Effect.void) → (outboxChanged ? Effect.void : turnMoved)
it.effect(
  "RS-CREW-RINGS: A crew's ask for work tells the Mate's turn to read again, as a run's start does; breaks: the state file keeps saying nothing works while a landing runs, so no dev pool wakes for it",
  () =>
    Effect.gen(function* () {
      const conversations = yield* Conversations.Conversations;
      const rung = yield* Stream.runHead(conversations.turnChanges).pipe(
        Effect.timeoutOption("1 minute"),
        Effect.map(Option.flatten),
        Effect.forkChild({ startImmediately: true }),
      );
      yield* conversations.owner(crewDomain).ask(crewEnvelope(applied, ana));
      yield* TestClock.adjust("1 minute");
      expect(Option.isSome(yield* Fiber.join(rung))).toBe(true);
    }).pipe(Effect.provide(crewEngine)),
);
