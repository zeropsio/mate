import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/** The agent each run ran on (`RunAgent`); a run recorded before keeps none. */
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE engine_run ADD COLUMN agent_json TEXT`;
});
