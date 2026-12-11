import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as SqlClient from "effect/sql/SqlClient";

import { runMigrations } from "../../persistence/Migrations.ts";
import * as NodeSqliteClient from "../../persistence/NodeSqliteClient.ts";
import { EngineStore, makeEngineStore } from "../store/EngineStore.ts";
import { runEngineMigrations } from "../store/migrations.ts";
import { drainV1Threads, drainV1ThreadsAtStart } from "./v1Drain.ts";

/** A Mate's store as a release finds it: V1's migrated tables beside the engine's. */
const mateStore = Layer.effect(EngineStore, makeEngineStore()).pipe(
  Layer.provideMerge(
    Layer.effectDiscard(
      Effect.gen(function* () {
        yield* runMigrations();
        yield* runEngineMigrations();
      }),
    ),
  ),
  Layer.provideMerge(NodeSqliteClient.layer({ filename: ":memory:" })),
);

const AT = "2026-03-01T10:00:00.000Z";

/** One V1 thread with a turn: the person asks, the Mate answers (and a system line V1 kept). */
const seedThread = (threadId: string, opts: { archivedAt?: string; deletedAt?: string } = {}) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      INSERT INTO projection_threads (thread_id, project_id, title, created_at, updated_at,
        archived_at, deleted_at, model_selection_json)
      VALUES (${threadId}, 'project', ${"Title of " + threadId}, ${AT}, ${AT},
        ${opts.archivedAt ?? null}, ${opts.deletedAt ?? null},
        '{"instanceId":"codex","model":"gpt"}')
    `;
    yield* sql`
      INSERT INTO projection_turns (thread_id, turn_id, state, requested_at, started_at, completed_at)
      VALUES (${threadId}, ${threadId + "-turn"}, 'completed', ${AT}, ${AT},
        '2026-03-01T10:01:00.000Z')
    `;
    const message = (id: string, role: string, text: string, at: string) =>
      sql`
        INSERT INTO projection_thread_messages (message_id, thread_id, turn_id, role, text,
          is_streaming, created_at, updated_at)
        VALUES (${threadId + id}, ${threadId}, ${threadId + "-turn"}, ${role}, ${text}, 0,
          ${at}, ${at})
      `;
    yield* message("-ask", "user", "Deploy the shop", AT);
    yield* message("-system", "system", "Session started", "2026-03-01T10:00:01.000Z");
    yield* message("-answer", "assistant", "Deployed", "2026-03-01T10:00:30.000Z");
  });

const seedProject = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    INSERT INTO projection_projects (project_id, title, workspace_root, scripts_json, created_at,
      updated_at)
    VALUES ('project', 'Project', '/var/www', '[]', ${AT}, ${AT})
  `;
});

const tableNames = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ readonly name: string }>`
    SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'projection_%' ORDER BY name
  `;
  return rows.map((row) => row.name);
});

const engineMessages = (conversationId: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ readonly kind: string; readonly body_json: string }>`
      SELECT kind, body_json FROM engine_item WHERE conversation_id = ${conversationId}
      ORDER BY opened_seq
    `;
    return rows.map((row) => [row.kind, (JSON.parse(row.body_json) as { text?: string }).text]);
  });

const archivedEvents = (conversationId: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [row] = yield* sql<{ readonly n: number }>`
      SELECT count(*) AS n FROM engine_event
      WHERE conversation_id = ${conversationId} AND type = 'ConversationArchived'
    `;
    return row!.n;
  });

// witness: apps/server/src/engine/history/v1Drain.ts | Effect.forEach(V1_THREAD_TABLES, → Effect.forEach([] as string[],
it.effect(
  "VD-DRAIN: A V1 thread the engine does not hold, live or archived, comes into the engine at start with its messages and its archive, a deleted one stays out, and only when every such thread counts back whole are the V1 thread tables dropped; breaks: a person's old conversation is gone once the tables are",
  () =>
    Effect.gen(function* () {
      yield* seedProject;
      yield* seedThread("live");
      yield* seedThread("archived", { archivedAt: "2026-03-02T09:00:00.000Z" });
      yield* seedThread("deleted", { deletedAt: "2026-03-02T09:00:00.000Z" });

      const outcome = yield* drainV1Threads();

      expect(outcome).toEqual(Option.some({ imported: 2, messages: 4, dropped: true }));
      expect(yield* engineMessages("live")).toEqual([
        ["person", "Deploy the shop"],
        ["note", "Deployed"],
      ]);
      expect(yield* engineMessages("archived")).toEqual([
        ["person", "Deploy the shop"],
        ["note", "Deployed"],
      ]);
      expect(yield* archivedEvents("archived")).toBe(1);
      expect(yield* archivedEvents("live")).toBe(0);
      expect(yield* engineMessages("deleted")).toEqual([]);
      // The shell's projects stay; every V1 thread table is gone.
      expect(yield* tableNames).toEqual(["projection_projects", "projection_state"]);
      // The next start finds nothing to do.
      expect(yield* drainV1Threads()).toEqual(Option.none());
    }).pipe(Effect.provide(mateStore)),
);

// witness: apps/server/src/engine/history/v1Drain.ts | counts.ended !== 1 || counts.engineMessages !== counts.v1Messages || !archivedAgrees → counts.ended !== 1 || !archivedAgrees
it.effect(
  "VD-KEEP: An import whose count differs from its V1 thread keeps every V1 table and the start goes on; breaks: a Mate drops messages it never imported, or a release cannot start",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* seedProject;
      yield* seedThread("live");
      yield* seedThread("odd");
      // The Mate's answer is lost on its way into the engine: the counts differ.
      yield* sql`
      CREATE TRIGGER count_differs AFTER INSERT ON engine_item WHEN NEW.conversation_id = 'odd'
      BEGIN DELETE FROM engine_item WHERE item_id = NEW.item_id AND NEW.kind = 'note'; END
    `;

      const exit = yield* Effect.exit(drainV1Threads());
      expect(Exit.isFailure(exit)).toBe(true);
      expect(yield* tableNames).toContain("projection_threads");
      expect(yield* tableNames).toContain("projection_thread_messages");

      // At the engine's start the refusal is a warning: the start goes on, the tables stay.
      yield* drainV1ThreadsAtStart;
      expect(yield* tableNames).toContain("projection_threads");
      expect(yield* engineMessages("live")).toEqual([
        ["person", "Deploy the shop"],
        ["note", "Deployed"],
      ]);
    }).pipe(Effect.provide(mateStore)),
);
