import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/**
 * The relay and DPoP are deleted. A stored session or pairing link loses the relay scopes; a
 * DPoP-bound one, which no proof can open any more, is deleted; the proof column goes.
 */
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  for (const table of ["auth_sessions", "auth_pairing_links"]) {
    yield* sql.unsafe(`
      UPDATE ${table}
      SET scopes = (
        SELECT json_group_array(value) FROM json_each(${table}.scopes)
        WHERE value NOT IN ('relay:read', 'relay:write')
      )
      WHERE EXISTS (
        SELECT 1 FROM json_each(${table}.scopes) WHERE value IN ('relay:read', 'relay:write')
      )
    `);
  }
  yield* sql`DELETE FROM auth_sessions WHERE method = 'dpop-access-token'`;
  yield* sql`DELETE FROM auth_pairing_links WHERE proof_key_thumbprint IS NOT NULL`;
  yield* sql`ALTER TABLE auth_pairing_links DROP COLUMN proof_key_thumbprint`;
});
