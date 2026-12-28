import { assert, it } from "@effect/vitest";
import { ConversationId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";
import * as Statement from "effect/sql/Statement";

import { engineDatabase } from "../testing/fixtures.ts";
import { readSendCards } from "./sendCards.ts";

const conversation = ConversationId.make("main");

/** The main conversation's call `seq`, closed with this result of zcp's message tool. */
const call = (seq: number, result: object) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      INSERT INTO engine_conversation (conversation_id, head_seq, updated_at)
      VALUES (${conversation}, ${seq}, 1) ON CONFLICT DO UPDATE SET head_seq = ${seq}
    `;
    yield* sql`
      INSERT INTO engine_item (item_id, conversation_id, run_id, kind, state, by_json, body_json,
        opened_seq, rev, at)
      VALUES (${`i-${seq}`}, ${conversation}, 'r', 'call', 'closed', '{"kind":"mate"}',
        ${JSON.stringify({ result: { toolName: "zerops_message_mate", resultText: JSON.stringify(result) } })},
        ${seq}, ${seq}, ${seq * 1000})
    `;
  });

const card = (id: string, projectId: string) => ({
  proposal: {
    id,
    kind: "mate.message",
    summary: "Ask Dispo",
    reason: "Karlos asked me to.",
    params: { to: { projectId, mateName: "Dispo" }, words: "What do you build?" },
  },
});

// witness: apps/server/src/engine/store/Items.ts | rev > ${after} AND → rev >= 0 AND
it.effect(
  "RS-SENDCARDS: A conversation's questions to other Mates on cards are read by their proposal, whom they ask and when, a message that went is none, and a reader that names its place reads only what came after it; breaks: every event of a long conversation reads all its calls again",
  () =>
    Effect.gen(function* () {
      yield* call(1, card("p-1", "dispo"));
      yield* call(2, { message: { id: "m-1" }, note: "Sent to Vera." });
      const whole = yield* readSendCards(conversation, 0);
      assert.deepStrictEqual(whole, {
        cards: [{ id: "p-1", to: "dispo", since: "1970-01-01T00:00:01.000Z" }],
        upTo: 2,
      });
      yield* call(3, card("p-2", "vera"));
      const later = yield* readSendCards(conversation, whole.upTo);
      assert.deepStrictEqual([later.cards.map(({ id }) => id), later.upTo], [["p-2"], 3]);
    }).pipe(Effect.provide(engineDatabase())),
);

// witness: apps/server/src/engine/read/sendCards.ts | upTo: held?.head_seq ?? after, → upTo: (yield* conversationStore.head(conversation))[0]?.head_seq ?? held?.head_seq ?? after,
it.effect(
  "RS-SENDRACE: The next read still finds a question that arrived while its reader was collecting cards",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* call(1, card("first", "dispo"));
      const arrived = sql
        .withTransaction(call(2, card("next", "vera")))
        .pipe(Effect.provideService(SqlClient.SqlClient, sql), Effect.orDie);
      const beforeItems: Statement.Transformer = (query) =>
        query.compile()[0].includes("FROM engine_item ")
          ? Effect.as(arrived, query)
          : Effect.succeed(query);
      const during = yield* readSendCards(conversation, 1).pipe(
        Effect.provideService(Statement.CurrentTransformer, beforeItems),
      );
      const next = yield* readSendCards(conversation, during.upTo);
      assert.deepStrictEqual(
        during.cards.map(({ id }) => id),
        ["next"],
      );
      assert.deepStrictEqual(
        next.cards.map(({ id }) => id),
        ["next"],
      );
    }).pipe(Effect.provide(engineDatabase())),
);
