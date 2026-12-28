/**
 * Each finished run as an opening sends it (`engine_run_sent`): its record, the messages, asks and
 * published pages a window shows of it, and what its closed card draws, encoded once for the wire
 * by the first window that shows it finished (`engine/wire/sentRuns.ts`). A row stands for the run
 * as its records are now: whatever writes one of them takes the row away in the same transaction,
 * so none is ever read past a change.
 *
 * @module engine/store/SentRuns
 */
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";
import type { SqlError } from "effect/sql/SqlError";

interface SentRunRow {
  readonly run_id: string;
  readonly run_json: string;
  readonly cards_json: string | null;
  readonly cards_bytes: number;
}

export class SentRuns extends Context.Service<
  SentRuns,
  {
    /** The kept forms of these runs, as made in this shape. */
    readonly kept: (
      runIds: ReadonlyArray<string>,
      shape: string,
    ) => Effect.Effect<ReadonlyArray<SentRunRow>, SqlError>;
    /** Keeps a run's sent form, in the transaction that read what it was made of. */
    readonly keepRun: (
      runId: string,
      shape: string,
      runJson: string,
    ) => Effect.Effect<void, SqlError>;
    /** Keeps what a kept run's closed card draws, in the transaction that read it. */
    readonly keepCards: (
      runId: string,
      shape: string,
      cardsJson: string,
      bytes: number,
    ) => Effect.Effect<void, SqlError>;
    readonly dropOfItem: (itemId: string) => Effect.Effect<void, SqlError>;
  }
>()("t3/engine/store/SentRuns") {}

/** Takes a run's sent form away: its record or one of its items changed. */
export const dropSentRun = (sql: SqlClient.SqlClient, runId: string) =>
  sql`DELETE FROM engine_run_sent WHERE run_id = ${runId}`;

/** Takes away the sent form of the run a request was asked in. */
export const dropSentRunOfRequest = (sql: SqlClient.SqlClient, requestId: string) =>
  sql`
    DELETE FROM engine_run_sent
    WHERE run_id = (SELECT run_id FROM engine_request WHERE request_id = ${requestId})
  `;

/** Takes away the sent form of the run an item is of: what is kept beside its record changed. */
export const dropSentRunOfItem = (sql: SqlClient.SqlClient, itemId: string) =>
  sql`
    DELETE FROM engine_run_sent
    WHERE run_id = (SELECT run_id FROM engine_item WHERE item_id = ${itemId})
  `;

export const layer = Layer.effect(
  SentRuns,
  Effect.map(SqlClient.SqlClient, (sql) =>
    SentRuns.of({
      kept: (runIds, shape) => sql<SentRunRow>`
  SELECT run_id, run_json, cards_json, cards_bytes FROM engine_run_sent
  WHERE ${sql.in("run_id", runIds)} AND shape = ${shape}
`,
      keepRun: (runId, shape, runJson) =>
        sql`
  INSERT INTO engine_run_sent (run_id, shape, run_json, cards_json, cards_bytes)
  VALUES (${runId}, ${shape}, ${runJson}, NULL, 0)
  ON CONFLICT (run_id) DO UPDATE SET
    shape = excluded.shape, run_json = excluded.run_json, cards_json = NULL, cards_bytes = 0
`.pipe(Effect.asVoid),
      keepCards: (runId, shape, cardsJson, bytes) =>
        sql`
  UPDATE engine_run_sent SET cards_json = ${cardsJson}, cards_bytes = ${bytes}
  WHERE run_id = ${runId} AND shape = ${shape}
`.pipe(Effect.asVoid),
      dropOfItem: (itemId) => dropSentRunOfItem(sql, itemId).pipe(Effect.asVoid),
    }),
  ),
);
