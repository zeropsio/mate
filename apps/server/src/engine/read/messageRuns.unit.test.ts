import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { engineDatabase } from "../testing/fixtures.ts";
import {
  followUpRunsOf,
  latestMessageRun,
  messageLastWords,
  messageRunsAlone,
  taskWordRun,
} from "./messageRuns.ts";

const find = { conversationId: "c", messageId: "m-1" };
const principal = JSON.stringify({ kind: "mate", messageId: "m-1", ownerUserId: "u-1" });
const person = (n: number) => JSON.stringify({ kind: "person", itemId: `p-${n}` });
const wake = (cause: string) => JSON.stringify({ kind: "wake", cause, wakeId: null });
const done = JSON.stringify({ kind: "completed" });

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

// witness: apps/server/src/engine/read/messageRuns.ts | AND json_extract(item.body_json, '$.from.message.id') IS NOT ${find.messageId} → AND json_extract(item.body_json, '$.from.message.id') = 'none'
it.effect(
  "RS-MESSAGE-ALONE: A Mate message's runs are its own alone until somebody else writes into one; breaks: what the agent answered its person is posted as its reply to another's comment",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const wrote = (id: string, from: unknown) => sql`
        INSERT INTO engine_item (item_id, conversation_id, run_id, kind, state, by_json, body_json,
          opened_seq, rev, at)
        VALUES (${id}, 'c', 'r-1', 'person', 'closed', '{"kind":"person"}',
          ${JSON.stringify({ kind: "person", text: "…", from })}, 12, 1, 1)
      `;
      yield* run(1, person(1), "pong");
      yield* wrote("own", { kind: "mate", message: { id: "m-1", kind: "notice" } });
      assert.isTrue(yield* messageRunsAlone(find));
      yield* wrote("steer", { kind: "person" });
      assert.isFalse(yield* messageRunsAlone(find));
    }).pipe(Effect.provide(engineDatabase())),
);

// witness: apps/server/src/engine/read/messageRuns.ts | WHERE other.run_id = run.run_id AND other.kind = 'person' AND other.item_id <> item.item_id → WHERE other.run_id = run.run_id AND other.kind = 'none' AND other.item_id <> item.item_id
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
      assert.isUndefined(yield* taskWordRun(word));
      yield* run(1, person(1), "It saves the draft.");
      yield* run(2, person(2), "Something later.");
      yield* wrote("own", "r-1", {
        kind: "task-message",
        taskId: "t",
        message: { id: "comment:7" },
      });
      assert.deepStrictEqual(yield* taskWordRun(word), {
        ended: true,
        completed: true,
        alone: true,
        lastWords: "It saves the draft.",
      });
      yield* wrote("steer", "r-1", { kind: "person" });
      assert.isFalse((yield* taskWordRun(word))?.alone);
    }).pipe(Effect.provide(engineDatabase())),
);
