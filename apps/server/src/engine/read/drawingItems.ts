/**
 * `designWriters` reads the latest calls, helper work and messages in order, oldest first.
 * If a run has ended, it contributes items only while a helper still works.
 *
 * @module engine/read/drawingItems
 */
import * as Effect from "effect/Effect";
import type { ConversationId } from "@t3tools/contracts";

import { Items } from "../store/Items.ts";
import { itemsOfRows } from "../wire/records.ts";

export const drawingItems = (conversationId: ConversationId) =>
  Effect.gen(function* () {
    const itemStore = yield* Items;
    const rows = yield* itemStore.drawingItems(conversationId);
    return yield* itemsOfRows(rows.toReversed());
  });
