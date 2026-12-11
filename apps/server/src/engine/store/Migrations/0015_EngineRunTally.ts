import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { EMPTY_TALLY, tallied, tallyText, type RunTally, type TalliedItem } from "../runTally.ts";

/**
 * Each run's tally, folded at commit from then on (`runTally`); the runs already held are
 * folded here once from their items as stored.
 */
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE engine_run_tally (
      run_id TEXT PRIMARY KEY NOT NULL,
      conversation_id TEXT NOT NULL,
      tally_json TEXT NOT NULL
    )
  `;
  const items = yield* sql<
    TalliedItem & { readonly run_id: string; readonly conversation_id: string }
  >`
    SELECT item_id, run_id, conversation_id, kind, state, by_json, body_json, opened_seq
    FROM engine_item WHERE run_id IS NOT NULL ORDER BY run_id, opened_seq
  `;
  const tallies = new Map<string, { conversationId: string; tally: RunTally }>();
  for (const item of items) {
    const held = tallies.get(item.run_id);
    tallies.set(item.run_id, {
      conversationId: item.conversation_id,
      tally: tallied(held?.tally ?? EMPTY_TALLY, undefined, item).tally,
    });
  }
  for (const [runId, { conversationId, tally }] of tallies)
    yield* sql`
      INSERT INTO engine_run_tally (run_id, conversation_id, tally_json)
      VALUES (${runId}, ${conversationId}, ${tallyText(tally)})
    `;
});
