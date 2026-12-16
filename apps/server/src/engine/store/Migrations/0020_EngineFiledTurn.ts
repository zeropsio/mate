import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/**
 * The turns filed under a run beside its own (`TurnFiled`), by the driver's id for each: a lookup
 * by a provider turn (the agent's tools name their turn so) finds that run.
 */
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE engine_filed_turn (
      provider_turn_id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL
    )
  `;
});
