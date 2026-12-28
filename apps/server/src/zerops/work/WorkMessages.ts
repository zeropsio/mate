import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";
import type { SqlError } from "effect/sql/SqlError";

import type { WorkEvent } from "./messageLifecycle.ts";

interface MessageJsonRow {
  readonly message_json: string;
}

export class WorkMessages extends Context.Service<
  WorkMessages,
  {
    readonly take: (
      event: Extract<WorkEvent, { _tag: "MessageTaken" }>,
      json: string,
    ) => Effect.Effect<void, SqlError>;
    readonly acknowledge: (
      event: Extract<WorkEvent, { _tag: "MessageAcked" }>,
    ) => Effect.Effect<void, SqlError>;
    readonly takenMessage: (
      messageId: string,
    ) => Effect.Effect<ReadonlyArray<MessageJsonRow>, SqlError>;
  }
>()("t3/zerops/work/WorkMessages") {}

export const layer = Layer.effect(
  WorkMessages,
  Effect.map(SqlClient.SqlClient, (sql) =>
    WorkMessages.of({
      take: (event, json) =>
        sql`
          INSERT INTO engine_work_message (message_id, message_json)
          VALUES (${event.message.id}, ${json})
          ON CONFLICT (message_id) DO NOTHING
        `.pipe(Effect.asVoid),
      acknowledge: (event) =>
        sql`DELETE FROM engine_work_message WHERE message_id = ${event.messageId}`.pipe(
          Effect.asVoid,
        ),
      takenMessage: (messageId) =>
        sql<MessageJsonRow>`
      SELECT message_json FROM engine_work_message WHERE message_id = ${messageId}
    `,
    }),
  ),
);
