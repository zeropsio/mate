import { assert, it } from "@effect/vitest";
import { ConversationId, MATE_TASKS_CONVERSATION_ID } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import type { Command } from "../domain/command.ts";
import { initialState, lastSaidOf } from "../domain/state.ts";
import type { TurnHandle } from "../bridge/spi3.ts";
import { makeEngineStore } from "../store/EngineStore.ts";
import {
  conversation,
  drive,
  ended,
  engineDatabase,
  envelope,
  opened,
  prepared,
  sent,
  signal,
  turn,
} from "../testing/fixtures.ts";
import { followUpRunsOf, latestMessageRun, messageLastWords, replyRun } from "./messageRuns.ts";

const find = { conversationId: "c", messageId: "m-1" };
const principal = JSON.stringify({ kind: "mate", messageId: "m-1", ownerUserId: "u-1" });
const person = (n: number) => JSON.stringify({ kind: "person", itemId: `p-${n}` });
const wake = (cause: string) => JSON.stringify({ kind: "wake", cause, wakeId: null });
const done = JSON.stringify({ kind: "completed" });

/** A person's answer to what the run asked. */
const answered = (n: number, kind: string) =>
  Effect.flatMap(
    SqlClient.SqlClient,
    (sql) => sql`
      INSERT INTO engine_request (request_id, conversation_id, run_id, seq, rev, at, kind, ask_json,
        answerable, state, principal_json, answer_json)
      VALUES (${`q-${n}-${kind}`}, 'c', ${`r-${n}`}, ${n * 10 + 2}, 1, 1, ${kind}, '{}', 1, 'answered',
        ${principal}, '{"summary":"the private figure"}')
    `,
  );

