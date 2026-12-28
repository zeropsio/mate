/** What one item holds whole (`engine_item`, `engine_item_detail`, `engine_item_data`) and how tall a long message is drawn (`engine_page_height`). */
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";
import type { SqlError } from "effect/sql/SqlError";
import { PAGE_HEIGHTS_KEPT, type ConversationId, type ItemId } from "@t3tools/contracts";

import type { ItemRow } from "./Items.ts";

interface LastNoteRow {
  readonly run_id: string | null;
  readonly detail: string | null;
}

interface NamedCallRow {
  readonly conversation_id: string;
  readonly body_json: string;
  readonly principal_json: string | null;
}

interface ItemIdRow {
  readonly item_id: string;
}

export interface CallDataRow {
  readonly item_id: string;
  readonly data_json: string;
  readonly at: number;
  readonly body_json: string;
}

interface RecordTextRow {
  readonly text: string;
  readonly words: number;
  readonly plain: number;
}

interface HeightRow {
  readonly item_id: string;
  readonly width: number;
  readonly height: number;
}

interface NoteDetailRow {
  readonly item_id: string;
  readonly body: string;
}

interface TextPartRow {
  readonly kind: string;
  readonly body_json: string;
  readonly detail: string | null;
}

interface BodyRow {
  readonly body_json: string;
}

interface DetailRow {
  readonly body: string;
}

export class ItemContents extends Context.Service<
  ItemContents,
  {
    readonly lastMateNote: (
      conversation: ConversationId,
    ) => Effect.Effect<ReadonlyArray<LastNoteRow>, SqlError>;
    readonly callsNaming: (naming: string) => Effect.Effect<ReadonlyArray<NamedCallRow>, SqlError>;
    readonly latestToolCall: (
      conversation: ConversationId,
      call: { readonly toolName: string },
      progress: unknown,
    ) => Effect.Effect<ReadonlyArray<ItemIdRow>, SqlError>;
    readonly callData: (
      conversationId: ConversationId,
      find: { readonly itemIds: ReadonlyArray<string> } | { readonly naming: string },
    ) => Effect.Effect<ReadonlyArray<CallDataRow>, SqlError>;
    readonly recordTexts: (
      conversationId: ConversationId,
      inner: ReadonlyArray<string>,
      raw: ReadonlyArray<string>,
    ) => Effect.Effect<ReadonlyArray<RecordTextRow>, SqlError>;
    readonly pageHeights: (
      pages: ReadonlyArray<string>,
    ) => Effect.Effect<ReadonlyArray<HeightRow>, SqlError>;
    readonly noteDetails: (
      long: ReadonlyArray<string>,
    ) => Effect.Effect<ReadonlyArray<NoteDetailRow>, SqlError>;
    readonly itemForPageHeight: (
      conversation: ConversationId,
      itemId: string,
    ) => Effect.Effect<ReadonlyArray<ItemRow>, SqlError>;
    readonly keepPageHeight: (
      conversation: ConversationId,
      itemId: string,
      width: number,
      height: number,
    ) => Effect.Effect<void, SqlError>;
    readonly trimPageHeights: (
      conversation: ConversationId,
      itemId: string,
    ) => Effect.Effect<void, SqlError>;
    readonly textPart: (
      conversation: ConversationId,
      itemId: ItemId,
    ) => Effect.Effect<ReadonlyArray<TextPartRow>, SqlError>;
    readonly resultBody: (
      conversation: ConversationId,
      itemId: ItemId,
    ) => Effect.Effect<ReadonlyArray<BodyRow>, SqlError>;
    readonly detail: (
      conversation: ConversationId,
      itemId: ItemId,
    ) => Effect.Effect<ReadonlyArray<DetailRow>, SqlError>;
  }
>()("t3/engine/store/ItemContents") {}

