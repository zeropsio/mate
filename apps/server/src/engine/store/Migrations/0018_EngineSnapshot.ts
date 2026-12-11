import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/**
 * An owner's snapshots, one per key (its kind's state shape and epoch): the running build reads and
 * writes its own key's row, and a staged build folds its own (`mate prefold`) beside it while the
 * running one serves, so a shape change costs the boot only the events written since. Each owner's
 * snapshot moves here from its row, keyed by the `v` it was written under.
 */
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE engine_snapshot (
      owner_id TEXT NOT NULL,
      key TEXT NOT NULL,
      seq INTEGER NOT NULL,
      state_json TEXT NOT NULL,
      PRIMARY KEY (owner_id, key)
    )
  `;
  yield* sql`
    INSERT INTO engine_snapshot (owner_id, key, seq, state_json)
    SELECT conversation_id, CAST(json_extract(snapshot_json, '$.v') AS TEXT), snapshot_seq,
      json_extract(snapshot_json, '$.state')
    FROM engine_conversation
    WHERE snapshot_seq IS NOT NULL AND json_valid(snapshot_json)
      AND json_type(snapshot_json, '$.v') IS NOT NULL
      AND json_type(snapshot_json, '$.state') = 'object'
  `;
  yield* sql`ALTER TABLE engine_conversation DROP COLUMN snapshot_json`;
  yield* sql`ALTER TABLE engine_conversation DROP COLUMN snapshot_seq`;
});
