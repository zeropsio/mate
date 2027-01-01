import { expect, it } from "@effect/vitest";
import {
  BootId,
  requestId,
  itemId,
  MATE_ANSWER_WAIT_MS,
  ConversationId,
  EnvironmentId,
  type EngineCursor,
  CommandId,
  crewOwnerId,
  effectId,
  EffectId,
  RequestId,
  type Principal,
  type RunDraft,
  type TurnHandle,
  wakeId,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";
import { TestClock } from "effect/testing";

import * as Conversations from "../Conversations.ts";
import { makeHeldConversations } from "./heldConversations.ts";
import type { Command, EventDraft } from "../domain/command.ts";
import { initialState } from "../domain/state.ts";
import * as EngineSignals from "../EngineSignals.ts";
import { OwnerDomains } from "../owners.ts";
import { crewDomain, type CrewOwnerCommand } from "../../zerops/crew/engine/CrewOwner.ts";
import { home, writer } from "../../zerops/crew/engine/testing/crewDecideFixture.ts";
import type { CrewState } from "../../zerops/crew/engine/state.ts";
import { EngineStore, makeEngineStore } from "../store/EngineStore.ts";
import {
  T0,
  ana,
  conversation,
  drive,
  envelope,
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
import { limitedAnswer } from "../../zerops/admission/admissionVerdict.ts";
import { conversationRowOf } from "./conversationRow.ts";
import { engineChatOf } from "../../zerops/engineOverview.ts";
import { mateAttentionOf } from "../../zerops/zeropsAttentionValue.ts";
import { mateOverviewOf } from "../../zerops/hqOverview/zeropsHqOverview.ts";
import { emptySummaryOutbox, summaryFrameOf } from "../../zerops/hqOverview/summaryOutbox.ts";
import { KeyLinkUp, linkFrameBytes, MATE_LINK_FRAME_MAX } from "@t3tools/shared/mateLink";
import * as Schema from "effect/Schema";
import * as LiveBus from "../LiveBus.ts";
import { SentWindow } from "../wire/sentWindow.ts";
import { atHead } from "./atHead.ts";
import { headerOf, makeEngineWire } from "../wire/EngineWire.ts";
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

// witness: apps/server/src/engine/read/conversationView.ts | const endedLast = state.endedRuns.findLast( → const endedLast = state.endedRuns.find(
it.effect(
  "RS-ENDEDLAST: A conversation's last ended run is the one that ended last, in its row and its header, though a usage limit's resume queued after it ended before it; breaks: a message that failed after the resume reads as done, and nobody is told",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const step = Effect.fnUntraced(function* (
        from: Effect.Success<ReturnType<typeof drive>>["state"],
        commands: ReadonlyArray<Command>,
        minutes: number,
      ) {
        return (yield* drive(store, from, commands, T0 + minutes * 60_000)).state;
      });
      const limited = yield* step(
        initialState(conversation),
        [
          send("Fix the belts"),
          prepared(1),
          opened(1),
          sent(1),
          signal({ kind: "usage-limit", resetsAt: T0 + 60 * 60_000 }),
          send("Is the stage live?"),
        ],
        0,
      );
      const resumed = yield* step(
        limited,
        [
          { _tag: "WakeFired", wakeId: wakeId(conversation, "usage-resume", r(1)) },
          prepared(3),
          sent(3),
          ended(3),
        ],
        60,
      );
      const failed = yield* step(
        resumed,
        [prepared(2), sent(2), signal({ kind: "session-exited", reason: "exit 137" })],
        61,
      );
      expect((yield* readConversationView(conversation))?.lastEnded?.id).toBe(r(2));
      expect(headerOf(failed)).toMatchObject({ latestRunId: r(2), runStatus: "error" });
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

// witness: apps/server/src/engine/read/conversationView.ts | && !takenBack.includes(id), → || takenBack.includes(id),
it.effect(
  "RS-BACK-LAST: A press or a message taken back before it started is not the conversation's last ended run while another ended: the turn a restart cut, or one that failed, stays it, and one taken back alone still is; breaks: Continue taken back leaves the row at rest, and nothing says the work waits",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const lastAfter = Effect.fnUntraced(function* (commands: ReadonlyArray<Command>) {
        const sql = yield* SqlClient.SqlClient;
        const { state } = yield* drive(store, initialState(conversation), commands, T0);
        const view = yield* readConversationView(conversation);
        expect(headerOf(state).latestRunId).toBe(view?.lastEnded?.id);
        for (const table of ["event", "run", "item", "effect", "request", "wake", "conversation"])
          yield* sql`DELETE FROM ${sql(`engine_${table}`)}`;
        return view?.lastEnded;
      });
      const back: Command = { _tag: "Withdraw", runId: r(2) };
      const begun = [send("Fix the footer"), prepared(1), opened(1), sent(1)];
      const failed = [...begun, signal({ kind: "session-exited", reason: "exit 137" })];
      expect(yield* lastAfter([...failed, send("Try again"), back])).toMatchObject({
        id: r(1),
        end: { kind: "crashed" },
      });
      const cut: ReadonlyArray<Command> = [
        ...begun,
        signal({
          kind: "request-opened",
          key: "q1",
          ask: {
            kind: "question",
            questions: [{ id: "0", question: "Which?" }],
            dismissible: false,
          },
          answerable: true,
        }),
        { _tag: "Recovered", bootId: "boot-2" as never, cutEffects: [] },
      ];
      const press: Command = { _tag: "Send", text: "Continue", continues: r(1) };
      expect(yield* lastAfter([...cut, press, back])).toMatchObject({
        id: r(1),
        end: { kind: "cut-by-restart", continuedBy: null },
      });
      expect(
        yield* lastAfter([send("Fix the footer"), { _tag: "Withdraw", runId: r(1) }]),
      ).toMatchObject({ id: r(1), end: { kind: "stopped" } });
    }).pipe(Effect.provide(engine)),
);

// witness: apps/server/src/engine/read/conversationView.ts | .filter((row) => row.place >= readFrom) → .filter((row) => row.place >= 0)
it.effect(
  "RS-ASK-AGAIN: Messages that go again after a restart are asked where they were first sent, however many: the conversation's latest ask stays the message sent after them; breaks: the menu row names an older message than the last one written",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const working = yield* drive(
        store,
        initialState(conversation),
        [
          send("Fix the footer"),
          prepared(1),
          openedOwnTurns,
          sent(1),
          { _tag: "Steer", runId: r(1), text: "And the docs" },
          // As many as the ask looks through: their copies are all newer rows than the header's.
          ...Array.from({ length: 20 }, (_, part): Command => ({
            _tag: "Steer",
            runId: r(1),
            text: `And part ${part}`,
          })),
        ],
        T0,
      );
      const since = yield* drive(store, working.state, [send("Now the header")], T0 + 1_000);
      const recovered: Command = { _tag: "Recovered", bootId: "boot-2" as never, cutEffects: [] };
      const cut = yield* drive(store, since.state, [recovered], T0 + 2_000);
      expect(cut.state.runs[r(3)]?.personBody).toMatchObject({ text: "And the docs" });
      const view = yield* readConversationView(conversation);
      expect(view?.latestAsk).toMatchObject({ text: "Now the header", at: T0 + 1_000 });
    }).pipe(Effect.provide(engine)),
);

/** A turn the agent opens itself, on a session that takes a message into it. */
const opensItsOwn = signal({
  kind: "turn-started",
  turn: "own" as TurnHandle,
  origin: "self",
  providerTurnId: "own",
});
const itsOwnEnded = signal({
  kind: "turn-ended",
  turn: "own" as TurnHandle,
  outcome: { kind: "completed" },
  source: "agent",
});

// witness: apps/server/src/engine/read/conversationView.ts | AND json_extract(body_json, '$.movedTo') IS NULL AND NOT → AND NOT
it.effect(
  "RS-ASK-MOVED: A message that waited in the agent's own turn and moved out of it, then was taken back, is no ask of its person's; breaks: the menu row names words the person took back",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const before = [send("Fix the footer"), prepared(1), openedOwnTurns, sent(1), ended(1)];
      const waits = [...before, send("And the menu"), opensItsOwn];
      const asked = yield* drive(store, initialState(conversation), waits, T0);
      yield* drive(
        store,
        asked.state,
        [itsOwnEnded, { _tag: "Withdraw", runId: r(3) }],
        T0 + 1_000,
      );
      expect((yield* readConversationView(conversation))?.latestAsk?.text).toBe("Fix the footer");
    }).pipe(Effect.provide(engine)),
);

