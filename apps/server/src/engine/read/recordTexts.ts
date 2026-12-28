import type { ConversationId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/** One stored text of a conversation's record, and whether the chat draws it as words. */
export interface RecordText {
  readonly text: string;
  /**
   * A person's message or the Mate's note, drawn as Markdown: every picture and link in it is
   * shown. Any other item or a call's data is drawn as a row: only the pictures it holds are.
   */
  readonly words: boolean;
  /** A text kept whole beside its item's preview (`engine_item_detail`): the words themselves, not JSON. */
  readonly plain?: true;
}

/**
 * The stored texts of a conversation's record, its items and its calls' data (as JSON), and the
 * whole text of an item the chat shows beyond its preview (a long answer, as written), that hold
 * any of `needles`: what a reader of the conversation was shown
 * (`assets/assetUrl.ts`, readerMayOpen). What a command printed is not one of them: only who may
 * open the workspace's files reads it (`threads.callOutput`), so a picture it names was shown to no
 * reader. A scan of this conversation's rows' bytes, never a parse of every record.
 */
export const readRecordTexts = Effect.fn("readRecordTexts")(function* (
  conversationId: ConversationId,
  needles: ReadonlyArray<string>,
) {
  const sql = yield* SqlClient.SqlClient;
  const inner = [...new Set(needles)]
    .filter((needle) => needle !== "")
    .map((needle) => JSON.stringify(needle).slice(1, -1));
  if (inner.length === 0) return [] as ReadonlyArray<RecordText>;
  const raw = [...new Set(needles)].filter((needle) => needle !== "");
  const rows = yield* sql<{
    readonly text: string;
    readonly words: number;
    readonly plain: number;
  }>`
    SELECT body_json AS text, kind IN ('person', 'note') AS words, 0 AS plain FROM engine_item
    WHERE engine_item.conversation_id = ${conversationId}
      AND ${sql.or(inner.map((needle) => sql`instr(body_json, ${needle}) > 0`))}
    UNION ALL
    SELECT data_json AS text, 0 AS words, 0 AS plain FROM engine_item_data
    WHERE conversation_id = ${conversationId} AND substr(data_json, 1, 11) <> '{"printed":'
      AND ${sql.or(inner.map((needle) => sql`instr(data_json, ${needle}) > 0`))}
    UNION ALL
    SELECT engine_item_detail.body AS text, engine_item.kind IN ('person', 'note') AS words,
      1 AS plain
    FROM engine_item_detail JOIN engine_item
      ON engine_item.item_id = engine_item_detail.item_id
      AND engine_item.conversation_id = ${conversationId}
    WHERE ${sql.or(raw.map((needle) => sql`instr(engine_item_detail.body, ${needle}) > 0`))}
  `;
  return rows.map((row) => ({
    text: row.text,
    words: Number(row.words) === 1,
    ...(Number(row.plain) === 1 ? { plain: true as const } : {}),
  })) as ReadonlyArray<RecordText>;
});
