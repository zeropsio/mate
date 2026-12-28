/** What V1 left on the shared file: its events, its threads' tables and how far they were taken over. */
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";
import type { SqlError } from "effect/sql/SqlError";
import type { KnownEngineEvent } from "@t3tools/contracts";

import { dropSentRun } from "./SentRuns.ts";
import { tallyItem } from "./runTally.ts";

/** The shell keeps projection_projects and projection_state for its projects. */
const V1_THREAD_TABLES = [
  "projection_threads",
  "projection_thread_sessions",
  "projection_turns",
  "projection_thread_messages",
  "projection_thread_activities",
  "projection_thread_proposed_plans",
  "projection_pending_approvals",
] as const;

/** The mark in `projection_state` means the engine holds every thread through this sequence. */
export const RECOVERED = "v1-history-recovered";

interface ActivityPayloadRow {
  readonly payload_json: string;
}

interface ThreadIdRow {
  readonly threadId: string;
}

interface V1EventRow {
  readonly sequence: number;
  readonly event_type: string;
  readonly occurred_at: string;
  readonly command_id: string | null;
  readonly event_id: string;
  readonly payload_json: string;
}

interface CountRow {
  readonly n: number;
}

interface HeldImportRow {
  readonly conversationId: string;
  readonly payload: string;
  readonly ended: string | null;
  readonly cursor: number | null;
}

interface RecoveryProgressRow {
  readonly sequence: number | null;
  readonly mark: number | null;
}

export class V1History extends Context.Service<
  V1History,
  {
    readonly threadIdsInStartOrder: Effect.Effect<ReadonlyArray<ThreadIdRow>, SqlError>;
    readonly threadEventsAfter: (
      threadId: string,
      after: number,
      limit: number,
    ) => Effect.Effect<ReadonlyArray<V1EventRow>, SqlError>;
    readonly activityPayloads: (
      sequences: ReadonlyArray<number>,
    ) => Effect.Effect<ReadonlyArray<ActivityPayloadRow>, SqlError>;
    readonly insertImported: (event: KnownEngineEvent) => Effect.Effect<void, SqlError>;
    readonly importedMessageCount: (
      conversationId: string,
    ) => Effect.Effect<ReadonlyArray<CountRow>, SqlError>;
    readonly importedRunCount: (
      conversationId: string,
    ) => Effect.Effect<ReadonlyArray<CountRow>, SqlError>;
    readonly messageCount: (
      conversationId: string,
    ) => Effect.Effect<ReadonlyArray<CountRow>, SqlError>;
    readonly latestHistoryImports: Effect.Effect<ReadonlyArray<HeldImportRow>, SqlError>;
    readonly firstEventPresence: (
      conversationId: string,
    ) => Effect.Effect<ReadonlyArray<CountRow>, SqlError>;
    readonly recoveryProgress: Effect.Effect<ReadonlyArray<RecoveryProgressRow>, SqlError>;
    readonly threadTableCount: Effect.Effect<ReadonlyArray<CountRow>, SqlError>;
    readonly liveThreadsWithoutEvents: Effect.Effect<ReadonlyArray<ThreadIdRow>, SqlError>;
    readonly dropThreadTables: Effect.Effect<void, SqlError>;
    readonly markRecovered: (sequence: number, now: string) => Effect.Effect<void, SqlError>;
  }
>()("t3/engine/store/V1History") {}

/** Imported records use their historical times and already have their final states. */
const insertImported = (sql: SqlClient.SqlClient, e: KnownEngineEvent) => {
  const c = e.conversationId;
  switch (e._tag) {
    case "RunImported":
      return sql`
        INSERT INTO engine_run (
          run_id, conversation_id, ordinal, seq, rev, trigger_json, joins, principal_json, state,
          maintenance, end_json, end_source, queued_at, started_at, ended_at
        ) VALUES (
          ${e.runId}, ${c}, ${e.ordinal}, ${e.seq}, ${e.seq},
          ${JSON.stringify(e.trigger)}, NULL, ${JSON.stringify(e.principal)}, 'ended', 0,
          ${JSON.stringify(e.end)}, ${e.source}, ${e.happenedAt}, ${e.startedAt},
          ${e.endedAt}
        )
      `.pipe(Effect.asVoid);
    case "ItemImported":
      return tallyItem(sql, c, e.runId, e.itemId, () => ({
        item_id: e.itemId,
        kind: e.body.kind,
        state: "closed",
        by_json: JSON.stringify(e.by),
        body_json: JSON.stringify(e.body),
        opened_seq: e.seq,
      })).pipe(
        Effect.andThen(
          sql`
        INSERT INTO engine_item (
          item_id, conversation_id, run_id, kind, state, by_json, body_json, opened_seq, rev, at,
          closed_seq
        ) VALUES (
          ${e.itemId}, ${c}, ${e.runId}, ${e.body.kind}, 'closed',
          ${JSON.stringify(e.by)}, ${JSON.stringify(e.body)}, ${e.seq}, ${e.seq},
          ${e.happenedAt}, ${e.seq}
        )
      `,
        ),
        Effect.asVoid,
      );
    case "RequestImported":
      return sql`
        INSERT INTO engine_request (
          request_id, conversation_id, run_id, seq, rev, at, kind, ask_json, answerable, state,
          principal_json, answer_json
        ) VALUES (
          ${e.requestId}, ${c}, ${e.runId}, ${e.seq}, ${e.seq},
          ${e.happenedAt}, ${e.ask.kind}, ${JSON.stringify(e.ask)}, 0, ${e.state},
          ${JSON.stringify(e.principal)}, ${e.answer === undefined ? null : JSON.stringify(e.answer)}
        )
      `.pipe(Effect.andThen(dropSentRun(sql, e.runId)), Effect.asVoid);
    default:
      return Effect.void;
  }
};

