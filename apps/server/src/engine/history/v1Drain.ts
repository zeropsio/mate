/**
 * The V1 read model's last day on a Mate: every V1 thread the engine does not hold yet is imported
 * into the engine (its messages, turns, calls, title and archive state, as the history import and
 * MATE-ZCP-062 did), each import is counted back against its V1 thread, and only when every count
 * agrees are the V1 thread tables dropped, in one transaction. A refusal or a count that differs
 * keeps every V1 table and is logged; the Mate runs on either way, and the next start tries again.
 * With the tables gone there is nothing left to do.
 *
 * @module engine/history/v1Drain
 */
import * as Clock from "effect/Clock";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as SqlClient from "effect/sql/SqlClient";
import {
  CommandId,
  ConversationId,
  ThreadId,
  type HistorySource,
  type Principal,
} from "@t3tools/contracts";

import { contentAssetsAt, type ContentAssets } from "../../assets/ContentAssets.ts";
import { ServerConfig } from "../../config.ts";
import { callRecord } from "../../spi/callRecord.ts";
import type { EventDraft } from "../domain/command.ts";
import { EngineStore } from "../store/EngineStore.ts";
import { keepPictures } from "./pictures.ts";
import { readBodies, readSkeleton, readWorkspaceRoot } from "./V1History.ts";
import {
  planOfChain,
  recordsOf,
  type ItemDataDraft,
  type Plan,
  type Records,
  type V1Bodies,
} from "./v1.ts";

/** The V1 thread tables; projection_projects and projection_state stay (the shell's projects). */
export const V1_THREAD_TABLES = [
  "projection_threads",
  "projection_thread_sessions",
  "projection_turns",
  "projection_thread_messages",
  "projection_thread_activities",
  "projection_thread_proposed_plans",
  "projection_pending_approvals",
] as const;

const BATCH_RECORDS = 200;
const BATCH_BYTES = 1024 * 1024;
const ENGINE: Principal = { kind: "engine" };

const sizeOf = (built: Records) =>
  JSON.stringify(built.records).length +
  built.details.reduce((sum, detail) => sum + detail.body.length, 0) +
  JSON.stringify(built.data).length;

/** Each call's pictures kept under its V1 thread, as the retired effect did. */
const keepSlicePictures = async (
  store: ContentAssets | null,
  threadId: string,
  entries: Plan["entries"],
  bodies: V1Bodies,
  root: string | null,
): Promise<V1Bodies> => {
  const own = new Set<string>();
  for (const entry of entries)
    if (entry.kind === "call" || entry.kind === "work") for (const id of entry.ids) own.add(id);
  if (own.size === 0) return bodies;
  const kept = await keepPictures(
    store,
    ThreadId.make(threadId),
    {
      messages: new Map(),
      activities: new Map([...bodies.activities].filter(([id]) => own.has(id))),
    },
    undefined,
    root,
  );
  const activities = new Map(bodies.activities);
  for (const [id, activity] of kept.activities) activities.set(id, activity);
  return { messages: bodies.messages, activities };
};

/** Today's item data is a call's write record only; a call that wrote nothing keeps none. */
const writeRecords = (data: ReadonlyArray<ItemDataDraft>) =>
  data.flatMap((draft) => {
    const payload = (draft.data as { payload?: { data?: unknown } } | null)?.payload?.data;
    const record = callRecord(payload);
    return record === null ? [] : [{ itemId: draft.itemId, data: record }];
  });

interface ImportedEvent {
  readonly _tag: string;
  readonly conversationId: string;
  readonly seq: number;
  readonly happenedAt: number;
  readonly [key: string]: unknown;
}

/** The projections an imported record lands in (the retired import's conversationProjections). */
const projectImported = (sql: SqlClient.SqlClient, event: ImportedEvent) => {
  const c = event.conversationId;
  const e = event as Record<string, any>;
  switch (event._tag) {
    case "RunImported":
      return sql`
        INSERT INTO engine_run (
          run_id, conversation_id, ordinal, seq, rev, trigger_json, joins, principal_json, state,
          maintenance, end_json, end_source, queued_at, started_at, ended_at
        ) VALUES (
          ${e.runId}, ${c}, ${e.ordinal}, ${e.seq}, ${e.seq},
          ${JSON.stringify(e.trigger)}, NULL, ${JSON.stringify(e.principal)}, 'ended', 0,
          ${JSON.stringify(e.end)}, ${e.source}, ${e.happenedAt}, ${e.startedAt},
          ${e.endedAt}
        )
      `.pipe(Effect.asVoid);
    case "ItemImported":
      return sql`
        INSERT INTO engine_item (
          item_id, conversation_id, run_id, kind, state, by_json, body_json, opened_seq, rev, at,
          closed_seq
        ) VALUES (
          ${e.itemId}, ${c}, ${e.runId}, ${e.body.kind}, 'closed',
          ${JSON.stringify(e.by)}, ${JSON.stringify(e.body)}, ${e.seq}, ${e.seq},
          ${e.happenedAt}, ${e.seq}
        )
      `.pipe(Effect.asVoid);
    case "RequestImported":
      return sql`
        INSERT INTO engine_request (
          request_id, conversation_id, run_id, seq, rev, at, kind, ask_json, answerable, state,
          principal_json, answer_json
        ) VALUES (
          ${e.requestId}, ${c}, ${e.runId}, ${e.seq}, ${e.seq},
          ${e.happenedAt}, ${e.ask.kind}, ${JSON.stringify(e.ask)}, 0, ${e.state},
          ${JSON.stringify(e.principal)}, ${e.answer === undefined ? null : JSON.stringify(e.answer)}
        )
      `.pipe(Effect.asVoid);
    default:
      return Effect.void;
  }
};

