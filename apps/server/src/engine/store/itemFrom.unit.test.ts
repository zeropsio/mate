import { ItemBody, personBodyWithFrom as withFrom, type ItemFrom } from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";

import { sendFrom } from "../wire/EngineWire.ts";
import { sqliteWithEngineTables } from "../testing/fixtures.ts";
import { steeredFrom } from "../domain/itemFrom.ts";
import Migration0017, { payloadWithFrom } from "./Migrations/0017_EngineItemFrom.ts";

const decodeBody = Schema.decodeUnknownSync(ItemBody);

const body = { kind: "person", text: "Cache the menu.", attachments: [], sendId: "s1" } as const;
const source = { kind: "board", putBy: "ben", title: "Cache the menu" } as const;
const word = { id: "w1", from: "comment", author: "ben", text: "Also the footer." } as const;
const about = { kind: "change", number: 11 } as const;
const notice = { id: "n1", kind: "notice" } as const;

/** Each set of the eight keys a stored person body held, and the one `from` it now holds. */
const STORED: ReadonlyArray<
  readonly [string, Record<string, unknown>, ItemFrom | Record<string, unknown>]
> = [
  ["typed", {}, { kind: "person" }],
  ["page", { fromPanel: true }, { kind: "aimed", panel: true }],
  ["board press", { forBoard: true }, { kind: "aimed", board: true }],
  ["about a change", { about }, { kind: "aimed", about }],
  [
    "all three aimed",
    { fromPanel: true, forBoard: true, about },
    { kind: "aimed", panel: true, board: true, about },
  ],
  ["fromPanel false", { fromPanel: false }, { kind: "person" }],
  [
    "a taken brief",
    { task: source, taskAsk: "Cache it.", taskId: "t1" },
    { kind: "task", taskId: "t1", source, ask: "Cache it." },
  ],
  ["a nudge on a task", { taskId: "t1" }, { kind: "task", taskId: "t1" }],
  ["a brief without id", { task: source }, { kind: "task", source }],
  [
    "a word on a task",
    { taskMessage: word, taskId: "t1" },
    { kind: "task-message", taskId: "t1", message: word },
  ],
  ["another Mate", { mateMessage: notice }, { kind: "mate", message: notice }],
];

// witness: packages/contracts/src/engine.ts | : body.taskMessage !== undefined → : body.taskMessage === null
it("ES-FROM-TABLE: Every set of the eight keys a stored person body held becomes the one tagged from that says its source, the eight keys gone and the rest of the body kept, and a body that has from already is left as it is; breaks: a word on a task reads as its brief after the upgrade, or a second run rewrites a migrated body", () => {
  const rows = STORED.map(([name, keys, from]) => {
    const migrated = withFrom({ ...body, ...keys });
    return {
      name,
      same: JSON.stringify(migrated) === JSON.stringify({ ...body, from }),
      again: withFrom(migrated) === migrated,
    };
  });
  expect(rows.filter((row) => !row.same || !row.again)).toEqual([]);
  // The bodies the engine reads back decode; another Mate's message is opaque here.
  for (const [, keys] of STORED.filter(([name]) => name !== "another Mate"))
    expect(
      decodeBody({ ...withFrom({ ...body, ...keys }), delivery: { state: "delivered", at: 1 } }),
    ).toBeTruthy();
  const agent = { runId: null, body: { kind: "agent", text: "Done.", taskId: "t1" } };
  expect(payloadWithFrom(agent)).toBe(agent);
  expect(payloadWithFrom({ runId: null, body: { ...body, fromPanel: true } })).toEqual({
    runId: null,
    body: { ...body, from: { kind: "aimed", panel: true } },
  });
});

