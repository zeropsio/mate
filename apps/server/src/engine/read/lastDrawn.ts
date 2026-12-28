/**
 * The item a conversation drew last, by the id the conversation draws it by: what a crew run
 * started from it stands after.
 *
 * @module engine/read/lastDrawn
 */
import type { ConversationId } from "@t3tools/contracts";
import { drawnItemId } from "@t3tools/shared/engineItems";
import * as Effect from "effect/Effect";

import { Items } from "../store/Items.ts";

/**
 * The conversation's last person's message or note, by its drawn id (a person's by its send's);
 * none when it has neither. Thoughts and calls are drawn inside their turn, never as a row of
 * their own to stand after.
 */
export const readLastDrawn = (conversationId: ConversationId) =>
  Effect.gen(function* () {
    const itemStore = yield* Items;
    const [row] = yield* itemStore.lastDrawn(conversationId);
    return row === undefined ? undefined : drawnItemId({ id: row.item_id, sendId: row.send_id });
  });