// witness: apps/server/src/engine/read/conversationView.ts | json_extract(r.trigger_json, '$.itemId') = engine_item.item_id → false
it.effect(
  "RS-ASK-OWNTURN: A message that went into a turn the agent had opened itself is its person's latest ask; breaks: the menu row names the ask before it while the Mate works on this one",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const { state } = yield* drive(
        store,
        initialState(conversation),
        [
          ...[send("Fix the footer"), prepared(1), openedOwnTurns, sent(1), ended(1)],
          ...[send("And the menu"), opensItsOwn, prepared(2)],
        ],
        T0,
      );
      expect(state.runs[r(2)]?.personBody?.delivery.state).toBe("steered");
      expect((yield* readConversationView(conversation))?.latestAsk?.text).toBe("And the menu");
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

/** A helper run `n`'s turn started, still working. */
const helperWorks = (n: number) =>
  signal({
    kind: "work-upserted",
    work: `helper-${n}`,
    origin: turn(n),
    workKind: "helper",
    status: "running",
    title: "Check the build",
  });
/** A background command run `n`'s turn started, still running. */
const commandRuns = (n: number) =>
  signal({
    kind: "work-upserted",
    work: `job-${n}`,
    origin: turn(n),
    workKind: "shell",
    status: "running",
    title: "pnpm test --watch",
  });
/** The Mate's application in these scenes. */
const APP = "app-a";
const aimedAt = (number: number, text: string): Command => ({
  _tag: "Send",
  text,
  from: { kind: "aimed", about: { kind: "change", appId: APP, number } },
});
/** Drafts as numbers: every Draft these scenes name is of `APP`. */
const numbers = (about: ReadonlyArray<RunDraft> | undefined) =>
  about?.map((draft) => (draft.appId === APP ? draft.number : `${draft.appId}#${draft.number}`));

// witness: apps/server/src/engine/read/conversationView.ts |       ...waitedOn.flatMap(({ row }) => (row.run_id === null ? [] : [row.run_id])), →       ...[],
it.effect(
  "RS-ABOUTATWORK: A conversation is about what its runs at work are about: the run on, and each run whose helpers still work, never a run that ended with only a command it left running, which is the Mate's job and keeps nothing working; breaks: Finn's `zcp work`, moved to the background at its timeout, held Draft #1's Accept and read as Finn working after he said it was ready",
  () =>
    Effect.gen(function* () {
      // Each case on a store of its own.
      const about = (first: Command, left: Command) =>
        Effect.gen(function* () {
          const store = yield* EngineStore;
          const started = yield* drive(
            store,
            initialState(conversation),
            [first, prepared(1), opened(1), sent(1), left, ended(1)],
            T0,
          );
          yield* drive(
            store,
            started.state,
            [aimedAt(6, "Hand #6 over"), prepared(2), sent(2), ended(2)],
            T0 + 60_000,
          );
          const view = yield* readConversationView(conversation);
          return { background: view?.background, about: numbers(view?.about) };
        }).pipe(Effect.provide(engine));
      const free = yield* about(send("Run the tests in the background"), helperWorks(1));
      const aimed = yield* about(aimedAt(5, "Check #5's build"), helperWorks(1));
      const command = yield* about(aimedAt(5, "Run #5's tests"), commandRuns(1));
      expect({ free, aimed, command }).toStrictEqual({
        free: { background: "working", about: [] },
        aimed: { background: "working", about: [5] },
        command: { background: "monitoring", about: [] },
      });
    }),
);

// witness: apps/server/src/engine/read/conversationView.ts | AND (state = 'open' OR ${sql.in("item_id", woken)}) → AND state = 'open'
it.effect(
  "RS-WOKENHELPER: A helper that ended and was woken by its own job keeps its Mate working, so Stop can end it, until it ends again or its session closes; breaks: a woken helper worked on under a Mate that read at rest, with no Stop to press",
  () =>
    Effect.gen(function* () {
      const helper = (status: "running" | "completed") =>
        signal({
          kind: "work-upserted",
          work: "helper-1",
          origin: turn(1),
          workKind: "helper",
          status,
          title: "Check the build",
        });
      // Each case on a store of its own.
      const after = (...later: ReadonlyArray<Command>) =>
        Effect.gen(function* () {
          const begun = [send("Look"), prepared(1), opened(1), sent(1)];
          const rested = [helper("running"), helper("completed"), ended(1)];
          yield* drive(
            yield* EngineStore,
            initialState(conversation),
            [...begun, ...rested, ...later],
            T0,
          );
          const view = yield* readConversationView(conversation);
          return [view?.background, view?.work?.map(({ title }) => title)];
        }).pipe(Effect.provide(engine));
      expect({
        rests: yield* after(),
        wakes: yield* after(helper("running")),
        endsAgain: yield* after(helper("running"), helper("completed")),
        gone: yield* after(
          helper("running"),
          signal({ kind: "session-exited", reason: "exit 137" }),
        ),
      }).toStrictEqual({
        rests: [null, undefined],
        wakes: ["working", ["Check the build"]],
        endsAgain: [null, undefined],
        gone: [null, undefined],
      });
    }),
);

// witness: apps/server/src/engine/read/conversationView.ts | AND state != 'ended' AND NOT (${sql.literal(HOUSEKEEPING)}) → AND state != 'ended'
it.effect(
  "RS-HOUSEKEEPING: While the engine compacts a long context itself after a turn, the conversation has no run on and is about nothing: its row reads at rest and its Draft's Accept waits on nothing; breaks: a minute of compaction that showed nothing held Draft #110's Accept and read as its Mate working on it",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const answered = yield* drive(
        store,
        initialState(conversation),
        [
          aimedAt(7, "Rename the merged app"),
          prepared(1),
          openedClaude,
          sent(1),
          endedWith(1, 320_000),
        ],
        T0,
      );
      const compacting = yield* drive(store, answered.state, [prepared(2), sent(2)], T0 + 60_000);
      const view = yield* readConversationView(conversation);
      const row = conversationRowOf(view!, { environmentId: "env-1", epoch: 1 });
      expect({
        compaction: compacting.state.runs[r(2)]?.maintenance,
        on: compacting.state.activeRunId,
        activeRun: view?.activeRun,
        about: numbers(view?.about),
        row: row.state.kind,
        runStatus: row.runStatus,
      }).toStrictEqual({
        compaction: true,
        on: r(2),
        activeRun: null,
        about: [],
        row: "idle",
        runStatus: "ready",
      });
    }).pipe(Effect.provide(engine)),
);

/** A session whose agent opens turns of its own (Claude) and takes steers. */
const openedOwnTurns: Command = {
  _tag: "EffectSettled",
  effectId: effectId(r(1), "session.open", 1),
  outcome: {
    kind: "ok",
    value: {
      sessionId: "s1",
      driver: "claudeAgent",
      model: null,
      nativeRef: "native-1",
      capabilities: { steer: true, selfTurns: true },
    },
  },
};
/** Run 1, aimed at #6, left a background build running as its turn ended. */
const buildLeft = [
  aimedAt(6, "Build #6"),
  prepared(1),
  openedOwnTurns,
  sent(1),
  commandRuns(1),
  ended(1),
];
/** That build finished while no turn of the agent was open. */
const buildDone = signal({
  kind: "work-upserted",
  work: "job-1",
  origin: turn(1),
  workKind: "shell",
  status: "completed",
  title: "pnpm test --watch",
  betweenTurns: true,
});
const ownTurn = signal({
  kind: "turn-started",
  turn: "x1" as TurnHandle,
  origin: "self",
  providerTurnId: "x1",
});
/** The view's `about` after each list of commands, and the ones before it, each on a store of its own. */
const aboutAfter = (...stages: ReadonlyArray<ReadonlyArray<Command>>) =>
  Effect.forEach(stages, (_, index) =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      yield* drive(store, initialState(conversation), stages.slice(0, index + 1).flat(), T0);
      return numbers((yield* readConversationView(conversation))?.about);
    }).pipe(Effect.provide(engine)),
  );

// witness: apps/server/src/engine/read/conversationView.ts |       ...state.reportsDue, →       ...[],
it.effect(
  "RS-ABOUTDUE: A run whose background command finished between its agent's turns is at work from its end until the agent's own turn takes up the result, and that turn works on what the run did; while the command ran, the run's turn over, nothing held it; breaks: a Draft a rework's build is for offers Accept the moment the build finishes, then is being changed again as the agent's turn on it opens",
  () =>
    Effect.gen(function* () {
      expect(yield* aboutAfter(buildLeft, [buildDone], [ownTurn])).toStrictEqual([[], [6], [6]]);
    }),
);

