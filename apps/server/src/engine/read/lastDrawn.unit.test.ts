import { ConversationId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";
import { expect, it } from "@effect/vitest";

import { sqliteWithEngineTables } from "../testing/fixtures.ts";
import { readLastDrawn } from "./lastDrawn.ts";

const mate = ConversationId.make("mate");

// witness: apps/server/src/engine/read/lastDrawn.ts |       WHERE conversation_id = ${conversationId} AND kind IN ('person', 'note') →       WHERE conversation_id = ${conversationId}
it.effect(
  "RS-LAST-DRAWN: The item a conversation drew last is its newest person's message, by the send's id and a resend's by the message's, or its newest note, never a thought or a call drawn inside their turn, and none in a conversation with neither; breaks: a crew run started after the Mate thought stands at the conversation's end, or after a message the page never drew",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      let seq = 0;
      const item = (id: string, kind: string, body: object, conversation: string = mate) => {
        seq += 1;
        return sql`
          INSERT INTO engine_item
            (item_id, conversation_id, run_id, kind, state, by_json, body_json, opened_seq, rev, at)
          VALUES (${id}, ${conversation}, NULL, ${kind}, 'closed', '{"kind":"mate"}',
            ${JSON.stringify({ kind, ...body })}, ${seq}, 1, ${seq})
        `;
      };
      expect(yield* readLastDrawn(mate)).toBeUndefined();
      yield* item("item-ask", "person", { text: "Fix the cart", attachments: [], sendId: "m-ask" });
      expect(yield* readLastDrawn(mate)).toBe("m-ask");
      yield* item("item-answer", "note", { text: "On it." });
      yield* item("item-thought", "thought", { text: "The cart's total…" });
      yield* item("item-call", "call", { toolName: "read" });
      yield* item("item-other", "note", { text: "Elsewhere." }, "other");
      expect(yield* readLastDrawn(mate)).toBe("item-answer");
      yield* item("item-resent", "person", {
        text: "And the footer",
        attachments: [],
        sendId: "m-footer#next",
      });
      expect(yield* readLastDrawn(mate)).toBe("m-footer");
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);
