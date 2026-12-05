import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE engine_task_take (
      task_id TEXT PRIMARY KEY NOT NULL,
      conversation_id TEXT NOT NULL,
      run_id TEXT
    )
  `;
});