// witness: apps/server/src/engine/read/conversationView.ts |       ...wakesDue.flatMap((wake) => (wake.joins === null ? [] : [wake.joins])), →       ...[],
it.effect(
  "RS-ABOUTWAKE: A run a wake due now goes on from (a restart's continuation) stays at work until that wake's run starts; breaks: a rework cut by a restart offers its Draft's Accept until its continuation runs",
  () =>
    Effect.gen(function* () {
      const recovered: Command = { _tag: "Recovered", bootId: "boot-2" as never, cutEffects: [] };
      const cut = [aimedAt(6, "Fix #6"), prepared(1), opened(1), sent(1), recovered];
      expect(yield* aboutAfter(cut)).toStrictEqual([[6]]);
    }),
);

/** The row's state after each list of commands, and the ones before it, each on a store of its own. */
const rowAfter = (...stages: ReadonlyArray<ReadonlyArray<Command>>) =>
  Effect.forEach(stages, (_, index) =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      yield* drive(store, initialState(conversation), stages.slice(0, index + 1).flat(), T0);
      const view = yield* readConversationView(conversation);
      const row =
        view === undefined
          ? undefined
          : conversationRowOf(view, { environmentId: "env-1", epoch: 1 });
      return row === undefined
        ? undefined
        : {
            kind: row.state.kind,
            about: numbers("about" in row.state ? row.state.about : []),
            ...(row.pause === undefined
              ? {}
              : { pause: { ...row.pause, about: numbers(row.pause.about) } }),
          };
    }).pipe(Effect.provide(engine)),
  );

// witness: apps/server/src/engine/read/conversationView.ts | wasCut(request) → request.dismissible === true
it.effect(
  "RS-CRASHASK: After a crash the row waits for an answer only if the engine asked the question again",
  () =>
    Effect.gen(function* () {
      const question = { id: "0", header: "Plan", question: "Which package manager?", options: [] };
      const afterCrash = (dismissible: boolean) =>
        rowAfter([
          send(),
          prepared(1),
          opened(1),
          sent(1),
          signal({
            kind: "request-opened",
            turn: turn(1),
            key: "q1",
            ask: { kind: "question", questions: [question], dismissible },
          }),
          signal({ kind: "session-exited", reason: "exit 137" }),
        ]);
      expect(yield* afterCrash(false)).toMatchObject([{ kind: "waiting" }]);
      expect(yield* afterCrash(true)).toMatchObject([{ kind: "failed" }]);
    }),
);

// witness: apps/server/src/engine/read/conversationView.ts | ...(row.rev > row.seq ? → ...(row.rev < row.seq ?
it.effect(
  "RS-REOPENED: A question opened again says so, its answer never having reached the agent, and one asked once does not; breaks: HQ takes it for the one it rang for, and nobody hears that the Mate stands on it again",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const asked = signal({
        kind: "request-opened",
        turn: turn(1),
        key: "q1",
        ask: {
          kind: "question",
          questions: [{ id: "0", question: "Which?" }],
          dismissible: false,
        },
        answerable: true,
      });
      const first = yield* drive(
        store,
        initialState(conversation),
        [send("Fix the footer"), prepared(1), opened(1), sent(1), asked],
        T0,
      );
      const open = (yield* readConversationView(conversation))?.openRequests ?? [];
      expect(open).toHaveLength(1);
      expect(open[0]).not.toHaveProperty("reopenedAt");
      const id = open[0]!.id;
      yield* drive(
        store,
        first.state,
        [
          { _tag: "Answer", requestId: id, answer: { answers: { "0": "Both" } }, summary: "Both" },
          {
            _tag: "EffectSettled",
            effectId: effectId(id, "provider.respond", 1),
            outcome: { kind: "failed", reason: "timeout" },
          },
        ],
        T0 + 1_000,
      );
      const again = yield* readConversationView(conversation);
      expect(again?.openRequests).toMatchObject([{ id, reopenedAt: expect.any(Number) }]);
    }).pipe(Effect.provide(engine)),
);

const settledOk = (run: number, kind: string, value: unknown): Command => ({
  _tag: "EffectSettled",
  effectId: effectId(r(run), kind, 1),
  outcome: { kind: "ok", value } as never,
});
const effort = [{ id: "effort", value: "high" }] as const;
/** A session that takes `effort` per turn, on an agent assigned with it. */
const assigned: Command = {
  _tag: "AssignAgent",
  agent: {
    instanceId: "claude-ana",
    driver: "claudeAgent",
    model: "opus",
    options: effort,
    profile: { kind: "mate" },
  },
} as never;
const openedTakingEffort = settledOk(1, "session.open", {
  sessionId: "s1",
  driver: "claudeAgent",
  model: "opus",
  nativeRef: "native-1",
  capabilities: { steer: false, inSessionOptions: ["effort"] },
  requestedModel: "opus",
  instanceId: "claude-ana",
  options: effort,
  runtimeMode: "full-access",
});

// witness: apps/server/src/engine/read/conversationRow.ts |   if (waiting !== undefined) return { kind: "queued", since: waiting.queuedAt, ...aboutOf(view) }; →   if (waiting !== undefined) return { kind: "queued", since: waiting.queuedAt };
it.effect(
  "RS-ROWQUEUED: While a run is admitted or its message is on its way, or a message waits for a session the background work holds, the row says what the runs at work are about, as a running one does: a free message beside an aimed run's finished build, until the agent's own turn takes the build up, and none once the message runs in a turn of its own; a restart's continuation waiting for its session, a message held while an aimed run's job lives; breaks: a Draft the Mate works on offers Accept whenever the conversation's run is not yet running",
  () =>
    Effect.gen(function* () {
      const free = [send("Tidy the README"), prepared(2)];
      // Claude ends the agent's own turn on the build as the message lands, and runs the message
      // in a turn of its own.
      const lands = [
        signal({ kind: "turn-started", turn: turn(2), origin: "engine", providerTurnId: "t2" }),
        sent(2),
      ];
      const filed = yield* rowAfter(buildLeft, [buildDone, ...free], [ownTurn], lands);
      const recovered: Command = { _tag: "Recovered", bootId: "boot-2" as never, cutEffects: [] };
      const restarted = yield* rowAfter(
        [aimedAt(6, "Fix #6"), prepared(1), opened(1), sent(1), commandRuns(1), recovered],
        [{ _tag: "WakeFired", wakeId: wakeId(conversation, "restart-continuation", r(1)) }],
      );
      const held = yield* rowAfter([
        assigned,
        aimedAt(6, "Fix #6"),
        prepared(1),
        openedTakingEffort,
        sent(1),
        send("Tidy the README"),
        { _tag: "SetRuntimeMode", runtimeMode: "approval-required" },
        commandRuns(1),
        ended(1),
        prepared(2),
      ]);
      expect({ filed, restarted, held }).toStrictEqual({
        filed: [
          { kind: "idle", about: [] },
          { kind: "queued", about: [6] },
          { kind: "queued", about: [] },
          { kind: "working", about: [] },
        ],
        restarted: [
          { kind: "working", about: [6] },
          { kind: "queued", about: [6] },
        ],
        held: [{ kind: "queued", about: [] }],
      });
    }),
);

/** Run 1's turn's background work of `workKind`, as the driver reports it. */
const work = (workKind: "shell" | "monitor", status: "running" | "completed") =>
  signal({
    kind: "work-upserted",
    work: `${workKind}-1`,
    origin: turn(1),
    workKind,
    status,
    title: workKind === "monitor" ? "watch the deploy" : "pnpm build",
  });

