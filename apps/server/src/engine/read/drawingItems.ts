/**
 * What a conversation's writers in a design are read from (`designWriters`): the calls, helper
 * works and messages of its runs at work, its running ones and those a subagent still works for,
 * the newest at most {@link DRAWING_ITEMS_MOST}, in their order. No other run's item is read.
 *
 * @module engine/read/drawingItems
 */
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";
import type { ConversationId } from "@t3tools/contracts";

import type { ItemRow } from "../store/Items.ts";
import { itemsOfRows } from "../wire/records.ts";

/** A writer's last touch is among a run's newest calls: older ones place no hand. */
export const DRAWING_ITEMS_MOST = 400;

export const drawingItems = (conversationId: ConversationId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    // Each part goes by an index of its own (`engine_run_not_ended`, `engine_item_by_state`,
    // `engine_item_by_run`): what is read grows with the runs at work, never with the conversation.
    const rows = yield* sql<ItemRow>`
      SELECT * FROM engine_item
      WHERE run_id IN (
          SELECT run_id FROM engine_run
          WHERE conversation_id = ${conversationId} AND state != 'ended'
          UNION
          SELECT run_id FROM engine_item
          WHERE conversation_id = ${conversationId} AND kind = 'work' AND state = 'open'
            AND json_extract(body_json, '$.workKind') = 'helper'
            AND json_extract(body_json, '$.status') IN ('running', 'waiting')
        )
        AND kind IN ('call', 'work', 'person')
      ORDER BY opened_seq DESC LIMIT ${DRAWING_ITEMS_MOST}
    `;
    return yield* itemsOfRows(rows.toReversed());
  });
