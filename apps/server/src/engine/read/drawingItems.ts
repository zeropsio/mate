/**
 * What a conversation's writers in a design are read from (`designWriters`): the calls, helper
 * works and messages of its runs at work, its running ones and those a subagent still works for,
 * the newest at most {@link DRAWING_ITEMS_MOST}, in their order. Nothing of an ended run is read.
 *
 * @module engine/read/drawingItems
 */
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";
import type { ConversationId } from "@t3tools/contracts";

import { itemsOfRows, type ItemRow } from "../wire/records.ts";

/** A writer's last touch is among a run's newest calls: older ones place no hand. */
export const DRAWING_ITEMS_MOST = 400;

export const drawingItems = (conversationId: ConversationId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<ItemRow>`
      SELECT * FROM engine_item WHERE +conversation_id = ${conversationId}
        AND kind IN ('call', 'work', 'person')
        AND run_id IN (
          SELECT run_id FROM engine_run
          WHERE +conversation_id = ${conversationId} AND ended_at IS NULL
          UNION
          SELECT run_id FROM engine_item
          WHERE +conversation_id = ${conversationId} AND kind = 'work'
            AND json_extract(body_json, '$.workKind') = 'helper'
            AND json_extract(body_json, '$.status') IN ('running', 'waiting')
        )
      ORDER BY opened_seq DESC LIMIT ${DRAWING_ITEMS_MOST}
    `;
    return yield* itemsOfRows(rows.toReversed());
  });
