/**
 * The questions a conversation put to another Mate on a card, for a person to send.
 *
 * @module engine/read/sendCards
 */
import { readZeropsProposal } from "@t3tools/client-runtime/zerops/model";
import type { ConversationId, MateAttentionSend } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { ConversationRows } from "../store/ConversationRows.ts";
import { Items, MATE_MESSAGE_TOOL } from "../store/Items.ts";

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
    const itemStore = yield* Items;
    // The place first: a card committed between the two reads is read again, never missed.
    const [held] = yield* conversationStore.head(conversation);
    const rows = yield* itemStore.sendCardResults(conversation, after);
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
