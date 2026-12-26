/**
 * The run a provider turn belongs to, as the engine's tables hold it: the run whose own turn it is,
 * or the run a turn filed beside another run's own is filed under (`engine_filed_turn`).
 *
 * @module engine/read/turnRun
 */
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import type { RunEndRow } from "./messageRuns.ts";

/**
 * One run holds a turn: a message that went into a filed turn takes its row from the run it was
 * filed under. A message that joined a running turn shares its driver's id with that turn's run:
 * the latest answers.
 */
export const turnRun = (providerTurnId: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [row] = yield* sql<RunEndRow>`
      SELECT run_id, end_json, end_source, started_at, principal_json, stop_asked_json FROM engine_run
      WHERE provider_turn_id = ${providerTurnId}
        OR run_id IN (SELECT run_id FROM engine_filed_turn WHERE provider_turn_id = ${providerTurnId})
      ORDER BY ordinal DESC LIMIT 1
    `;
    return row;
  });
