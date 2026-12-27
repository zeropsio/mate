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
 * Whether a restart cut the run in the middle of an answer: the run that goes on says only the rest of it, as the agent
 * is told not to repeat what stood (`continueText`).
 */
const cutInAnswer = (sql: SqlClient.SqlClient) => sql`
  json_extract(run.end_json, '$.kind') IS 'cut-by-restart' AND (
    SELECT last.kind FROM engine_item AS last
    WHERE last.run_id = run.run_id AND last.kind IN ('note', 'thought', 'call', 'work')
    ORDER BY last.opened_seq DESC LIMIT 1
  ) IS 'note'
`;

/**
 * Whether the last words of the runs a message started answer that message, whole: no person, task or other Mate wrote
 * into them or answered a question there, and no restart cut the answer in two.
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
      ) OR EXISTS (
        SELECT 1 FROM engine_request AS request
        JOIN engine_run AS run ON run.run_id = request.run_id
        WHERE request.conversation_id = ${find.conversationId}
          AND request.answer_json IS NOT NULL AND request.kind <> 'approval'
          AND json_extract(run.principal_json, '$.kind') = 'mate'
          AND json_extract(run.principal_json, '$.messageId') = ${find.messageId}
      ) OR EXISTS (
        SELECT 1 FROM engine_run AS run
        WHERE run.conversation_id = ${find.conversationId}
          AND json_extract(run.principal_json, '$.kind') = 'mate'
          AND json_extract(run.principal_json, '$.messageId') = ${find.messageId}
          AND ${cutInAnswer(sql)}
      ) AS others
    `;
    return row?.others === 0;
  });

/** The comment whose reply the agent was asked for with a Mate's message, as its item says; none for one not asked. */
export const messageReplyTo = (find: MessageFind) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [row] = yield* sql<{ readonly reply_to: string | null }>`
      SELECT json_extract(body_json, '$.from.replyTo') AS reply_to FROM engine_item
      WHERE conversation_id = ${find.conversationId} AND kind = 'person'
        AND json_extract(body_json, '$.from.kind') = 'mate'
        AND json_extract(body_json, '$.from.message.id') = ${find.messageId}
      ORDER BY opened_seq DESC LIMIT 1
    `;
    return row?.reply_to ?? undefined;
  });

/**
 * The work a person's follow-up on a task started, by the follow-up's id: the run it went into and those a restart or
 * a usage limit went on with by itself. It says whether the last of them ended and completed, whether its
 * words are the follow-up's alone (`messageRunsAlone`), the comment whose reply was asked for with it, and the agent's
 * last words. None while no run holds it.
 */
export const taskWordRun = (find: MessageFind) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [asked] = yield* sql<{
      readonly item_id: string;
      readonly run_id: string;
      readonly reply_to: string | null;
    }>`
      SELECT item.item_id, item.run_id, json_extract(item.body_json, '$.from.replyTo') AS reply_to
      FROM engine_item AS item
      JOIN engine_run AS run ON run.run_id = item.run_id
      WHERE item.conversation_id = ${find.conversationId} AND item.kind = 'person'
        AND json_extract(item.body_json, '$.from.kind') = 'task-message'
        AND json_extract(item.body_json, '$.from.message.id') = ${find.messageId}
      ORDER BY run.ordinal DESC LIMIT 1
    `;
    if (asked === undefined) return undefined;
    const runs = yield* sql<{
      readonly run_id: string;
      readonly end_kind: string | null;
      readonly others: number;
    }>`
      WITH RECURSIVE work (run_id) AS (
        SELECT ${asked.run_id}
        UNION
        SELECT next.run_id FROM engine_run AS next JOIN work ON next.joins = work.run_id
        WHERE next.conversation_id = ${find.conversationId}
          AND json_extract(next.trigger_json, '$.kind') = 'wake'
          AND json_extract(next.trigger_json, '$.cause')
            IN ('usage-resume', 'usage-probe', 'restart-continuation')
      )
      SELECT run.run_id, json_extract(run.end_json, '$.kind') AS end_kind,
        EXISTS (
          SELECT 1 FROM engine_item AS other
          WHERE other.run_id = run.run_id AND other.kind = 'person'
            AND other.item_id <> ${asked.item_id}
        ) OR EXISTS (
          SELECT 1 FROM engine_request AS request
          WHERE request.run_id = run.run_id AND request.answer_json IS NOT NULL
            AND request.kind <> 'approval'
        ) OR (${cutInAnswer(sql)}) AS others
      FROM engine_run AS run JOIN work ON work.run_id = run.run_id
      ORDER BY run.ordinal
    `;
    const run = runs.at(-1);
    if (run === undefined) return undefined;
    const [note] = yield* sql<{ readonly item_id: string; readonly body_json: string }>`
      SELECT item_id, body_json FROM engine_item
      WHERE run_id = ${run.run_id} AND kind = 'note' AND state = 'closed'
        AND json_extract(by_json, '$.kind') = 'mate'
      ORDER BY opened_seq DESC LIMIT 1
    `;
    const lastWords = wordsOf(note)?.text;
    return {
      // A limit that lifts, or a restart, goes on with the work in a run still to come.
      ended:
        run.end_kind !== null &&
        run.end_kind !== "usage-limit" &&
        run.end_kind !== "cut-by-restart",
      completed: run.end_kind === "completed",
      alone: runs.every(({ others }) => others === 0),
      ...(asked.reply_to === null ? {} : { replyTo: asked.reply_to }),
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