// witness: apps/server/src/engine/read/conversationView.ts |       ({ body, row }) => body.workKind === "helper" || row.by_kind === "helper", →       () => true,
it.effect(
  "RS-RESULTLATE: A free message's turn works on nothing a result handed into it was for: a watcher an aimed run left keeps no run at work while it watches, and neither it nor a build that run left, finishing in the free turn, makes that turn about the aimed run's Draft; breaks: days after a rework, the watcher it started ends while the person asks for something else, and that turn's head names the rework's merged Draft",
  () =>
    Effect.gen(function* () {
      const left = [
        aimedAt(6, "Ship #6"),
        prepared(1),
        opened(1),
        sent(1),
        work("monitor", "running"),
        ended(1),
      ];
      const free = [
        send("Put it on the Board"),
        prepared(2),
        signal({ kind: "turn-started", turn: turn(2), origin: "engine", providerTurnId: "t2" }),
        sent(2),
      ];
      const watcher = yield* rowAfter(left, free, [work("monitor", "completed")]);
      const build = yield* rowAfter(
        [...left.slice(0, -1), work("shell", "running"), ended(1)],
        free,
        [work("shell", "completed")],
      );
      expect({ watcher, build }).toStrictEqual({
        watcher: [
          { kind: "idle", about: [] },
          { kind: "working", about: [] },
          { kind: "working", about: [] },
        ],
        build: [
          { kind: "idle", about: [] },
          { kind: "working", about: [] },
          { kind: "working", about: [] },
        ],
      });
    }),
);

const RESET = T0 + 3_600_000;
const limit = signal({ kind: "usage-limit", resetsAt: RESET });
/** A rework aimed at #6, at work when it hit a usage limit resetting at `RESET`. */
const reworkPaused = [
  aimedAt(6, "Fix #6"),
  prepared(1),
  opened(1),
  sent(1),
  signal({
    kind: "item-opened",
    turn: turn(1),
    key: "step-1",
    by: { kind: "mate" },
    body: { kind: "note", text: "Reading #6", streaming: true, answer: false },
  }),
  limit,
];

// witness: apps/server/src/engine/read/conversationView.ts | [...usageResumes, ...runs → [...runs
it.effect(
  "RS-ROWPAUSED: While a usage limit pauses the conversation, the row's pause says what the runs its usage wake will resume are about, and when it resets: on every paused row: an aimed rework names its Draft, a free message's run none; breaks: a rework paused for a usage limit offers its Draft's Accept for the hours until it resumes",
  () =>
    Effect.gen(function* () {
      const aimed = yield* rowAfter(reworkPaused);
      const free = yield* rowAfter([
        send("Tidy the README"),
        prepared(1),
        opened(1),
        sent(1),
        limit,
      ]);
      expect({ aimed, free }).toStrictEqual({
        aimed: [{ kind: "paused", about: [], pause: { about: [6], resetsAt: RESET } }],
        free: [{ kind: "paused", about: [], pause: { about: [], resetsAt: RESET } }],
      });
    }),
);

// witness: apps/server/src/engine/read/conversationView.ts |       isUsageWake(wake.kind) && wake.joins !== null && usageWakeResumes(state, wake) →       isUsageWake(wake.kind) && wake.joins !== null
it.effect(
  "RS-PAUSEDNEWER: A person message sent during the pause ends the paused run's claim on its Draft, and its usage wake no longer resumes it, so another Mate's message that run was answering settles at once rather than at the reset; breaks: a Draft reads as waiting on a rework that will never resume, and the asking Mate hears nothing for hours, then a failure",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      yield* drive(store, initialState(conversation), [
        ...reworkPaused,
        send("Something else first"),
      ]);
      const view = yield* readConversationView(conversation);
      const row = conversationRowOf(view!, { environmentId: "env-1", epoch: 1 });
      expect({
        state: row.state,
        pause:
          row.pause === undefined ? undefined : { ...row.pause, about: numbers(row.pause.about) },
        usageResumes: view?.usageResumes,
        answer: limitedAnswer(undefined, undefined, view?.usageResumes?.includes(r(1)) === true),
      }).toStrictEqual({
        state: { kind: "paused" },
        pause: { about: [], resetsAt: RESET },
        usageResumes: undefined,
        answer: "failed",
      });
    }).pipe(Effect.provide(engine)),
);

// witness: apps/server/src/engine/read/conversationView.ts | ...runs.flatMap((run) => (run.state === "queued" ? [run.id] : [])) → ...[]
it.effect(
  "RS-PAUSEQUEUED: A message aimed at a Draft queued during the pause holds that Draft through the pause, as the row's pause says, since it runs once the limit resets; breaks: Ask the Mate to fix #6, sent while the Mate is paused, leaves #6 offering Accept until the reset",
  () =>
    Effect.gen(function* () {
      const freePaused = [send("Tidy the README"), prepared(1), opened(1), sent(1), limit];
      expect(yield* rowAfter([...freePaused, aimedAt(6, "Fix #6 too")])).toStrictEqual([
        { kind: "paused", about: [], pause: { about: [6], resetsAt: RESET } },
      ]);
    }),
);

// witness: apps/server/src/engine/read/conversationView.ts |     const pauseAbout = yield* aboutOf(pauseRuns); →     const pauseAbout = yield* aboutOf(new Set([...pauseRuns, ...atWork]));
it.effect(
  "RS-PAUSEBUILD: A Draft whose aimed run's helper still works while a later free message waits out a usage limit is at work through that helper's work, on the paused row's own about, never on the pause, which names what waits for the reset; breaks: a Draft a helper works on reads as waiting on a resume that is not for it",
  () =>
    Effect.gen(function* () {
      expect(
        yield* rowAfter([
          aimedAt(6, "Build #6"),
          prepared(1),
          opened(1),
          sent(1),
          helperWorks(1),
          ended(1),
          send("Tidy the README"),
          prepared(2),
          sent(2),
          signal({ kind: "turn-started", turn: turn(2), origin: "engine", providerTurnId: "t2" }),
          signal({ kind: "usage-limit", resetsAt: RESET }),
        ]),
      ).toStrictEqual([{ kind: "paused", about: [6], pause: { about: [], resetsAt: RESET } }]);
    }),
);

// witness: apps/server/src/engine/read/conversationView.ts |         !NO_RUN_WAKES.has(wake.kind) && !isUsageWake(wake.kind) && wake.dueAt <= head.updated_at, →         !NO_RUN_WAKES.has(wake.kind) && wake.dueAt <= head.updated_at,
it.effect(
  "RS-PAUSEBOOT: A usage wake come due before it fired (the server was down across the reset) keeps no run at work: a run a person message sent during the pause replaced names nothing; breaks: after a boot past the reset, the rework a newer message replaced names its Draft again until the wake fires",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const { state } = yield* drive(store, initialState(conversation), [
        ...reworkPaused,
        send("Something else first"),
      ]);
      yield* drive(
        store,
        state,
        [{ _tag: "Recovered", bootId: "boot-2" as never, cutEffects: [] }],
        RESET + 60_000,
      );
      expect(numbers((yield* readConversationView(conversation))?.about)).toEqual([]);
    }).pipe(Effect.provide(engine)),
);

// witness: apps/server/src/engine/read/conversationRow.ts |     return { kind: "waiting", on: waits.on, words: askWords(waits.request), ...aboutOf(view) }; →     return { kind: "waiting", on: waits.on, words: askWords(waits.request) };
it.effect(
  "RS-ROWWAITING: While a run waits on the person's approval, the row says what the runs at work are about, as a working one does: the run waiting is still that run at work; breaks: an aimed rework that asks to run a command offers its Draft's Accept until the person answers",
  () =>
    Effect.gen(function* () {
      const ask = { kind: "approval", requestKind: "command", detail: "pnpm build" } as const;
      const waiting = signal({ kind: "request-opened", key: "q1", ask, answerable: true });
      expect(
        yield* rowAfter([aimedAt(6, "Fix #6"), prepared(1), opened(1), sent(1), waiting]),
      ).toStrictEqual([{ kind: "waiting", about: [6] }]);
    }),
);

// witness: apps/server/src/engine/read/conversationView.ts | askedBy: state.runs[on.id]?.askedBy ?? null, → askedBy: on.principal.kind === "crew" ? on.principal.askedBy : null,
it.effect(
  "RS-CR-ASKED-9: The active run shows the asker after a steer even when its original principal still names one",
  () =>
    Effect.gen(function* () {
      const conversations = yield* Conversations.Conversations;
      const by = { kind: "crew", startedBy: "starter", askedBy: "asker" } as const;
      yield* conversations.ask(envelope(send(), { by }));
      for (const command of [prepared(1), openedOwnTurns, sent(1)]) {
        yield* conversations.tell(envelope(command));
      }
      const before = yield* readConversationView(conversation);
      yield* conversations.ask(envelope({ _tag: "Steer", runId: r(1), text: "Check again" }));
      const after = yield* readConversationView(conversation);
      expect([before?.activeRun?.askedBy, after?.activeRun?.askedBy]).toEqual(["asker", null]);
    }).pipe(Effect.provide(engine)),
);

