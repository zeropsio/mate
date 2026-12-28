/**
 * Which conversation asked another Mate, so the answer goes back to it.
 *
 * @module engine/read/askedIn
 */
import { ConversationId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { ConversationRows } from "../store/ConversationRows.ts";

/** The tool a Mate messages another Mate with (zcp's). */
export const MATE_MESSAGE_TOOL = "zerops_message_mate";

/**
 * The conversation whose `zerops_message_mate` call sent the message `messageId`, or put it on a
 * card a person sent: such a message carries its proposal's id (the web approves it under that id).
 * Conversation by conversation, each on its calls' index, the id exactly as the result's JSON names
 * it (a refusal's plain words are no JSON and match nothing).
 */
export const readAskedIn = (messageId: string) =>
  Effect.gen(function* () {
    const conversationStore = yield* ConversationRows;
    const sql = yield* SqlClient.SqlClient;
    const conversations = yield* conversationStore.allOwnerIds;
    for (const { conversation_id } of conversations) {
      const [hit] = yield* sql<{ readonly found: number }>`
        SELECT 1 AS found FROM engine_item
        WHERE conversation_id = ${conversation_id} AND kind = 'call'
          AND json_extract(body_json, '$.result.toolName') = ${MATE_MESSAGE_TOOL}
          AND CASE WHEN json_valid(json_extract(body_json, '$.result.resultText'))
            THEN COALESCE(
              json_extract(json_extract(body_json, '$.result.resultText'), '$.message.id'),
              json_extract(json_extract(body_json, '$.result.resultText'), '$.proposal.id'))
            END = ${messageId}
        LIMIT 1
      `;
      if (hit !== undefined) return ConversationId.make(conversation_id);
    }
    return undefined;
  });
