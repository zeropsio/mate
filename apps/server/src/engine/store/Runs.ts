/** The runs, the turns filed to them and what they count (`engine_run`, `engine_filed_turn`, `engine_run_tally`). */
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";
import type { SqlError } from "effect/sql/SqlError";
import type { ConversationId, RunId, WakeId } from "@t3tools/contracts";

import type { MessageFind } from "../read/messageRuns.ts";
import { ENGINE_MIGRATIONS_TABLE } from "./migrations.ts";

/** A run as the wire reads it: its whole row. */
export interface WireRunRow {
  readonly run_id: string;
  readonly conversation_id: string;
  readonly ordinal: number;
  readonly seq: number;
  readonly rev: number;
  readonly trigger_json: string;
  readonly joins: string | null;
  readonly principal_json: string;
  readonly state: string;
  readonly maintenance: number;
  readonly waiting_on: string | null;
  readonly stop_asked_json: string | null;
  readonly end_json: string | null;
  readonly end_source: string | null;
  readonly session_id: string | null;
  readonly provider_turn_id: string | null;
  readonly queued_at: number;
  readonly admitted_at: number | null;
  readonly started_at: number | null;
  readonly ended_at: number | null;
  readonly unresponsive_since: number | null;
  readonly agent_json: string | null;
  readonly about_json: string | null;
}

/** A run as a conversation view reads it. */
export interface ViewRunRow {
  readonly run_id: string;
  readonly ordinal: number;
  readonly state: string;
  readonly trigger_json: string;
  readonly principal_json: string;
  readonly end_json: string | null;
  readonly end_source: string | null;
  readonly queued_at: number;
  readonly admitted_at: number | null;
  readonly started_at: number | null;
  readonly ended_at: number | null;
  readonly unresponsive_since: number | null;
  readonly stop_asked_json: string | null;
}

/** A run's end as `runOf` reads it. */
export interface RunEndRow {
  readonly run_id: string;
  readonly end_json: string | null;
  readonly end_source: string | null;
  readonly started_at: number | null;
  readonly principal_json: string;
  readonly stop_asked_json: string | null;
}

interface WakeOutcomeRow {
  readonly run_id: string;
  readonly end_json: string;
  readonly end_source: string;
}

interface MessageReachRow {
  readonly trigger_kind: string | null;
  readonly reached: number;
}

interface MateTurnRow {
  readonly working_since: number | null;
  readonly waiting_since: number | null;
  readonly ended_at: number | null;
  readonly crew_asked_at: number | null;
  readonly crew_recorded_at: number | null;
  readonly created_at: number;
}

interface AboutRow {
  readonly about_json: string;
}

interface ReplyWorkRow {
  readonly run_id: string;
  readonly end_kind: string | null;
  readonly ended_at: number | null;
  readonly others: number;
}

interface RunIdRow {
  readonly run_id: string;
}

interface ConversationIdRow {
  readonly conversation_id: string;
}

interface TallyRow {
  readonly run_id: string;
  readonly tally_json: string;
}

interface GroupRow {
  readonly run_id: string;
  readonly ordinal: number;
  readonly joins: string | null;
  readonly trigger_json: string;
  readonly queued_at: number;
  readonly started_at: number | null;
  readonly ended_at: number | null;
  readonly end_json: string | null;
}

/**
 * The engine's own compaction once a turn ended (`/compact` as a maintenance run joining it),
 * which its agent has not taken up (`RunTakenUp` clears `maintenance`): housekeeping, never a turn
 * of the Mate's. The client's rule for it is the same (`hidden` in client-runtime's mateEngine).
 */
const HOUSEKEEPING =
  "maintenance = 1 AND joins IS NOT NULL AND json_extract(trigger_json, '$.cause') = 'compaction' AND json_extract(trigger_json, '$.kind') = 'wake'";

/** The states of a run that works: admitted, not yet ended, not waiting on its person. */
export const WORKING_STATES = ["admitted", "sending", "running"] as const;

/** The states of an effect asked and its outcome not yet recorded by its owner. */
const IN_FLIGHT_EFFECT_STATES = ["pending", "running", "settling"] as const;

/** How long after its run ended a helper's writes are still looked for. */
const HELPER_OUTLIVES_MS = 24 * 60 * 60_000;

