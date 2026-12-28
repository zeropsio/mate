import { ConversationId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";
import { expect, it } from "@effect/vitest";

import { sqliteWithEngineTables } from "../testing/fixtures.ts";
import { readRecordTexts } from "./recordTexts.ts";

const mate = ConversationId.make("mate");

// witness: apps/server/src/engine/store/ItemContents.ts | WHERE engine_item.conversation_id = ${conversationId} → WHERE 1 = 1
it.effect(
  "RS-RECORD-TEXTS: What a reader asks to open is looked up in the texts of this conversation's record that hold its name as JSON stores it, its words (a person's message, a note, a long answer kept whole beside its preview) told from its rows (a call, its data), never in another conversation's; breaks: a Read-only watcher opens a picture only another conversation shows, or a file a call merely read counts as shown (Jan's re-audit L-1)",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      let seq = 0;
      const item = (id: string, kind: string, body: object, conversation: string = mate) => {
        seq += 1;
        return sql`
          INSERT INTO engine_item
            (item_id, conversation_id, run_id, kind, state, by_json, body_json, opened_seq, rev, at)
          VALUES (${id}, ${conversation}, NULL, ${kind}, 'closed', '{"kind":"mate"}',
            ${JSON.stringify({ kind, ...body })}, ${seq}, 1, ${seq})
        `;
      };
      yield* item("item-ask", "person", { text: 'Use "my pic.png"', attachments: [] });
      yield* item("item-answer", "note", { text: "Done: ![Home](/tmp/shot.png)" });
      yield* item("item-read", "call", { toolName: "read", input: { path: "/srv/app/.env" } });
      yield* sql`
        INSERT INTO engine_item_data (item_id, conversation_id, data_json, at)
        VALUES ('item-read', ${mate}, ${JSON.stringify({ imagePath: "/tmp/take.png" })}, 9)
      `;
      // A long answer: its whole text beside the preview, as written.
      yield* item("item-long", "note", { text: "Preview only" });
      yield* sql`
        INSERT INTO engine_item_detail (item_id, body)
        VALUES ('item-long', 'All of it: ![Tail](docs/"tail".png)')
      `;
      yield* item("item-other", "note", { text: "![y](/srv/other.png)" }, "other");
      expect(yield* readRecordTexts(mate, [])).toEqual([]);
      expect((yield* readRecordTexts(mate, ["shot.png"])).map((row) => row.words)).toEqual([true]);
      expect((yield* readRecordTexts(mate, ['"my pic.png"'])).map((row) => row.words)).toEqual([
        true,
      ]);
      expect((yield* readRecordTexts(mate, [".env"])).map((row) => row.words)).toEqual([false]);
      expect((yield* readRecordTexts(mate, ["take.png"])).map((row) => row.words)).toEqual([false]);
      expect(yield* readRecordTexts(mate, ['"tail".png'])).toEqual([
        { text: 'All of it: ![Tail](docs/"tail".png)', words: true, plain: true },
      ]);
      expect(yield* readRecordTexts(mate, ["other.png"])).toEqual([]);
      expect((yield* readRecordTexts(ConversationId.make("other"), ["other.png"])).length).toBe(1);
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/engine/store/ItemContents.ts | substr(data_json, 1, 11) <> '{"printed":' → substr(data_json, 1, 11) <> '{"printed"'
it.effect(
  "RS-RECORD-PRINTS: What a command printed is no text a reader of the conversation was shown; breaks: a Read-only watcher opens a picture of the container's files because a command listed or printed its path",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const call = (id: string, seq: number, data: object) =>
        Effect.andThen(
          sql`
            INSERT INTO engine_item
              (item_id, conversation_id, run_id, kind, state, by_json, body_json, opened_seq, rev, at)
            VALUES (${id}, ${mate}, NULL, 'call', 'closed', '{"kind":"mate"}',
              ${JSON.stringify({ kind: "call", toolName: "bash" })}, ${seq}, 1, ${seq})
          `,
          sql`
            INSERT INTO engine_item_data (item_id, conversation_id, data_json, at)
            VALUES (${id}, ${mate}, ${JSON.stringify(data)}, ${seq})
          `,
        );
      yield* call("item-print", 1, {
        printed: { text: "# Handover\n![Plan](/srv/private/plan.png)" },
      });
      yield* call("item-write", 2, {
        toolName: "Write",
        input: { file_path: "/srv/app/README.md", content: "![Home](/srv/app/home.png)" },
      });
      expect(yield* readRecordTexts(mate, ["plan.png"])).toEqual([]);
      expect((yield* readRecordTexts(mate, ["home.png"])).length).toBe(1);
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/engine/read/recordTexts.ts | const raw = [...new Set(needles)].filter((needle) => needle !== ""); → const raw = [...new Set(needles)];
it.effect(
  "RS-EMPTYNEEDLE: An empty alternative beside a quoted file name grants no access to unrelated long answers",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const name = 'docs/“a”\\b"c.png';
      const body = JSON.stringify({ kind: "note", text: name });
      yield* sql`
        INSERT INTO engine_item (item_id, conversation_id, kind, state, by_json, body_json,
          opened_seq, rev, at)
        VALUES ('short', ${mate}, 'note', 'closed', '{"kind":"mate"}', ${body}, 1, 1, 1),
          ('long', ${mate}, 'note', 'closed', '{"kind":"mate"}', '{}', 2, 2, 2),
          ('private', ${mate}, 'note', 'closed', '{"kind":"mate"}', '{}', 3, 3, 3)
      `;
      yield* sql`
        INSERT INTO engine_item_detail (item_id, body)
        VALUES ('long', ${name}), ('private', 'private.png')
      `;
      expect(yield* readRecordTexts(mate, ["", name])).toEqual([
        { text: body, words: true },
        { text: name, words: true, plain: true },
      ]);
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);
