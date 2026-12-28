/** The stand-ups (`zerops/standUp/StandUp.ts`) in `zerops_stand_ups`. */
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import type { SqlError } from "effect/sql/SqlError";
import * as SqlSchema from "effect/sql/SqlSchema";

import { StandUp, type NewStandUp, type StandUpMove } from "../zerops/standUp/StandUp.ts";

export class StandUps extends Context.Service<
  StandUps,
  {
    readonly of: (
      projectId: string,
    ) => Effect.Effect<Option.Option<StandUp>, SqlError | Schema.SchemaError>;
    /** Records one unless the project has one; whether this call recorded it. */
    readonly begin: (standUp: NewStandUp) => Effect.Effect<boolean, SqlError>;
    /** Writes a decided move over what it was decided on; false when that has changed since. */
    readonly apply: (move: StandUpMove) => Effect.Effect<boolean, SqlError>;
  }
>()("t3/persistence/StandUps") {}

const wrote = Effect.map((rows: ReadonlyArray<unknown>) => rows.length === 1);

export const layer = Layer.effect(
  StandUps,
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const read = SqlSchema.findOneOption({
      Request: Schema.String,
      Result: StandUp,
      execute: (projectId) => sql`
        SELECT project_id AS "projectId", thread_id AS "threadId", command_id AS "commandId", started_at AS "startedAt",
          source AS "state", user_id AS "userId"
        FROM zerops_stand_ups WHERE project_id = ${projectId}`,
    });
    return StandUps.of({
      of: read,
      begin: (it) =>
        sql`
          INSERT INTO zerops_stand_ups (project_id, thread_id, command_id, user_id, source, started_at)
          VALUES (${it.projectId}, ${it.threadId}, ${it.commandId}, ${it.userId}, ${it.state}, ${it.startedAt})
          ON CONFLICT (project_id) DO NOTHING RETURNING project_id`.pipe(wrote),
      apply: ({ from, to }) =>
        sql`
          UPDATE zerops_stand_ups SET source = ${to.state}, command_id = ${to.commandId}, started_at = ${to.startedAt}
          WHERE project_id = ${from.projectId} AND command_id = ${from.commandId} AND source = ${from.state}
          RETURNING project_id`.pipe(wrote),
    });
  }),
);
