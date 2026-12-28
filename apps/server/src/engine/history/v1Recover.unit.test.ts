import { expect, it } from "@effect/vitest";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as SqlClient from "effect/sql/SqlClient";
import { CommandId, ConversationId } from "@t3tools/contracts";

import { runMigrations } from "../../persistence/Migrations.ts";
import { sqliteWithProjectReads } from "../../testing/sqliteWithProjectReads.ts";
import * as EngineStores from "../stores.ts";
import { EngineStore } from "../store/EngineStore.ts";
import { RECOVERED } from "../store/V1History.ts";
import { runEngineMigrations } from "../store/migrations.ts";
import { planOfChain } from "./v1.ts";
import { readV1Thread, workspaceRootOf } from "./V1Events.ts";
import { historyCopyOf, recoverV1History, recoverV1HistoryAtStart } from "./v1Recover.ts";

/** A Mate's store as a release finds it: V1's migrated tables beside the engine's. */
const mateStore = EngineStores.onMigrated.pipe(
  Layer.provideMerge(EngineStores.ownerProjections([])),
  Layer.provideMerge(
    Layer.effectDiscard(
      Effect.gen(function* () {
        yield* runMigrations();
        yield* runEngineMigrations();
      }),
    ),
  ),
  Layer.provideMerge(sqliteWithProjectReads(":memory:")),
);

const BEGAN = Date.parse("2026-03-01T10:00:00.000Z");
const iso = (minute: number) => DateTime.formatIso(DateTime.makeUnsafe(BEGAN + minute * 60_000));

let written = 0;
/** One V1 event, as V1's command side appended it. */
const append = (
  threadId: string,
  type: string,
  payload: object,
  minute: number,
  commandId: string | null = null,
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    written += 1;
    yield* sql`
      INSERT INTO orchestration_events (event_id, aggregate_kind, stream_id, stream_version,
        event_type, occurred_at, command_id, actor_kind, payload_json, metadata_json)
      VALUES (${"event-" + written}, 'thread', ${threadId},
        (SELECT count(*) FROM orchestration_events WHERE stream_id = ${threadId}),
        ${type}, ${iso(minute)}, ${commandId}, 'client', ${JSON.stringify({ threadId, ...payload })}, '{}')
    `;
  });

const created = (threadId: string) =>
  append(
    threadId,
    "thread.created",
    {
      projectId: "project",
      title: "Title of " + threadId,
      worktreePath: null,
      createdAt: iso(0),
      updatedAt: iso(0),
    },
    0,
  );

/** Turn `n` of a thread: the person asks, the session runs it, the Mate answers, it settles. */
const turn = (threadId: string, n: number) =>
  Effect.gen(function* () {
    const ask = `${threadId}-ask-${n}`;
    const turnId = `${threadId}-turn-${n}`;
    const say = (messageId: string, role: string, text: string, streaming = false) =>
      append(
        threadId,
        "thread.message-sent",
        {
          messageId,
          role,
          text,
          turnId: role === "user" ? null : turnId,
          streaming,
          createdAt: iso(n),
          updatedAt: iso(n),
        },
        n,
      );
    const session = (status: string, activeTurnId: string | null) =>
      append(
        threadId,
        "thread.session-set",
        {
          session: {
            threadId,
            status,
            providerName: "codex",
            activeTurnId,
            lastError: null,
            updatedAt: iso(n),
          },
        },
        n,
      );
    yield* say(ask, "user", "Deploy number " + n);
    yield* append(
      threadId,
      "thread.turn-start-requested",
      { messageId: ask, createdAt: iso(n) },
      n,
    );
    yield* session("running", turnId);
    yield* say(`${turnId}-system`, "system", "Session started");
    yield* say(`${turnId}-answer`, "assistant", "Deployed ", true);
    yield* say(`${turnId}-answer`, "assistant", "number " + n, true);
    yield* say(`${turnId}-answer`, "assistant", "");
    yield* session("ready", null);
  });

