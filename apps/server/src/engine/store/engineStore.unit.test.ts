import { expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import {
  CommandId,
  RunId,
  ChatImageAttachment,
  ConversationAgent,
  ConversationId,
  effectId,
  itemId,
  requestId,
  type MateMessage,
  type ThreadLease,
  mateMessageItemOf,
} from "@t3tools/contracts";

import { messageKey as messageKeyOf } from "@t3tools/shared/engineItems";
import type { Command, ProviderSignal } from "../domain/command.ts";
import { decide } from "../domain/decide.ts";
import { fold } from "../domain/evolve.ts";
import { initialState, type ConversationState } from "../domain/state.ts";
import {
  T0,
  conversation,
  drive,
  ended,
  envelope,
  legacyCheckNoticePayload,
  opened,
  prepared,
  r,
  send,
  sent,
  signal,
  sqliteWithEngineTables,
  turn,
} from "../testing/fixtures.ts";
import { conversationRowOf } from "../read/conversationRow.ts";
import { readConversationView } from "../read/conversationView.ts";
import { makeRecords } from "../wire/records.ts";
import { Conversations } from "../Conversations.ts";
import { engineLayer } from "../testing/world.ts";
import { conversationDomain } from "../conversationDomain.ts";
import {
  EngineStore,
  REFOLD_SNAPSHOT_EVERY,
  dropOtherSnapshots,
  makeEngineStore,
  ownersToFold,
  snapshotKey,
} from "./EngineStore.ts";
import { makeEngineWorld, mate } from "../testing/pump/engineWorld.ts";
import { prefold } from "./prefold.ts";
import Migration0018 from "./Migrations/0018_EngineSnapshot.ts";
import * as NodeSqliteClient from "../../persistence/NodeSqliteClient.ts";

/** Each engine table's row count, by name. */
const counts = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const tables = yield* sql<{ readonly name: string }>`
    SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'engine%' ORDER BY name
  `;
  const result: Record<string, number> = {};
  for (const { name } of tables) {
    const [row] = yield* sql<{ readonly n: number }>`SELECT count(*) AS n FROM ${sql(name)}`;
    result[name] = row!.n;
  }
  return result;
});

const conversationRow = (id: ConversationId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [row] = yield* sql<{
      readonly head_seq: number;
      readonly snapshot_seq: number | null;
      readonly agent_json: string | null;
    }>`
      SELECT head_seq, agent_json,
        (SELECT seq FROM engine_snapshot WHERE owner_id = conversation_id
          AND key = ${snapshotKey(conversationDomain)}) AS snapshot_seq
      FROM engine_conversation WHERE conversation_id = ${id}
    `;
    return row;
  });

const lease: ThreadLease = {
  alias: "webpool-3",
  pool: "webpool",
  branch: "feat-x",
  repo: "https://hq.example.zerops.app/git/acme/web",
};
const bindLease = envelope({ _tag: "BindLease", lease }, { by: { kind: "engine" } });

/** Run n from the person's message to its turn's end; the first run opens the session. */
const runCycle = (n: number): ReadonlyArray<Command> => [
  send(`message ${n}`),
  prepared(n),
  ...(n === 1 ? [opened(1)] : []),
  sent(n),
  ended(n),
];

