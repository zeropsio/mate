import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";
import { ConversationId } from "@t3tools/contracts";

import { engineDatabase } from "../testing/fixtures.ts";
import { drawingItems } from "./drawingItems.ts";

const CONVERSATION = ConversationId.make("juno");
let seq = 0;

/** A run of the conversation, ended or at work. */
const run = (id: string, state: "ended" | "running") =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    seq += 1;
    yield* sql`
      INSERT INTO engine_run (run_id, conversation_id, ordinal, seq, rev, trigger_json,
        principal_json, state, maintenance, queued_at, started_at, ended_at)
      VALUES (${id}, ${CONVERSATION}, ${seq}, ${seq}, 1, '{}', '{}', ${state}, 0, 1, 1,
        ${state === "ended" ? 2 : null})
    `;
  });

/** An item of a run: a call, or a helper's work, open or not. */
const item = (runId: string, kind: "call" | "work", open: boolean, body: object) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    seq += 1;
    yield* sql`
      INSERT INTO engine_item (item_id, conversation_id, run_id, kind, state, by_json, body_json,
        opened_seq, rev, at)
      VALUES (${`i-${seq}`}, ${CONVERSATION}, ${runId}, ${kind}, ${open ? "open" : "closed"},
        '{"kind":"mate"}', ${JSON.stringify(body)}, ${seq}, 1, 1)
    `;
  });
const call = (runId: string) =>
  item(runId, "call", false, {
    kind: "call",
    step: "edit",
    tool: { name: "Write" },
    words: null,
    state: "done",
    endedAt: 1,
    input: "app-designs/design/fernwood/home.html",
  });
const helper = (runId: string, status: "running" | "finished") =>
  item(runId, "work", status === "running", {
    kind: "work",
    work: `h-${seq}`,
    workKind: "helper",
    status,
    title: "Draw Fernwood home",
  });

// witness: apps/server/src/engine/read/drawingItems.ts | WHERE conversation_id = ${conversationId} AND state != 'ended' → WHERE conversation_id = ${conversationId}
it.effect(
  "RS-DRAWINGITEMS: What a conversation's hands are read from is the items of its runs at work alone, its running run's and those of a run whose helper still works, however long its record; breaks: a Mate with a long conversation spends more on every change of its hands the longer it gets",
  () =>
    Effect.gen(function* () {
      for (const old of ["r1", "r2", "r3"]) {
        yield* run(old, "ended");
        for (let at = 0; at < 50; at += 1) yield* call(old);
        yield* helper(old, "finished");
      }
      yield* run("r4", "ended");
      yield* helper("r4", "running");
      yield* call("r4");
      yield* run("r5", "running");
      for (let at = 0; at < 3; at += 1) yield* call("r5");
      const items = yield* drawingItems(CONVERSATION);
      assert.deepStrictEqual(
        items.map((one) => `${one.runId}:${one.kind}`),
        ["r4:work", "r4:call", "r5:call", "r5:call", "r5:call"],
      );
    }).pipe(Effect.provide(engineDatabase())),
);
