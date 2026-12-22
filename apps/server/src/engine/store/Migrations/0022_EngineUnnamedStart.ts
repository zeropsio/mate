import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/**
 * The open asks where to start that name no branch, as this version finds them: a zcp before it
 * named one asked them, no later ask or acquire settles them (`settleStarts`), and one whose
 * conversation went on without it leaves its person nothing to answer. The boot closes those once and
 * takes each off this list
 * (`closeUnnamedStarts`); one asked after this ran is never on it.
 */
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE IF NOT EXISTS engine_unnamed_start (
      request_id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL
    )
  `;
  yield* sql`
    INSERT OR IGNORE INTO engine_unnamed_start (request_id, conversation_id)
    SELECT request_id, conversation_id FROM engine_request
    WHERE state = 'open'
      AND json_extract(ask_json, '$.kind') = 'start'
      AND json_extract(ask_json, '$.start.branch') IS NULL
  `;
});
