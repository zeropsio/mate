import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/** Threads never get a worktree, so no project script runs on worktree creation any more. */
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    UPDATE projection_projects
    SET scripts_json = (
      SELECT json_group_array(json_remove(script.value, '$.runOnWorktreeCreate'))
      FROM json_each(projection_projects.scripts_json) AS script
    )
    WHERE scripts_json LIKE '%runOnWorktreeCreate%'
  `;
});
