/**
 * Which conversation asked another Mate, so the answer goes back to it.
 *
 * @module engine/read/askedIn
 */
import { ConversationId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import { ConversationRows } from "../store/ConversationRows.ts";

import { Items } from "../store/Items.ts";

/**
 * The conversation whose `zerops_message_mate` call sent the message `messageId`, or put it on a
 * card a person sent: such a message carries its proposal's id (the web approves it under that id).
 * Conversation by conversation, each on its calls' index, the id exactly as the result's JSON names
 * it (a refusal's plain words are no JSON and match nothing).
 */
export const readAskedIn = (messageId: string) =>
  Effect.gen(function* () {
    const conversationStore = yield* ConversationRows;
    const itemStore = yield* Items;
    const conversations = yield* conversationStore.allOwnerIds;
    for (const { conversation_id } of conversations) {
      const [hit] = yield* itemStore.sentOrProposedMessage(conversation_id, messageId);
      if (hit !== undefined) return ConversationId.make(conversation_id);
    }
    return undefined;
  });
