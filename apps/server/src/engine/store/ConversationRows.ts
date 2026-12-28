/** The rows of the engine's conversations, their sessions and their origins (`engine_conversation`, `engine_session`, `engine_origin`). */
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";
import type { SqlError } from "effect/sql/SqlError";
import type { ConversationId } from "@t3tools/contracts";

interface ConversationIdRow {
  readonly conversation_id: string;
}

interface AgentRow extends ConversationIdRow {
  readonly agent_json: string;
}

interface ArchiveRow extends ConversationIdRow {
  readonly archived_at: number;
}

interface ActivityRow {
  readonly updated_at: number;
}

interface HeadRow {
  readonly head_seq: number;
}

type ViewHeadRow = HeadRow & ActivityRow;

interface OriginRow {
  readonly origin: string;
}

interface CountRow {
  readonly n: number;
}

export class ConversationRows extends Context.Service<
  ConversationRows,
  {
    readonly lastActivity: (
      conversation: ConversationId,
    ) => Effect.Effect<ReadonlyArray<ActivityRow>, SqlError>;
    readonly agents: Effect.Effect<ReadonlyArray<AgentRow>, SqlError>;
    readonly openSessionOwners: Effect.Effect<ReadonlyArray<ConversationIdRow>, SqlError>;
    readonly exists: (id: ConversationId) => Effect.Effect<ReadonlyArray<object>, SqlError>;
    readonly allOwnerIds: Effect.Effect<ReadonlyArray<ConversationIdRow>, SqlError>;
    readonly conversationIds: Effect.Effect<ReadonlyArray<ConversationIdRow>, SqlError>;
    readonly conversationIdsByRowId: Effect.Effect<ReadonlyArray<ConversationIdRow>, SqlError>;
    readonly head: (
      conversation: ConversationId,
    ) => Effect.Effect<ReadonlyArray<HeadRow>, SqlError>;
    readonly viewHead: (
      conversationId: ConversationId,
    ) => Effect.Effect<ReadonlyArray<ViewHeadRow>, SqlError>;
    readonly pausedAgents: Effect.Effect<ReadonlyArray<AgentRow>, SqlError>;
    readonly archiveCandidates: Effect.Effect<ReadonlyArray<ArchiveRow>, SqlError>;
    readonly origin: Effect.Effect<ReadonlyArray<OriginRow>, SqlError>;
    readonly changedCount: (
      conversation: ConversationId,
      after: number,
    ) => Effect.Effect<ReadonlyArray<CountRow>, SqlError>;
    readonly recordedCrewOwners: Effect.Effect<ReadonlyArray<ConversationIdRow>, SqlError>;
  }
>()("t3/engine/store/ConversationRows") {}

export const layer = Layer.effect(
  ConversationRows,
  Effect.map(SqlClient.SqlClient, (sql) =>
    ConversationRows.of({
      lastActivity: (conversation) => sql<ActivityRow>`
        SELECT updated_at FROM engine_conversation WHERE conversation_id = ${conversation}
      `,
      agents: sql<AgentRow>`
          SELECT conversation_id, agent_json FROM engine_conversation WHERE agent_json IS NOT NULL
        `,
      openSessionOwners: sql<ConversationIdRow>`
          SELECT DISTINCT conversation_id FROM engine_session WHERE state = 'open'
        `,
      exists: (id) => sql`
            SELECT 1 FROM engine_conversation
            WHERE conversation_id = ${id} AND owner_kind = 'conversation' LIMIT 1
          `,
      allOwnerIds: sql<ConversationIdRow>`
      SELECT conversation_id FROM engine_conversation
    `,
      conversationIds: sql<ConversationIdRow>`SELECT conversation_id FROM engine_conversation WHERE owner_kind = 'conversation'`,
      conversationIdsByRowId: sql<ConversationIdRow>`
    SELECT conversation_id FROM engine_conversation WHERE owner_kind = 'conversation' ORDER BY rowid
  `,
      head: (conversation) => sql<HeadRow>`
      SELECT head_seq FROM engine_conversation WHERE conversation_id = ${conversation}
    `,
      viewHead: (conversationId) => sql<ViewHeadRow>`
      SELECT head_seq, updated_at FROM engine_conversation WHERE conversation_id = ${conversationId}
    `,
      pausedAgents: sql<AgentRow>`
          SELECT DISTINCT c.conversation_id, c.agent_json
          FROM engine_wake w JOIN engine_conversation c
            ON c.conversation_id = w.owner_conversation_id
          WHERE w.state = 'armed' AND w.kind IN ('usage-resume', 'usage-probe')
            AND c.owner_kind = 'conversation' AND c.agent_json IS NOT NULL
        `,
      archiveCandidates: sql<ArchiveRow>`
          SELECT conversation_id,
            (SELECT at FROM engine_event e WHERE e.conversation_id = c.conversation_id
              AND type = 'ConversationArchived' ORDER BY seq DESC LIMIT 1) AS archived_at
          FROM engine_conversation c WHERE owner_kind = 'conversation'
            AND EXISTS (SELECT 1 FROM engine_event e WHERE e.conversation_id = c.conversation_id
              AND type = 'ConversationArchived')
        `,
      origin: sql<OriginRow>`SELECT origin FROM engine_origin WHERE id = 1`,
      changedCount: (conversation, after) => sql<CountRow>`
        SELECT
          (SELECT COUNT(*) FROM engine_run WHERE conversation_id = ${conversation} AND rev > ${after})
          + (SELECT COUNT(*) FROM engine_item WHERE conversation_id = ${conversation} AND rev > ${after})
          + (SELECT COUNT(*) FROM engine_request
             WHERE conversation_id = ${conversation} AND rev > ${after}) AS n
      `,
      recordedCrewOwners: sql<ConversationIdRow>`
    SELECT conversation_id FROM engine_conversation WHERE conversation_id LIKE ${"crew/%"}
  `,
    }),
  ),
);
