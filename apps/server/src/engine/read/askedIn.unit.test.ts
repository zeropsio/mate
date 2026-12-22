import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { engineDatabase } from "../testing/fixtures.ts";
import { readAskedIn } from "./askedIn.ts";

/** A conversation whose `zerops_message_mate` call closed with this result. */
const asked = (conversation: string, resultText: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      INSERT INTO engine_conversation (conversation_id, head_seq, updated_at)
      VALUES (${conversation}, 1, 1)
    `;
    yield* sql`
      INSERT INTO engine_item (item_id, conversation_id, run_id, kind, state, by_json, body_json,
        opened_seq, rev, at)
      VALUES (${`i-${conversation}`}, ${conversation}, 'r', 'call', 'closed', '{"kind":"mate"}',
        ${JSON.stringify({ result: { toolName: "zerops_message_mate", resultText } })}, 1, 1, 1)
    `;
  });

// witness: apps/server/src/engine/read/askedIn.ts | '$.proposal.id' → '$.proposal.none'
it.effect(
  "RS-ASKEDIN: The answer to an ask goes to the conversation that asked, whether its call sent the message or put it on a card a person sent; breaks: a branch conversation's ask is approved and its answer opens in the main conversation",
  () =>
    Effect.gen(function* () {
      yield* asked("refused", "There is no Mate you can ask by that name.");
      yield* asked("sent", JSON.stringify({ message: { id: "m-1" }, note: "Sent to Vera." }));
      yield* asked("card", JSON.stringify({ proposal: { id: "p-1" }, note: "Nothing was sent." }));
      assert.deepStrictEqual(
        [yield* readAskedIn("m-1"), yield* readAskedIn("p-1"), yield* readAskedIn("m-2")],
        ["sent", "card", undefined],
      );
    }).pipe(Effect.provide(engineDatabase())),
);
