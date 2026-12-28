/** The wakes (`engine_wake`). */
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";
import type { SqlError } from "effect/sql/SqlError";
import type { WakeId } from "@t3tools/contracts";

import type { WakeKind } from "../ports.ts";

interface ArmedWakeRow {
  readonly wake_id: string;
  readonly owner_conversation_id: string;
  readonly principal_json: string;
}

interface FoundRow {
  readonly found: number;
}

interface EarliestWake {
  readonly wake_id: string;
  readonly owner_conversation_id: string;
  readonly at: number;
  readonly armed_seq: number;
  readonly fire_failures: number;
}

interface Arming {
  readonly wakeId: WakeId;
  readonly armedSeq: number;
}

export class Wakes extends Context.Service<
  Wakes,
  {
    readonly armedOfKind: (kind: WakeKind) => Effect.Effect<ReadonlyArray<ArmedWakeRow>, SqlError>;
    readonly everArmed: (
      kind: WakeKind,
      key: string,
    ) => Effect.Effect<ReadonlyArray<FoundRow>, SqlError>;
    readonly earliest: Effect.Effect<ReadonlyArray<EarliestWake>, SqlError>;
    readonly backOff: (
      wake: Arming,
      failures: number,
      now: number,
    ) => Effect.Effect<void, SqlError>;
    readonly drop: (wake: Arming, now: number) => Effect.Effect<void, SqlError>;
  }
>()("t3/engine/store/Wakes") {}

/** A failed fire waits `min(5 min, 1 s · 2^(failures − 1))` before it is tried again. */
const wakeRetryMs = (failures: number): number =>
  Math.min(5 * 60_000, 1_000 * 2 ** Math.max(0, failures - 1));

export const layer = Layer.effect(
  Wakes,
  Effect.map(SqlClient.SqlClient, (sql) =>
    Wakes.of({
      armedOfKind: (kind) => sql<ArmedWakeRow>`
        SELECT wake_id, owner_conversation_id, principal_json FROM engine_wake
        WHERE kind = ${kind} AND state = 'armed'
      `,
      everArmed: (kind, key) => sql<FoundRow>`
        SELECT 1 AS found FROM engine_wake
        WHERE kind = ${kind} AND wake_id = owner_conversation_id || '/w/' || kind || '/' || ${key}
        LIMIT 1
      `,
      earliest: sql<EarliestWake>`
    SELECT wake_id, owner_conversation_id, max(due_at, coalesce(retry_at, 0)) AS at, armed_seq,
      fire_failures
    FROM engine_wake
    WHERE state = 'armed' ORDER BY at, wake_id LIMIT 1
  `,
      backOff: (wake, failures, now) =>
        sql`
      UPDATE engine_wake SET fire_failures = ${failures}, retry_at = ${now + wakeRetryMs(failures)}
      WHERE wake_id = ${wake.wakeId} AND state = 'armed' AND armed_seq = ${wake.armedSeq}
    `.pipe(Effect.asVoid),
      drop: (wake, now) =>
        sql`
        UPDATE engine_wake SET state = 'dropped', fired_at = ${now}
        WHERE wake_id = ${wake.wakeId} AND state = 'armed' AND armed_seq = ${wake.armedSeq}
      `.pipe(Effect.asVoid),
    }),
  ),
);