const liveTurn = (n: number) =>
  signal({
    kind: "item-opened",
    key: "step-" + n,
    turn: turn(n),
    by: { kind: "mate" },
    body: { kind: "note", text: "Checking", streaming: true, answer: false },
  });
const boot = (n = 1): Command => ({
  _tag: "Recovered",
  bootId: BootId.make("boot-" + n),
  cutEffects: [],
});
const resume = (n: number): Command => ({
  _tag: "WakeFired",
  wakeId: wakeId(conversation, "restart-continuation", r(n)),
});
const running = [send(), prepared(1), opened(1), sent(1)];
const working = [...running, liveTurn(1)];
const nowWorking = { now: true, until: null };
const environmentId = EnvironmentId.make("env");
const openTab = Effect.gen(function* () {
  const wire = yield* makeEngineWire({ changesBytes: 300 });

  return (epoch: number, after?: EngineCursor) =>
    wire
      .subscribe(
        { protocol: 1, conversationId: conversation, ...(after ? { after } : {}) },
        { epoch, environmentId, subject: "viewer" },
      )
      .pipe(
        Stream.takeUntil((frame) => frame.type === "synchronized"),
        Stream.runCollect,
      );
});
const walk = (...stages: ReadonlyArray<ReadonlyArray<Command>>) =>
  Effect.gen(function* () {
    const store = yield* EngineStore;
    let state = initialState(conversation);
    const answers = [];
    let epoch = 1;
    const open = yield* openTab;
    for (const commands of stages) {
      for (const command of commands) {
        const first = command._tag === "Recovered" ? (yield* open(epoch))[0] : undefined;
        const now = command._tag === "WakeFired" ? state.wakes[command.wakeId]?.dueAt : undefined;
        state = (yield* drive(store, state, [command], now ?? T0)).state;
        if (first instanceof SentWindow) {
          const after = { origin: first.sent.origin, epoch, seq: first.sent.head };
          epoch++;
          const resumed = yield* open(epoch, after);
          const late = (yield* open(epoch))[0];
          if (!(late instanceof SentWindow)) throw new Error("Missing window after restart");
          expect(resumed.find((frame) => frame.type === "changes")?.header).toEqual(
            late.sent.header,
          );
          expect(resumed.at(-1)).toMatchObject({
            type: "synchronized",
            epoch,
            head: state.headSeq,
          });
          expect(late.sent.head).toBe(state.headSeq);
        }
      }
      const view = yield* readConversationView(conversation);
      const row = conversationRowOf(view!, { environmentId, epoch });
      expect(row.revision.seq).toBe(state.headSeq);
      const header = headerOf(state);
      expect(header.stands).toEqual(row.stands);
      answers.push({
        word: row.stands?.says.word,
        by: row.stands?.by,
        runsOn: row.stands?.runsOn,
        may: row.stands?.may.map((choice) => choice.act),
        about: row.stands?.about,
        active: state.activeRunId,
        delivery: state.runs[r(1)]?.personBody?.delivery.state,
      });
    }
    return answers;
  }).pipe(Effect.provide(Layer.merge(engine, LiveBus.layer)));

const readAcrossCommit = Effect.gen(function* () {
  const store = yield* EngineStore;
  const sql = yield* SqlClient.SqlClient;
  const actors = yield* Conversations.Conversations;
  const before = yield* drive(store, initialState(conversation), working);
  const open = yield* openTab;
  const first = (yield* open(1))[0];
  if (!(first instanceof SentWindow)) throw new Error("Missing first window");
  const found = yield* atHead(sql, actors, conversation, (client, state, _, snapshot) =>
    Effect.gen(function* () {
      if (state.headSeq === before.state.headSeq)
        yield* drive(store, state, [approvalAsked, helperWorks(1)]);
      const [row] = yield* client<{
        head_seq: number;
      }>`SELECT head_seq FROM engine_conversation WHERE conversation_id=${conversation}`;
      return { state, head: row?.head_seq, snapshot };
    }),
  );
  expect(found.state.headSeq).toBe(found.head);
  expect(found.snapshot).toBe(true);
  const inside = yield* sql.withTransaction(
    atHead(sql, actors, conversation, (_, state) => Effect.succeed(headerOf(state))),
  );
  expect(inside).toEqual(headerOf(found.state));
  const after = { origin: first.sent.origin, epoch: 1, seq: first.sent.head };
  const resumed = yield* open(2, after);
  expect((yield* open(1, { ...after, epoch: 2 }))[0]).toMatchObject({
    type: "reset",
    reason: "epoch",
  });
  const late = (yield* open(2))[0];
  if (!(late instanceof SentWindow)) throw new Error("Missing second window");
  const changes = resumed.filter((frame) => frame.type === "changes");
  expect(changes[0]?.header).toEqual(late.sent.header);
  expect(changes.slice(0, -1).every((frame) => frame.to === after.seq)).toBe(true);
  expect(changes.at(-1)?.to).toBe(found.head);
  expect(resumed.at(-1)).toMatchObject({ type: "synchronized", epoch: 2, head: late.sent.head });
  expect(late.sent.header).toMatchObject({
    stands: { says: { word: "approval" }, runsOn: nowWorking },
  });
  let current = found.state;
  let attempts = 0;
  const sustained = yield* atHead(
    sql,
    { ...actors, state: () => Effect.succeed(current) },
    conversation,
    (_, state, head, snapshot) =>
      Effect.gen(function* () {
        attempts++;
        if (!snapshot) current = (yield* drive(store, state, [send("Next")])).state;
        return [head?.head_seq, state.headSeq];
      }),
  );
  expect(attempts).toBe(3);
  expect(sustained).toEqual([current.headSeq, current.headSeq]);
  const view = (yield* readConversationView(conversation))!;
  const chat = engineChatOf(view);
  expect(
    mateAttentionOf([chat], undefined, { environmentId, epoch: 2, incarnation: "boot" }),
  ).toMatchObject({ working: 1, waiting: 1 });
  const row = conversationRowOf(view, { environmentId, epoch: 2 });
  const secret = "sk-ant-api03-" + "x".repeat(40);
  const rows = Array.from({ length: 44 }, (_, i) => ({
    ...row,
    conversationId: ConversationId.make("chat-" + i),
    at: row.at + i + 1,
    state: { kind: "idle" as const },
    snippet: secret + "壱".repeat(300),
  }));
  const input = {
    identity: { environmentId, serverVersion: "1.0.0" },
    threads: [chat],
    conversations: [{ ...row, state: { kind: "idle" as const } }, ...rows],
    auth: { available: true, agents: [] },
    crew: undefined,
  };
  const overview = mateOverviewOf(input);
  const crowded = mateOverviewOf({
    ...input,
    conversations: [
      row,
      ...rows.map((each) => ({
        ...each,
        subject: each.snippet,
        state: { kind: "waiting" as const, on: "approval" as const, words: each.snippet },
      })),
    ],
  });
  expect(crowded.conversations).toHaveLength(40);
  expect(crowded.conversations?.some((each) => each.conversationId === conversation)).toBe(true);
  expect(
    linkFrameBytes(
      JSON.stringify({
        type: "values",
        overview: { full: true, overview: crowded, version: Number.MAX_SAFE_INTEGER },
      }),
    ),
  ).toBeLessThanOrEqual(MATE_LINK_FRAME_MAX);
  expect(overview.mainConversation).toBe(conversation);
  expect(overview.conversations?.length).toBeLessThanOrEqual(40);
  expect(overview.conversations?.some((each) => each.conversationId === conversation)).toBe(true);
  const encoded = yield* Schema.encodeEffect(Schema.fromJsonString(KeyLinkUp))({
    type: "values",
    overview: { full: true, overview, version: 1 },
  });
  expect(encoded).not.toContain(secret);
  expect(linkFrameBytes(encoded)).toBeLessThanOrEqual(MATE_LINK_FRAME_MAX);
  const outbox = emptySummaryOutbox();
  summaryFrameOf(overview, outbox, undefined);
  expect(summaryFrameOf({ ...overview, conversations: [row] }, outbox, 1)).toMatchObject({
    full: false,
    sections: { mainConversation: conversation, conversations: [row] },
  });
}).pipe(Effect.provide(Layer.merge(engine, LiveBus.layer)));

