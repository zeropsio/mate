import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/** Each Mate message the work owner holds, by id: what admission reads of a message's run. */
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE engine_work_message (
      message_id TEXT PRIMARY KEY NOT NULL,
      message_json TEXT NOT NULL
    )
  `;
});
