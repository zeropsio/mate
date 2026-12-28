/** One transaction over several stores: what they write inside `run` stands together or not at all. */
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";
import type { SqlError } from "effect/sql/SqlError";

export class Transaction extends Context.Service<
  Transaction,
  {
    readonly run: <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E | SqlError, R>;
  }
>()("t3/persistence/Transaction") {}

export const layer = Layer.effect(
  Transaction,
  Effect.map(SqlClient.SqlClient, (sql) => Transaction.of({ run: sql.withTransaction })),
);
