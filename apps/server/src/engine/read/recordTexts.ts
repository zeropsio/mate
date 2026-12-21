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
}

/**
 * The stored texts (as JSON) of a conversation's record, its items and its calls' data, that
 * hold any of `needles` as JSON writes it: what a reader of the conversation was shown
 * (`assets/assetUrl.ts`, readerMayOpen). A scan of this conversation's rows' bytes, never a
 * parse of every record.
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
  const rows = yield* sql<{ readonly text: string; readonly words: number }>`
    SELECT body_json AS text, kind IN ('person', 'note') AS words FROM engine_item
    WHERE engine_item.conversation_id = ${conversationId}
      AND ${sql.or(inner.map((needle) => sql`instr(body_json, ${needle}) > 0`))}
    UNION ALL
    SELECT data_json AS text, 0 AS words FROM engine_item_data
    WHERE conversation_id = ${conversationId}
      AND ${sql.or(inner.map((needle) => sql`instr(data_json, ${needle}) > 0`))}
  `;
  return rows.map((row) => ({
    text: row.text,
    words: Number(row.words) === 1,
  })) as ReadonlyArray<RecordText>;
});