export class Runs extends Context.Service<
  Runs,
  {
    readonly latestEndedForWake: (
      wakeId: WakeId,
    ) => Effect.Effect<ReadonlyArray<WakeOutcomeRow>, SqlError>;
    readonly messageReach: (
      find: MessageFind,
      runId: string,
    ) => Effect.Effect<ReadonlyArray<MessageReachRow>, SqlError>;
    readonly byId: (on: {
      readonly runId: RunId;
    }) => Effect.Effect<ReadonlyArray<RunEndRow>, SqlError>;
    readonly latestForWake: (find: {
      readonly wakeId: WakeId;
    }) => Effect.Effect<ReadonlyArray<RunEndRow>, SqlError>;
    readonly latestForTask: (find: {
      readonly conversationId: ConversationId;
      readonly taskId: string;
    }) => Effect.Effect<ReadonlyArray<RunEndRow>, SqlError>;
    readonly mateTurnActivity: () => Effect.Effect<ReadonlyArray<MateTurnRow>, SqlError>;
    readonly unfinishedForView: (
      conversationId: ConversationId,
    ) => Effect.Effect<ReadonlyArray<ViewRunRow>, SqlError>;
    readonly lastEndedForView: (
      conversationId: ConversationId,
      endedLast: RunId | undefined,
    ) => Effect.Effect<ReadonlyArray<ViewRunRow>, SqlError>;
    readonly aboutOf: (
      ids: ReadonlySet<string>,
    ) => Effect.Effect<ReadonlyArray<AboutRow>, SqlError>;
    readonly latestMessageRun: (
      find: MessageFind,
    ) => Effect.Effect<ReadonlyArray<RunEndRow>, SqlError>;
    readonly replyWork: (
      find: MessageFind,
      asked: { readonly run_id: string; readonly item_id: string },
    ) => Effect.Effect<ReadonlyArray<ReplyWorkRow>, SqlError>;
    readonly endedSelfRuns: (find: MessageFind) => Effect.Effect<ReadonlyArray<RunIdRow>, SqlError>;
    readonly forProviderTurn: (
      providerTurnId: string,
    ) => Effect.Effect<ReadonlyArray<RunEndRow>, SqlError>;
    readonly conversationsWorkingAt: (
      at: number,
    ) => Effect.Effect<ReadonlyArray<ConversationIdRow>, SqlError>;
    readonly tallies: (
      rows: ReadonlyArray<RunIdRow>,
    ) => Effect.Effect<ReadonlyArray<TallyRow>, SqlError>;
    readonly runsById: (
      conversation: ConversationId,
      ids: ReadonlyArray<string>,
    ) => Effect.Effect<ReadonlyArray<WireRunRow>, SqlError>;
    readonly groupingRows: (
      conversation: ConversationId,
    ) => Effect.Effect<ReadonlyArray<GroupRow>, SqlError>;
    readonly endedIds: (
      runIds: ReadonlyArray<string>,
    ) => Effect.Effect<ReadonlyArray<RunIdRow>, SqlError>;
    readonly changedIds: (
      conversation: ConversationId,
      after: number,
    ) => Effect.Effect<ReadonlyArray<RunIdRow>, SqlError>;
  }
>()("t3/engine/store/Runs") {}

const mateTurnActivity = (sql: SqlClient.SqlClient) => {
  const runEvent = (type: "RunResumed" | "RunWaiting") => sql`
    SELECT MAX(e.at) FROM engine_event e
    WHERE e.conversation_id = r.conversation_id AND e.seq > r.seq AND e.run_id = r.run_id
      AND e.type = ${type}
  `;
  return sql<MateTurnRow>`
    SELECT
      (SELECT MAX(MAX(r.admitted_at, COALESCE((${runEvent("RunResumed")}), r.admitted_at)))
        FROM engine_run r JOIN engine_conversation c ON c.conversation_id = r.conversation_id
        WHERE c.owner_kind = 'conversation' AND ${sql.in("r.state", WORKING_STATES)}) AS working_since,
      (SELECT MAX((${runEvent("RunWaiting")}))
        FROM engine_run r JOIN engine_conversation c ON c.conversation_id = r.conversation_id
        WHERE c.owner_kind = 'conversation' AND r.state = 'waiting') AS waiting_since,
      (SELECT MAX(r.ended_at) FROM engine_run r JOIN engine_conversation c ON c.conversation_id = r.conversation_id
        WHERE c.owner_kind = 'conversation' AND r.state = 'ended') AS ended_at,
      (SELECT MAX(e.at) FROM engine_effect f
        JOIN engine_event e ON e.conversation_id = f.conversation_id AND e.seq = f.created_seq
        WHERE f.owner_kind = 'crew' AND ${sql.in("f.state", IN_FLIGHT_EFFECT_STATES)}) AS crew_asked_at,
      (SELECT MAX((SELECT e.at FROM engine_event e
          WHERE e.conversation_id = c.conversation_id AND e.type = 'EffectOutcomeRecorded'
          ORDER BY e.seq DESC LIMIT 1))
        FROM engine_conversation c WHERE c.owner_kind = 'crew') AS crew_recorded_at,
      (SELECT CAST(strftime('%s', MIN(created_at)) AS INTEGER) * 1000 FROM ${sql(ENGINE_MIGRATIONS_TABLE)}) AS created_at
  `;
};