const turns = (threadId: string, from: number, to: number) =>
  Effect.forEach(
    Array.from({ length: to - from + 1 }, (_, i) => from + i),
    (n) => turn(threadId, n),
    { discard: true },
  );

const seedProject = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    INSERT INTO projection_projects (project_id, title, workspace_root, scripts_json, created_at, updated_at)
    VALUES ('project', 'Project', '/var/www', '[]', ${iso(0)}, ${iso(0)})
  `;
});

const engineTexts = (conversationId: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ readonly kind: string; readonly body_json: string }>`
      SELECT kind, body_json FROM engine_item WHERE conversation_id = ${conversationId}
        AND kind IN ('person', 'note', 'thought') ORDER BY opened_seq
    `;
    return rows.map((row) => [row.kind, (JSON.parse(row.body_json) as { text?: string }).text]);
  });

const eventsOf = (conversationId: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    return yield* sql<{ readonly type: string; readonly at: number }>`
      SELECT type, at FROM engine_event WHERE conversation_id = ${conversationId} ORDER BY seq
    `;
  });

const v1EventCount = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<{ readonly n: number }>`SELECT count(*) AS n FROM orchestration_events`;
  return row!.n;
});

const tableNames = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ readonly name: string }>`
    SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'projection_%' ORDER BY name
  `;
  return rows.map((row) => row.name);
});

/** An import an earlier release started into the thread's own conversation and never ended. */
const startedImport = (threadId: string, runs: number) =>
  Effect.gen(function* () {
    const store = yield* EngineStore;
    const c = ConversationId.make(threadId);
    const state = yield* store.load(c);
    yield* store.commit({
      envelope: {
        commandId: CommandId.make("v1-drain-start:" + threadId),
        conversationId: c,
        principal: { kind: "engine" },
        command: { _tag: "V1Import" } as never,
      },
      decision: {
        _tag: "Accept",
        step: {
          events: [{ _tag: "HistoryImportStarted", source: { kind: "v1", threadId }, runs }],
          effects: [],
          details: [],
          result: { _tag: "Accepted", seq: state.headSeq + 1 },
        },
      } as never,
      state,
      now: BEGAN,
    });
  });

/** The runs a thread's events plan. */
const plannedRuns = (threadId: string) =>
  Effect.map(
    readV1Thread(threadId),
    (thread) => planOfChain([{ threadId, boundary: null, skeleton: thread.skeleton }]).runs.length,
  );

const runsOf = (conversationId: string) =>
  Effect.map(
    eventsOf(conversationId),
    (events) => events.filter((e) => e.type === "RunImported").length,
  );

// witness: apps/server/src/engine/history/v1Recover.ts | const UNBOUNDED = { turns: Number.POSITIVE_INFINITY, records: Number.POSITIVE_INFINITY }; → const UNBOUNDED = { turns: 200, records: 10_000 };
it.effect(
  "VR-WHOLE: A V1 thread the engine holds nothing of is rebuilt from its events and imported as itself, every turn past 200, at V1's times and with its archive; a deleted one stays out, the events stay as they were, and a second start imports nothing; breaks: a person's long V1 conversation comes over cut, dated today, or twice",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* seedProject;
      yield* created("long");
      yield* turns("long", 1, 230);
      yield* created("archived");
      yield* turns("archived", 1, 1);
      yield* append(
        "archived",
        "thread.archived",
        { archivedAt: iso(500), updatedAt: iso(500) },
        500,
      );
      yield* created("deleted");
      yield* turns("deleted", 1, 1);
      yield* append("deleted", "thread.deleted", { deletedAt: iso(600) }, 600);
      const events = yield* v1EventCount;

      const outcome = yield* recoverV1History();

      expect(
        Option.map(outcome, (o) => [
          o.threads,
          o.imported,
          o.copied,
          o.messages,
          o.refused,
          o.tablesDropped,
        ]),
      ).toEqual(Option.some([2, 2, 0, 462, [], true]));
      const long = yield* engineTexts("long");
      expect(long.length).toBe(460);
      expect(long[0]).toEqual(["person", "Deploy number 1"]);
      expect(long[459]).toEqual(["note", "Deployed number 230"]);
      expect(yield* engineTexts("archived")).toEqual([
        ["person", "Deploy number 1"],
        ["note", "Deployed number 1"],
      ]);
      const archived = yield* eventsOf("archived");
      expect(archived[0]).toEqual({ type: "HistoryImportStarted", at: BEGAN });
      expect(archived.at(-1)).toEqual({ type: "ConversationArchived", at: BEGAN + 500 * 60_000 });
      expect(yield* eventsOf("deleted")).toEqual([]);
      expect(yield* v1EventCount).toBe(events);
      expect(yield* tableNames).toEqual(["projection_projects", "projection_state"]);
      // The mark ends the work; without it, every thread is found whole by its id.
      expect(yield* recoverV1History()).toEqual(Option.none());
      yield* sql`DELETE FROM projection_state WHERE projector = ${RECOVERED}`;
      expect(
        Option.map(yield* recoverV1History(), (o) => [o.whole, o.imported, o.copied, o.resumed]),
      ).toEqual(Option.some([2, 0, 0, 0]));
    }).pipe(Effect.provide(mateStore)),
);

// witness: apps/server/src/engine/history/v1Recover.ts | (yield* importedMessages(home.conversationId)) === expected.placed && → (yield* importedMessages(home.conversationId)) >= 0 &&
it.effect(
  "VR-COPY: A thread whose engine conversation holds fewer messages than its events gets its whole V1 history as its own archived conversation at V1's times, and the live conversation is untouched; breaks: V1 turns the engine never imported stay lost, or the conversation a person goes on with is rewritten",
  () =>
    Effect.gen(function* () {
      yield* seedProject;
      yield* created("gap");
      yield* turns("gap", 1, 1);
      yield* recoverV1History();
      const live = yield* eventsOf("gap");
      // V1 went on after the engine's import: the turn's later answer is only in the events.
      yield* append(
        "gap",
        "thread.message-sent",
        {
          messageId: "gap-turn-1-late",
          role: "assistant",
          text: "Restarted too",
          turnId: "gap-turn-1",
          streaming: false,
          createdAt: iso(2),
          updatedAt: iso(2),
        },
        2,
      );

      const outcome = yield* recoverV1History();

      expect(Option.map(outcome, (o) => [o.whole, o.imported, o.copied, o.refused])).toEqual(
        Option.some([0, 0, 1, []]),
      );
      expect(yield* eventsOf("gap")).toEqual(live);
      const copy = historyCopyOf("gap");
      expect(yield* engineTexts(copy)).toEqual([
        ["person", "Deploy number 1"],
        ["note", "Deployed number 1"],
        ["note", "Restarted too"],
      ]);
      const events = yield* eventsOf(copy);
      expect(events[0]).toEqual({ type: "HistoryImportStarted", at: BEGAN });
      expect(events.at(-1)).toEqual({ type: "ConversationArchived", at: BEGAN + 2 * 60_000 });
      expect(yield* recoverV1History()).toEqual(Option.none());
    }).pipe(Effect.provide(mateStore)),
);

// witness: apps/server/src/engine/history/v1Recover.ts | home.runs === plan.runs.length → home.runs === -2
it.effect(
  "VR-RESUME: An import that started and never ended resumes in its own conversation from where its batches ended, once; breaks: a half-imported conversation stays half, or its history lands twice",
  () =>
    Effect.gen(function* () {
      yield* seedProject;
      yield* created("stuck");
      yield* turns("stuck", 1, 2);
      const runs = yield* plannedRuns("stuck");
      // A start of an earlier release that stopped before its first batch.
      yield* startedImport("stuck", runs);

      const outcome = yield* recoverV1History();

      expect(Option.map(outcome, (o) => [o.resumed, o.copied, o.refused])).toEqual(
        Option.some([1, 0, []]),
      );
      expect(
        (yield* eventsOf("stuck")).filter((e) => e.type === "HistoryImportStarted").length,
      ).toBe(1);
      expect(yield* engineTexts("stuck")).toEqual([
        ["person", "Deploy number 1"],
        ["note", "Deployed number 1"],
        ["person", "Deploy number 2"],
        ["note", "Deployed number 2"],
      ]);
      expect(yield* eventsOf(historyCopyOf("stuck"))).toEqual([]);
    }).pipe(Effect.provide(mateStore)),
);

// witness: apps/server/src/engine/history/v1Recover.ts | refused.push(id); → void id;
it.effect(
  "VR-KEEP: A thread whose import counts back different from its events is rolled back and logged while the others come over, the V1 tables and the events stay and the next start tries again; breaks: a Mate keeps a partial import as whole, or one thread stops the start",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* seedProject;
      yield* created("fine");
      yield* turns("fine", 1, 1);
      yield* created("odd");
      yield* turns("odd", 1, 1);
      const events = yield* v1EventCount;
      // The Mate's answer is lost on its way into the engine: the counts differ.
      yield* sql`
        CREATE TRIGGER count_differs AFTER INSERT ON engine_item WHEN NEW.conversation_id = 'odd'
        BEGIN DELETE FROM engine_item WHERE item_id = NEW.item_id AND NEW.kind = 'note'; END
      `;

      yield* recoverV1HistoryAtStart;

      expect(yield* engineTexts("fine")).toEqual([
        ["person", "Deploy number 1"],
        ["note", "Deployed number 1"],
      ]);
      expect(yield* eventsOf("odd")).toEqual([]);
      expect(yield* tableNames).toContain("projection_threads");
      expect(yield* v1EventCount).toBe(events);
      const [mark] = yield* sql<{ readonly n: number }>`
        SELECT count(*) AS n FROM projection_state WHERE projector = ${RECOVERED}`;
      expect(mark!.n).toBe(0);
    }).pipe(Effect.provide(mateStore)),
);

// witness: apps/server/src/engine/history/v1Recover.ts | return yield* transaction.run(importSteps(thread, plan, target, pictures)); → if (plan.entries.length > BATCH_RECORDS) return yield* importSteps(thread, plan, target, pictures); return yield* transaction.run(importSteps(thread, plan, target, pictures));
it.effect(
  "VR-BATCHES: If the final count rejects a long thread, the next import finds no rows from any batch or snapshot",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* seedProject;
      yield* created("long");
      yield* turn("long", 1);
      yield* append(
        "long",
        "thread.activity-appended",
        {
          activity: {
            id: "approval",
            kind: "approval.requested",
            summary: "Deploy",
            turnId: "long-turn-1",
            payload: { requestId: "deploy" },
            createdAt: iso(1),
          },
        },
        1,
      );
      yield* turns("long", 2, 70);
      yield* sql`
        CREATE TRIGGER lose_answer AFTER INSERT ON engine_event
        WHEN NEW.type = 'HistoryImportEnded'
          AND (SELECT count(*) FROM engine_event WHERE type = 'HistoryBatchImported') > 1
          AND EXISTS (SELECT 1 FROM engine_snapshot WHERE owner_id = 'long')
          AND EXISTS (SELECT 1 FROM engine_request)
        BEGIN
          DELETE FROM engine_item
          WHERE opened_seq = (SELECT max(opened_seq) FROM engine_item WHERE kind = 'note');
        END
      `;

      const outcome = yield* recoverV1History();

      expect(Option.map(outcome, (o) => o.refused)).toEqual(Option.some(["long"]));
      expect(
        yield* sql`
        SELECT 'run' AS leftover FROM engine_run UNION SELECT 'item' FROM engine_item
        UNION SELECT 'tally' FROM engine_run_tally UNION SELECT 'request' FROM engine_request
        UNION SELECT 'receipt' FROM engine_receipt UNION SELECT 'event' FROM engine_event
        UNION SELECT 'snapshot' FROM engine_snapshot UNION SELECT 'conversation' FROM engine_conversation
      `,
      ).toEqual([]);
      yield* sql`DROP TRIGGER lose_answer`;
      expect(Option.map(yield* recoverV1History(), (o) => o.messages)).toEqual(Option.some(140));
    }).pipe(Effect.provide(mateStore)),
);

// witness: apps/server/src/persistence/Layers/ProjectionProjects.ts | SELECT workspace_root AS root FROM projection_projects WHERE project_id = ${projectId} → SELECT workspace_root AS root FROM projection_projects WHERE project_id = ${projectId} AND deleted_at IS NULL
it.effect(
  "VR-ROOT: After project deletion, imported threads still resolve relative paths from their worktree or the stored project root",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* seedProject;
      yield* created("main");
      yield* turn("main", 1);
      yield* created("branch");
      yield* append("branch", "thread.meta-updated", { worktreePath: "/work/branch" }, 1);
      yield* turn("branch", 2);
      yield* sql`UPDATE projection_projects SET deleted_at = ${iso(3)} WHERE project_id = 'project'`;

      const outcome = yield* recoverV1History();

      expect(Option.map(outcome, (o) => o.imported)).toEqual(Option.some(2));
      expect(yield* workspaceRootOf((yield* readV1Thread("main")).meta)).toBe("/var/www");
      expect(yield* workspaceRootOf((yield* readV1Thread("branch")).meta)).toBe("/work/branch");
    }).pipe(Effect.provide(mateStore)),
);

// witness: apps/server/src/engine/history/v1Recover.ts | yield* transaction.run(v1History.dropThreadTables); → void transaction; yield* v1History.dropThreadTables;
it.effect(
  "VR-DROPS: If a late table drop fails, the next start finds every V1 table and no completion mark",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* seedProject;
      yield* created("ready");
      yield* turn("ready", 1);
      const before = yield* tableNames;
      // A view shadows the last table so SQLite refuses DROP TABLE.
      yield* sql`CREATE TEMP VIEW projection_pending_approvals AS SELECT 1 AS blocked`;

      const exit = yield* Effect.exit(recoverV1History());

      expect(exit._tag).toBe("Failure");
      expect(yield* runsOf("ready")).toBe(1);
      expect(yield* tableNames).toEqual(before);
      expect(yield* sql`SELECT 1 FROM projection_state WHERE projector = ${RECOVERED}`).toEqual([]);
    }).pipe(Effect.provide(mateStore)),
);

// witness: apps/server/src/engine/history/v1Recover.ts | if (counted !== placed) → if (counted !== thread.messages)
it.effect(
  "VR-PLACED: An ask whose turn never started is counted apart, not against the import, so the thread comes over and the work ends; breaks: such a thread is refused on every start and the recovery never finishes",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* seedProject;
      yield* created("failed");
      // The first ask: its provider never started the turn.
      yield* append(
        "failed",
        "thread.message-sent",
        {
          messageId: "failed-ask-0",
          role: "user",
          text: "Deploy number 0",
          turnId: null,
          streaming: false,
          createdAt: iso(0),
          updatedAt: iso(0),
        },
        0,
      );
      yield* append(
        "failed",
        "thread.turn-start-requested",
        { messageId: "failed-ask-0", createdAt: iso(0) },
        0,
      );
      yield* append(
        "failed",
        "thread.activity-appended",
        {
          activity: {
            id: "failed-start",
            kind: "provider.turn.start.failed",
            summary: "Turn did not start",
            turnId: null,
            payload: { requestId: "failed-ask-0" },
            createdAt: iso(0),
          },
        },
        0,
      );
      yield* turns("failed", 1, 1);

      const outcome = yield* recoverV1History();

      expect(Option.map(outcome, (o) => [o.imported, o.unplaced, o.refused])).toEqual(
        Option.some([1, 1, []]),
      );
      expect(yield* engineTexts("failed")).toEqual([
        ["person", "Deploy number 1"],
        ["note", "Deployed number 1"],
      ]);
      const [mark] = yield* sql<{ readonly n: number }>`
        SELECT count(*) AS n FROM projection_state WHERE projector = ${RECOVERED}`;
      expect(mark!.n).toBe(1);
    }).pipe(Effect.provide(mateStore)),
);

// witness: apps/server/src/engine/history/v1Recover.ts | (yield* importedRuns(home.conversationId)) >= expected.runs → (yield* importedRuns(home.conversationId)) >= 0
it.effect(
  "VR-RUNS: A completed import that holds every message but fewer turns than the events is not whole: the whole history goes to its copy; breaks: a turn of only calls stays with V1 while the recovery marks the Mate done",
  () =>
    Effect.gen(function* () {
      yield* seedProject;
      yield* created("calls");
      yield* turns("calls", 1, 1);
      yield* recoverV1History();
      // A turn V1 ran with no message of its own: only a call.
      yield* append(
        "calls",
        "thread.message-sent",
        {
          messageId: "calls-system-2",
          role: "system",
          text: "Scheduled check",
          turnId: null,
          streaming: false,
          createdAt: iso(2),
          updatedAt: iso(2),
        },
        2,
      );
      yield* append(
        "calls",
        "thread.turn-start-requested",
        { messageId: "calls-system-2", createdAt: iso(2) },
        2,
      );
      yield* append(
        "calls",
        "thread.session-set",
        {
          session: {
            threadId: "calls",
            status: "running",
            providerName: "codex",
            activeTurnId: "calls-turn-2",
            lastError: null,
            updatedAt: iso(2),
          },
        },
        2,
      );
      yield* append(
        "calls",
        "thread.activity-appended",
        {
          activity: {
            id: "calls-tool-2",
            kind: "tool.completed",
            summary: "Ran zcli",
            turnId: "calls-turn-2",
            payload: { toolCallId: "call-2", data: {} },
            createdAt: iso(2),
          },
        },
        2,
      );
      yield* append(
        "calls",
        "thread.session-set",
        {
          session: {
            threadId: "calls",
            status: "ready",
            providerName: "codex",
            activeTurnId: null,
            lastError: null,
            updatedAt: iso(2),
          },
        },
        2,
      );
      expect(yield* plannedRuns("calls")).toBe(2);

      const outcome = yield* recoverV1History();

      expect(Option.map(outcome, (o) => [o.whole, o.copied, o.refused])).toEqual(
        Option.some([0, 1, []]),
      );
      expect(yield* runsOf("calls")).toBe(1);
      expect(yield* runsOf(historyCopyOf("calls"))).toBe(2);
    }).pipe(Effect.provide(mateStore)),
);

// witness: apps/server/src/engine/history/v1Recover.ts | if (exit._tag === "Failure" && target.resumeFrom !== null) { → if (exit._tag === "Failure" && target.resumeFrom === -1) {
it.effect(
  "VR-RESUME-FAILS: A resume that fails goes to the copy at once, closing the started import as failed, instead of failing again on every start; breaks: a stuck import retries forever and its history never arrives",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* seedProject;
      yield* created("stuck");
      yield* turns("stuck", 1, 2);
      yield* startedImport("stuck", yield* plannedRuns("stuck"));
      // Whatever lands in the stuck conversation loses its answers: the resume cannot count whole.
      yield* sql`
        CREATE TRIGGER resume_differs AFTER INSERT ON engine_item WHEN NEW.conversation_id = 'stuck'
        BEGIN DELETE FROM engine_item WHERE item_id = NEW.item_id AND NEW.kind = 'note'; END
      `;

      const outcome = yield* recoverV1History();

      expect(Option.map(outcome, (o) => [o.resumed, o.copied, o.refused])).toEqual(
        Option.some([0, 1, []]),
      );
      expect(yield* engineTexts(historyCopyOf("stuck"))).toEqual([
        ["person", "Deploy number 1"],
        ["note", "Deployed number 1"],
        ["person", "Deploy number 2"],
        ["note", "Deployed number 2"],
      ]);
      expect((yield* eventsOf("stuck")).map((e) => e.type)).toEqual([
        "HistoryImportStarted",
        "HistoryImportEnded",
      ]);
    }).pipe(Effect.provide(mateStore)),
);
