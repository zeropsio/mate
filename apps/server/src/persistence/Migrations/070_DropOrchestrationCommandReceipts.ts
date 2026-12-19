import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/** Nothing records V1 command receipts: the engine keeps its own. Its indexes go with it. */
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`DROP TABLE IF EXISTS orchestration_command_receipts`;
});
