import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/** The Drafts each run is known to work on (`Run.about`); a run recorded before keeps none. */
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE engine_run ADD COLUMN about_json TEXT`;
});