/**
 * Whether a restart cut the run after words of its agent's own (`lastSaidOf`): the run that goes on says only the rest
 * of an answer, as the agent is told not to repeat what stood. Words that were whole look the same.
 */
const cutInAnswer = (sql: SqlClient.SqlClient) => sql`
  json_extract(run.end_json, '$.kind') IS 'cut-by-restart' AND (
    SELECT last.kind = 'note'
        AND trim(json_extract(last.body_json, '$.text'), ${" \t\n\r"}) <> ''
      FROM engine_item AS last
    WHERE last.run_id = run.run_id AND last.kind IN ('note', 'thought', 'call', 'work')
      AND json_extract(last.by_json, '$.kind') = 'mate'
    ORDER BY last.opened_seq DESC LIMIT 1
  ) IS 1
`;

export const layer = Layer.effect(
  Runs,
  Effect.map(SqlClient.SqlClient, (sql) =>
    Runs.of({
      latestEndedForWake: (wakeId) => sql<WakeOutcomeRow>`
        SELECT run_id, end_json, end_source FROM engine_run
        WHERE json_extract(trigger_json, '$.wakeId') = ${wakeId} AND end_json IS NOT NULL
        ORDER BY ordinal DESC LIMIT 1
      `,
      messageReach: (find, runId) => sql<MessageReachRow>`
        SELECT
          (SELECT json_extract(trigger_json, '$.kind') FROM engine_run
            WHERE run_id = ${runId} AND json_extract(principal_json, '$.kind') = 'mate'
              AND json_extract(principal_json, '$.messageId') = ${find.messageId})
            AS trigger_kind,
          EXISTS (
            SELECT 1 FROM engine_run
            WHERE conversation_id = ${find.conversationId}
              AND json_extract(principal_json, '$.kind') = 'mate'
              AND json_extract(principal_json, '$.messageId') = ${find.messageId}
              AND started_at IS NOT NULL
          ) AS reached
      `,
      byId: (on) => sql<RunEndRow>`
            SELECT run_id, end_json, end_source, started_at, principal_json, stop_asked_json FROM engine_run
            WHERE run_id = ${on.runId}
          `,
      latestForWake: (find) => sql<RunEndRow>`
            SELECT run_id, end_json, end_source, started_at, principal_json, stop_asked_json FROM engine_run
            WHERE json_extract(trigger_json, '$.wakeId') = ${find.wakeId}
            ORDER BY ordinal DESC LIMIT 1
          `,
      latestForTask: (find) => sql<RunEndRow>`
            SELECT run_id, end_json, end_source, started_at, principal_json, stop_asked_json FROM engine_run
            WHERE conversation_id = ${find.conversationId}
              AND json_extract(principal_json, '$.kind') = 'task'
              AND json_extract(principal_json, '$.taskId') = ${find.taskId}
            ORDER BY ordinal DESC LIMIT 1
          `,
      mateTurnActivity: () => mateTurnActivity(sql),
      unfinishedForView: (conversationId) => sql<ViewRunRow>`
      SELECT * FROM engine_run WHERE conversation_id = ${conversationId}
        AND state != 'ended' AND NOT (${sql.literal(HOUSEKEEPING)})
      ORDER BY ordinal
    `,
      lastEndedForView: (conversationId, endedLast) => sql<ViewRunRow>`
      SELECT * FROM engine_run WHERE conversation_id = ${conversationId} AND state = 'ended'
        AND ${endedLast === undefined ? sql`NOT (${sql.literal(HOUSEKEEPING)})` : sql`run_id = ${endedLast}`}
      ORDER BY ordinal DESC LIMIT 1
    `,
      aboutOf: (ids) => sql<AboutRow>`
          SELECT about_json FROM engine_run
          WHERE ${sql.in("run_id", [...ids])} AND about_json IS NOT NULL ORDER BY ordinal
        `,
      latestMessageRun: (find) => sql<RunEndRow>`
      SELECT run_id, end_json, end_source, started_at, principal_json, stop_asked_json FROM engine_run
      WHERE conversation_id = ${find.conversationId}
        AND json_extract(principal_json, '$.kind') = 'mate'
        AND json_extract(principal_json, '$.messageId') = ${find.messageId}
        AND NOT (json_extract(trigger_json, '$.kind') = 'wake'
          AND json_extract(trigger_json, '$.cause') = 'self')
      ORDER BY ordinal DESC LIMIT 1
    `,
      replyWork: (find, asked) => sql<ReplyWorkRow>`
      WITH RECURSIVE work (run_id) AS (
        SELECT ${asked.run_id}
        UNION
        SELECT next.run_id FROM engine_run AS next JOIN work ON next.joins = work.run_id
        WHERE next.conversation_id = ${find.conversationId}
          AND json_extract(next.trigger_json, '$.kind') = 'wake'
          AND json_extract(next.trigger_json, '$.cause')
            IN ('usage-resume', 'usage-probe', 'restart-continuation')
      )
      SELECT run.run_id, json_extract(run.end_json, '$.kind') AS end_kind, run.ended_at,
        EXISTS (
          SELECT 1 FROM engine_item AS other
          WHERE other.run_id = run.run_id AND other.kind = 'person'
            AND other.item_id <> ${asked.item_id}
        ) OR EXISTS (
          SELECT 1 FROM engine_request AS request
          WHERE request.run_id = run.run_id AND request.answer_json IS NOT NULL
            AND request.kind <> 'approval'
        ) OR EXISTS (
          SELECT 1 FROM engine_filed_turn AS filed WHERE filed.run_id = run.run_id
        ) OR (${cutInAnswer(sql)}) AS others
      FROM engine_run AS run JOIN work ON work.run_id = run.run_id
      ORDER BY run.ordinal
    `,
      endedSelfRuns: (find) => sql<RunIdRow>`
      SELECT run_id FROM engine_run
      WHERE conversation_id = ${find.conversationId} AND end_json IS NOT NULL
        AND json_extract(principal_json, '$.kind') = 'mate'
        AND json_extract(principal_json, '$.messageId') = ${find.messageId}
        AND json_extract(trigger_json, '$.kind') = 'wake'
        AND json_extract(trigger_json, '$.cause') = 'self'
      ORDER BY ordinal
    `,
      forProviderTurn: (providerTurnId) => sql<RunEndRow>`
      SELECT run_id, end_json, end_source, started_at, principal_json, stop_asked_json FROM engine_run
      WHERE provider_turn_id = ${providerTurnId}
        OR run_id IN (SELECT run_id FROM engine_filed_turn WHERE provider_turn_id = ${providerTurnId})
      ORDER BY ordinal DESC LIMIT 1
    `,
      conversationsWorkingAt: (at) => sql<ConversationIdRow>`
      SELECT DISTINCT conversation_id FROM engine_run
      WHERE started_at IS NOT NULL AND started_at <= ${at} AND (ended_at IS NULL OR ended_at >= ${at})
      UNION
      SELECT DISTINCT run.conversation_id FROM engine_run AS run
      JOIN engine_item AS work ON work.run_id = run.run_id AND work.kind = 'work'
      WHERE run.ended_at BETWEEN ${at - HELPER_OUTLIVES_MS} AND ${at} AND work.at <= ${at}
        AND json_extract(work.body_json, '$.workKind') = 'helper'
        AND COALESCE(json_extract(work.body_json, '$.endedAt'), ${at}) >= ${at}
    `,
      tallies: (rows) => sql<TallyRow>`
        SELECT run_id, tally_json FROM engine_run_tally
        WHERE ${sql.in(
          "run_id",
          rows.map((row) => row.run_id),
        )}
      `,
      // `+conversation_id` keeps SQLite off the conversation's own indexes: it reads the runs named,
      // never every record an old conversation holds to find them.
      runsById: (conversation, ids) => sql<WireRunRow>`
          SELECT * FROM engine_run WHERE +conversation_id = ${conversation}
            AND ${sql.in("run_id", ids)}
          ORDER BY ordinal
        `,
      groupingRows: (conversation) => sql<GroupRow>`
        SELECT run_id, ordinal, joins, trigger_json, queued_at, started_at, ended_at, end_json
        FROM engine_run WHERE conversation_id = ${conversation}
        ORDER BY ordinal
      `,
      endedIds: (runIds) => sql<RunIdRow>`
            SELECT run_id FROM engine_run WHERE ${sql.in("run_id", runIds)} AND state = 'ended'
          `,
      changedIds: (conversation, after) => sql<RunIdRow>`
          SELECT run_id FROM engine_run WHERE conversation_id = ${conversation} AND rev > ${after}
        `,
    }),
  ),
);
