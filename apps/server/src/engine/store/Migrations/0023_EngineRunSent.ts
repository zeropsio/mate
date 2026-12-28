import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/**
 * A finished run as an opening sends it (`engine/store/SentRuns.ts`), made by the first window that
 * shows it. It holds what the run's tally kept of its closed cards, so the tally gives those up,
 * with the count of changes they were kept at.
 */
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE engine_run_sent (
      run_id TEXT PRIMARY KEY,
      shape TEXT NOT NULL,
      run_json TEXT NOT NULL,
      cards_json TEXT,
      cards_bytes INTEGER NOT NULL
    )
  `;
  yield* sql`
    UPDATE engine_run_tally SET tally_json = json_remove(tally_json, '$.cards', '$.rev')
    WHERE json_valid(tally_json)
  `;
});