export const layer = Layer.effect(
  ItemContents,
  Effect.map(SqlClient.SqlClient, (sql) =>
    ItemContents.of({
      lastMateNote: (conversation) => sql<LastNoteRow>`
        SELECT i.run_id, d.body AS detail FROM engine_item i
        LEFT JOIN engine_item_detail d ON d.item_id = i.item_id
        WHERE i.conversation_id = ${conversation} AND i.kind = 'note'
          AND json_extract(i.by_json, '$.kind') = 'mate'
        ORDER BY i.opened_seq DESC LIMIT 1
      `,
      // Only the records whose stored text holds the text, as JSON writes it: a scan of the bytes,
      // never a parse of every record.
      callsNaming: (naming) => sql<NamedCallRow>`
        SELECT i.conversation_id, i.body_json, r.principal_json FROM engine_item i
        LEFT JOIN engine_run r ON r.run_id = i.run_id
        WHERE i.kind = 'call' AND instr(i.body_json, ${JSON.stringify(naming).slice(1, -1)}) > 0
        ORDER BY i.at DESC, i.opened_seq DESC
      `,
      // Progress first goes onto the call while it runs; it is cleared (`null`) from the latest
      // such call whatever its state, since the record may have closed it first.
      latestToolCall: (conversation, call, progress) => sql<ItemIdRow>`
          SELECT item_id FROM engine_item
          WHERE conversation_id = ${conversation} AND kind = 'call'
            ${progress === null ? sql`` : sql`AND state = 'open'`}
            AND json_extract(body_json, '$.tool.name') = ${call.toolName}
          ORDER BY opened_seq DESC LIMIT 1
        `,
      callData: (conversationId, find) =>
        "itemIds" in find
          ? sql<CallDataRow>`
              SELECT d.item_id, d.data_json, d.at, i.body_json FROM engine_item_data d
              JOIN engine_item i ON i.item_id = d.item_id
              WHERE d.conversation_id = ${conversationId} AND ${sql.in("d.item_id", find.itemIds)}
              ORDER BY i.opened_seq
            `
          : // Only the records whose stored text holds the text, as JSON writes it: a scan of
            // the bytes, never a parse of every record.
            sql<CallDataRow>`
            SELECT d.item_id, d.data_json, d.at, i.body_json FROM engine_item_data d
            JOIN engine_item i ON i.item_id = d.item_id
            WHERE d.conversation_id = ${conversationId}
              AND instr(d.data_json, ${JSON.stringify(find.naming).slice(1, -1)}) > 0
            ORDER BY i.opened_seq
          `,
      recordTexts: (conversationId, inner, raw) => sql<RecordTextRow>`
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
  `,
      pageHeights: (pages) => sql<HeightRow>`
        SELECT item_id, width, height FROM engine_page_height
        WHERE ${sql.in("item_id", pages)} ORDER BY width
      `,
      noteDetails: (long) => sql<NoteDetailRow>`
        SELECT item_id, body FROM engine_item_detail WHERE ${sql.in("item_id", long)}
      `,
      itemForPageHeight: (conversation, itemId) => sql<ItemRow>`
          SELECT * FROM engine_item WHERE conversation_id = ${conversation} AND item_id = ${itemId}
        `,
      keepPageHeight: (conversation, itemId, at, tall) =>
        sql`
          INSERT INTO engine_page_height (conversation_id, item_id, width, height, at)
          VALUES (${conversation}, ${itemId}, ${at}, ${tall}, (
            SELECT COALESCE(MAX(at), 0) + 1 FROM engine_page_height
            WHERE conversation_id = ${conversation} AND item_id = ${itemId}
          ))
          ON CONFLICT (conversation_id, item_id, width)
          DO UPDATE SET height = excluded.height, at = excluded.at
        `.pipe(Effect.asVoid),
      trimPageHeights: (conversation, itemId) =>
        sql`
          DELETE FROM engine_page_height
          WHERE conversation_id = ${conversation} AND item_id = ${itemId} AND width NOT IN (
            SELECT width FROM engine_page_height
            WHERE conversation_id = ${conversation} AND item_id = ${itemId}
            ORDER BY at DESC LIMIT ${PAGE_HEIGHTS_KEPT}
          )
        `.pipe(Effect.asVoid),
      textPart: (conversation, itemId) => sql<TextPartRow>`
              SELECT i.kind, i.body_json, d.body AS detail FROM engine_item i
              LEFT JOIN engine_item_detail d ON d.item_id = i.item_id
              WHERE i.conversation_id = ${conversation} AND i.item_id = ${itemId}
            `,
      resultBody: (conversation, itemId) => sql<BodyRow>`
              SELECT body_json FROM engine_item
              WHERE conversation_id = ${conversation} AND item_id = ${itemId}
            `,
      detail: (conversation, itemId) => sql<DetailRow>`
              SELECT d.body FROM engine_item_detail d JOIN engine_item i ON i.item_id = d.item_id
              WHERE i.conversation_id = ${conversation} AND d.item_id = ${itemId}
            `,
    }),
  ),
);
