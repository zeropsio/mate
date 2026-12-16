import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { engineDatabase } from "../testing/fixtures.ts";
import { turnRun } from "./turnRun.ts";

const principal = JSON.stringify({ kind: "person", subject: "ana" });
const trigger = JSON.stringify({ kind: "person", itemId: "p-1" });
const done = JSON.stringify({ kind: "completed" });

/** A run, live or ended, with the driver's id for its own turn when it has one. */
const run = (n: number, ended: boolean, providerTurnId: string | null) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      INSERT INTO engine_run (run_id, conversation_id, ordinal, seq, rev, trigger_json,
        principal_json, state, maintenance, end_json, queued_at, provider_turn_id)
      VALUES (${`r-${n}`}, 'c', ${n}, ${n * 10}, 1, ${trigger}, ${principal},
        ${ended ? "ended" : "running"}, 0, ${ended ? done : null}, ${n}, ${providerTurnId})
    `;
  });
const filed = (providerTurnId: string, n: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`INSERT INTO engine_filed_turn (provider_turn_id, run_id) VALUES (${providerTurnId}, ${`r-${n}`})`;
  });
const found = (providerTurnId: string) =>
  Effect.map(turnRun(providerTurnId), (row) => row?.run_id ?? null);

// witness: apps/server/src/engine/read/turnRun.ts | ORDER BY end_json IS NOT NULL, ordinal DESC LIMIT 1 → ORDER BY ordinal DESC LIMIT 1
it.effect(
  "RS-TURNRUN: A provider turn's run is the run whose own turn it is or the run it was filed under, the live one first among them, else the latest; breaks: a lookup by the turn a live message runs in answers an ended run that once held it, and a lease or a card lands on that ended run",
  () =>
    Effect.gen(function* () {
      yield* run(1, false, "x1");
      yield* run(2, true, null);
      yield* filed("x1", 2);
      yield* run(3, true, null);
      yield* filed("x2", 3);
      yield* run(4, true, "x3");
      yield* run(5, true, "x3");
      assert.deepStrictEqual(
        [yield* found("x1"), yield* found("x2"), yield* found("x3"), yield* found("x9")],
        ["r-1", "r-3", "r-5", null],
      );
    }).pipe(Effect.provide(engineDatabase())),
);
