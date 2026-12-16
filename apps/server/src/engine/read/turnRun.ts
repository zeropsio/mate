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
 * A turn can be both: filed under a run that ended, then the turn a later message went into. The
 * run still live in it answers, else the latest.
 */
export const turnRun = (providerTurnId: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [row] = yield* sql<RunEndRow>`
      SELECT run_id, end_json, end_source, started_at, principal_json FROM engine_run
      WHERE provider_turn_id = ${providerTurnId}
        OR run_id IN (SELECT run_id FROM engine_filed_turn WHERE provider_turn_id = ${providerTurnId})
      ORDER BY end_json IS NOT NULL, ordinal DESC LIMIT 1
    `;
    return row;
  });
