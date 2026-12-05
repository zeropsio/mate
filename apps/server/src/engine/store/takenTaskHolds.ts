import type {
  ConversationId,
  Rejection,
  RunId,
  TaskTakeHeld,
  TaskTakeReleased,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/** Every Send door competes for the same task's hold, inside its receipt transaction. */
export const reserveTaskTake = Effect.fnUntraced(function* (hold: typeof TaskTakeHeld.Type) {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql`
    INSERT INTO engine_task_take (task_id, conversation_id, run_id)
    VALUES (${hold.taskId}, ${hold.conversationId}, ${hold.runId})
    ON CONFLICT (task_id) DO UPDATE SET
      conversation_id = excluded.conversation_id, run_id = excluded.run_id
    WHERE engine_task_take.run_id IS NULL AND ${hold.fromHq ? 1 : 0} = 1
    RETURNING task_id
  `;
  if (rows.length === 0) return { reason: "task-brief-unavailable" } satisfies Rejection;
});

/** Keep the release so a delayed legacy client cannot open the next hold. */
export const releaseTaskTake = (sql: SqlClient.SqlClient, release: typeof TaskTakeReleased.Type) =>
  sql`
    UPDATE engine_task_take SET run_id = NULL
    WHERE task_id = ${release.taskId} AND run_id = ${release.runId}
  `.pipe(Effect.asVoid);

/** The current take's run and the engine's recorded evidence that it reached the agent. */
export const readTaskTake = (sql: SqlClient.SqlClient, taskId: string) =>
  sql<{
    readonly conversation_id: ConversationId;
    readonly run_id: RunId;
    readonly started_at: number | null;
  }>`
    SELECT held.conversation_id, held.run_id, run.started_at
    FROM engine_task_take AS held JOIN engine_run AS run ON run.run_id = held.run_id
    WHERE held.task_id = ${taskId}
  `.pipe(
    Effect.map(([row]) =>
      row === undefined
        ? undefined
        : {
            conversationId: row.conversation_id,
            runId: row.run_id,
            started: row.started_at !== null,
          },
    ),
  );