export const layer = Layer.effect(
  V1History,
  Effect.map(SqlClient.SqlClient, (sql) =>
    V1History.of({
      threadIdsInStartOrder: sql<ThreadIdRow>`
    SELECT stream_id AS "threadId" FROM orchestration_events
    WHERE aggregate_kind = 'thread' GROUP BY stream_id ORDER BY min(sequence)
  `,
      threadEventsAfter: (threadId, after, limit) => sql<V1EventRow>`
        SELECT sequence, event_type, occurred_at, command_id, event_id, payload_json
        FROM orchestration_events
        WHERE aggregate_kind = 'thread' AND stream_id = ${threadId} AND sequence > ${after}
        ORDER BY sequence LIMIT ${limit}
      `,
      activityPayloads: (sequences) => sql<ActivityPayloadRow>`
              SELECT payload_json FROM orchestration_events
              WHERE ${sql.in("sequence", sequences)}
            `,
      insertImported: (event) => insertImported(sql, event),
      importedMessageCount: (conversationId) => sql<CountRow>`
      SELECT count(*) AS n FROM engine_event e JOIN engine_item i
        ON i.conversation_id = e.conversation_id AND i.opened_seq = e.seq
      WHERE e.conversation_id = ${conversationId} AND e.type = 'ItemImported'
        AND i.kind IN ('person', 'note', 'thought')
    `,
      importedRunCount: (conversationId) => sql<CountRow>`
      SELECT count(*) AS n FROM engine_event
      WHERE conversation_id = ${conversationId} AND type = 'RunImported'
    `,
      messageCount: (conversationId) => sql<CountRow>`
      SELECT count(*) AS n FROM engine_item
      WHERE conversation_id = ${conversationId} AND kind IN ('person', 'note', 'thought')
    `,
      latestHistoryImports: sql<HeldImportRow>`
    SELECT s.conversation_id AS "conversationId", s.payload_json AS payload,
      (SELECT json_extract(x.payload_json, '$.outcome') FROM engine_event x
        WHERE x.conversation_id = s.conversation_id AND x.type = 'HistoryImportEnded'
        AND x.seq > s.seq ORDER BY x.seq DESC LIMIT 1) AS ended,
      (SELECT max(json_extract(b.payload_json, '$.cursor')) FROM engine_event b
        WHERE b.conversation_id = s.conversation_id AND b.type = 'HistoryBatchImported'
        AND b.seq > s.seq) AS cursor
    FROM engine_event s
    WHERE s.type = 'HistoryImportStarted'
      AND NOT EXISTS (SELECT 1 FROM engine_event later WHERE later.conversation_id = s.conversation_id
        AND later.type = 'HistoryImportStarted' AND later.seq > s.seq)
  `,
      firstEventPresence: (conversationId) => sql<CountRow>`
      SELECT 1 AS n FROM engine_event WHERE conversation_id = ${conversationId} LIMIT 1`,
      recoveryProgress: sql<RecoveryProgressRow>`
    SELECT
      (SELECT max(sequence) FROM orchestration_events WHERE aggregate_kind = 'thread') AS sequence,
      (SELECT last_applied_sequence FROM projection_state WHERE projector = ${RECOVERED}) AS mark
  `,
      threadTableCount: sql<CountRow>`
      SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'projection_threads'`,
      liveThreadsWithoutEvents: sql<ThreadIdRow>`
        SELECT thread_id AS "threadId" FROM projection_threads t WHERE deleted_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM orchestration_events e
            WHERE e.aggregate_kind = 'thread' AND e.stream_id = t.thread_id)`,
      dropThreadTables: Effect.forEach(
        V1_THREAD_TABLES,
        (table) => sql.unsafe(`DROP TABLE IF EXISTS ${table}`),
        { discard: true },
      ),
      markRecovered: (sequence, now) =>
        sql`
      INSERT INTO projection_state (projector, last_applied_sequence, updated_at)
      VALUES (${RECOVERED}, ${sequence}, ${now})
      ON CONFLICT (projector) DO UPDATE SET
        last_applied_sequence = excluded.last_applied_sequence, updated_at = excluded.updated_at
    `.pipe(Effect.asVoid),
    }),
  ),
);
