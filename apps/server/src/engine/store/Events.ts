/** The engine's log and its receipts as readers ask them (`engine_event`, `engine_receipt`); `EngineStore` writes both. */
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";
import type { SqlError } from "effect/sql/SqlError";
import type { CommandClass, ConversationId, RunId } from "@t3tools/contracts";

interface EventAtRow {
  readonly at: number;
}

interface ReceiptRow {
  readonly result_json: string | null;
}

interface CrewBirthRow {
  readonly conversation_id: string;
  readonly at: number;
}

interface CrewOwnerRow {
  readonly conversation_id: string;
}

/** Only columns needed for timing; message text and non-call updates are not decoded. */
export interface RunTraceRow {
  readonly type: string;
  readonly at: number;
  readonly item: string | null;
  readonly kind: string | null;
  readonly step: string | null;
  readonly tool: string | null;
  readonly input: string | null;
  readonly action: string | null;
  readonly inputComplete: number | null;
  readonly command: CommandClass | null;
  readonly marker: string | null;
  readonly trigger: string | null;
  readonly cause: string | null;
}

export const RUN_TRACE_SQL = `
  SELECT type, at,
    json_extract(payload_json, '$.itemId') AS item, json_extract(payload_json, '$.body.kind') AS kind,
    json_extract(payload_json, '$.body.step') AS step, json_extract(payload_json, '$.body.tool.name') AS tool,
    json_extract(payload_json, '$.body.input') AS input,
    COALESCE(json_extract(payload_json, '$.body.shows.input.action'),
      json_extract(payload_json, '$.body.shows.item.arguments.action')) AS action,
    json_extract(payload_json, '$.body.timing.inputComplete') AS inputComplete,
    json_extract(payload_json, '$.body.timing.commandClass') AS command,
    json_extract(payload_json, '$.body.marker.kind') AS marker,
    json_extract(payload_json, '$.trigger.kind') AS trigger, json_extract(payload_json, '$.trigger.cause') AS cause
  FROM engine_event
  WHERE conversation_id = ? AND seq >= (SELECT seq FROM engine_run WHERE run_id = ?) AND run_id = ?
    AND type IN ('RunQueued', 'RunStarted', 'RunWaiting', 'RunResumed', 'RunEnded', 'ItemOpened', 'ItemUpdated', 'ItemClosed')
    AND (type <> 'ItemUpdated' OR json_extract(payload_json, '$.body.kind') = 'call')
  ORDER BY seq
`;

export class Events extends Context.Service<
  Events,
  {
    readonly dropProcessReceipts: (
      processPrefixes: readonly [string, ...string[]],
    ) => Effect.Effect<void, SqlError>;
    readonly firstAt: (
      conversationId: ConversationId,
    ) => Effect.Effect<ReadonlyArray<EventAtRow>, SqlError>;
    /** The run's events from its queueing onwards, in record order. */
    readonly runTrace: (
      conversation: ConversationId,
      runId: RunId,
    ) => Effect.Effect<ReadonlyArray<RunTraceRow>, SqlError>;
    readonly commandReceipt: (
      conversation: ConversationId,
      commandId: string,
    ) => Effect.Effect<ReadonlyArray<ReceiptRow>, SqlError>;
    readonly crewEpoch: (ownerId: string) => Effect.Effect<ReadonlyArray<EventAtRow>, SqlError>;
    readonly crewBirths: () => Effect.Effect<ReadonlyArray<CrewBirthRow>, SqlError>;
    readonly crewOwnersWithKeptCopies: () => Effect.Effect<ReadonlyArray<CrewOwnerRow>, SqlError>;
  }
>()("t3/engine/store/Events") {}

export const layer = Layer.effect(
  Events,
  Effect.map(SqlClient.SqlClient, (sql) =>
    Events.of({
      dropProcessReceipts: (processPrefixes) =>
        sql`
      DELETE FROM engine_receipt WHERE ${sql.or(
        processPrefixes.map((prefix) => sql`substr(command_id, 1, ${prefix.length}) = ${prefix}`),
      )}
    `.pipe(Effect.asVoid),
      firstAt: (conversationId) =>
        sql<EventAtRow>`
      SELECT at FROM engine_event WHERE conversation_id = ${conversationId} ORDER BY seq LIMIT 1
    `,
      runTrace: (conversation, runId) =>
        sql.unsafe<RunTraceRow>(RUN_TRACE_SQL, [conversation, runId, runId]),
      commandReceipt: (conversation, commandId) =>
        sql<ReceiptRow>`
        SELECT result_json FROM engine_receipt
        WHERE conversation_id = ${conversation} AND command_id = ${commandId}
      `,
      crewEpoch: (ownerId) =>
        sql<EventAtRow>`
    SELECT at FROM engine_event WHERE conversation_id = ${ownerId} AND seq = 1
  `,
      crewBirths: () =>
        sql<CrewBirthRow>`
        SELECT conversation_id, at FROM engine_event
        WHERE conversation_id LIKE ${"crew/%"} AND seq = 1
      `,
      crewOwnersWithKeptCopies: () =>
        sql<CrewOwnerRow>`
    SELECT owner_id AS conversation_id FROM engine_snapshot
    WHERE owner_id LIKE ${"crew/%"} AND state_json LIKE ${"%copy-kept:%"}
    UNION
    SELECT conversation_id FROM engine_event
    WHERE conversation_id LIKE ${"crew/%"} AND type = 'AttentionRaised'
      AND payload_json LIKE ${"%copy-kept:%"}
  `,
    }),
  ),
);