/** One V1 thread into the engine; the counts its read-back must show. */
const importThread = (
  threadId: string,
  archivedAt: string | null,
  pictures: ContentAssets | null,
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const store = yield* EngineStore;
    const c = ConversationId.make(threadId);
    const source: HistorySource = { kind: "v1", threadId };
    const plan = planOfChain([
      { threadId, boundary: null, skeleton: yield* readSkeleton(threadId) },
    ]);
    const root = yield* readWorkspaceRoot(threadId);
    let state = yield* store.load(c);
    const step = (
      commandId: string,
      events: ReadonlyArray<EventDraft>,
      now: number,
      parts?: {
        readonly details?: Records["details"];
        readonly data?: ReturnType<typeof writeRecords>;
      },
    ) =>
      sql.withTransaction(
        Effect.gen(function* () {
          const committed = yield* store.commit({
            envelope: {
              commandId: CommandId.make(commandId),
              conversationId: c,
              principal: ENGINE,
              command: { _tag: "V1Import" } as never,
            },
            decision: {
              _tag: "Accept",
              step: {
                events,
                effects: [],
                details: parts?.details ?? [],
                ...(parts?.data && parts.data.length > 0 ? { data: parts.data } : {}),
                result: { _tag: "Accepted", seq: state.headSeq + events.length },
              },
            } as never,
            state,
            now,
          });
          if (committed.result._tag !== "Accepted") {
            return yield* Effect.fail(
              new V1DrainRefused({ threadId, reason: commandId + " refused" }),
            );
          }
          for (const event of committed.events)
            yield* projectImported(sql, event as unknown as ImportedEvent);
          state = committed.state;
        }),
      );
    const now = yield* Clock.currentTimeMillis;
    yield* step(
      "v1-drain-start:" + threadId,
      [{ _tag: "HistoryImportStarted", source, runs: plan.runs.length } as EventDraft],
      now,
    );
    let batch = 0;
    for (let from = 0; from < plan.entries.length;) {
      let to = Math.min(plan.entries.length, from + BATCH_RECORDS);
      const read = yield* readBodies(plan.entries.slice(from, to));
      const kept = yield* Effect.promise(() =>
        keepSlicePictures(pictures, threadId, plan.entries.slice(from, to), read, root),
      );
      let built = recordsOf(c, plan, from, to, kept);
      while (to - from > 1 && sizeOf(built) > BATCH_BYTES) {
        to = from + Math.ceil((to - from) / 2);
        built = recordsOf(c, plan, from, to, kept);
      }
      batch += 1;
      yield* step(
        "v1-drain-batch:" + threadId + "/" + batch,
        [...built.records, { _tag: "HistoryBatchImported", cursor: to } as EventDraft],
        now,
        { details: built.details, data: writeRecords(built.data) },
      );
      from = to;
    }
    yield* step(
      "v1-drain-end:" + threadId,
      [{ _tag: "HistoryImportEnded", outcome: "complete" } as EventDraft],
      now,
    );
    if (archivedAt !== null) {
      const at = Date.parse(archivedAt);
      yield* step(
        "v1-drain-archive:" + threadId,
        [{ _tag: "ConversationArchived", by: ENGINE } as EventDraft],
        Number.isFinite(at) ? at : now,
      );
    }
  });

/**
 * The thread as V1 and the engine count it: its messages (V1's system lines aside, which the import
 * never carries) and whether it is archived.
 */
