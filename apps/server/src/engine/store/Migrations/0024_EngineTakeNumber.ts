import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/** HQ's number of the held take. A take held from before has none. */
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE engine_task_take ADD COLUMN take INTEGER`;
});
