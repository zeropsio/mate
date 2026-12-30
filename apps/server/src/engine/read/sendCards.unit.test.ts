import { assert, it } from "@effect/vitest";
import { ConversationId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { engineDatabase } from "../testing/fixtures.ts";
import { readSendCards } from "./sendCards.ts";

const conversation = ConversationId.make("main");

/** The main conversation's call `seq`, closed with this result of a zcp tool, the message tool unless named. */
const call = (seq: number, result: object, toolName = "zerops_message_mate") =>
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
        ${JSON.stringify({ result: { toolName, resultText: JSON.stringify(result) } })},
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

// witness: apps/server/src/engine/read/sendCards.ts | rev > ${after} AND → rev >= 0 AND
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

const releaseCard = (id: string) => ({
  proposal: {
    id,
    kind: "release.offer",
    summary: "Release the app",
    params: { head: "abc", suggestion: "v1.2.0" },
  },
});

// witness: apps/server/src/engine/read/sendCards.ts | if (proposal?.kind === "release.offer") release = → if (proposal?.kind === "release.offer") release ??=
it.effect(
  "RS-RELEASEASK: The release a conversation asks for is its newest card's, and a call that put no card asks for none; breaks: the phone rings for a release card a newer one replaced",
  () =>
    Effect.gen(function* () {
      const releaseTool = "zerops_propose_release";
      yield* call(1, { note: "Nothing to release." }, releaseTool);
      assert.deepStrictEqual(yield* readSendCards(conversation, 0), { cards: [], upTo: 1 });
      yield* call(2, releaseCard("r-1"), releaseTool);
      yield* call(3, releaseCard("r-2"), releaseTool);
      assert.deepStrictEqual(yield* readSendCards(conversation, 1), {
        cards: [],
        release: { id: "r-2", since: "1970-01-01T00:00:03.000Z" },
        upTo: 3,
      });
    }).pipe(Effect.provide(engineDatabase())),
);
