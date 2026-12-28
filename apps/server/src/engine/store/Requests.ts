/** What an agent asks a person (`engine_request`, `engine_unnamed_start`). */
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";
import type { SqlError } from "effect/sql/SqlError";
import type { ConversationId, RunId } from "@t3tools/contracts";

/** A request as the wire reads it. */
export interface RequestRow {
  readonly request_id: string;
  readonly conversation_id: string;
  readonly run_id: string;
  readonly seq: number;
  readonly rev: number;
  readonly at: number;
  readonly ask_json: string;
  readonly answerable: number;
  readonly state: string;
  readonly principal_json: string;
  readonly answer_json: string | null;
}

interface DismissibleQuestionRow {
  readonly state: string;
  readonly by_send: string | null;
}

interface OpenRequestRow {
  readonly request_id: string;
  readonly run_id: string;
  readonly at: number;
  readonly ask_json: string;
  readonly answerable: number;
}

export interface AnsweredRow {
  readonly ask_json: string;
  readonly answer_json: string;
}

interface UnnamedStartRow {
  readonly request_id: string;
  readonly conversation_id: string;
}

export class Requests extends Context.Service<
  Requests,
  {
    readonly dismissibleQuestions: (
      find: { readonly conversationId: ConversationId },
      row: { readonly run_id: string },
    ) => Effect.Effect<ReadonlyArray<DismissibleQuestionRow>, SqlError>;
    readonly openForView: (
      conversationId: ConversationId,
    ) => Effect.Effect<ReadonlyArray<OpenRequestRow>, SqlError>;
    readonly personAnswers: (
      conversationId: ConversationId,
      run: RunId,
    ) => Effect.Effect<ReadonlyArray<AnsweredRow>, SqlError>;
    readonly unnamedStarts: Effect.Effect<ReadonlyArray<UnnamedStartRow>, SqlError>;
    readonly dropUnnamedStart: (row: UnnamedStartRow) => Effect.Effect<void, SqlError>;
    readonly settledForRuns: (
      conversation: ConversationId,
      runIds: ReadonlyArray<string>,
    ) => Effect.Effect<ReadonlyArray<RequestRow>, SqlError>;
    readonly openIn: (
      conversation: ConversationId,
    ) => Effect.Effect<ReadonlyArray<RequestRow>, SqlError>;
    readonly changedSince: (
      conversation: ConversationId,
      after: number,
    ) => Effect.Effect<ReadonlyArray<RequestRow>, SqlError>;
    readonly forRun: (
      conversation: ConversationId,
      runId: RunId,
    ) => Effect.Effect<ReadonlyArray<RequestRow>, SqlError>;
  }
>()("t3/engine/store/Requests") {}

export const layer = Layer.effect(
  Requests,
  Effect.map(SqlClient.SqlClient, (sql) =>
    Requests.of({
      dismissibleQuestions: (find, row) => sql<DismissibleQuestionRow>`
            SELECT state, json_extract(answer_json, '$.bySend') AS by_send FROM engine_request
            WHERE conversation_id = ${find.conversationId} AND run_id = ${row.run_id}
              AND kind = 'question' AND json_extract(ask_json, '$.dismissible') = 1
            ORDER BY seq
          `,
      openForView: (conversationId) => sql<OpenRequestRow>`
      SELECT request_id, run_id, at, ask_json, answerable FROM engine_request
      WHERE conversation_id = ${conversationId} AND state = 'open' ORDER BY seq
    `,
      personAnswers: (conversationId, run) => sql<AnsweredRow>`
      SELECT ask_json, answer_json FROM engine_request
      WHERE conversation_id = ${conversationId} AND state = 'answered'
        AND (run_id = ${run} OR json_extract(answer_json, '$.bySend') = ${run})
        AND kind = 'question' AND json_extract(answer_json, '$.by.kind') = 'person'
        AND json_extract(answer_json, '$.call') IS NULL
      ORDER BY seq
    `,
      unnamedStarts: sql<UnnamedStartRow>`
    SELECT request_id, conversation_id FROM engine_unnamed_start
  `,
      dropUnnamedStart: (row) =>
        sql`DELETE FROM engine_unnamed_start WHERE request_id = ${row.request_id}`.pipe(
          Effect.asVoid,
        ),
      settledForRuns: (conversation, runIds) => sql<RequestRow>`
          SELECT * FROM engine_request
          WHERE conversation_id = ${conversation} AND ${sql.in("run_id", runIds)}
            AND state != 'open'
          ORDER BY seq
        `,
      openIn: (conversation) => sql<RequestRow>`
        SELECT * FROM engine_request WHERE conversation_id = ${conversation} AND state = 'open'
        ORDER BY seq
      `,
      changedSince: (conversation, after) => sql<RequestRow>`
          SELECT * FROM engine_request WHERE conversation_id = ${conversation} AND rev > ${after}
          ORDER BY rev, seq
        `,
      forRun: (conversation, runId) => sql<RequestRow>`
          SELECT * FROM engine_request WHERE conversation_id = ${conversation} AND run_id = ${runId}
          ORDER BY seq
        `,
    }),
  ),
);