/** A run of the message, ended or not, and the agent's note in it when it said one. */
const run = (n: number, trigger: string, words: string | null, ended = true) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      INSERT INTO engine_run (run_id, conversation_id, ordinal, seq, rev, trigger_json,
        principal_json, state, maintenance, end_json, queued_at)
      VALUES (${`r-${n}`}, 'c', ${n}, ${n * 10}, 1, ${trigger}, ${principal},
        ${ended ? "ended" : "running"}, 0, ${ended ? done : null}, ${n})
    `;
    if (words !== null)
      yield* sql`
        INSERT INTO engine_item (item_id, conversation_id, run_id, kind, state, by_json, body_json,
          opened_seq, rev, at)
        VALUES (${`i-${n}`}, 'c', ${`r-${n}`}, 'note', 'closed', '{"kind":"mate"}',
          ${JSON.stringify({ text: words })}, ${n * 10 + 1}, 1, ${n})
      `;
  });

/** HQ's notice of a comment, told to the Mate with `mark` on it. */
const told = (id: string, mark: { readonly replyTo?: string }) =>
  envelope(
    {
      _tag: "Send",
      text: "A comment.",
      told: "A comment.\n\nYour last message is posted as your reply.",
      from: {
        kind: "mate",
        message: {
          id,
          kind: "notice",
          about: {
            appId: "app",
            repo: "web",
            number: 5,
            branch: "lending",
            head: "a".repeat(40),
            commentId: "c-1",
          },
        },
        ...mark,
      },
    },
    { by: { kind: "mate", messageId: id, ownerUserId: "u-1" } },
  );

/** What the reads say: the message's run, its answer's words, and each follow-up run with its words. */
const read = Effect.gen(function* () {
  const latest = yield* latestMessageRun(find);
  const words = yield* messageLastWords(find, []);
  const followUps = yield* followUpRunsOf(find);
  return {
    run: latest?.run_id ?? null,
    answer: words?.text ?? null,
    followUps: followUps.map((one) => [one.runId, one.lastWords?.text ?? null]),
  };
});

// witness: apps/server/src/engine/read/messageRuns.ts | AND NOT (json_extract(trigger_json, '$.kind') = 'wake' → AND (json_extract(trigger_json, '$.kind') = 'wake'
it.effect(
  "RS-MESSAGE-SELF: A Mate message's run and answer never come from the agent's own turns on its work; those turns, once ended, are its follow-ups, oldest first, each with its own last words; a usage resume stays the message's run; breaks: an own turn after the answer becomes the message's run, so its end waits on background work",
  () =>
    Effect.gen(function* () {
      yield* run(1, person(1), "pong");
      yield* run(2, wake("self"), "The sleep finished.");
      yield* run(3, wake("self"), null);
      yield* run(4, wake("self"), "Still going.", false);
      assert.deepStrictEqual(yield* read, {
        run: "r-1",
        answer: "pong",
        followUps: [
          ["r-2", "The sleep finished."],
          ["r-3", null],
        ],
      });
      yield* run(5, wake("usage"), "Resumed.");
      assert.deepStrictEqual(yield* read, {
        run: "r-5",
        answer: "Resumed.",
        followUps: [
          ["r-2", "The sleep finished."],
          ["r-3", null],
        ],
      });
    }).pipe(Effect.provide(engineDatabase())),
);

// witness: apps/server/src/engine/read/messageRuns.ts | WHERE other.run_id = run.run_id AND other.kind = 'person' → WHERE other.run_id = run.run_id AND other.kind = 'none'
it.effect(
  "RS-TASKWORD: A follow-up on a task finds the run it went into, that run's last words, and whether anybody else wrote into it; breaks: an automated Mate's reply to a comment is taken from another run, or answers somebody else",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const word = { conversationId: "c", messageId: "comment:7" };
      const wrote = (id: string, runId: string, from: unknown) => sql`
        INSERT INTO engine_item (item_id, conversation_id, run_id, kind, state, by_json, body_json,
          opened_seq, rev, at)
        VALUES (${id}, 'c', ${runId}, 'person', 'closed', '{"kind":"person"}',
          ${JSON.stringify({ kind: "person", text: "…", from })}, 12, 1, 1)
      `;
      assert.isUndefined(yield* replyRun(word));
      yield* run(1, person(1), "It saves the draft.");
      yield* run(2, person(2), "Something later.");
      yield* wrote("own", "r-1", {
        kind: "task-message",
        taskId: "t",
        message: { id: "comment:7" },
      });
      assert.deepStrictEqual(yield* replyRun(word), {
        ended: true,
        endedAt: null,
        completed: true,
        alone: true,
        lastWords: "It saves the draft.",
      });
      yield* wrote("steer", "r-1", { kind: "person" });
      assert.isFalse((yield* replyRun(word))?.alone);
    }).pipe(Effect.provide(engineDatabase())),
);

// witness: apps/server/src/engine/read/messageRuns.ts | WHERE request.run_id = run.run_id AND request.answer_json IS NOT NULL → WHERE request.run_id = run.run_id AND request.answer_json IS NULL
it.effect(
  "RS-MESSAGE-ANSWERED: A run in which a person answered a question is not the comment's alone, while an approval leaves it alone; breaks: what the Mate's person answered it in private is posted on the change",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const word = { conversationId: "c", messageId: "comment:7" };
      yield* run(1, person(1), "Done.");
      yield* sql`
        INSERT INTO engine_item (item_id, conversation_id, run_id, kind, state, by_json, body_json,
          opened_seq, rev, at)
        VALUES ('own', 'c', 'r-1', 'person', 'closed', '{"kind":"person"}',
          ${JSON.stringify({ kind: "person", text: "…", from: { kind: "task-message", message: { id: "comment:7" } } })},
          11, 1, 1)
      `;
      const alone = Effect.map(replyRun(word), (found) => found?.alone);
      yield* answered(1, "approval");
      assert.isTrue(yield* alone);
      yield* answered(1, "question");
      assert.isFalse(yield* alone);
    }).pipe(Effect.provide(engineDatabase())),
);

// witness: apps/server/src/engine/read/messageRuns.ts | IN ('usage-resume', 'usage-probe', 'restart-continuation') → IN ('none')
it.effect(
  "RS-TASKWORD-ON: A follow-up's work a usage limit or a restart cut is not over until the run that goes on with it ended, and that run's last words are its own; breaks: an automated Mate paused by a limit never replies to the comment",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const word = { conversationId: "c", messageId: "comment:7" };
      yield* run(1, person(1), "Reading it.");
      yield* sql`
        INSERT INTO engine_item (item_id, conversation_id, run_id, kind, state, by_json, body_json,
          opened_seq, rev, at)
        VALUES ('own', 'c', 'r-1', 'person', 'closed', '{"kind":"person"}',
          ${JSON.stringify({ kind: "person", text: "…", from: { kind: "task-message", message: { id: "comment:7" } } })},
          11, 1, 1)
      `;
      const cut = (n: number, kind: string) =>
        sql`UPDATE engine_run SET end_json = ${JSON.stringify({ kind })} WHERE run_id = ${`r-${n}`}`;
      const goesOn = (n: number, from: number) =>
        sql`UPDATE engine_run SET joins = ${`r-${from}`} WHERE run_id = ${`r-${n}`}`;
      yield* cut(1, "usage-limit");
      assert.isFalse((yield* replyRun(word))?.ended);
      yield* run(2, wake("usage-resume"), null);
      yield* goesOn(2, 1);
      yield* cut(2, "cut-by-restart");
      assert.isFalse((yield* replyRun(word))?.ended);
      yield* run(3, wake("restart-continuation"), "It saves the draft.");
      yield* goesOn(3, 2);
      yield* run(4, person(4), "Something later.");
      assert.deepStrictEqual(yield* replyRun(word), {
        ended: true,
        endedAt: null,
        completed: true,
        alone: true,
        lastWords: "It saves the draft.",
      });
    }).pipe(Effect.provide(engineDatabase())),
);

// witness: apps/server/src/engine/read/messageRuns.ts | json_extract(item.body_json, '$.from.replyTo') AS reply_to → json_extract(item.body_json, '$.from.message.id') AS reply_to
it.effect(
  "RS-MESSAGE-REPLYTO: The comment whose reply the agent was asked for is read from the message's own item, queued and once it ran; a message without the mark was asked for none, whatever its words say; breaks: words an earlier version had asked for in private go out as the public reply",
  () =>
    Effect.gen(function* () {
      const store = yield* makeEngineStore();
      const asked = (messageId: string) =>
        Effect.map(
          replyRun({ conversationId: conversation, messageId }),
          (found) => found?.replyTo,
        );
      const { state } = yield* drive(store, initialState(conversation), [
        told("m-1", { replyTo: "c-1" }),
      ]);
      assert.strictEqual(yield* asked("m-1"), "c-1");
      yield* drive(store, state, [prepared(1), opened(1), sent(1), ended(1), told("m-2", {})]);
      assert.strictEqual(yield* asked("m-1"), "c-1");
      assert.isUndefined(yield* asked("m-2"));
    }).pipe(Effect.provide(engineDatabase())),
);

// witness: apps/server/src/engine/read/messageRuns.ts | AND json_extract(last.by_json, '$.kind') = 'mate' → AND json_extract(last.by_json, '$.kind') <> 'none'
it.effect(
  "RS-MESSAGE-CUT: The words after a restart cut an answer in the middle are not the whole answer, whatever a helper did beside it, while a restart after a step of the Mate's own leaves them whole; breaks: an ending without its beginning stands as the reply on the change",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const item = (id: string, kind: string, by: string, seq: number, body: unknown) => sql`
        INSERT INTO engine_item (item_id, conversation_id, run_id, kind, state, by_json, body_json,
          opened_seq, rev, at)
        VALUES (${id}, 'c', 'r-1', ${kind}, 'closed', ${JSON.stringify({ kind: by })},
          ${JSON.stringify(body)}, ${seq}, 1, 1)
      `;
      yield* item("own", "person", "person", 9, {
        kind: "person",
        text: "…",
        from: { kind: "mate", message: { id: "m-1", kind: "notice" } },
      });
      yield* run(1, person(1), "It saves the");
      yield* run(2, wake("restart-continuation"), "draft.");
      yield* sql`UPDATE engine_run SET joins = 'r-1' WHERE run_id = 'r-2'`;
      yield* sql`UPDATE engine_run SET end_json = '{"kind":"cut-by-restart"}' WHERE run_id = 'r-1'`;
      const alone = Effect.map(replyRun(find), (found) => found?.alone);
      assert.isFalse(yield* alone);
      yield* item("helper", "call", "helper", 12, {});
      assert.isFalse(yield* alone);
      yield* item("step", "call", "mate", 13, {});
      assert.isTrue(yield* alone);
    }).pipe(Effect.provide(engineDatabase())),
);

// witness: apps/server/src/engine/read/messageRuns.ts | WHERE filed.run_id = run.run_id → WHERE filed.run_id IS NULL
it.effect(
  "RS-REPLY-FILED: A turn the agent opens itself on a comment's finished work while another message is on its way, filed under the comment's run, takes that run's words out of what may stand on the change; breaks: what a background job found for the Mate's person is posted under the comment",
  () =>
    Effect.gen(function* () {
      const store = yield* makeEngineStore();
      const job = (status: "running" | "completed") =>
        signal({
          kind: "work-upserted",
          work: "job",
          origin: turn(1),
          workKind: "shell",
          status,
          title: "job",
          ...(status === "completed" ? { betweenTurns: true as const } : {}),
        });
      const says = (from: string, text: string) =>
        signal({
          kind: "item-closed",
          turn: from as TurnHandle,
          key: text,
          by: { kind: "mate" },
          body: { kind: "note", text, streaming: false, answer: false },
        });
      const open = opened(1) as Extract<Command, { _tag: "EffectSettled" }>;
      const { state } = yield* drive(store, initialState(conversation), [
        told("m-1", { replyTo: "c-1" }),
        prepared(1),
        {
          ...open,
          outcome: {
            kind: "ok",
            value: {
              ...(open.outcome as { value: object }).value,
              capabilities: { steer: false, selfTurns: true },
            },
          },
        } as Command,
        sent(1),
        job("running"),
        says(turn(1), "It saves the draft."),
        ended(1),
      ]);
      const reply = Effect.map(
        replyRun({ conversationId: conversation, messageId: "m-1" }),
        (one) => [one?.lastWords, one?.alone],
      );
      assert.deepStrictEqual(yield* reply, ["It saves the draft.", true]);
      yield* drive(store, state, [
        job("completed"),
        { _tag: "Send", text: "next" },
        prepared(2),
        signal({
          kind: "turn-started",
          turn: "x1" as TurnHandle,
          origin: "self",
          providerTurnId: "x1",
          wokenBy: ["job"],
        }),
        says("x1", "The nightly job found two errors."),
      ]);
      assert.deepStrictEqual(yield* reply, ["The nightly job found two errors.", false]);
    }).pipe(Effect.provide(engineDatabase())),
);

// witness: apps/server/src/engine/read/messageRuns.ts | '$.text'), ${" \t\n\r"}) <> '' → '$.text'), ${" \t\n\r"}) IS NOT NULL
it.effect(
  "RS-MESSAGE-CUTBLANK: A restart that cut a run before the first word of its answer leaves what the run after it says whole, also when a plan for its person stood before the cut, which the agent is not told to carry on; breaks: a full answer never stands under its comment",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* run(1, person(1), " \n");
      yield* sql`
        INSERT INTO engine_item (item_id, conversation_id, run_id, kind, state, by_json, body_json,
          opened_seq, rev, at)
        VALUES ('own', 'c', 'r-1', 'person', 'closed', '{"kind":"person"}',
          ${JSON.stringify({ kind: "person", text: "…", from: { kind: "mate", message: { id: "m-1", kind: "notice" } } })},
          9, 1, 1)
      `;
      yield* run(2, wake("restart-continuation"), "It saves the draft.");
      yield* sql`UPDATE engine_run SET joins = 'r-1' WHERE run_id = 'r-2'`;
      yield* sql`UPDATE engine_run SET end_json = '{"kind":"cut-by-restart"}' WHERE run_id = 'r-1'`;
      assert.isTrue((yield* replyRun(find))?.alone);
      const plan = { kind: "note", text: "# Plan", streaming: false, answer: true } as const;
      yield* sql`
        INSERT INTO engine_item (item_id, conversation_id, run_id, kind, state, by_json, body_json,
          opened_seq, rev, at)
        VALUES ('plan', 'c', 'r-1', 'note', 'closed', '{"kind":"mate"}', ${JSON.stringify(plan)}, 12, 1, 1)
      `;
      assert.isTrue((yield* replyRun(find))?.alone);
      assert.isNull(lastSaidOf(plan));
    }).pipe(Effect.provide(engineDatabase())),
);

// witness: apps/server/src/engine/read/messageRuns.ts | IN ('usage-resume', 'usage-probe', 'restart-continuation') → IN ('compaction', 'usage-resume', 'usage-probe', 'restart-continuation')
it.effect(
  "RS-REPLY-OWN: A comment's reply is what the agent said in the comment's own run, never in the compaction that follows it for the same message; breaks: what a background job found for the Mate's person is posted on the change",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* run(1, person(1), "It saves the draft.");
      yield* sql`
        INSERT INTO engine_item (item_id, conversation_id, run_id, kind, state, by_json, body_json,
          opened_seq, rev, at)
        VALUES ('own', 'c', 'r-1', 'person', 'closed', '{"kind":"person"}',
          ${JSON.stringify({ kind: "person", text: "…", from: { kind: "mate", message: { id: "m-1", kind: "notice" }, replyTo: "c-1" } })},
          9, 1, 1)
      `;
      yield* run(2, wake("compaction"), "The nightly job found two errors.");
      yield* sql`UPDATE engine_run SET joins = 'r-1' WHERE run_id = 'r-2'`;
      assert.deepStrictEqual(yield* replyRun(find), {
        ended: true,
        endedAt: null,
        completed: true,
        alone: true,
        replyTo: "c-1",
        lastWords: "It saves the draft.",
      });
    }).pipe(Effect.provide(engineDatabase())),
);

// witness: apps/server/src/engine/read/messageRuns.ts | WHERE other.run_id = run.run_id AND other.kind = 'person' → WHERE other.conversation_id = run.conversation_id AND other.kind = 'person'
it.effect(
  "RS-TASKWORD-QUEUED: A second follow-up told while the first still runs gets a run of its own, alone; breaks: a second comment to a working automated Mate never gets its reply",
  () =>
    Effect.gen(function* () {
      const store = yield* makeEngineStore();
      const tasks = ConversationId.make(MATE_TASKS_CONVERSATION_ID);
      const by = { kind: "task", taskId: "t" } as const;
      const at = (command: Command) => envelope(command, { conversation: tasks });
      const comment = (n: number) =>
        envelope(
          {
            _tag: "Send",
            text: `Comment ${n}`,
            from: {
              kind: "task-message",
              taskId: "t",
              message: { id: `comment:${n}`, from: "comment", author: "u-2", text: `Comment ${n}` },
              replyTo: `${n}`,
            },
          },
          { by, conversation: tasks },
        );
      yield* drive(store, initialState(tasks), [
        comment(1),
        ...[prepared(1, tasks), opened(1, tasks), sent(1, tasks)].map(at),
        comment(2),
        at(
          signal({
            kind: "turn-ended",
            turn: turn(1, tasks),
            outcome: { kind: "completed" },
            source: "agent",
          }),
        ),
        ...[prepared(2, tasks), sent(2, tasks)].map(at),
      ]);
      const word = (n: number) => replyRun({ conversationId: tasks, messageId: `comment:${n}` });
      const first = yield* word(1);
      const second = yield* word(2);
      assert.deepStrictEqual(
        [first?.ended, first?.alone, first?.replyTo, second?.ended, second?.alone],
        [true, true, "1", false, true],
      );
    }).pipe(Effect.provide(engineDatabase())),
);

// witness: apps/server/src/engine/read/messageRuns.ts | body_json, '$.answer') IS NOT 1 → body_json, '$.answer') IS NOT 2
it.effect(
  "RS-MESSAGE-PLAN: A plan is written for the person in the conversation, so the words that answer another Mate's message, those of its follow-ups and the reply under a comment are the agent's last message beside it, also when the plan came last; breaks: a plan holding what the owner said in private is sent to the Mate that asked or published on the change",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const item = (id: string, n: number, seq: number, kind: string, by: string, body: object) =>
        sql`
          INSERT INTO engine_item (item_id, conversation_id, run_id, kind, state, by_json, body_json,
            opened_seq, rev, at)
          VALUES (${id}, 'c', ${`r-${n}`}, ${kind}, 'closed', ${JSON.stringify({ kind: by })},
            ${JSON.stringify(body)}, ${seq}, 1, ${n})
        `;
      const plan = { text: "# Plan for my person alone", answer: true };
      yield* run(1, person(1), "Tell me what to change.");
      yield* run(2, wake("self"), "The check passed.");
      yield* run(3, wake("self"), null);
      const message = { id: "comment:7" };
      yield* item("own", 1, 7, "person", "person", {
        text: "…",
        from: { kind: "task-message", message },
      });
      for (const [n, seq] of [
        [1, 8],
        [1, 18],
        [2, 28],
        [3, 38],
      ] as const)
        yield* item(`plan-${seq}`, n, seq, "note", "mate", plan);

      assert.strictEqual((yield* messageLastWords(find, []))?.text, "Tell me what to change.");
      assert.deepStrictEqual(
        (yield* followUpRunsOf(find)).map((one) => one.lastWords?.text),
        ["The check passed.", undefined],
      );
      const reply = yield* replyRun({ conversationId: "c", messageId: message.id });
      assert.strictEqual(reply?.lastWords, "Tell me what to change.");
    }).pipe(Effect.provide(engineDatabase())),
);
