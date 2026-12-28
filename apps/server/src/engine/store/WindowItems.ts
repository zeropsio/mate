/** The items a client's window, a run's page or a live subscription draws (`engine_item`, `engine_event`). */
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import type { SqlError } from "effect/sql/SqlError";
import {
  ENGINE_WIRE_BUDGETS,
  type ConversationId,
  type ItemId,
  type RunId,
} from "@t3tools/contracts";

import type { ItemRow } from "./Items.ts";

interface ToolRow {
  readonly tool: unknown;
}

interface OpenKeyRow {
  readonly item_id: string;
  readonly live_key: string | null;
}

interface RunItemsFilter {
  readonly beforeSeq?: number;
  readonly afterSeq?: number;
  readonly only?: "outcome";
  readonly tools?: ReadonlyArray<string>;
  readonly limit: number;
}

type FailedSource =
  | { readonly card: ReadonlyArray<string> }
  | { readonly tools: ReadonlyArray<unknown> };

export class WindowItems extends Context.Service<
  WindowItems,
  {
    readonly failedTools: (
      conversation: ConversationId,
      card: ReadonlyArray<string>,
    ) => Effect.Effect<ReadonlyArray<ToolRow>, SqlError>;
    readonly runItems: (
      conversation: ConversationId,
      runId: RunId,
      options: RunItemsFilter,
      failed: FailedSource,
    ) => Effect.Effect<ReadonlyArray<ItemRow>, SqlError>;
    readonly shownForRuns: (
      conversation: ConversationId,
      runIds: ReadonlyArray<string>,
      answers: ReadonlyArray<ItemId>,
    ) => Effect.Effect<ReadonlyArray<ItemRow>, SqlError>;
    readonly requestItems: (
      conversation: ConversationId,
      requestIds: ReadonlyArray<string>,
    ) => Effect.Effect<ReadonlyArray<ItemRow>, SqlError>;
    readonly wakingWork: (
      conversation: ConversationId,
      runIds: ReadonlyArray<string>,
      workKeys: ReadonlyArray<string>,
    ) => Effect.Effect<ReadonlyArray<ItemRow>, SqlError>;
    readonly liveWork: (
      conversation: ConversationId,
      closedSince?: number,
    ) => Effect.Effect<ReadonlyArray<ItemRow>, SqlError>;
    readonly startingCalls: (
      conversation: ConversationId,
      itemIds: ReadonlyArray<string>,
    ) => Effect.Effect<ReadonlyArray<ItemRow>, SqlError>;
    readonly pinned: (
      conversation: ConversationId,
      pinned: ReadonlyArray<string>,
    ) => Effect.Effect<ReadonlyArray<ItemRow>, SqlError>;
    readonly liveTail: (runId: RunId) => Effect.Effect<ReadonlyArray<ItemRow>, SqlError>;
    readonly looseSince: (
      conversation: ConversationId,
      firstSeq: number,
    ) => Effect.Effect<ReadonlyArray<ItemRow>, SqlError>;
    readonly personBeforeFirstRun: (
      conversation: ConversationId,
      beforeSeq?: number,
    ) => Effect.Effect<ReadonlyArray<ItemRow>, SqlError>;
    readonly changedSince: (
      conversation: ConversationId,
      after: number,
    ) => Effect.Effect<ReadonlyArray<ItemRow>, SqlError>;
    readonly openKeysAt: (
      conversation: ConversationId,
      head: number,
    ) => Effect.Effect<ReadonlyArray<OpenKeyRow>, SqlError>;
  }
>()("t3/engine/store/WindowItems") {}

/** Names as the JSON array SQLite reads with `json_each`. */
const encodeNames = Schema.encodeSync(Schema.fromJsonString(Schema.Array(Schema.String)));

/**
 * The tools a call failed with in a card's runs (the runs a card draws together): a failure a
 * card's face says, and the calls that may have recovered from it.
 *
 * It is a read of those runs' items: a `+` before `conversation_id` and `kind` keeps SQLite from
 * answering it off the conversation's index, which walks every call the conversation ever made
 * (0.4–1 s a read on a long conversation, 20 ms without). The rows read are the same.
 */