// witness: apps/server/src/engine/read/stands.ts | helper || independent → independent
it.effect(
  "RS-INDEPENDENT: A question leaves only independent work running, even if a tab reads before the actor receives the commit",
  () =>
    Effect.gen(function* () {
      yield* readAcrossCommit;
      expect(yield* walk(working, [approvalAsked, send("Next")], [helperWorks(1)])).toMatchObject([
        { word: "working", runsOn: nowWorking },
        { word: "approval", runsOn: null, may: ["approve", "decline", "stop"] },
        { word: "approval", runsOn: nowWorking },
      ]);
      expect(
        yield* walk([
          ...working,
          signal({
            kind: "request-opened",
            key: "choice",
            turn: turn(1),
            ask: {
              kind: "approval",
              requestKind: "command",
              detail: "Compile",
              options: [{ decision: "acceptAlways", label: "Always" }],
            },
          }),
        ]),
      ).toMatchObject([{ word: "approval", may: ["decline", "always", "stop"] }]);
      expect(
        yield* walk([...working, { _tag: "Stop" }, { _tag: "Stop" }], [ended(), send("Next")]),
      ).toMatchObject([
        { word: "stopping", may: [] },
        { word: "starting", may: ["withdraw"] },
      ]);
      expect(yield* walk([{ _tag: "Send", text: "/compact", maintenance: true }])).toMatchObject([
        { word: "starting", may: ["stop"] },
      ]);
      expect(yield* walk([...working, helperWorks(1), ended()])).toMatchObject([
        { word: "helpers", runsOn: nowWorking, may: ["stop"] },
      ]);
      expect(
        yield* walk([...working, signal({ kind: "usage-limit", resetsAt: T0 + 60000 })]),
      ).toMatchObject([
        { word: "paused", runsOn: { now: false, until: "1970-01-12T13:47:40.000Z" } },
      ]);
      expect(
        yield* walk([...working, signal({ kind: "usage-limit", resetsAt: null })]),
      ).toMatchObject([{ word: "paused", runsOn: { now: false, until: null }, may: ["continue"] }]);
      for (const reason of ["expired-login", "not-permitted"] as const) {
        expect(
          yield* walk([
            send(),
            {
              _tag: "EffectSettled",
              effectId: effectId(r(1), "run.prepare", 1),
              outcome: {
                kind: "failed",
                reason,
                refused: true,
                admission: { loginId: "default", reason },
              },
            },
          ]),
        ).toMatchObject([
          { word: reason === "expired-login" ? "signed-out" : "not-yours", runsOn: null },
        ]);
      }
      expect(yield* walk(buildLeft, [buildDone], [ownTurn])).toMatchObject([
        { word: "done", runsOn: null, about: [] },
        { word: "taking-up", runsOn: nowWorking, about: [{ appId: APP, number: 6 }] },
        { word: "working", runsOn: nowWorking },
      ]);
      expect(
        yield* walk([
          ...working,
          helperWorks(1),
          { _tag: "WakeFired", wakeId: wakeId(conversation, "watchdog", r(1)) },
        ]),
      ).toMatchObject([{ word: "silent", runsOn: nowWorking, may: ["stop"] }]);
      expect(
        yield* walk([
          send(),
          {
            _tag: "EffectSettled",
            effectId: effectId(r(1), "run.prepare", 1),
            outcome: {
              kind: "failed",
              reason: "Payment Required: You have exhausted your budget",
              refused: true,
            },
          },
        ]),
      ).toMatchObject([{ word: "out-of-credit", runsOn: null }]);
      expect(yield* walk([...working, commandRuns(1), ended()])).toMatchObject([
        { word: "done", runsOn: null },
      ]);
    }),
);

// witness: apps/server/src/engine/read/stands.ts | if (restart) → if (restart && active !== undefined)
it.effect(
  "RS-RESUMING: A restart keeps work on its Draft through admission until the agent starts",
  () =>
    Effect.gen(function* () {
      expect(
        yield* walk(
          [aimedAt(8, "Check"), ...working.slice(1)],
          [boot()],
          [resume(1)],
          [prepared(2), opened(2), sent(2), liveTurn(2)],
        ),
      ).toMatchObject(
        ["working", "resuming", "resuming", "working"].map((word) => ({
          word,
          runsOn: nowWorking,
          about: [{ appId: APP, number: 8 }],
        })),
      );
    }),
);

// witness: apps/server/src/engine/read/stands.ts | continuesCut(state, wake) → wake.kind === "restart-continuation" && !state.archived
it.effect("RS-CUTSTOP: Archive or Stop suppresses a pending restart before its wake fires", () =>
  Effect.gen(function* () {
    const cut = [...working, boot()];
    expect(yield* walk(cut, [{ _tag: "Archive" }])).toMatchObject([
      {},
      { word: "archived", runsOn: null, may: ["restore"] },
    ]);
    expect(yield* walk(cut, [{ _tag: "Stop", expectTurnId: r(1), waiting: [] }])).toMatchObject([
      {},
      { word: "cut", runsOn: null },
    ]);
  }),
);

// witness: apps/server/src/engine/read/stands.ts | end?.kind === "crashed" → false
it.effect(
  "RS-THIRDCUT: A third cut leaves work interrupted or delivery uncertain, and a question still waits for its answer",
  () =>
    Effect.gen(function* () {
      const again = (n: number) => [
        resume(n - 1),
        prepared(n),
        opened(n),
        sent(n),
        liveTurn(n),
        boot(n),
      ];
      expect(yield* walk([...working, boot(), ...again(2), ...again(3)])).toMatchObject([
        { word: "cut", runsOn: null, may: ["continue"] },
      ]);
      const retry = (n: number): Command[] =>
        [prepared(1), opened(1), sent(1)].map((command, index) => {
          if (command._tag !== "EffectSettled") throw new Error("Missing effect outcome");
          return {
            ...command,
            effectId: effectId(r(1), ["run.prepare", "session.open", "provider.send"][index]!, n),
          };
        });
      expect(
        yield* walk([...running, boot(), ...retry(2), boot(2), ...retry(3), boot(3)]),
      ).toMatchObject([{ word: "failed", delivery: "unknown", runsOn: null }]);
      expect(
        yield* walk([
          ...working,
          signal({
            kind: "request-opened",
            key: "q",
            turn: turn(1),
            ask: {
              kind: "question",
              questions: [{ id: "0", question: "Which?" }],
              dismissible: false,
            },
            answerable: true,
          }),
          boot(),
        ]),
      ).toMatchObject([{ word: "question", may: ["answer", "dismiss"], runsOn: null }]);
    }),
);

// witness: apps/server/src/engine/read/stands.ts | if (queued) → if (queued && !state.heldBy)
it.effect(
  "RS-SUPERSEDE: New words replace the pending continuation while unread words keep their place",
  () =>
    Effect.gen(function* () {
      expect(
        yield* walk(
          [...working, boot(), { _tag: "HoldForCrew", held: true }, send("Next")],
          [resume(1), { _tag: "HoldForCrew", held: false }],
          [prepared(2), opened(2), sent(2), liveTurn(2)],
        ),
      ).toMatchObject([
        { word: "queued", runsOn: null },
        { word: "starting", runsOn: nowWorking },
        { word: "working", runsOn: nowWorking },
      ]);
      expect(
        yield* walk([
          ...running.slice(0, 3),
          {
            _tag: "Recovered",
            bootId: BootId.make("cold"),
            cutEffects: [],
            unstartedEffects: [effectId(r(1), "provider.send", 1)],
          },
        ]),
      ).toMatchObject([{ word: "starting", runsOn: nowWorking }]);
      expect(yield* walk([...running, send("Next"), boot()])).toMatchObject([
        { active: r(1), word: "starting", runsOn: nowWorking },
      ]);
    }),
);

// witness: apps/server/src/engine/read/stands.ts | end.by → null
it.effect(
  "RS-STOPBOOT: A restart after a live Stop preserves who stopped work and offers no automatic continuation",
  () =>
    Effect.gen(function* () {
      expect(
        yield* walk(working, [{ _tag: "Stop", expectTurnId: r(1), waiting: [] }], [boot()]),
      ).toMatchObject([
        { word: "working" },
        { word: "stopping", may: ["stop-again"], runsOn: null },
        { word: "stopped", by: envelope({ _tag: "Stop" }).principal, may: [], runsOn: null },
      ]);
    }),
);