export const countsOf = (threadId: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [row] = yield* sql<{
      readonly v1Messages: number;
      readonly v1Archived: number;
      readonly engineMessages: number;
      readonly engineArchived: number;
      readonly ended: number;
    }>`
      SELECT
        (SELECT count(*) FROM projection_thread_messages
          WHERE thread_id = ${threadId} AND role <> 'system') AS "v1Messages",
        (SELECT archived_at IS NOT NULL FROM projection_threads WHERE thread_id = ${threadId}) AS "v1Archived",
        (SELECT count(*) FROM engine_event e JOIN engine_item i
          ON i.conversation_id = e.conversation_id AND i.opened_seq = e.seq
          WHERE e.conversation_id = ${threadId} AND e.type = 'ItemImported'
          AND i.kind IN ('person', 'note', 'thought')) AS "engineMessages",
        (SELECT count(*) FROM engine_event WHERE conversation_id = ${threadId}
          AND type = 'ConversationArchived'
          AND command_id = ${"v1-drain-archive:" + threadId}) AS "engineArchived",
        (SELECT count(*) FROM engine_event WHERE conversation_id = ${threadId}
          AND type = 'HistoryImportEnded'
          AND json_extract(payload_json, '$.outcome') = 'complete') AS "ended"
    `;
    return row!;
  });

export class V1DrainRefused extends Data.TaggedError("V1DrainRefused")<{
  readonly threadId: string;
  readonly reason: string;
}> {}

/** The V1 threads that are no conversation of the engine's, by any import, deleted ones aside. */
const v1OnlyThreads = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  return yield* sql<{ readonly threadId: string; readonly archivedAt: string | null }>`
    SELECT t.thread_id AS "threadId", t.archived_at AS "archivedAt"
    FROM projection_threads t
    WHERE t.deleted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM engine_conversation e WHERE e.conversation_id = t.thread_id)
      AND NOT EXISTS (SELECT 1 FROM engine_event e WHERE e.conversation_id = t.thread_id)
      AND NOT EXISTS (
        SELECT 1 FROM engine_event e
        WHERE e.type = 'HistoryImportStarted' AND (
          json_extract(e.payload_json, '$.source.threadId') = t.thread_id OR EXISTS (
            SELECT 1 FROM json_each(e.payload_json, '$.source.chain') s
            WHERE json_extract(s.value, '$.threadId') = t.thread_id
          )
        )
      )
    ORDER BY t.created_at
  `;
});

export interface V1DrainOutcome {
  readonly imported: number;
  readonly messages: number;
  readonly dropped: boolean;
}

/**
 * Import, count back, drop. A thread whose engine count differs from V1's (a history the import's
 * limits cut, a record today's schema refuses) keeps every V1 table where it is.
 */
export const drainV1Threads = Effect.fn("drainV1Threads")(function* () {
  const sql = yield* SqlClient.SqlClient;
  const [present] = yield* sql<{ readonly n: number }>`
    SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'projection_threads'`;
  if (present === undefined || present.n === 0) return Option.none<V1DrainOutcome>();
  const config = yield* Effect.serviceOption(ServerConfig);
  const pictures = Option.isSome(config) ? contentAssetsAt(config.value.stateDir) : null;
  const threads = yield* v1OnlyThreads;
  for (const thread of threads) yield* importThread(thread.threadId, thread.archivedAt, pictures);
  // Every thread this drain imported is counted, at this start and an earlier one's: a start that
  // stopped half way, or found a count that differs, never drops on the next. Only what the import
  // wrote counts, so a conversation the person went on with since is not a difference.
  const imported = yield* sql<{ readonly threadId: string }>`
    SELECT t.thread_id AS "threadId" FROM projection_threads t
    WHERE t.deleted_at IS NULL AND EXISTS (
      SELECT 1 FROM engine_event e
      WHERE e.conversation_id = t.thread_id AND e.command_id = 'v1-drain-start:' || t.thread_id
    )
  `;
  let messages = 0;
  for (const thread of imported) {
    const counts = yield* countsOf(thread.threadId);
    const archivedAgrees = (counts.v1Archived === 1) === counts.engineArchived > 0;
    if (counts.ended !== 1 || counts.engineMessages !== counts.v1Messages || !archivedAgrees) {
      return yield* Effect.fail(
        new V1DrainRefused({
          threadId: thread.threadId,
          reason: `V1 ${counts.v1Messages} messages, archived ${counts.v1Archived}; engine ${counts.engineMessages} messages, archived ${counts.engineArchived}, ended ${counts.ended}`,
        }),
      );
    }
    messages += counts.v1Messages;
  }
  yield* sql.withTransaction(
    Effect.forEach(V1_THREAD_TABLES, (table) => sql.unsafe(`DROP TABLE IF EXISTS ${table}`), {
      discard: true,
    }),
  );
  return Option.some<V1DrainOutcome>({ imported: imported.length, messages, dropped: true });
});

/** At the engine's start: a drain that cannot finish is logged, and the Mate runs on. */
export const drainV1ThreadsAtStart = drainV1Threads().pipe(
  Effect.tap((outcome) =>
    Option.isSome(outcome)
      ? Effect.logInfo(
          "V1 threads imported into the engine; the V1 thread tables are dropped",
          outcome.value,
        )
      : Effect.void,
  ),
  Effect.catchCause((cause) =>
    Effect.logWarning("V1 threads not drained: the V1 thread tables stay", cause),
  ),
  Effect.asVoid,
);