const failedToolsRead = (
  sql: SqlClient.SqlClient,
  conversation: ConversationId,
  card: ReadonlyArray<string>,
) => sql<ToolRow>`
  SELECT json_extract(failed.body_json, '$.result.toolName') AS tool FROM engine_item failed
  WHERE +failed.conversation_id = ${conversation}
    AND failed.run_id IN (SELECT value FROM json_each(${encodeNames(card)}))
    AND +failed.kind = 'call' AND json_extract(failed.body_json, '$.state') = 'failed'
`;

/**
 * A page of a run's items, as `runPage` reads it. `failed` says where a failed call counts for
 * `tools`: the card's runs, read here; or the tools already read from them (`failedToolsRead`),
 * by a reader of many of a card's runs, which would else read the whole card again for each.
 *
 * The read of the calls that started background work is of this run's items, kept off the
 * conversation's index the same way: that one walks every work item the conversation holds.
 */
const runItemsRead = (
  sql: SqlClient.SqlClient,
  conversation: ConversationId,
  runId: RunId,
  options: RunItemsFilter,
  failed: FailedSource,
) => {
  const resulted =
    options.tools === undefined
      ? sql`json_extract(body_json, '$.result') IS NOT NULL`
      : sql`(EXISTS (SELECT 1 FROM json_each(${encodeNames(options.tools)}) AS named
            WHERE json_extract(body_json, '$.result.toolName') GLOB named.value)
          OR json_extract(body_json, '$.result.toolName') IN (${
            "tools" in failed
              ? sql`SELECT value FROM json_each(${JSON.stringify(failed.tools)})`
              : failedToolsRead(sql, conversation, failed.card)
          }))`;
  return sql<ItemRow>`
    SELECT * FROM engine_item WHERE conversation_id = ${conversation} AND run_id = ${runId}
      ${options.beforeSeq === undefined ? sql`` : sql`AND opened_seq < ${options.beforeSeq}`}
      ${options.afterSeq === undefined ? sql`` : sql`AND opened_seq > ${options.afterSeq}`}
      ${
        options.only === "outcome"
          ? sql`AND (kind = 'work' OR (kind = 'call' AND (
              ${resulted}
              OR json_extract(body_json, '$.step') = 'look'
              OR item_id IN (
                SELECT json_extract(body_json, '$.call') FROM engine_item
                WHERE +conversation_id = ${conversation} AND +kind = 'work' AND run_id = ${runId}))))`
          : sql``
      }
    ORDER BY opened_seq ${options.afterSeq !== undefined ? sql`ASC` : sql`DESC`} LIMIT ${options.limit + 1}
  `;
};

