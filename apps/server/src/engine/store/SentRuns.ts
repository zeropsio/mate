/**
 * Each finished run as an opening sends it (`engine_run_sent`): its record, the messages, asks and
 * published pages a window shows of it, and what its closed card draws, encoded once for the wire
 * by the first window that shows it finished (`engine/wire/sentRuns.ts`). A row stands for the run
 * as its records are now: whatever writes one of them takes the row away in the same transaction,
 * so none is ever read past a change.
 *
 * @module engine/store/SentRuns
 */
import type * as SqlClient from "effect/sql/SqlClient";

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

/** The kept forms of these runs, as made in this shape. */
export const readSentRuns = (
  sql: SqlClient.SqlClient,
  runIds: ReadonlyArray<string>,
  shape: string,
) => sql<{
  readonly run_id: string;
  readonly run_json: string;
  readonly cards_json: string | null;
  readonly cards_bytes: number;
}>`
  SELECT run_id, run_json, cards_json, cards_bytes FROM engine_run_sent
  WHERE ${sql.in("run_id", runIds)} AND shape = ${shape}
`;

/** Keeps a run's sent form, in the transaction that read what it was made of. */
export const keepSentRun = (
  sql: SqlClient.SqlClient,
  runId: string,
  shape: string,
  runJson: string,
) => sql`
  INSERT INTO engine_run_sent (run_id, shape, run_json, cards_json, cards_bytes)
  VALUES (${runId}, ${shape}, ${runJson}, NULL, 0)
  ON CONFLICT (run_id) DO UPDATE SET
    shape = excluded.shape, run_json = excluded.run_json, cards_json = NULL, cards_bytes = 0
`;

/** Keeps what a kept run's closed card draws, in the transaction that read it. */
export const keepSentCards = (
  sql: SqlClient.SqlClient,
  runId: string,
  shape: string,
  cardsJson: string,
  bytes: number,
) => sql`
  UPDATE engine_run_sent SET cards_json = ${cardsJson}, cards_bytes = ${bytes}
  WHERE run_id = ${runId} AND shape = ${shape}
`;
