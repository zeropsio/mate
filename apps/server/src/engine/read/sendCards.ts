/**
 * The questions a conversation put to another Mate on a card, for a person to send.
 *
 * @module engine/read/sendCards
 */
import { readZeropsProposal } from "@t3tools/client-runtime/zerops/model";
import type { ConversationId, MateAttentionSend } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { ConversationRows } from "../store/ConversationRows.ts";
import { MATE_MESSAGE_TOOL } from "./askedIn.ts";

/** A card of one conversation: its proposal, the asked Mate's project and when it was put. */
export type SendCard = Omit<MateAttentionSend, "threadId">;

/** A conversation's cards since a place in its record, and the place read up to. */
export interface SendCards {
  readonly cards: ReadonlyArray<SendCard>;
  readonly upTo: number;
}

/**
 * The cards `conversation`'s record gained after `after` (0 for all of it), the oldest first:
 * only what moved since is read, on the record's own order, so a reader that keeps its place never
 * reads the whole again.
 */
export const readSendCards = (conversation: ConversationId, after: number) =>
  Effect.gen(function* () {
    const conversationStore = yield* ConversationRows;
    const sql = yield* SqlClient.SqlClient;
    // The place first: a card committed between the two reads is read again, never missed.
    const [held] = yield* conversationStore.head(conversation);
    const rows = yield* sql<{ readonly at: number; readonly result: string | null }>`
      SELECT at, json_extract(body_json, '$.result.resultText') AS result
      FROM engine_item INDEXED BY engine_item_by_rev
      WHERE conversation_id = ${conversation} AND rev > ${after} AND kind = 'call'
        AND instr(body_json, ${MATE_MESSAGE_TOOL}) > 0
        AND json_extract(body_json, '$.result.toolName') = ${MATE_MESSAGE_TOOL}
      ORDER BY opened_seq
    `;
    return {
      cards: rows.flatMap(({ at, result }): ReadonlyArray<SendCard> => {
        const proposal = readZeropsProposal(MATE_MESSAGE_TOOL, result ?? undefined);
        return proposal?.kind === "mate.message"
          ? [
              {
                id: proposal.id,
                to: proposal.params.to.projectId,
                since: DateTime.formatIso(DateTime.makeUnsafe(at)),
              },
            ]
          : [];
      }),
      upTo: held?.head_seq ?? after,
    } satisfies SendCards;
  });