export const layer = Layer.effect(
  WindowItems,
  Effect.map(SqlClient.SqlClient, (sql) =>
    WindowItems.of({
      failedTools: (conversation, card) => failedToolsRead(sql, conversation, card),
      runItems: (conversation, runId, options, failed) =>
        runItemsRead(sql, conversation, runId, options, failed),
      /**
       * What a window shows of a run whatever its state: a person's messages, the Mate's next words
       * after each one sent into the run, crew cards, asks, published pages and the answer. By the runs'
       * items (`+conversation_id`, as `runsById`), never a scan of every item.
       */
      shownForRuns: (conversation, runIds, answers) => sql<ItemRow>`
          SELECT * FROM engine_item WHERE +conversation_id = ${conversation}
            AND ${sql.in("run_id", runIds)}
            AND (kind IN ('person', 'request')
              OR (kind = 'note' AND json_extract(body_json, '$.card') IS NOT NULL)
              OR (kind = 'call' AND json_extract(body_json, '$.result.page') IS NOT NULL)
              OR (kind = 'note' AND item_id IN (
                SELECT (
                  SELECT said.item_id FROM engine_item AS said
                  WHERE said.run_id = asked.run_id AND said.opened_seq > asked.opened_seq
                    AND said.kind = 'note' AND json_extract(said.by_json, '$.kind') = 'mate'
                  ORDER BY said.opened_seq LIMIT 1
                )
                FROM engine_item AS asked
                WHERE ${sql.in("asked.run_id", runIds)} AND asked.kind = 'person'
                  AND json_extract(asked.body_json, '$.delivery.state') = 'steered'
              ))
              ${answers.length === 0 ? sql`` : sql`OR ${sql.in("item_id", answers)}`})
          ORDER BY opened_seq
        `,
      requestItems: (conversation, requestIds) => sql<ItemRow>`
              SELECT * FROM engine_item WHERE conversation_id = ${conversation} AND kind = 'request'
                AND json_extract(body_json, '$.requestId') IN ${sql.in(requestIds)}
            `,
      wakingWork: (conversation, runIds, workKeys) => sql<ItemRow>`
              SELECT * FROM engine_item WHERE +conversation_id = ${conversation}
                AND ${sql.in("run_id", runIds)} AND kind = 'work'
                AND json_extract(body_json, '$.work') IN ${sql.in(workKeys)}
            `,
      liveWork: (conversation, closedSince) => sql<ItemRow>`
        SELECT * FROM engine_item WHERE conversation_id = ${conversation} AND kind = 'work'
          AND (state = 'open'
            ${closedSince === undefined ? sql`` : sql`OR closed_seq >= ${closedSince}`})
      `,
      startingCalls: (conversation, itemIds) => sql<ItemRow>`
              SELECT * FROM engine_item WHERE +conversation_id = ${conversation}
                AND ${sql.in("item_id", itemIds)}
            `,
      pinned: (conversation, pinned) => sql<ItemRow>`
              SELECT * FROM engine_item WHERE conversation_id = ${conversation}
                AND ${sql.in("item_id", pinned)}
            `,
      liveTail: (runId) => sql<ItemRow>`
            SELECT * FROM engine_item WHERE run_id = ${runId}
            ORDER BY opened_seq DESC LIMIT ${ENGINE_WIRE_BUDGETS.liveTailItems}
          `,
      looseSince: (conversation, firstSeq) => sql<ItemRow>`
              SELECT * FROM engine_item WHERE conversation_id = ${conversation}
                AND run_id IS NULL AND opened_seq >= ${firstSeq}
            `,
      personBeforeFirstRun: (conversation, beforeSeq) => sql<ItemRow>`
              SELECT * FROM engine_item WHERE conversation_id = ${conversation}
                AND kind = 'person' AND run_id IS NULL
                ${beforeSeq === undefined ? sql`` : sql`AND opened_seq < ${beforeSeq}`}
            `,
      changedSince: (conversation, after) => sql<ItemRow>`
          SELECT * FROM engine_item WHERE conversation_id = ${conversation} AND rev > ${after}
          ORDER BY rev, opened_seq
        `,
      /**
       * Read kind by kind (`kinds` walks the kinds the conversation holds, an index seek each) by the
       * items' state: a few open items, never a scan of every item an old conversation holds.
       */
      openKeysAt: (conversation, head) => sql<OpenKeyRow>`
        WITH RECURSIVE kinds(kind) AS (
          SELECT MIN(kind) FROM engine_item WHERE conversation_id = ${conversation}
          UNION ALL
          SELECT (
            SELECT MIN(kind) FROM engine_item
            WHERE conversation_id = ${conversation} AND kind > kinds.kind
          ) FROM kinds WHERE kinds.kind IS NOT NULL
        )
        , stood AS (
          SELECT i.item_id, i.opened_seq, i.rev
          FROM kinds
          CROSS JOIN engine_item i
            ON i.conversation_id = ${conversation} AND i.kind = kinds.kind AND i.state = 'open'
          WHERE i.opened_seq <= ${head}
          UNION
          SELECT item_id, opened_seq, rev FROM engine_item
          WHERE conversation_id = ${conversation} AND rev > ${head} AND opened_seq <= ${head}
        )
        SELECT stood.item_id, json_extract(e.payload_json, '$.key') AS live_key
        FROM stood
        JOIN engine_event e ON e.conversation_id = ${conversation} AND e.seq = stood.opened_seq
        ORDER BY stood.rev, stood.opened_seq
      `,
    }),
  ),
);