// witness: apps/server/src/engine/store/Migrations/0017_EngineItemFrom.ts | WHERE json_extract(payload_json, '$.body.kind') = 'person' → WHERE json_extract(payload_json, '$.body.kind') = 'agent'
it.effect(
  "ES-FROM-STORE: The upgrade rewrites every stored person event and item to the tagged from, so a refold and the view's SQL filters read only from, and leaves other items as they were; breaks: an old event refolds with keys the engine no longer reads, or a page message shows as typed in the view",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const stored = [
        ["e1", { ...body, task: source, taskAsk: "Cache it.", taskId: "t1" }],
        ["e2", { ...body, sendId: "s2", fromPanel: true }],
        ["e3", { kind: "agent", text: "Done." }],
      ] as const;
      for (const [index, [itemId, itemBody]] of stored.entries()) {
        const payload = JSON.stringify({
          runId: null,
          itemId,
          key: null,
          by: { kind: "person" },
          body: itemBody,
        });
        yield* sql`
          INSERT INTO engine_event (conversation_id, seq, type, v, at, command_id, run_id, payload_json)
          VALUES ('c', ${index + 1}, 'ItemOpened', 1, 1, 'cmd', NULL, ${payload})
        `;
        yield* sql`
          INSERT INTO engine_item (item_id, conversation_id, run_id, kind, state, by_json, body_json, opened_seq, rev, at)
          VALUES (${itemId}, 'c', NULL, ${itemBody.kind}, 'closed', '{}', ${JSON.stringify(itemBody)}, ${index + 1}, 1, 1)
        `;
      }
      yield* Migration0017;
      const events = yield* sql<{
        readonly payload_json: string;
      }>`SELECT payload_json FROM engine_event ORDER BY seq`;
      const items = yield* sql<{
        readonly body_json: string;
      }>`SELECT body_json FROM engine_item ORDER BY opened_seq`;
      const fromOf = (json: string) =>
        (JSON.parse(json) as { body?: unknown }).body ?? JSON.parse(json);
      expect(events.map((row) => fromOf(row.payload_json))).toEqual(
        items.map((row) => JSON.parse(row.body_json)),
      );
      expect(items.map((row) => JSON.parse(row.body_json))).toEqual([
        { ...body, from: { kind: "task", taskId: "t1", source, ask: "Cache it." } },
        { ...body, sendId: "s2", from: { kind: "aimed", panel: true } },
        { kind: "agent", text: "Done." },
      ]);
      const typed = yield* sql<{ readonly item_id: string }>`
        SELECT item_id FROM engine_item WHERE kind = 'person'
          AND json_extract(body_json, '$.from.panel') IS NULL
          AND json_extract(body_json, '$.from.kind') IS NOT 'task-message'
      `;
      expect(typed.map((row) => row.item_id)).toEqual(["e1"]);
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/engine/wire/EngineWire.ts |     input.forBoard !== true && →     true &&
it("ES-FROM-SEND: A send from the web says its source in the keys it has always sent, and the edge maps them to one tagged from: none to typed, a page, a board press or a change to aimed, a taken task to its brief with the words as the ask; breaks: a press on the Board reads as typed and wakes a sleeping turn", () => {
  const text = "Cache the menu.";
  const taken = { taskId: "t1", source };
  const rows: ReadonlyArray<readonly [Parameters<typeof sendFrom>[0], ItemFrom]> = [
    [{ text }, { kind: "person" }],
    [
      { text, fromPanel: true },
      { kind: "aimed", panel: true },
    ],
    [
      { text, forBoard: true },
      { kind: "aimed", board: true },
    ],
    [
      { text, fromCall: true },
      { kind: "aimed", call: true },
    ],
    [
      { text, about },
      { kind: "aimed", about },
    ],
    [
      { text, taken },
      { kind: "task", taskId: "t1", source, ask: text },
    ],
    [
      { text, taken, fromPanel: true },
      { kind: "task", taskId: "t1", source, ask: text },
    ],
  ];
  expect(rows.map(([input]) => sendFrom(input))).toEqual(rows.map(([, from]) => from));
});

// witness: apps/server/src/engine/domain/itemFrom.ts |             ...(from.board === true ? { board: true as const } : {}), →             ...{},
it("ES-FROM-STEER: A message steered into a sleeping turn keeps of its source what a steer into a running one keeps: a task's brief whole, the Draft it is about, a page's or a Board press's mark, of a word on a task only its task; breaks: words a page wrote read as typed by the person, or a Board message steered in loses what it was for", () => {
  const rows: ReadonlyArray<readonly [ItemFrom, ItemFrom]> = [
    [{ kind: "person" }, { kind: "person" }],
    [
      { kind: "aimed", panel: true },
      { kind: "aimed", panel: true },
    ],
    [
      { kind: "aimed", board: true, about },
      { kind: "aimed", board: true, about },
    ],
    [
      { kind: "aimed", board: true },
      { kind: "aimed", board: true },
    ],
    [
      { kind: "aimed", call: true },
      { kind: "aimed", call: true },
    ],
    [
      { kind: "aimed", about },
      { kind: "aimed", about },
    ],
    [
      { kind: "task", taskId: "t1", source, ask: "Cache it." },
      { kind: "task", taskId: "t1", source, ask: "Cache it." },
    ],
    [
      { kind: "task-message", taskId: "t1", message: word },
      { kind: "task", taskId: "t1" },
    ],
    [{ kind: "task-message", message: word }, { kind: "person" }],
  ];
  expect(rows.map(([from]) => steeredFrom(from))).toEqual(rows.map(([, kept]) => kept));
});
