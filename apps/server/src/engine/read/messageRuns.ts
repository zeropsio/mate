/**
 * A Mate message's runs as the engine's tables hold them. Its work is on the runs it started and
 * the runs carrying them on; the agent's own turns on that work (`cause: "self"` runs that took
 * its principal) are not its runs: an ask is answered when the turn that wrote its answer ends, and
 * what those own turns say goes back to the asker as follow-ups.
 *
 * @module engine/read/messageRuns
 */
import { ItemId, RunId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";

/** A run's end as `runOf` reads it. */
export interface RunEndRow {
  readonly run_id: string;
  readonly end_json: string | null;
  readonly end_source: string | null;
  readonly started_at: number | null;
  readonly principal_json: string;
  readonly stop_asked_json: string | null;
}

/** Where a message ran, by its id. */
export interface MessageFind {
  readonly conversationId: string;
  readonly messageId: string;
}

/** A note's words, read past the rest of its body. */
const decodeNoteText = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Struct({ text: Schema.String })),
);

/** A note's item and words; none for words that are only blank. */
const wordsOf = (row: { readonly item_id: string; readonly body_json: string } | undefined) => {
  if (row === undefined) return undefined;
  const body = Option.getOrUndefined(decodeNoteText(row.body_json));
  return body === undefined || body.text.trim() === ""
    ? undefined
    : { itemId: ItemId.make(row.item_id), text: body.text };
};

/** The latest run a Mate's message started in its conversation, never the agent's own turn on it. */
export const latestMessageRun = (find: MessageFind) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [row] = yield* sql<RunEndRow>`
      SELECT run_id, end_json, end_source, started_at, principal_json, stop_asked_json FROM engine_run
      WHERE conversation_id = ${find.conversationId}
        AND json_extract(principal_json, '$.kind') = 'mate'
        AND json_extract(principal_json, '$.messageId') = ${find.messageId}
        AND NOT (json_extract(trigger_json, '$.kind') = 'wake'
          AND json_extract(trigger_json, '$.cause') = 'self')
      ORDER BY ordinal DESC LIMIT 1
    `;
    return row;
  });

/**
 * The agent's last words said whole in the runs a Mate's message started and the runs that carry
 * its work on, and the note that said them; none when none. Its own turns' words are follow-ups.
 */
export const messageLastWords = (find: MessageFind, carriers: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [row] = yield* sql<{ readonly item_id: string; readonly body_json: string }>`
      SELECT item.item_id, item.body_json FROM engine_item AS item
      JOIN engine_run AS run ON run.run_id = item.run_id
      WHERE item.conversation_id = ${find.conversationId} AND item.kind = 'note'
        AND item.state = 'closed' AND json_extract(item.by_json, '$.kind') = 'mate'
        AND ((json_extract(run.principal_json, '$.kind') = 'mate'
          AND json_extract(run.principal_json, '$.messageId') = ${find.messageId}
          AND NOT (json_extract(run.trigger_json, '$.kind') = 'wake'
            AND json_extract(run.trigger_json, '$.cause') = 'self'))
          ${carriers.length === 0 ? sql`` : sql`OR ${sql.in("run.run_id", carriers)}`})
      ORDER BY item.opened_seq DESC LIMIT 1
    `;
    return wordsOf(row);
  });

/**
 * Whether the message alone was put into the runs it started: no person, task or other Mate wrote into them, so what
 * the agent says at their end answers this message.
 */
export const messageRunsAlone = (find: MessageFind) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [row] = yield* sql<{ readonly others: number }>`
      SELECT EXISTS (
        SELECT 1 FROM engine_item AS item
        JOIN engine_run AS run ON run.run_id = item.run_id
        WHERE item.conversation_id = ${find.conversationId} AND item.kind = 'person'
          AND json_extract(run.principal_json, '$.kind') = 'mate'
          AND json_extract(run.principal_json, '$.messageId') = ${find.messageId}
          AND json_extract(item.body_json, '$.from.message.id') IS NOT ${find.messageId}
      ) AS others
    `;
    return row?.others === 0;
  });

/**
 * The run a person's follow-up on a task went into, by the follow-up's id: whether it completed, whether nobody else
 * wrote into it, and the agent's last words there. None while no run holds it.
 */
export const taskWordRun = (find: MessageFind) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [run] = yield* sql<{
      readonly run_id: string;
      readonly end_kind: string | null;
      readonly others: number;
    }>`
      SELECT run.run_id, json_extract(run.end_json, '$.kind') AS end_kind, EXISTS (
        SELECT 1 FROM engine_item AS other
        WHERE other.run_id = run.run_id AND other.kind = 'person' AND other.item_id <> item.item_id
      ) AS others
      FROM engine_item AS item JOIN engine_run AS run ON run.run_id = item.run_id
      WHERE item.conversation_id = ${find.conversationId} AND item.kind = 'person'
        AND json_extract(item.body_json, '$.from.kind') = 'task-message'
        AND json_extract(item.body_json, '$.from.message.id') = ${find.messageId}
      ORDER BY run.ordinal DESC LIMIT 1
    `;
    if (run === undefined) return undefined;
    const [note] = yield* sql<{ readonly item_id: string; readonly body_json: string }>`
      SELECT item_id, body_json FROM engine_item
      WHERE run_id = ${run.run_id} AND kind = 'note' AND state = 'closed'
        AND json_extract(by_json, '$.kind') = 'mate'
      ORDER BY opened_seq DESC LIMIT 1
    `;
    const lastWords = wordsOf(note)?.text;
    return {
      ended: run.end_kind !== null,
      completed: run.end_kind === "completed",
      alone: run.others === 0,
      ...(lastWords === undefined ? {} : { lastWords }),
    };
  });

/**
 * The agent's own turns on the work a Mate's message started, ended, oldest first, each with its
 * last words said whole and the note that said them.
 */
export const followUpRunsOf = (find: MessageFind) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const runs = yield* sql<{ readonly run_id: string }>`
      SELECT run_id FROM engine_run
      WHERE conversation_id = ${find.conversationId} AND end_json IS NOT NULL
        AND json_extract(principal_json, '$.kind') = 'mate'
        AND json_extract(principal_json, '$.messageId') = ${find.messageId}
        AND json_extract(trigger_json, '$.kind') = 'wake'
        AND json_extract(trigger_json, '$.cause') = 'self'
      ORDER BY ordinal
    `;
    return yield* Effect.forEach(runs, ({ run_id }) =>
      Effect.map(
        sql<{ readonly item_id: string; readonly body_json: string }>`
          SELECT item_id, body_json FROM engine_item
          WHERE conversation_id = ${find.conversationId} AND run_id = ${run_id}
            AND kind = 'note' AND state = 'closed' AND json_extract(by_json, '$.kind') = 'mate'
          ORDER BY opened_seq DESC LIMIT 1
        `,
        ([row]) => {
          const lastWords = wordsOf(row);
          return { runId: RunId.make(run_id), ...(lastWords === undefined ? {} : { lastWords }) };
        },
      ),
    );
  });