// witness: apps/server/src/engine/read/stands.ts | (last && state.runs[last.id]?.endSource) === "stop-unanswered" → last === undefined
it.effect(
  "RS-STOP-UNANSWERED: A stop its agent did not answer says so where the conversation stands, and any other stop says only that work stopped; breaks: a person reads that their Stop worked while the agent had to be closed",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const { state } = yield* drive(store, initialState(conversation), [
        ...working,
        { _tag: "Stop", expectTurnId: r(1), waiting: [] },
        signal({
          kind: "turn-ended",
          turn: turn(1),
          outcome: { kind: "interrupted" },
          source: "stop-confirmed",
        }),
      ]);
      const run = state.runs[r(1)]!;
      expect(run.end?.kind).toBe("stopped");
      const lineOf = (endSource: typeof run.endSource) =>
        headerOf({ ...state, runs: { ...state.runs, [r(1)]: { ...run, endSource } } }).stands?.says
          .line;
      expect(lineOf("stop-confirmed")).toBe("Work stopped.");
      expect(lineOf("stop-unanswered")).toBe(
        "The agent did not answer the Stop, so its session was closed.",
      );
    }).pipe(Effect.provide(engine)),
);

const attentionOf = (view: NonNullable<Effect.Success<ReturnType<typeof readConversationView>>>) =>
  mateAttentionOf([engineChatOf(view)], undefined, {
    environmentId,
    epoch: 1,
    incarnation: "boot",
  });

const answerNote = {
  kind: "note",
  text:
    "[Guide](https://example.test/private/" +
    "x".repeat(300) +
    ")\n**Ready** password: `sample with spaces`",
  streaming: false,
  answer: true,
} as const;

// witness: apps/server/src/engine/domain/evolve.ts | text: answerPreview(body.text), → text: maskSecrets(body.text).slice(0, 280),
it.effect(
  "RS-DESTINATION: The overview quotes the whole answer as masked plain words before shortening it; breaks: a private download link reaches HQ",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const { state } = yield* drive(store, initialState(conversation), [
        ...running,
        signal({ kind: "item-closed", turn: turn(1), key: "answer", body: answerNote }),
        ended(),
      ]);
      const view = (yield* readConversationView(conversation))!;
      const row = conversationRowOf(view, { environmentId, epoch: 1 });
      const overview = mateOverviewOf({
        identity: { environmentId, serverVersion: "1.0.0" },
        threads: [engineChatOf(view)],
        conversations: [row],
        auth: { available: true, agents: [] },
        crew: undefined,
      });
      const encoded = yield* Schema.encodeEffect(Schema.fromJsonString(KeyLinkUp))({
        type: "values",
        overview: { full: true, overview, version: 1 },
      });
      expect(encoded.includes("/private/")).toBe(false);
      expect(row.snippet).toBe("Guide Ready password: ••••••");
      expect(headerOf(state).stands?.says.line).toBe(row.snippet);
    }).pipe(Effect.provide(engine)),
);

// witness: apps/server/src/zerops/engineOverview.ts | ...(refused && ["not-yours" → ...(false && ["not-yours"
it.effect(
  "RS-PERSONAL: A personal login refusal keeps its sender and leaves shared attention clear; breaks: another person is asked to repair a refused attempt",
  () =>
    Effect.gen(function* () {
      for (const reason of ["expired-login", "not-permitted", "unrecorded"] as const) {
        yield* Effect.gen(function* () {
          const store = yield* EngineStore;
          yield* drive(store, initialState(conversation), [
            send(),
            {
              _tag: "EffectSettled",
              effectId: effectId(r(1), "run.prepare", 1),
              outcome: {
                kind: "failed",
                reason,
                refused: true,
                admission: { loginId: "default", reason },
              },
            },
          ]);
          const view = (yield* readConversationView(conversation))!;
          expect(view.stands).toMatchObject({
            by: ana,
            says: { word: reason === "not-permitted" ? "not-yours" : "signed-out" },
            runsOn: null,
          });
          expect
            .soft(attentionOf(view), reason)
            .toMatchObject(
              reason === "expired-login"
                ? { waiting: 1, questions: [{ kind: "failed" }] }
                : { waiting: 0, questions: [] },
            );
        }).pipe(Effect.provide(engine));
      }
    }),
);

// witness: apps/server/src/zerops/zeropsAttentionValue.ts | chat.finished === undefined ? thread.latestTurn : chat.finished → thread.latestTurn
it.effect(
  "RS-REFUSEDRING: A message refused over whose login it is leaves no finished work in the attention, as a run that failed at work does; breaks: a device rings that the conversation is completed for a message nobody worked on",
  () =>
    Effect.gen(function* () {
      const finished = [];
      for (const reason of ["not-permitted", "unrecorded", "expired-login"] as const) {
        finished.push(
          yield* Effect.gen(function* () {
            const store = yield* EngineStore;
            yield* drive(store, initialState(conversation), [
              send(),
              {
                _tag: "EffectSettled",
                effectId: effectId(r(1), "run.prepare", 1),
                outcome: {
                  kind: "failed",
                  reason,
                  refused: true,
                  admission: { loginId: "default", reason },
                },
              },
            ]);
            const view = (yield* readConversationView(conversation))!;
            return [reason, attentionOf(view).results.length];
          }).pipe(Effect.provide(engine)),
        );
      }
      expect(finished).toEqual([
        ["not-permitted", 0],
        ["unrecorded", 0],
        ["expired-login", 1],
      ]);
    }),
);

// witness: apps/server/src/engine/read/conversationView.ts | NOT IN ('not-permitted', 'unrecorded') → NOT IN ('unrecorded')
it.effect(
  "RS-REFUSEDKEEPS: Work that finished before a refused message stays the conversation's finished work, the same turn at the same time; breaks: a refusal puts out the mark of a result nobody has seen yet",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const refusal = (n: number) => ({
        _tag: "EffectSettled" as const,
        effectId: effectId(r(n), "run.prepare", 1),
        outcome: {
          kind: "failed" as const,
          reason: "not-permitted" as const,
          refused: true as const,
          admission: { loginId: "default", reason: "not-permitted" as const },
        },
      });
      const worked = yield* drive(store, initialState(conversation), [
        ...[send(), prepared(1), opened(1), sent(1), ended(1)],
        ...[send("And the menu"), prepared(2), sent(2), ended(2)],
      ]);
      const before = attentionOf((yield* readConversationView(conversation))!).results;
      yield* drive(
        store,
        worked.state,
        [send("And the docs"), refusal(3), send("Again"), refusal(4)],
        T0 + 60_000,
      );
      const after = attentionOf((yield* readConversationView(conversation))!).results;
      expect(before.map(({ turnId }) => turnId)).toEqual([r(2)]);
      expect(after).toEqual(before);
    }).pipe(Effect.provide(engine)),
);

// witness: apps/server/src/engine/read/conversationView.ts | AND json_extract(end_json, '$.kind') IS NOT 'folded' →
it.effect(
  "RS-REFUSEDFOLD: Messages that waited together and were refused together leave the work before them as the finished one; breaks: the bell rings for a message nobody worked on",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const { state } = yield* drive(store, initialState(conversation), [
        ...[send(), prepared(1), opened(1), sent(1)],
        ...[send("And the menu"), send("And the docs"), ended(1)],
        {
          _tag: "EffectSettled",
          effectId: effectId(r(3), "run.prepare", 1),
          outcome: {
            kind: "failed",
            reason: "not-permitted",
            refused: true,
            admission: { loginId: "default", reason: "not-permitted" },
          },
        },
      ]);
      expect([state.runs[r(2)]?.end?.kind, state.runs[r(3)]?.end?.kind]).toEqual([
        "folded",
        "failed",
      ]);
      const { results } = attentionOf((yield* readConversationView(conversation))!);
      expect(results.map(({ turnId }) => turnId)).toEqual([r(1)]);
    }).pipe(Effect.provide(engine)),
);

// witness: apps/server/src/engine/read/stands.ts | noticeOf(state, last.principal.messageId)?.item.settled !== undefined → false
it.effect(
  "RS-NOTICEEND: A settled notice clears the failure and its retry everywhere; breaks: a merged change still calls for repair",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const message = {
        id: "notice",
        kind: "notice",
        about: {
          appId: APP,
          repo: "web",
          number: 6,
          branch: "change",
          head: "a".repeat(40),
          conflict: { version: 1, paths: ["page.ts"] },
        },
      } as const;
      const failed = yield* drive(store, initialState(conversation), [
        envelope(
          { _tag: "Send", text: "Conflict", from: { kind: "mate", message } },
          { by: { kind: "mate", messageId: message.id, ownerUserId: "owner" } },
        ),
        prepared(1),
        opened(1),
        sent(1),
        signal({
          kind: "turn-ended",
          turn: turn(1),
          source: "agent",
          outcome: { kind: "failed", class: "unknown", words: "Unavailable" },
        }),
      ]);
      expect(headerOf(failed.state).stands?.says.word).toBe("failed");
      const { state } = yield* drive(store, failed.state, [
        { _tag: "RecordSettledNotice", item: { ...message, settled: "merged" } },
      ]);
      const view = (yield* readConversationView(conversation))!;
      const row = conversationRowOf(view, { environmentId, epoch: 1 });
      expect(row.state.kind).toBe("idle");
      expect(row.stands).toEqual(headerOf(state).stands);
      expect(row.stands).toMatchObject({ says: { word: "done" }, may: [] });
      expect(attentionOf(view).waiting).toBe(0);
    }).pipe(Effect.provide(engine)),
);

