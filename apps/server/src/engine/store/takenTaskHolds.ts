import {
  type ConversationId,
  type Rejection,
  type RunId,
  SIGNED_IN_WAKE,
  type TaskTakeHeld,
  type TaskTakeReleased,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/** Every Send door competes for the same task's hold, inside its receipt transaction. */
export const reserveTaskTake = Effect.fnUntraced(function* (hold: typeof TaskTakeHeld.Type) {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql`
    INSERT INTO engine_task_take (task_id, conversation_id, run_id, take)
    VALUES (${hold.taskId}, ${hold.conversationId}, ${hold.runId}, ${hold.take ?? null})
    ON CONFLICT (task_id) DO UPDATE SET
      conversation_id = excluded.conversation_id, run_id = excluded.run_id, take = excluded.take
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

/**
 * The taken tasks whose own brief never reached the agent, a Try again of it at work aside: HQ may
 * have ended one without a word to the Mate.
 */
export const readUnbegunTakes = (sql: SqlClient.SqlClient) =>
  sql<{ readonly task_id: string }>`
    WITH RECURSIVE work (task_id, conversation_id, run_id, begun) AS (
      SELECT held.task_id, held.conversation_id, run.run_id, 0
      FROM engine_task_take AS held JOIN engine_run AS run ON run.run_id = held.run_id
      WHERE run.started_at IS NULL
      UNION ALL
      SELECT work.task_id, work.conversation_id, later.run_id,
        later.started_at IS NOT NULL AND later.state != 'ended'
      FROM work JOIN engine_run AS later
        ON later.conversation_id = work.conversation_id AND later.joins = work.run_id
    )
    SELECT task_id FROM work GROUP BY task_id HAVING max(begun) = 0
  `.pipe(Effect.map((rows) => rows.map((row) => row.task_id)));

/**
 * A person's Try again, or their sign-in, can deliver a refused brief. An agent's own turn can join the
 * same run without ever receiving the brief.
 */
export const readTaskTake = (
  sql: SqlClient.SqlClient,
  taskId: string,
  conversationId?: ConversationId,
) =>
  sql<{
    readonly conversation_id: ConversationId;
    readonly run_id: RunId;
    readonly take: number | null;
    readonly started: number;
  }>`
    WITH RECURSIVE brief (conversation_id, original, take, run_id, started_at) AS (
      SELECT held.conversation_id, held.run_id, held.take, run.run_id, run.started_at
      FROM engine_task_take AS held JOIN engine_run AS run ON run.run_id = held.run_id
      WHERE held.task_id = ${taskId} AND (${conversationId ?? null} IS NULL OR held.conversation_id = ${conversationId ?? null})
      UNION ALL
      SELECT brief.conversation_id, brief.original, brief.take, later.run_id, later.started_at
      FROM brief JOIN engine_run AS later
        ON later.conversation_id = brief.conversation_id AND later.joins = brief.run_id
      WHERE (json_extract(later.trigger_json, '$.kind') = 'person'
          OR json_extract(later.trigger_json, '$.cause') = ${SIGNED_IN_WAKE})
        AND brief.started_at IS NULL
    )
    SELECT conversation_id, original AS run_id, take, max(started_at IS NOT NULL) AS started
    FROM brief GROUP BY conversation_id, original, take
  `.pipe(
    Effect.map(([row]) =>
      row === undefined
        ? undefined
        : {
            conversationId: row.conversation_id,
            runId: row.run_id,
            started: row.started === 1,
            ...(row.take === null ? {} : { take: row.take }),
          },
    ),
  );
