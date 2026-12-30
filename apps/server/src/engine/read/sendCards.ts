/**
 * What a conversation put on cards that HQ keeps the answer to: its questions to another Mate, for a
 * person to send, and the release it asks for.
 *
 * @module engine/read/sendCards
 */
import { readZeropsProposal } from "@t3tools/client-runtime/zerops/model";
import type { ConversationId, MateAttentionRelease, MateAttentionSend } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { MATE_MESSAGE_TOOL } from "./askedIn.ts";

/** A card of one conversation: its proposal, the asked Mate's project and when it was put. */
export type SendCard = Omit<MateAttentionSend, "threadId">;

/** The release a conversation asks for: the proposal of its newest release card, and when it was put. */
export type ReleaseAsk = Omit<MateAttentionRelease, "threadId">;

const RELEASE_TOOL = "zerops_propose_release";

/** A conversation's cards since a place in its record, and the place read up to. */
export interface SendCards {
  readonly cards: ReadonlyArray<SendCard>;
  /** The newest release card among them; none where none came. */
  readonly release?: ReleaseAsk;
  readonly upTo: number;
}

/**
 * The cards `conversation`'s record gained after `after` (0 for all of it), the oldest first:
 * only what moved since is read, on the record's own order, so a reader that keeps its place never
 * reads the whole again.
 */
export const readSendCards = (conversation: ConversationId, after: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    // The place first: a card committed between the two reads is read again, never missed.
    const [held] = yield* sql<{ readonly head_seq: number }>`
      SELECT head_seq FROM engine_conversation WHERE conversation_id = ${conversation}
    `;
    const rows = yield* sql<{
      readonly at: number;
      readonly tool: string;
      readonly result: string | null;
    }>`
      SELECT at, json_extract(body_json, '$.result.toolName') AS tool,
        json_extract(body_json, '$.result.resultText') AS result
      FROM engine_item INDEXED BY engine_item_by_rev
      WHERE conversation_id = ${conversation} AND rev > ${after} AND kind = 'call'
        AND (instr(body_json, ${MATE_MESSAGE_TOOL}) > 0 OR instr(body_json, ${RELEASE_TOOL}) > 0)
        AND json_extract(body_json, '$.result.toolName') IN (${MATE_MESSAGE_TOOL}, ${RELEASE_TOOL})
      ORDER BY opened_seq
    `;
    const cards: Array<SendCard> = [];
    let release: ReleaseAsk | undefined;
    for (const { at, tool, result } of rows) {
      const proposal = readZeropsProposal(tool, result ?? undefined);
      const since = DateTime.formatIso(DateTime.makeUnsafe(at));
      if (proposal?.kind === "mate.message")
        cards.push({ id: proposal.id, to: proposal.params.to.projectId, since });
      if (proposal?.kind === "release.offer") release = { id: proposal.id, since };
    }
    return {
      cards,
      ...(release === undefined ? {} : { release }),
      upTo: held?.head_seq ?? after,
    } satisfies SendCards;
  });