// witness: apps/server/src/engine/domain/evolve.ts | Object.values(ended.requests) → Object.values(ended.answering)
it.effect(
  "RS-CARDOWNER: An outstanding card keeps its turn and Draft through later turns and replay; breaks: the Board frees the Draft and attention names another turn",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      let { state } = yield* drive(store, initialState(conversation), [
        aimedAt(6, "Build"),
        ...running.slice(1),
        signal({
          kind: "request-opened",
          turn: turn(1),
          key: "vault:1",
          ask: {
            kind: "vault",
            key: "API_KEY",
            scope: { kind: "shared" },
            sensitive: true,
            reason: null,
          },
        }),
        ended(),
      ]);
      const turns = [];
      for (let n = 1; n <= 17; n++) {
        if (n > 1)
          state = (yield* drive(store, state, [send(), prepared(n), sent(n), ended(n)], T0 + n))
            .state;
        if (n === 1 || n === 2 || n === 17) {
          const view = (yield* readConversationView(conversation))!;
          expect
            .soft(view.stands)
            .toMatchObject({ says: { word: "ask" }, about: [{ appId: APP, number: 6 }] });
          turns.push(attentionOf(view).questions[0]?.turnId);
        }
      }
      expect
        .soft(headerOf(yield* store.load(conversation)).stands?.about)
        .toEqual([{ appId: APP, number: 6 }]);
      expect(turns).toEqual([r(1), r(1), r(1)]);
    }).pipe(Effect.provide(engine)),
);

// witness: apps/server/src/engine/read/stands.ts | lastAdmitted(state)?.id → helper?.item.runId
it.effect(
  "RS-HELPERSTOP: Stop for a surviving helper names the latest session turn; breaks: the current tab cannot stop work or a stale tab stops a later turn",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const first = yield* drive(store, initialState(conversation), [
        aimedAt(6, "Build"),
        ...working.slice(1),
        helperWorks(1),
        ended(),
      ]);
      const { state } = yield* drive(
        store,
        first.state,
        [send(), prepared(2), sent(2), ended(2)],
        T0 + 1,
      );
      const stop = (n: number): Command => ({ _tag: "Stop", expectTurnId: r(n), waiting: [] });
      const stale = yield* drive(store, state, [stop(1)]);
      expect(stale.last?.result).toMatchObject({
        _tag: "Rejected",
        rejection: { reason: "run-ended" },
      });
      const current = yield* drive(store, stale.state, [stop(2)]);
      expect(current.state.closing?.reason).toBe("stop");
      expect(headerOf(state).stands).toMatchObject({
        says: { word: "helpers" },
        about: [{ appId: APP, number: 6 }],
        may: [{ act: "stop", basis: r(2) }],
      });
    }).pipe(Effect.provide(engine)),
);

// witness: apps/server/src/engine/domain/evolve.ts | ? { runId: event.runId, text: answerPreview(body.text) } → ? null
it.effect(
  "RS-HISTORYEND: A V1 answer opens with the same masked words in the row and header; breaks: a completed conversation opens as new",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const events: EventDraft[] = [
        { _tag: "HistoryImportStarted", source: { kind: "v1", threadId: conversation }, runs: 1 },
        {
          _tag: "RunImported",
          runId: r(1),
          ordinal: 1,
          trigger: { kind: "imported", from: "v1", turn: "1" },
          principal: { kind: "engine" },
          end: { kind: "completed" },
          source: "agent",
          happenedAt: T0,
          startedAt: T0,
          endedAt: T0,
        },
        {
          _tag: "ItemImported",
          runId: r(1),
          itemId: itemId(r(1), 1),
          by: { kind: "mate" },
          body: answerNote,
          happenedAt: T0,
        },
        { _tag: "HistoryImportEnded", outcome: "complete" },
      ];
      const { state } = yield* store.commit({
        envelope: envelope({ _tag: "V1Import" } as never, { by: { kind: "engine" } }),
        state: initialState(conversation),
        now: T0,
        decision: {
          _tag: "Accept",
          step: {
            events,
            effects: [],
            details: [],
            result: { _tag: "Accepted", seq: events.length },
          },
        },
      });
      const row = conversationRowOf((yield* readConversationView(conversation))!, {
        environmentId,
        epoch: 1,
      });
      expect(row.stands?.says.word).toBe("done");
      expect.soft(headerOf(state).stands?.says.word).toBe("done");
      expect.soft(row.stands?.says.line).toBe("Guide Ready password: ••••••");
      expect(headerOf(state).stands).toEqual(row.stands);
    }).pipe(Effect.provide(engine)),
);

// witness: apps/server/src/engine/read/heldConversations.ts | wait.at + MATE_ANSWER_WAIT_MS → wait.at + MATE_ANSWER_WAIT_MS + 1
it.effect(
  "RS-PEERDAY: A held row stops waiting for another Mate after a day without a commit; breaks: the sidebar and overview keep a wait that the header cleared",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      yield* TestClock.setTime(T0);
      const toolName = "zerops_message_mate";
      const resultText = JSON.stringify({
        message: { id: "ask", to: { projectId: "peer", mateName: "peer" } },
      });
      const { state } = yield* drive(store, initialState(conversation), [
        ...running,
        signal({
          kind: "item-closed",
          key: "call",
          turn: turn(1),
          body: {
            kind: "call",
            step: "tool",
            tool: { name: toolName },
            words: null,
            state: "done",
            endedAt: T0,
            result: { toolName, resultText },
          },
        }),
        ended(),
      ]);
      const held = yield* makeHeldConversations;
      const first = yield* held.open;
      expect(first.views[0]?.stands?.says.word).toBe("waits-mate");
      yield* TestClock.adjust(MATE_ANSWER_WAIT_MS);
      const view = (yield* held.current).views[0]!;
      const row = conversationRowOf(view, { environmentId, epoch: 1 });
      expect(row.stands?.says.word).toBe("done");
      expect(row.awaits).toBeUndefined();
      expect(engineChatOf(view).stands).toEqual(headerOf(state, T0 + MATE_ANSWER_WAIT_MS).stands);
      expect((yield* first.changes)[0]?.stands).toEqual(row.stands);
    }).pipe(Effect.scoped, Effect.provide(engine)),
);

// witness: apps/server/src/engine/read/stands.ts | continuesCut(state, wake) → continuesCut(state, wake) && !asks.some((request) => request.runId === wake.joins)
it.effect(
  "RS-LOSTSTEER: A reopened asynchronous question shows the continuation that its wake admits; breaks: work resumes without a visible Stop",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const answered = yield* drive(store, initialState(conversation), [
        send(),
        prepared(1),
        openedOwnTurns,
        sent(1),
        liveTurn(1),
        signal({
          kind: "request-opened",
          key: "async",
          turn: turn(1),
          ask: {
            kind: "question",
            questions: [{ id: "0", question: "Which?" }],
            dismissible: true,
          },
        }),
        {
          _tag: "Answer",
          requestId: requestId(r(1), 1),
          answer: { answers: { "0": "Both" } },
          summary: "Both",
        },
      ]);
      const cutEffects = Object.keys(answered.state.answering).map((id) => EffectId.make(id));
      expect(cutEffects[0]).toContain("provider.steer");
      const { state } = yield* drive(store, answered.state, [
        { _tag: "Recovered", bootId: BootId.make("boot"), cutEffects },
      ]);
      const wake = state.wakes[wakeId(conversation, "restart-continuation", r(1))]!;
      const resumed = yield* drive(store, state, [resume(1)], wake.dueAt);
      expect(resumed.state.activeRunId).toBe(r(2));
      expect(headerOf(state).stands).toMatchObject({
        says: { word: "question" },
        runsOn: nowWorking,
        may: expect.arrayContaining([{ act: "stop", basis: r(1) }]),
      });
    }).pipe(Effect.provide(engine)),
);