// witness: apps/server/src/engine/store/takenTaskHolds.ts | WHERE (json_extract(later.trigger_json, '$.kind') = 'person' → WHERE (1 = 1
it.effect(
  "ES-BRIEFWAKES: An agent that opens its own turn after a refused brief leaves the task unstarted when HQ repeats it",
  () =>
    Effect.gen(function* () {
      const store = yield* makeEngineStore();
      const taskId = "task-7";
      const { state } = yield* drive(store, initialState(conversation), [
        ...runCycle(1),
        { _tag: "Send", text: "Check the menu.", from: { kind: "task", taskId } },
        {
          _tag: "EffectSettled",
          effectId: effectId(r(2), "run.prepare", 1),
          outcome: { kind: "failed", reason: "expired-login", refused: true },
        },
        signal({ kind: "turn-started", turn: turn(3), origin: "self", providerTurnId: "t3" }),
      ]);
      expect(state.runs[r(3)]).toMatchObject({ state: "running", joins: r(2) });
      expect(yield* store.taskTake(taskId, ConversationId.make("elsewhere"))).toBeUndefined();
      expect(yield* store.taskTake(taskId, conversation)).toEqual({
        conversationId: conversation,
        runId: r(2),
        started: false,
      });
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/engine/store/conversationProjections.ts | event.end.kind === "stopped" && state.runs → false && state.runs
it.effect(
  "ES-BACK-CONTINUE: The record of a run a restart cut says again that nothing goes on with it once the Continue its person pressed is taken back, or stopped before it was sent; breaks: every screen says the work goes on, and offers no Continue",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const store = yield* makeEngineStore();
      const question = {
        kind: "question",
        questions: [{ id: "0", question: "Which?" }],
        dismissible: false,
      } as const;
      yield* drive(store, initialState(conversation), [
        send("go"),
        prepared(1),
        opened(1),
        sent(1),
        signal({ kind: "request-opened", key: "q1", ask: question, answerable: true }),
        { _tag: "Recovered", bootId: "boot-2" as never, cutEffects: [] },
        { _tag: "Send", text: "Continue", continues: r(1) },
        { _tag: "Withdraw", runId: r(2) },
        { _tag: "Send", text: "Continue", continues: r(1) },
        { _tag: "Stop" },
      ]);
      const [cut] = yield* sql<{ readonly end_json: string }>`
        SELECT end_json FROM engine_run WHERE run_id = ${r(1)}
      `;
      expect(JSON.parse(cut!.end_json)).toMatchObject({
        kind: "cut-by-restart",
        continuedBy: null,
      });
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/engine/wire/records.ts | sql.withTransaction( → Effect.uninterruptible(
it.effect(
  "ES-CHANGEDWHOLE: What changed since a revision is one read, so a commit made while it runs is wholly in the answer or wholly after it; breaks: a message that commit wrote is passed over and shows only after a reload",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const store = yield* makeEngineStore();
      const { state } = yield* drive(store, initialState(conversation), [
        send("go"),
        prepared(1),
        opened(1),
        sent(1),
      ]);
      const question = {
        kind: "question",
        questions: [{ id: "0", question: "Which?" }],
        dismissible: false,
      } as const;
      let written = false;
      const between = drive(store, state, [
        send("and this"),
        signal({ kind: "request-opened", key: "q1", ask: question, answerable: true }),
      ]).pipe(Effect.andThen(Effect.sync(() => void (written = true))));
      // Forked before the read, so it commits outside the read's own transaction.
      const go = yield* Deferred.make<void>();
      const writing = yield* Effect.forkChild(Deferred.await(go).pipe(Effect.andThen(between)));
      let asked = false;
      const slow = new Proxy(sql, {
        apply: (target, self, args: ReadonlyArray<unknown>) => {
          const statement = Reflect.apply(target as never, self, args) as Effect.Effect<unknown>;
          const words = Array.isArray(args[0]) ? args[0].join("") : "";
          if (asked || !/FROM engine_item .*rev >/.test(words)) return statement;
          return Effect.gen(function* () {
            const rows = yield* statement;
            asked = true;
            yield* Deferred.succeed(go, undefined);
            for (let turns = 0; !written && turns < 1000; turns += 1) yield* Effect.yieldNow;
            return rows;
          });
        },
      });
      const records = yield* makeRecords.pipe(Effect.provideService(SqlClient.SqlClient, slow));
      const changed = yield* records.changedSince(conversation, 0);
      yield* Fiber.join(writing);
      const rows = yield* sql<{ readonly item_id: string; readonly rev: number }>`
        SELECT item_id, rev FROM engine_item WHERE conversation_id = ${conversation}
      `;
      const answered = new Set<string>(changed.items.map((item) => item.id));
      expect(rows.length).toBeGreaterThan(answered.size);
      expect(rows.filter((row) => row.rev <= changed.to && !answered.has(row.item_id))).toEqual([]);
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/engine/store/EngineStore.ts | for (const effect of step.effects) { → for (const effect of step.effects.slice(1)) {
it.effect(
  "ES1: A step's events, its run and item rows and its queued effects are written by one commit; breaks: a run the record shows admitted with no effect queued to carry it never starts",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const store = yield* makeEngineStore();
      const state = initialState(conversation);
      const env = envelope(send("ship it"));
      const decision = decide(state, env, T0);
      const committed = yield* store.commit({ envelope: env, decision, state, now: T0 });
      const result = committed.result;
      const runId = result._tag === "Accepted" ? result.runId : null;
      const itemId = result._tag === "Accepted" ? result.itemId : null;
      const events = yield* sql<{ readonly type: string; readonly command_id: string }>`
        SELECT type, command_id FROM engine_event ORDER BY seq
      `;
      const runs = yield* sql<{ readonly run_id: string; readonly state: string }>`
        SELECT run_id, state FROM engine_run
      `;
      const items = yield* sql<{ readonly item_id: string; readonly kind: string }>`
        SELECT item_id, kind FROM engine_item
      `;
      const effects = yield* sql<{
        readonly effect_id: string;
        readonly run_id: string;
        readonly state: string;
      }>`
        SELECT effect_id, run_id, state FROM engine_effect ORDER BY effect_id
      `;
      const drafts = decision._tag === "Accept" ? decision.step : null;
      expect({ result: result._tag, events, runs, items, effects }).toEqual({
        result: "Accepted",
        events: (drafts?.events ?? []).map((draft) => ({
          type: draft._tag,
          command_id: env.commandId,
        })),
        runs: [{ run_id: runId, state: "admitted" }],
        items: [{ item_id: itemId, kind: "person" }],
        effects: (drafts?.effects ?? [])
          .map((effect) => ({ effect_id: effect.effectId, run_id: runId, state: "pending" }))
          .sort((a, b) => a.effect_id.localeCompare(b.effect_id)),
      });
      expect(effects.length).toBeGreaterThan(0);
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

/** The writes a person's first message makes after its receipt is reserved, each failed by a trigger. */
const failingWrites = [
  { table: "engine_event", on: "INSERT" },
  { table: "engine_run", on: "INSERT" },
  { table: "engine_item", on: "INSERT" },
  { table: "engine_effect", on: "INSERT" },
  { table: "engine_receipt", on: "UPDATE" },
  { table: "engine_conversation", on: "INSERT" },
] as const;

// witness: apps/server/src/engine/store/EngineStore.ts | sql.withTransaction(commitStep(input)) → commitStep(input)
it.effect(
  "ES2: A write that fails anywhere inside a step leaves no receipt, event, run, item, effect or conversation row of it, and the same command then commits whole; breaks: a half-written receipt makes the retry a duplicate and the person's message is lost",
  () =>
    Effect.gen(function* () {
      for (const write of failingWrites) {
        yield* Effect.gen(function* () {
          const sql = yield* SqlClient.SqlClient;
          const store = yield* makeEngineStore();
          const state = initialState(conversation);
          const env = envelope(send(), { id: "send-1" });
          const decision = decide(state, env, T0);
          const before = yield* counts;
          yield* sql.unsafe(
            `CREATE TRIGGER fail_write BEFORE ${write.on} ON ${write.table} ` +
              `BEGIN SELECT RAISE(ABORT, 'fault'); END`,
          );
          const failed = yield* Effect.exit(
            store.commit({ envelope: env, decision, state, now: T0 }),
          );
          expect({ write, failed: failed._tag, rows: yield* counts }).toEqual({
            write,
            failed: "Failure",
            rows: before,
          });

          yield* sql.unsafe(`DROP TRIGGER fail_write`);
          const retried = yield* Effect.exit(
            store.commit({ envelope: env, decision, state, now: T0 }),
          );
          expect({
            write,
            duplicate: Exit.isSuccess(retried) ? retried.value.duplicate : retried._tag,
            events: Exit.isSuccess(retried) ? retried.value.events.length : retried._tag,
          }).toEqual({
            write,
            duplicate: false,
            events: decision._tag === "Accept" ? decision.step.events.length : 0,
          });
        }).pipe(Effect.provide(sqliteWithEngineTables));
      }
    }),
);

// witness: apps/server/src/persistence/NodeSqliteClient.ts | isTransaction: () => connection.isTransaction(), → isTransaction: undefined,
it.effect(
  "ES-ROLLBACK: A step that SQLite rolls back by itself, as on a full disk, fails as a store error and leaves no row of it, and the same command then commits whole; breaks: the failure reaches the conversation as a defect its callers never handle, and the conversation is not reloaded",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const store = yield* makeEngineStore();
      const state = initialState(conversation);
      const env = envelope(send(), { id: "send-1" });
      const decision = decide(state, env, T0);
      const before = yield* counts;
      yield* sql.unsafe(
        `CREATE TRIGGER end_transaction BEFORE INSERT ON engine_event ` +
          `BEGIN SELECT RAISE(ROLLBACK, 'disk full'); END`,
      );
      const failed = yield* Effect.exit(store.commit({ envelope: env, decision, state, now: T0 }));
      const rows = yield* counts;
      yield* sql.unsafe(`DROP TRIGGER end_transaction`);
      const retried = yield* Effect.exit(store.commit({ envelope: env, decision, state, now: T0 }));
      expect({
        failed: Exit.findErrorOption(failed).pipe(Option.map((error) => error._tag)),
        dies: Exit.hasDies(failed),
        rows,
        duplicate: Exit.isSuccess(retried) ? retried.value.duplicate : retried._tag,
      }).toEqual({
        failed: Option.some("EngineStoreError"),
        dies: false,
        rows: before,
        duplicate: false,
      });
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/engine/store/EngineStore.ts | if (reserved.length === 0) { → if (reserved.length < 0) {
it.effect(
  "ES3: A command committed again under its id, accepted or rejected, returns its first answer and writes nothing; breaks: a client's resend sends the message twice",
  () =>
    Effect.gen(function* () {
      const store = yield* makeEngineStore();
      const message = envelope(send("once"), { id: "client-7" });
      const quiet = ConversationId.make("quiet");
      const stop = envelope({ _tag: "Stop" }, { id: "stop-9", conversation: quiet });
      const accepted = yield* drive(store, initialState(conversation), [message]);
      const rejected = yield* drive(store, initialState(quiet), [stop]);
      const before = yield* counts;

      const resend = (env: typeof message, state: ConversationState) =>
        Effect.exit(
          store.commit({ envelope: env, decision: decide(state, env, T0 + 1), state, now: T0 + 1 }),
        ).pipe(
          Effect.map((exit) =>
            Exit.isSuccess(exit)
              ? {
                  result: exit.value.result,
                  duplicate: exit.value.duplicate,
                  events: exit.value.events.length,
                }
              : exit._tag,
          ),
        );
      const messageAgain = yield* resend(message, accepted.state);
      const stopAgain = yield* resend(stop, rejected.state);
      expect({
        firsts: [accepted.last?.result._tag, rejected.last?.result._tag],
        messageAgain,
        stopAgain,
        rows: yield* counts,
      }).toEqual({
        firsts: ["Accepted", "Rejected"],
        messageAgain: { result: accepted.last?.result, duplicate: true, events: 0 },
        stopAgain: { result: rejected.last?.result, duplicate: true, events: 0 },
        rows: before,
      });
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/engine/store/receipts.ts | stored.request_key !== requestKey → false
it.effect(
  "ES-WORDS: Only the same person repeating the same message gets its receipt, even if the route, settings or agent notes change",
  () =>
    Effect.gen(function* () {
      const store = yield* makeEngineStore();
      const picture = ChatImageAttachment.make({
        type: "image",
        id: "upload",
        name: "screen.png",
        mimeType: "image/png",
        sizeBytes: 30,
      });
      const about = { kind: "change", number: 1, appId: "app" } as const;
      const message = {
        _tag: "Send",
        text: "ship",
        into: "auto",
        from: { kind: "aimed", about },
        attachments: [picture],
      } as const;
      const first = envelope(message);
      const { state, last } = yield* drive(store, initialState(conversation), [first]);
      expect(last?.result._tag).toBe("Accepted");
      const before = yield* counts;
      const repeat = (command: Command, principal = first.principal) =>
        drive(store, state, [{ ...first, command, principal }]).pipe(
          Effect.map((step) => step.last?.result),
        );
      const conflict = { _tag: "Rejected", rejection: { reason: "other-words" } };
      expect(yield* repeat(message, { kind: "person", subject: "other" })).toMatchObject(conflict);
      for (const changed of [
        { _tag: "Archive" },
        { ...message, text: "ship it" },
        { ...message, from: { kind: "aimed", about: { ...about, number: 2 } } },
        { ...message, attachments: [{ ...picture, name: "other.png" }] },
        { ...message, attachments: [] },
      ] satisfies Command[])
        expect(yield* repeat(changed)).toMatchObject(conflict);
      expect(
        yield* repeat({
          ...message,
          into: "queue",
          context: ["new"],
          settings: { runtimeMode: "full-access" },
        }),
      ).toEqual(last?.result);
      expect(
        yield* repeat({
          _tag: "Steer",
          runId: r(8),
          text: "ship",
          attachments: [picture],
          about: { appId: "app", number: 1, kind: "change" },
        }),
      ).toEqual(last?.result);
      expect(yield* counts).toEqual(before);
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: packages/shared/src/userAsk.ts | words = words.replace(mention, () => ""); → words = String(words);
it.effect(
  "ES-REPEAT: A message sent again gets its first answer though its picture was uploaded anew and a terminal selection was lost with the page; a notice of the Mate's own delivered again under its id is taken once, whichever way it goes; breaks: the person is told a message changed on its way that the Mate has, and sends it twice",
  () =>
    Effect.gen(function* () {
      const store = yield* makeEngineStore();
      const picture = (id: string) =>
        ChatImageAttachment.make({
          type: "image",
          id,
          name: "screen.png",
          mimeType: "image/png",
          sizeBytes: 30,
        });
      const first = envelope({
        _tag: "Send",
        text: "Why does @terminal-1:3 fail?\n\n<terminal_context>\n- Terminal 1 line 3:\n  3 | exit 1\n</terminal_context>",
        attachments: [picture("upload-1")],
      });
      const taken = yield* drive(store, initialState(conversation), [first]);
      const again = yield* drive(store, taken.state, [
        {
          ...first,
          command: { _tag: "Send", text: "Why does  fail?", attachments: [picture("upload-2")] },
        },
      ]);
      expect(again.last).toMatchObject({ result: taken.last?.result, duplicate: true, events: [] });

      const notice = envelope(send("The build is done"), {
        by: { kind: "crew", startedBy: "author" },
      });
      const told = yield* drive(store, taken.state, [notice]);
      expect(told.last?.result._tag).toBe("Accepted");
      const redelivered = yield* drive(store, told.state, [
        { ...notice, command: { _tag: "Steer", runId: r(1), text: "The build is done" } },
      ]);
      expect(redelivered.last).toMatchObject({
        result: told.last?.result,
        duplicate: true,
        events: [],
      });
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/engine/store/receipts.ts | stored.request_key !== null → true
it.effect(
  "ES-OLDKEY: Old receipts still answer by id, a crew delivery repeats once, and equal messages with separate ids both arrive",
  () =>
    Effect.gen(function* () {
      const store = yield* makeEngineStore();
      const old = envelope(send("first"));
      const first = yield* drive(store, initialState(conversation), [old]);
      const sql = yield* SqlClient.SqlClient;
      yield* sql`UPDATE engine_receipt SET request_key = NULL WHERE command_id = ${old.commandId}`;
      const again = yield* drive(store, first.state, [{ ...old, command: send("edited") }]);
      expect(again.last?.result).toEqual(first.last?.result);
      const second = yield* drive(store, first.state, [send("first")]);
      expect(second.last?.result).toMatchObject({ _tag: "Accepted", runId: r(2) });
      const withdraw = envelope({ _tag: "Withdraw", runId: r(2) });
      const withdrawn = yield* drive(store, second.state, [withdraw]);
      expect(withdrawn.last?.result._tag).toBe("Accepted");
      expect(
        (yield* drive(store, withdrawn.state, [
          { ...withdraw, command: { _tag: "Withdraw", runId: r(1) } },
        ])).last?.result,
      ).toMatchObject({ rejection: { reason: "other-words" } });
      const delivery = envelope(send("work"), { by: { kind: "crew", startedBy: "author" } });
      const crew = yield* drive(store, withdrawn.state, [delivery]);
      expect(crew.last?.result._tag).toBe("Accepted");
      const repeated = yield* drive(store, crew.state, [delivery]);
      expect(repeated.last).toMatchObject({
        result: crew.last?.result,
        duplicate: true,
        events: [],
      });
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/engine/store/receipts.ts | ON CONFLICT DO NOTHING → ON CONFLICT DO UPDATE SET result_json = excluded.result_json
it.effect(
  "ES-IDCLOSED: Settlement or a withdraw of no run closes the message id across boot unless the message already arrived",
  () =>
    Effect.gen(function* () {
      const world = yield* makeEngineWorld({ driver: "claudeAgent" });
      yield* world.boot;
      const caller = { subject: "author", environmentId: "env", epoch: 1 };
      const input = (id: string) => ({
        conversationId: mate,
        commandId: CommandId.make(id),
        protocol: 1,
        text: "ship",
      });
      const late = input("late");
      const early = input("early");
      const wire = (yield* world.engine).wire;
      const pending = envelope(send(late.text), {
        id: late.commandId,
        conversation: mate,
        by: { kind: "person", subject: caller.subject },
      });
      const state = initialState(mate);
      const held = { state, envelope: pending, decision: decide(state, pending, T0), now: T0 };
      expect(held.decision._tag).toBe("Accept");
      expect(yield* wire.receipt(late)).toEqual({ _tag: "None" });
      expect(yield* wire.settle(late, caller)).toEqual({
        _tag: "Settled",
        became: "never_arrived",
        result: null,
      });
      const won = yield* wire.send(early, caller);
      expect(won._tag).toBe("Accepted");
      const legacy = (id: string) => ({
        ...input(id),
        withdraw: true as const,
        runId: RunId.make(id),
      });
      expect(yield* wire.stop(legacy("early"), caller)).toEqual(won);
      expect(yield* wire.stop(legacy("late#next"), caller)).toMatchObject({
        rejection: { reason: "never-arrived" },
      });
      yield* world.kill;
      yield* world.boot;
      const restarted = (yield* world.engine).wire;
      const store = yield* world.within(makeEngineStore());
      expect(yield* store.commit(held)).toMatchObject({
        duplicate: true,
        events: [],
        result: { rejection: { reason: "never-arrived" } },
      });
      for (const id of ["late", "late#next"]) {
        expect(yield* restarted.send(input(id), caller)).toMatchObject({
          rejection: { reason: "never-arrived" },
        });
      }
      const messageKey = messageKeyOf({ text: "ship" });
      expect(
        yield* restarted.settle({ ...early, messageKey: "0".repeat(64) }, caller),
      ).toMatchObject({ became: "refused", result: { rejection: { reason: "other-words" } } });
      expect(
        yield* restarted.settle({ ...early, messageKey }, { ...caller, subject: "other" }),
      ).toMatchObject({ became: "refused", result: { rejection: { reason: "other-words" } } });
      expect(yield* restarted.settle({ ...early, messageKey }, caller)).toEqual({
        _tag: "Settled",
        became: "done",
        result: won,
      });
      for (const id of ["recover:reserved", "signals:reserved"]) {
        expect(yield* restarted.settle(input(id), caller)).toMatchObject({ became: "refused" });
        expect(yield* restarted.send(input(id), caller)).toMatchObject({ _tag: "Rejected" });
        expect(yield* restarted.receipt(input(id))).toEqual({ _tag: "None" });
      }
      expect(yield* world.runs).toHaveLength(1);
    }),
);

// witness: apps/server/src/engine/store/EngineStore.ts | seq: head + index + 1, → seq: head + index + 2,
it.effect(
  "ES4: A conversation's events are numbered without a gap, each conversation on its own, and a rejected command takes no number; breaks: a reader waiting for the missing number stalls the conversation",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const store = yield* makeEngineStore();
      const other = ConversationId.make("other");
      const stop = envelope({ _tag: "Stop", runId: r(9) }, { id: "stop-early" });
      const played = yield* Effect.exit(
        Effect.gen(function* () {
          const first = yield* drive(store, initialState(conversation), [send()]);
          const refused = yield* drive(store, first.state, [stop]);
          const mate = yield* drive(store, refused.state, [
            prepared(1),
            opened(1),
            sent(1),
            ended(1),
            send("again"),
          ]);
          yield* drive(store, initialState(other), [envelope(send(), { conversation: other })]);
          return { refused: refused.last?.result._tag, head: mate.state.headSeq };
        }),
      );
      const rows = yield* sql<{
        readonly conversation_id: string;
        readonly seq: number;
        readonly command_id: string;
      }>`
        SELECT conversation_id, seq, command_id FROM engine_event ORDER BY gseq
      `;
      const seqs = (id: ConversationId) =>
        rows.filter((row) => row.conversation_id === id).map((row) => row.seq);
      const numbered = (id: ConversationId) => seqs(id).map((_, index) => index + 1);
      const heads = {
        mate: (yield* conversationRow(conversation))?.head_seq,
        other: (yield* conversationRow(other))?.head_seq,
      };
      expect({
        played: Exit.isSuccess(played) ? played.value.refused : played._tag,
        mate: seqs(conversation),
        other: seqs(other),
        heads,
        stopEvents: rows.filter((row) => row.command_id === stop.commandId).length,
      }).toEqual({
        played: "Rejected",
        mate: numbered(conversation),
        other: numbered(other),
        heads: { mate: seqs(conversation).length, other: seqs(other).length },
        stopEvents: 0,
      });
      expect(seqs(other).length).toBeGreaterThan(0);
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/engine/store/EngineStore.ts | if (owner !== undefined || moved === 1) → if (true)
it.effect(
  "ES-WRITTENONLY: Writing in a conversation nobody has sent to yet is accepted and leaves no conversation behind; its first message makes it; breaks: a message begun and dropped stands in everybody's menu as an empty New thread",
  () =>
    Effect.gen(function* () {
      const store = yield* makeEngineStore();
      const { state } = yield* drive(store, initialState(conversation), [
        { _tag: "PrepareSession" },
      ]);
      const written = yield* conversationRow(conversation);
      yield* drive(store, state, [send("first")]);
      const sentTo = yield* conversationRow(conversation);
      expect({ written, sentTo: sentTo !== undefined }).toEqual({
        written: undefined,
        sentTo: true,
      });
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/engine/store/EngineStore.ts | if (head !== state.headSeq) { → if (false) {
it.effect(
  "ES5: A commit from a state older than the stored head is refused and writes nothing, so the actor reloads; breaks: two writers interleave their events",
  () =>
    Effect.gen(function* () {
      const store = yield* makeEngineStore();
      const { state: older } = yield* drive(store, initialState(conversation), [send("first")]);
      const current = yield* drive(store, older, [bindLease]);
      const before = yield* counts;
      // Another writer's step from the state before the lease was bound.
      const env = envelope(
        { _tag: "BindLease", lease: { ...lease, alias: "webpool-4" } },
        { by: { kind: "engine" } },
      );
      const late = yield* Effect.exit(
        store.commit({ envelope: env, decision: decide(older, env, T0), state: older, now: T0 }),
      );
      expect({
        late: late._tag,
        rows: yield* counts,
        loaded: yield* store.load(conversation),
      }).toEqual({ late: "Failure", rows: before, loaded: current.state });
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/engine/store/EngineStore.ts | VALUES (${owner}, ${key}, ${state.headSeq}, ${jsonText(state)}) → VALUES (${owner}, ${key}, ${state.headSeq}, ${jsonText({ ...state, leases: undefined })})
it.effect(
  "ES6: A conversation loads from its snapshot and the events after it to the same state as a fold of its whole record, its lease included; breaks: after a restart the conversation is not the one its record holds",
  () =>
    Effect.gen(function* () {
      const store = yield* makeEngineStore();
      let state = (yield* drive(store, initialState(conversation), [bindLease])).state;
      const compared: Array<{
        readonly loaded: ConversationState;
        readonly folded: ConversationState;
        readonly actor: ConversationState;
      }> = [];
      let tailFolds = 0;
      for (let n = 1; n <= 60 && tailFolds === 0; n++) {
        for (const command of runCycle(n)) {
          state = (yield* drive(store, state, [command])).state;
          const row = yield* conversationRow(conversation);
          if (row?.snapshot_seq == null) continue;
          if (row.snapshot_seq < row.head_seq) tailFolds++;
          // A restart: a new store reads the conversation from its record alone.
          const loaded = yield* (yield* makeEngineStore()).load(conversation);
          const folded = fold(initialState(conversation), yield* store.events(conversation, 0));
          compared.push({ loaded, folded, actor: state });
        }
      }
      const loaded = compared.map((each) => each.loaded);
      expect({
        tailFolds: tailFolds > 0,
        leases: state.leases,
        loaded,
        loadedAgain: loaded,
      }).toEqual({
        tailFolds: true,
        leases: [{ lease, taskId: null }],
        loaded: compared.map((each) => each.folded),
        loadedAgain: compared.map((each) => each.actor),
      });
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/engine/store/EngineStore.ts | SELECT state_json FROM engine_snapshot WHERE owner_id = ${owner} AND key = ${key} → SELECT state_json FROM engine_snapshot WHERE owner_id = ${owner}
it.effect(
  "ES7: A snapshot written under another state shape or epoch is never read: the conversation is folded from its record; breaks: a release that changes the state's shape loads its conversations wrong",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const store = yield* makeEngineStore();
      const { state } = yield* drive(store, initialState(conversation), [
        bindLease,
        ...runCycle(1),
      ]);
      // An older build's snapshot at the head: it knew no lease.
      const { leases: _leases, ...older } = state;
      yield* sql`DELETE FROM engine_snapshot`;
      yield* sql`
        INSERT INTO engine_snapshot (owner_id, key, seq, state_json)
        VALUES (${conversation}, 'another-shape/hash-keyed', ${state.headSeq}, ${JSON.stringify(older)})
      `;
      const loaded = yield* (yield* makeEngineStore()).load(conversation);
      expect({ leases: loaded.leases, loaded }).toEqual({
        leases: [{ lease, taskId: null }],
        loaded: fold(initialState(conversation), yield* store.events(conversation, 0)),
      });
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

const decodeAgent = Schema.decodeUnknownSync(Schema.fromJsonString(ConversationAgent));

// witness: apps/server/src/engine/store/EngineStore.ts | const agent = json(domain.rowAgent(next)); → const agent = json(domain.rowAgent(state));
it.effect(
  "ES8: The conversation's row names the agent it belongs to, as the boot and the usage watch read it; breaks: after a restart the conversation's agent is unknown and its usage unwatched",
  () =>
    Effect.gen(function* () {
      const store = yield* makeEngineStore();
      const agent = {
        instanceId: "codex-bo",
        driver: "codex",
        model: "gpt-5",
        profile: { kind: "crewmate", id: "c1", name: "Bo" },
      } as const;
      yield* drive(store, initialState(conversation), [{ _tag: "AssignAgent", agent }]);
      const row = yield* conversationRow(conversation);
      const stored = row?.agent_json == null ? null : decodeAgent(row.agent_json);
      expect(stored).toEqual(agent);
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/engine/store/EngineStore.ts | if (unreadable._tag === "Failure") { → if (false) {
it.effect(
  "ES9: A step whose event this build cannot encode (a driver's call state the contracts do not know) is refused as invalid-signal, writing only its receipt, and the conversation still loads; breaks: one unreadable event makes the conversation unloadable for good",
  () =>
    Effect.gen(function* () {
      const store = yield* makeEngineStore();
      const running = yield* drive(store, initialState(conversation), [
        send("go"),
        prepared(1),
        opened(1),
        sent(1),
      ]);
      const before = yield* counts;
      // The bridge's item status `cut` passed through as a call state this build does not know.
      const body = {
        kind: "call",
        step: "build",
        tool: { name: "Bash" },
        words: null,
        state: "cut",
        endedAt: null,
      };
      const env = envelope(
        signal({
          kind: "item-opened",
          turn: turn(1),
          key: "k1",
          by: { kind: "mate" },
          body: body as never,
        }),
        { by: { kind: "engine" } },
      );
      const refused = yield* Effect.exit(
        store.commit({
          envelope: env,
          decision: decide(running.state, env, T0),
          state: running.state,
          now: T0,
        }),
      );
      const reloaded = yield* Effect.exit((yield* makeEngineStore()).load(conversation));
      const result = Exit.isSuccess(refused) ? refused.value.result : null;
      expect({
        refused: Exit.isSuccess(refused) ? refused.value.result._tag : refused._tag,
        reason: result?._tag === "Rejected" ? result.rejection.reason : null,
        rows: yield* counts,
        reloaded: Exit.isSuccess(reloaded) ? reloaded.value : reloaded._tag,
      }).toEqual({
        refused: "Rejected",
        reason: "invalid-signal",
        rows: { ...before, engine_receipt: before.engine_receipt! + 1 },
        reloaded: running.state,
      });
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/engine/wire/records.ts | OR (kind = 'note' AND json_extract(body_json, '$.card') IS NOT NULL) → OR (kind = 'note' AND json_extract(body_json, '$.card') IS NULL)
it.effect(
  "ES10: A conversation's window carries the crew card that opened each run it holds, ended or not, beside the person's messages; breaks: a crewmate's conversation opens on a finished turn with no task, and its card drops in above it on Show work",
  () =>
    Effect.gen(function* () {
      const store = yield* makeEngineStore();
      const card = {
        kind: "task",
        taskId: "task-1",
        number: 1,
        title: "Build the page",
        why: "A form and a list.",
        doneWhen: null,
        links: [],
      } as const;
      yield* drive(store, initialState(conversation), [
        { _tag: "Send", text: "Build the page", card },
        prepared(1),
        opened(1),
        sent(1),
        ended(1),
        send("and the list"),
        prepared(2),
        sent(2),
        ended(2),
      ]);
      const records = yield* makeRecords;
      const narrow = yield* records.windowsOf(conversation, [r(1), r(2)]);
      const shown = narrow([r(1), r(2)], { oldestOrdinal: 1, earlier: false });
      expect(
        shown.items.map((item) => ({
          run: item.runId,
          kind: item.kind,
          card: item.kind === "note" ? (item.card?.title ?? null) : null,
        })),
      ).toEqual([
        { run: r(1), kind: "note", card: "Build the page" },
        { run: r(2), kind: "person", card: null },
      ]);
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/engine/wire/records.ts | json_extract(body_json, '$.answer') = 1 → json_extract(body_json, '$.answer') = 2
it.effect(
  "ES-PLAN: A conversation's window carries every plan its ended runs proposed as the agent's message, whatever it said after them, and leaves out the marker of a step list; breaks: a plan the person is to answer is gone from the chat once its run ends",
  () =>
    Effect.gen(function* () {
      const store = yield* makeEngineStore();
      const item = (key: string, body: object) =>
        [
          { kind: "item-opened", turn: turn(1), key, by: { kind: "mate" }, body },
          { kind: "item-closed", key, body },
        ] as unknown as ReadonlyArray<ProviderSignal>;
      const note = (text: string, answer: boolean) => ({
        kind: "note",
        text,
        streaming: false,
        answer,
      });
      const marker = (reason: string) => ({ kind: "marker", marker: { kind: "plan", reason } });
      yield* drive(store, initialState(conversation), [
        send("Plan it"),
        prepared(1),
        opened(1),
        sent(1),
        signal(
          ...item("first", note("# Plan: dark mode", true)),
          ...item("steps", marker("Two steps left")),
          ...item("plan", note("# Plan: footer", true)),
          ...item("words", note("Tell me what to change.", false)),
          ...item("last", note("Shall I begin?", false)),
        ),
        ended(1),
      ]);
      const records = yield* makeRecords;
      const window = yield* records.windowsOf(conversation, [r(1)]);
      const { items } = window([r(1)], { oldestOrdinal: 1, earlier: false });
      const notes = items.flatMap((each) => (each.kind === "note" ? [each] : []));
      expect(notes.map((each) => [each.text.slice(0, 17), each.answer])).toEqual([
        ["# Plan: dark mode", true],
        ["# Plan: footer", true],
        ["Shall I begin?", false],
      ]);
      expect(items.some((each) => each.kind === "marker")).toBe(false);
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/engine/wire/records.ts | const ofRequest = new Set([...asked, ...pins].map((row) => row.item_id)); → const ofRequest = new Set(asked.map((row) => row.item_id));
it.effect(
  "ES-PINNED: A conversation's window keeps a pinned item in view though the run it belongs to is outside the window, as it keeps the card of a live crew run; breaks: a live crew run's card and its Stop hide behind Load earlier turns",
  () =>
    Effect.gen(function* () {
      const store = yield* makeEngineStore();
      yield* drive(store, initialState(conversation), [
        send("Plan it"),
        prepared(1),
        opened(1),
        sent(1),
        ended(1),
        send("and go"),
        prepared(2),
        sent(2),
        ended(2),
      ]);
      const records = yield* makeRecords;
      const both = yield* records.windowsOf(conversation, [r(1), r(2)]);
      const card = both([r(1), r(2)], { oldestOrdinal: 1, earlier: false }).items.find(
        (item) => item.runId === r(1),
      )!.id;
      const narrow = yield* records.windowsOf(conversation, [r(2)], [card]);
      const shown = narrow([r(2)], { oldestOrdinal: 2, earlier: true });
      expect(shown.items.map((item) => [item.runId, item.kind])).toEqual([
        [r(1), "person"],
        [r(2), "person"],
      ]);
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/engine/wire/records.ts | holds.has(wokeFor.get(item.id) ?? ""))) || → false)) ||
it.effect(
  "ES-WOKE: A conversation's window carries the background work whose end woke a run it holds, with the call that started it, though the run that sent it is ended; breaks: a woken run's card quotes what woke it seconds after the conversation opens, pushing what is under it",
  () =>
    Effect.gen(function* () {
      const store = yield* makeEngineStore();
      const work = (status: "running" | "completed") =>
        signal({
          kind: "work-upserted",
          work: "w-tests",
          origin: turn(1),
          workKind: "shell",
          status,
          title: "Run the tests",
          call: "k-bash",
        });
      yield* drive(store, initialState(conversation), [
        send("Run the tests"),
        prepared(1),
        opened(1),
        sent(1),
        signal({
          kind: "item-opened",
          turn: turn(1),
          key: "k-bash",
          by: { kind: "mate" },
          body: {
            kind: "call",
            step: "command",
            tool: { name: "Bash" },
            words: null,
            state: "running",
            endedAt: null,
          },
        }),
        work("running"),
        ended(1),
        work("completed"),
        signal({
          kind: "turn-started",
          turn: "bg" as never,
          origin: "self",
          providerTurnId: "bg",
          wokenBy: ["w-tests"],
        }),
      ]);
      const records = yield* makeRecords;
      const window = yield* records.windowsOf(conversation, [r(1), r(2)]);
      const shown = window([r(1), r(2)], { oldestOrdinal: 1, earlier: false });
      expect(shown.items.map((item) => [item.runId, item.kind])).toEqual([
        [r(1), "person"],
        [r(1), "call"],
        [r(1), "work"],
      ]);
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/engine/wire/records.ts | alive.has(item.id) || → false ||
it.effect(
  "ES-LIVE-JOBS: While a run works, its conversation's window carries every background job still running and each one that ended since the run began, with the calls that started them, though an ended run sent them, and none that ended before; breaks: the band under the working card draws its jobs only now and then after a reload, as a read of the run that sent them happens to land",
  () =>
    Effect.gen(function* () {
      const store = yield* makeEngineStore();
      const call = (key: string) =>
        signal({
          kind: "item-opened",
          turn: turn(1),
          key,
          by: { kind: "mate" },
          body: {
            kind: "call",
            step: "command",
            tool: { name: "Bash" },
            words: null,
            state: "running",
            endedAt: null,
          },
        });
      const job = (work: string, status: "running" | "completed") =>
        signal({
          kind: "work-upserted",
          work,
          origin: turn(1),
          workKind: "shell",
          status,
          title: work,
          call: `call-${work}`,
        });
      yield* drive(store, initialState(conversation), [
        send("Serve it and build it"),
        prepared(1),
        opened(1),
        sent(1),
        ...["serve", "build", "lint"].flatMap((work) => [
          call(`call-${work}`),
          job(work, "running"),
        ]),
        ended(1),
        job("lint", "completed"),
        send("and the list"),
        prepared(2),
        sent(2),
        job("build", "completed"),
      ]);
      const records = yield* makeRecords;
      const window = yield* records.windowsOf(conversation, [r(1), r(2)]);
      const shown = window([r(1), r(2)], { oldestOrdinal: 1, earlier: false });
      expect(
        shown.items.map((item) => [item.runId, item.kind === "work" ? item.work : item.kind]),
      ).toEqual([
        [r(1), "person"],
        [r(1), "call"],
        [r(1), "serve"],
        [r(1), "call"],
        [r(1), "build"],
        [r(2), "person"],
      ]);
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/engine/domain/decide.send.ts | const from = command.from ?? TYPED; → const from = command.from?.kind === "mate" && command.from.message.kind === "notice" ? TYPED : (command.from ?? TYPED);
it.effect(
  "ES11: A conflict notice opens one visible notice item and one repair turn after the active turn ends, even when HQ repeats it; breaks: the author waits on a Mate that was never told",
  () =>
    Effect.gen(function* () {
      const conflict = { version: 1, paths: ["index.ts"] };
      const notice: MateMessage = {
        id: "conflict-11-v1",
        chainId: "conflict-11-v1",
        hop: 1,
        kind: "notice",
        about: {
          appId: "example-app",
          repo: "app",
          number: 11,
          branch: "beta-route",
          head: "a".repeat(40),
          conflict,
        },
        words:
          "Please merge main into the branch for change #11 of app, resolve the conflicts, and push the branch.",
        sentAt: "2026-11-29T03:33:43.680Z",
      };
      const repair = envelope(
        {
          _tag: "Send",
          text: notice.words,
          told: notice.words,
          from: { kind: "mate", message: mateMessageItemOf(notice) },
        },
        {
          id: `mate-message:${notice.id}`,
          by: { kind: "mate", messageId: notice.id, ownerUserId: "ana" },
        },
      );
      const store = yield* makeEngineStore();
      const queued = yield* drive(store, initialState(conversation), [
        send(),
        prepared(1),
        opened(1),
        sent(1),
        repair,
      ]);
      expect(queued.state.runs[r(1)]?.state).toBe("running");
      expect(queued.state.queue).toEqual([r(2)]);
      const records = yield* makeRecords;
      const window = yield* records.windowsOf(conversation, [r(1), r(2)]);
      const shown = window([r(1), r(2)], { oldestOrdinal: 1, earlier: false });
      const repairItems = shown.items.filter((item) => item.runId === r(2));
      expect(repairItems).toHaveLength(1);
      expect(repairItems[0]).toMatchObject({
        kind: "person",
        from: {
          kind: "mate",
          message: { id: notice.id, kind: "notice", about: { number: 11, conflict } },
        },
      });

      const duplicate = yield* drive(store, queued.state, [repair]);
      expect(duplicate.last).toMatchObject({ duplicate: true, events: [] });
      const started = yield* drive(store, duplicate.state, [ended(1), prepared(2), sent(2)]);
      expect(started.state.runs[r(2)]?.state).toBe("running");
      expect(started.state.nextRunOrdinal).toBe(3);
      expect(started.state.queue).toEqual([]);
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/engine/store/EngineStore.ts | Effect.mapError(storeError("event decode")), → Effect.mapError(storeError("load")),
it.effect(
  "ES14: Replaying a saved check notice whose failed check is still called review-build fails at event decode with a schema error. Breaks: a conversation that fails to replay is reported as a generic load failure.",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const store = yield* makeEngineStore();
      yield* sql`
        INSERT INTO engine_event (conversation_id, seq, type, v, at, command_id, payload_json)
        VALUES (${conversation}, 1, 'ItemOpened', 1, ${T0}, 'notice-send', ${legacyCheckNoticePayload})
      `;
      const error = yield* Effect.flip(store.load(conversation));
      expect(error).toMatchObject({
        _tag: "EngineStoreError",
        operation: "event decode",
        cause: { _tag: "SchemaError" },
      });
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/engine/store/EngineStore.ts | return crossesSnapshot(from, row.head_seq) ? [{ owner, from, head: row.head_seq }] : []; → return [{ owner, from, head: row.head_seq }];
it.effect(
  "ES-REFOLD: The boot reads exactly the records whose read writes: a snapshot of another state version, or none past the cadence; breaks: every restart folds every conversation's history again, or a stale snapshot is never rewritten",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const store = yield* EngineStore;
      const conversations = yield* Conversations;
      const snapshotOf = Effect.map(
        sql<{ readonly state_json: string }>`
          SELECT state_json FROM engine_snapshot
          WHERE owner_id = ${conversation} AND key = ${snapshotKey(conversationDomain)}
        `,
        (rows) => rows[0]?.state_json ?? null,
      );
      // A read is the boot's: what it wrote, and what the boot would read next time.
      const boot = Effect.gen(function* () {
        const refolds = (yield* conversations.refolds).map((fold) => fold.owner);
        const before = yield* snapshotOf;
        yield* conversations.read(conversation);
        return { refolds, wrote: (yield* snapshotOf) !== before };
      });
      let state = initialState(conversation);
      ({ state } = yield* drive(store, state, runCycle(1)));
      const short = yield* boot;
      for (let n = 2; state.headSeq < 120; n++)
        ({ state } = yield* drive(store, state, runCycle(n)));
      const current = yield* boot;
      yield* sql`UPDATE engine_snapshot SET key = 'another-shape/hash-keyed'`;
      const older = yield* boot;
      yield* sql`DELETE FROM engine_snapshot`;
      const none = yield* boot;
      const after = (yield* conversations.refolds).map((fold) => fold.owner);
      expect({ short, current, older, none, after }).toEqual({
        short: { refolds: [], wrote: false },
        current: { refolds: [], wrote: false },
        older: { refolds: [conversation], wrote: true },
        none: { refolds: [conversation], wrote: true },
        after: [],
      });
    }).pipe(Effect.provide(engineLayer(":memory:", new Map()))),
);

// witness: apps/server/src/engine/store/EngineStore.ts | : state.headSeq - snapshotSeq >= REFOLD_SNAPSHOT_EVERY → : crossesSnapshot(snapshotSeq, state.headSeq)
it.effect(
  "ES-REFOLD-WRITES: A load that folds a long history writes its snapshot every 10,000 events and once at the head; breaks: a shape change makes a Mate with a long history stringify and write its whole state once per 1,000 events, and its boot takes seconds more",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const store = yield* makeEngineStore();
      let state = initialState(conversation);
      for (let n = 1; state.headSeq < 2 * REFOLD_SNAPSHOT_EVERY + 500; n++)
        ({ state } = yield* drive(store, state, runCycle(n)));
      yield* sql`CREATE TABLE snapshot_writes (seq INTEGER)`;
      yield* sql`UPDATE engine_snapshot SET key = 'another-shape/hash-keyed'`;
      yield* sql`
        CREATE TRIGGER count_snapshot_inserts AFTER INSERT ON engine_snapshot
        BEGIN INSERT INTO snapshot_writes (seq) VALUES (new.seq); END
      `;
      yield* sql`
        CREATE TRIGGER count_snapshot_updates AFTER UPDATE ON engine_snapshot
        BEGIN INSERT INTO snapshot_writes (seq) VALUES (new.seq); END
      `;
      yield* sql`DELETE FROM snapshot_writes`;
      const loaded = yield* store.load(conversation);
      const writes = yield* sql<{ readonly seq: number }>`SELECT seq FROM snapshot_writes`;
      expect({ head: loaded.headSeq, writes: writes.map((w) => w.seq) }).toEqual({
        head: state.headSeq,
        writes: [REFOLD_SNAPSHOT_EVERY, 2 * REFOLD_SNAPSHOT_EVERY, state.headSeq],
      });
    }).pipe(Effect.provide(sqliteWithEngineTables)),
  60_000,
);

// witness: apps/server/src/engine/store/Migrations/0018_EngineSnapshot.ts | SELECT conversation_id, CAST(json_extract(snapshot_json, '$.v') AS TEXT), snapshot_seq, → SELECT conversation_id, 'moved', snapshot_seq,
it.effect(
  "ES-MIGRATE-18: Each owner's snapshot moves to its own row keyed by the key it was written under, and the owner's row keeps no snapshot; breaks: the first boot after the move folds every Mate's whole history again",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`
        CREATE TABLE engine_conversation (
          conversation_id TEXT PRIMARY KEY, head_seq INTEGER NOT NULL, snapshot_json TEXT,
          snapshot_seq INTEGER, updated_at INTEGER NOT NULL,
          owner_kind TEXT NOT NULL DEFAULT 'conversation'
        )
      `;
      yield* sql`
        INSERT INTO engine_conversation (conversation_id, head_seq, snapshot_json, snapshot_seq, updated_at)
        VALUES ('hashed', 250, '{"v":"e53e4fc790203469/hash-keyed","state":{"headSeq":200}}', 200, 1),
          ('numbered', 120, '{"v":45,"state":{"headSeq":100}}', 100, 1),
          ('none', 40, NULL, NULL, 1)
      `;
      yield* Migration0018;
      const rows = yield* sql<{
        readonly owner_id: string;
        readonly key: string;
        readonly seq: number;
        readonly state_json: string;
      }>`SELECT owner_id, key, seq, state_json FROM engine_snapshot ORDER BY owner_id`;
      const columns = yield* sql<{ readonly name: string }>`
        SELECT name FROM pragma_table_info('engine_conversation') ORDER BY cid
      `;
      expect({ rows, columns: columns.map((column) => column.name) }).toEqual({
        rows: [
          {
            owner_id: "hashed",
            key: "e53e4fc790203469/hash-keyed",
            seq: 200,
            state_json: '{"headSeq":200}',
          },
          { owner_id: "numbered", key: "45", seq: 100, state_json: '{"headSeq":100}' },
        ],
        columns: ["conversation_id", "head_seq", "updated_at", "owner_kind"],
      });
    }).pipe(Effect.provide(NodeSqliteClient.layer({ filename: ":memory:" }))),
);

/** The next build's conversation kind: the same history, another snapshot key. */
const staged = { ...conversationDomain, stateEpoch: "staged" };

// witness: apps/server/src/engine/store/prefold.ts | for (const owner of yield* ownersToFold(domainOf)) { → for (const owner of yield* ownersToFold(() => undefined)) {
it.effect(
  "ES-PREFOLD: A staged build folds each owner into snapshots of its own key while the running build keeps committing, and its boot folds only what came since; breaks: a shape change costs a Mate's boot its whole history, or the staged fold clobbers the running build's snapshots",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const store = yield* makeEngineStore();
      let state = initialState(conversation);
      for (let n = 1; state.headSeq < 1200; n++)
        ({ state } = yield* drive(store, state, runCycle(n)));
      const running = yield* sql<{ readonly seq: number; readonly state_json: string }>`
        SELECT seq, state_json FROM engine_snapshot WHERE key = ${snapshotKey(conversationDomain)}
      `;
      const report = yield* prefold([staged]);
      const prefolded = state.headSeq;
      // The running build serves on: a few more turns, no cadence crossed for the staged key.
      for (let n = 1000; state.headSeq < prefolded + 60; n++)
        ({ state } = yield* drive(store, state, runCycle(n)));
      const keys = yield* sql<{ readonly key: string; readonly seq: number }>`
        SELECT key, seq FROM engine_snapshot ORDER BY key
      `;
      const runningAfter = yield* sql<{ readonly seq: number; readonly state_json: string }>`
        SELECT seq, state_json FROM engine_snapshot WHERE key = ${snapshotKey(conversationDomain)}
      `;
      const toFold = yield* ownersToFold(() => staged);
      const loaded = yield* store.owner(staged).load(conversation);
      expect({
        report: report.owners.map(({ owner, kind, headSeq }) => ({ owner, kind, headSeq })),
        stagedRow: keys.find((row) => row.key === snapshotKey(staged))?.seq,
        runningKept: runningAfter[0]!.seq >= running[0]!.seq,
        toFold,
        loaded,
      }).toEqual({
        report: [{ owner: conversation, kind: "conversation", headSeq: prefolded }],
        stagedRow: prefolded,
        runningKept: true,
        toFold: [],
        loaded: fold(initialState(conversation), yield* store.events(conversation, 0, 1_000_000)),
      });
    }).pipe(Effect.provide(sqliteWithEngineTables)),
  60_000,
);

// witness: apps/server/src/engine/store/prefold.ts | if (applied !== KNOWN_ENGINE_MIGRATION_ID) { → if (applied === null) {
it.effect(
  "ES-PREFOLD-SKIP: A staged build whose engine migrations the database has not run folds nothing; breaks: a staged build reads and writes tables its own boot has yet to migrate",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const store = yield* makeEngineStore();
      yield* drive(store, initialState(conversation), runCycle(1));
      yield* sql`DELETE FROM engine_migrations WHERE migration_id = (SELECT MAX(migration_id) FROM engine_migrations)`;
      const report = yield* prefold([staged]);
      const rows = yield* sql<{ readonly key: string }>`SELECT key FROM engine_snapshot`;
      expect({
        skipped: report.skipped !== undefined,
        owners: report.owners,
        staged: rows.some((row) => row.key === snapshotKey(staged)),
      }).toEqual({
        skipped: true,
        owners: [],
        staged: false,
      });
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/engine/store/EngineStore.ts | DELETE FROM engine_snapshot WHERE key != ${snapshotKey(domain)} AND owner_id IN ( → DELETE FROM engine_snapshot WHERE key != ${snapshotKey(domain)} OR owner_id IN (
it.effect(
  "ES-DROP: The boot deletes its kinds' snapshots of any other key and keeps its own and other kinds'; breaks: snapshots of every past shape pile up, or a kind this build does not run loses its own",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`
        INSERT INTO engine_conversation (conversation_id, owner_kind, head_seq, updated_at)
        VALUES ('mate', 'conversation', 300, 1), ('crew/x', 'crew', 300, 1)
      `;
      yield* sql`
        INSERT INTO engine_snapshot (owner_id, key, seq, state_json)
        VALUES ('mate', ${snapshotKey(conversationDomain)}, 300, '{}'), ('mate', 'old/hash-keyed', 200, '{}'),
          ('mate', ${snapshotKey(staged)}, 250, '{}'), ('crew/x', 'crew-shape/hash-keyed', 300, '{}')
      `;
      yield* dropOtherSnapshots([conversationDomain]);
      const rows = yield* sql<{ readonly owner_id: string; readonly key: string }>`
        SELECT owner_id, key FROM engine_snapshot ORDER BY owner_id, key
      `;
      expect(rows).toEqual([
        { owner_id: "crew/x", key: "crew-shape/hash-keyed" },
        { owner_id: "mate", key: snapshotKey(conversationDomain) },
      ]);
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/engine/wire/records.ts | ...(row.agent_json === null ? {} : { agent: parse(row.agent_json) }), → ...{},
it.effect(
  "ES-RUN-AGENT: A run's record carries the agent it ran on to every client, as the engine set it, and a run that has not reached one carries none; breaks: a turn's head names its agent only while the turn before it is loaded",
  () =>
    Effect.gen(function* () {
      const store = yield* makeEngineStore();
      yield* drive(store, initialState(conversation), [
        send("Fix the footer"),
        prepared(1),
        opened(1),
        sent(1),
        send("and the header"),
      ]);
      const records = yield* makeRecords;
      const { runs } = yield* records.changedSince(conversation, 0);
      expect(runs.map((run) => [run.id, run.agent])).toEqual([
        [r(1), { driver: "claude", switched: false }],
        [r(2), undefined],
      ]);
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

/** A session that takes a message into its running turn. */
const steers: Command = {
  _tag: "EffectSettled",
  effectId: effectId(r(1), "session.open", 1),
  outcome: {
    kind: "ok",
    value: {
      sessionId: "s1",
      driver: "claude",
      model: null,
      nativeRef: "n",
      capabilities: { steer: true },
    },
  },
};
/** A message aimed at Draft 7 from its card, running in a turn that takes steers. */
const aimedAt7: ReadonlyArray<Command> = [
  {
    _tag: "Send",
    text: "Fix the footer",
    from: { kind: "aimed", about: { kind: "change", appId: "app-a", number: 7 } },
  },
  prepared(1),
  steers,
  sent(1),
];

// witness: apps/server/src/engine/store/conversationProjections.ts | item.body.kind === "person" && messageAbout(item.body) !== undefined → item._tag !== "ItemOpened" && item.body.kind === "person" && messageAbout(item.body) !== undefined
it.effect(
  "ES-RUN-ABOUT: A run's record carries the Drafts it is known to work on to every client, its aimed opener's and each aimed message's steered into it, and a typed message's run carries none; breaks: a card says its Mate is changing it only on the device that sent the aimed message",
  () =>
    Effect.gen(function* () {
      const store = yield* makeEngineStore();
      yield* drive(store, initialState(conversation), [
        ...aimedAt7,
        {
          _tag: "Steer",
          runId: r(1),
          text: "and #9",
          about: { kind: "change", appId: "app-a", number: 9 },
        },
        send("and the header"),
      ]);
      const records = yield* makeRecords;
      const { runs } = yield* records.changedSince(conversation, 0);
      expect(runs.map((run) => [run.id, run.about])).toEqual([
        [
          r(1),
          [
            { appId: "app-a", number: 7 },
            { appId: "app-a", number: 9 },
          ],
        ],
        [r(2), undefined],
      ]);
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/engine/store/conversationProjections.ts | item.body.kind === "person" && messageAbout(item.body) !== undefined → item.body.kind === "person" && item.body.movedTo === undefined && messageAbout(item.body) !== undefined
it.effect(
  "ES-ABOUT-MOVED: When the agent moves a message behind its turn, the queued run takes its Draft and the turn keeps its own; breaks: the working row still says the Mate is changing the queued Draft",
  () =>
    Effect.forEach([true, false], (receiptFirst) =>
      Effect.gen(function* () {
        const store = yield* EngineStore;
        const id = itemId(r(1), 2);
        const move = envelope({ _tag: "Requeue", itemId: id }, { by: { kind: "engine" } });
        const receipt: Command = {
          _tag: "EffectSettled",
          effectId: effectId(id, "provider.steer", 1),
          outcome: { kind: "ok" },
        };
        const before = yield* drive(store, initialState(conversation), [
          ...aimedAt7,
          {
            _tag: "Steer",
            runId: r(1),
            text: "and #9",
            about: { kind: "change", appId: "app-a", number: 9 },
          },
        ]);
        yield* drive(store, before.state, receiptFirst ? [receipt, move] : [move, receipt]);
        const view = yield* readConversationView(conversation);
        const row = conversationRowOf(view!, { environmentId: "env-1", epoch: 1 });
        expect(row.state).toMatchObject({
          kind: "working",
          about: [{ appId: "app-a", number: 7 }],
        });
        const records = yield* makeRecords;
        const { runs } = yield* records.changedSince(conversation, before.state.headSeq);
        expect(runs.map((run) => [run.id, run.about])).toEqual([
          [r(1), [{ appId: "app-a", number: 7 }]],
          [r(2), [{ appId: "app-a", number: 9 }]],
        ]);
      }).pipe(Effect.provide(engineLayer(":memory:", new Map()))),
    ).pipe(Effect.asVoid),
);

// witness: apps/server/src/engine/store/conversationProjections.ts | item.body.kind === "person" && messageAbout(item.body) !== undefined → item.body.kind === "person" && item.body.delivery.state !== "refused" && messageAbout(item.body) !== undefined
it.effect(
  "ES-ABOUT-REFUSED: A steer naming a Draft that the agent refused leaves the run's record about what its delivered messages name; breaks: every client holds that Draft's Accept until the run ends",
  () =>
    Effect.gen(function* () {
      const store = yield* makeEngineStore();
      const steered = yield* drive(store, initialState(conversation), [
        ...aimedAt7,
        {
          _tag: "Steer",
          runId: r(1),
          text: "and #9",
          about: { kind: "change", appId: "app-a", number: 9 },
        },
      ]);
      const item = Object.values(steered.state.items).find(
        (each) => each.body.kind === "person" && each.body.delivery.state === "steered",
      );
      if (item === undefined) return yield* Effect.die("the steer opened no item");
      yield* drive(store, steered.state, [
        {
          _tag: "EffectSettled",
          effectId: effectId(item.id, "provider.steer", 1),
          outcome: { kind: "failed", reason: "refused" },
        },
      ]);
      const records = yield* makeRecords;
      const { runs } = yield* records.changedSince(conversation, 0);
      expect(runs.map((run) => [run.id, run.about])).toEqual([
        [r(1), [{ appId: "app-a", number: 7 }]],
      ]);
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: packages/contracts/src/engine.ts | decode: (entries) => entries.filter((entry): entry is RunDraft => typeof entry !== "number"), → decode: (entries) => entries as ReadonlyArray<RunDraft>,
it.effect(
  "ES-ABOUT-BARE: A run's record kept by a server before Drafts were named with their application, a bare number, names no Draft, beside any entry that names its application; breaks: a run about another application's #7 holds this application's #7, or the conversation's runs stop reading",
  () =>
    Effect.gen(function* () {
      const store = yield* makeEngineStore();
      yield* drive(store, initialState(conversation), aimedAt7);
      const sql = yield* SqlClient.SqlClient;
      yield* sql`UPDATE engine_run SET about_json = '[7, {"appId":"app-a","number":9}]'`;
      const records = yield* makeRecords;
      const { runs } = yield* records.changedSince(conversation, 0);
      expect(runs.map((run) => [run.id, run.about])).toEqual([
        [r(1), [{ appId: "app-a", number: 9 }]],
      ]);
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/engine/store/conversationProjections.ts | ended: event.ended, → ended: undefined,
it.effect(
  "ES-VALUEENDING: A late restart failure uses the requested hostname after replay and a reopened question loses its answer; breaks: a short report hides the failure",
  () =>
    Effect.gen(function* () {
      const store = yield* makeEngineStore();
      const records = yield* makeRecords;
      const value = requestId(r(1), 1);
      const question = requestId(r(1), 2);
      const held = envelope({ _tag: "ValueHeldTold", requestId: value });
      const { state } = yield* drive(store, initialState(conversation), [
        send(),
        prepared(1),
        opened(1),
        sent(1),
        signal({
          kind: "request-opened",
          key: "secret",
          ask: {
            kind: "secret",
            key: "TOKEN",
            scope: { kind: "shared" },
            reason: "Access",
            restart: [
              { serviceId: "other", hostname: "worker" },
              { serviceId: "service", hostname: "api" },
            ],
            environment: { kind: "stage", projectId: "stage", name: "Stage" },
          },
        }),
        held,
        signal({
          kind: "request-opened",
          key: "question",
          ask: { kind: "question", questions: [], dismissible: false },
        }),
        {
          _tag: "Answer",
          requestId: question,
          answer: { answers: { choice: "yes" } },
          summary: "Answered",
        },
      ]);
      const page = () => records.runPage(conversation, r(1), { limit: 20 });
      const before = (yield* page()).requests;
      expect(before[0]?.answer?.ended).toEqual({ how: "was-there" });
      expect(before[1]?.answer).toBeDefined();
      const report = {
        _tag: "VaultRestartedTold",
        requestId: value,
        keys: ["TOKEN"],
        projectId: "stage",
        ownProject: false,
        names: {},
        restarted: [],
        stopped: [],
        failed: { serviceId: "service", code: "token_expired", left: ["service"] },
      } as const;
      const replay = fold(initialState(conversation), yield* store.events(conversation, 0));
      expect(replay).toEqual(state);
      const { state: reopened } = yield* drive(store, replay, [
        {
          _tag: "EffectSettled",
          effectId: effectId(question, "provider.respond", 1),
          outcome: { kind: "failed", reason: "timeout" },
        },
        held,
        { ...report, projectId: "elsewhere" },
        { ...report, keys: ["OTHER"] },
        { ...report, requestId: question },
      ]);
      const after = (yield* page()).requests;
      expect(after[0]).toEqual(before[0]);
      expect(after[1]?.state).toBe("open");
      expect(after[1]?.answer).toBeUndefined();
      const delivery = envelope(report);
      yield* drive(store, reopened, [delivery, delivery]);
      const window = yield* records.windowsOf(conversation, [r(1)]);
      const shown = window([r(1)], { oldestOrdinal: 1, earlier: false });
      expect(shown.requests).toEqual((yield* page()).requests);
      expect(shown.requests[0]?.answer?.ended).toEqual({ how: "was-there", notRestarted: "api" });
      expect(
        (yield* store.events(conversation, 0)).filter(
          (event) => event._tag === "WakeArmed" && event.kind === "vault-restart",
        ),
      ).toHaveLength(1);
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);
