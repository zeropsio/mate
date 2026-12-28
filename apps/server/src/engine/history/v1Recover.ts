/**
 * V1's threads recovered into the engine from `orchestration_events`, the one source of every V1
 * turn (the projection tables V1 folded from it are gone on most Mates, dropped by the drain of
 * 0.16.544). At the engine's start, for every V1 thread its events hold, deleted ones aside:
 *
 * - the engine holds nothing of it: it is imported whole as its own conversation, as it was;
 * - its engine conversation holds every message and turn its events hold: nothing happens (an
 *   engine conversation of its id that no import names: when it holds as many messages);
 * - an import of it started and never ended, and the same plan still describes it: that import
 *   resumes where its last batch ended;
 * - otherwise (an import the old turn limits cut, or messages V1 kept after it): its whole history,
 *   rebuilt from its events, becomes its own archived conversation (`v1h-<thread>`) with V1's
 *   times, and the live conversation is untouched.
 *
 * Every import is unbounded, one transaction per thread, and counted against the messages the
 * plan placed from the thread's events before it commits (a message no turn holds, such as an ask
 * whose turn never started, is counted apart as `unplaced` and logged); a thread whose count
 * differs is rolled back and logged, the others go on, and a resume that fails falls to the copy.
 * When every thread holds whole, the V1 thread tables still present on a Mate drop (only when each
 * of their threads is in the events; else they stay and are logged), and a mark in
 * `projection_state` ends the work for every later start. `orchestration_events` itself is only
 * read.
 *
 * Cost: one fold per V1 thread, once per Mate (about 10^4 events for the largest thread measured);
 * every later start reads the mark and two maxima.
 *
 * @module engine/history/v1Recover
 */
import * as Clock from "effect/Clock";
import * as Data from "effect/Data";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import {
  CommandId,
  ConversationId,
  ThreadId,
  type HistorySource,
  type Principal,
} from "@t3tools/contracts";

import { contentAssetsAt, type ContentAssets } from "../../assets/ContentAssets.ts";
import { ServerConfig } from "../../config.ts";
import { Transaction } from "../../persistence/Transaction.ts";
import { callRecord } from "../../spi/callRecord.ts";
import type { EventDraft } from "../domain/command.ts";
import { EngineStore } from "../store/EngineStore.ts";
import { V1History } from "../store/V1History.ts";
import { keepPictures } from "./pictures.ts";
import { readV1Thread, v1EventThreads, workspaceRootOf, type V1Thread } from "./V1Events.ts";
import {
  planOfChain,
  recordsOf,
  type ItemDataDraft,
  type Plan,
  type Records,
  type V1Bodies,
} from "./v1.ts";

/** The conversation a thread's whole history goes to when its own conversation went on past a gap. */
export const historyCopyOf = (threadId: string) => "v1h-" + threadId;

const UNBOUNDED = { turns: Number.POSITIVE_INFINITY, records: Number.POSITIVE_INFINITY };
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

class V1RecoverRefused extends Data.TaggedError("V1RecoverRefused")<{
  readonly threadId: string;
  readonly reason: string;
}> {}

/** The engine's imported messages of a conversation: what an import's count is read back from. */
const importedMessages = (conversationId: string) =>
  Effect.gen(function* () {
    const v1History = yield* V1History;
    const [row] = yield* v1History.importedMessageCount(conversationId);
    return row?.n ?? 0;
  });

/** The runs an import brought into a conversation. */
const importedRuns = (conversationId: string) =>
  Effect.gen(function* () {
    const v1History = yield* V1History;
    const [row] = yield* v1History.importedRunCount(conversationId);
    return row?.n ?? 0;
  });

/** Every message a conversation holds, imported or its own. */
const heldMessages = (conversationId: string) =>
  Effect.gen(function* () {
    const v1History = yield* V1History;
    const [row] = yield* v1History.messageCount(conversationId);
    return row?.n ?? 0;
  });

/** The messages a plan places in its turns: what its import must hold. */
const placedMessages = (plan: Plan) =>
  plan.entries.reduce((sum, entry) => sum + (entry.kind === "message" ? 1 : 0), 0);

/** An import the engine holds: where, of which threads, and how far it came. */
interface HeldImport {
  readonly conversationId: string;
  readonly threads: ReadonlyArray<string>;
  readonly runs: number;
  readonly ended: string | null;
  readonly cursor: number;
}

const heldImports = Effect.gen(function* () {
  const v1History = yield* V1History;
  const rows = yield* v1History.latestHistoryImports;
  return rows.map((row): HeldImport => {
    const payload = JSON.parse(row.payload) as {
      readonly runs?: number;
      readonly source?: {
        readonly threadId?: string;
        readonly chain?: ReadonlyArray<{ readonly threadId?: string }>;
      };
    };
    const chain = payload.source?.chain?.flatMap((link) =>
      link.threadId === undefined ? [] : [link.threadId],
    );
    const threads =
      chain !== undefined && chain.length > 0
        ? chain
        : payload.source?.threadId === undefined
          ? []
          : [payload.source.threadId];
    return {
      conversationId: row.conversationId,
      threads,
      runs: payload.runs ?? -1,
      ended: row.ended,
      cursor: row.cursor ?? 0,
    };
  });
});

const conversationExists = (conversationId: string) =>
  Effect.gen(function* () {
    const v1History = yield* V1History;
    const rows = yield* v1History.firstEventPresence(conversationId);
    return rows.length > 0;
  });

const at = (iso: string | null, fallback: number) => {
  const parsed = iso === null ? Number.NaN : Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : fallback;
};

/** How a thread's import goes: into which conversation, from where, archived when. */
interface Target {
  readonly conversationId: string;
  /** Resume an import that started: from its last batch's cursor, with no start of its own. */
  readonly resumeFrom: number | null;
  readonly archivedAt: number | null;
  /** A started import of the thread's own conversation the copy closes as failed. */
  readonly closes: string | null;
}

/**
 * One V1 thread into the engine, whole, in one transaction: start, batches and end at V1's times,
 * counted against its events before it commits.
 */
const importThread = (
  thread: V1Thread,
  plan: Plan,
  target: Target,
  pictures: ContentAssets | null,
) =>
  Effect.gen(function* () {
    const transaction = yield* Transaction;
    return yield* transaction.run(importSteps(thread, plan, target, pictures));
  });

const importSteps = (
  thread: V1Thread,
  plan: Plan,
  target: Target,
  pictures: ContentAssets | null,
) =>
  Effect.gen(function* () {
    const store = yield* EngineStore;
    const v1History = yield* V1History;
    const threadId = thread.meta.threadId;
    const c = ConversationId.make(target.conversationId);
    const now = yield* Clock.currentTimeMillis;
    const startedAt = at(thread.meta.createdAt, now);
    const endedAt = at(thread.meta.updatedAt, startedAt);
    const source: HistorySource = { kind: "v1", threadId };
    const root = yield* workspaceRootOf(thread.meta);
    const commit = (
      conversationId: ConversationId,
      commandId: string,
      events: ReadonlyArray<EventDraft>,
      time: number,
      parts?: {
        readonly details?: Records["details"];
        readonly data?: ReturnType<typeof writeRecords>;
      },
    ) =>
      Effect.gen(function* () {
        const state = yield* store.load(conversationId);
        const committed = yield* store.commit({
          envelope: {
            commandId: CommandId.make(commandId),
            conversationId,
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
          now: time,
        });
        if (committed.result._tag !== "Accepted")
          return yield* new V1RecoverRefused({ threadId, reason: commandId + " refused" });
        for (const event of committed.events) yield* v1History.insertImported(event);
      });
    const key = target.conversationId;
    if (target.resumeFrom === null)
      yield* commit(
        c,
        "v1-recover-start:" + key,
        [{ _tag: "HistoryImportStarted", source, runs: plan.runs.length } as EventDraft],
        startedAt,
      );
    let batch = 0;
    for (let from = target.resumeFrom ?? 0; from < plan.entries.length;) {
      let to = Math.min(plan.entries.length, from + BATCH_RECORDS);
      const read = yield* thread.bodies(plan.entries.slice(from, to));
      // Pictures are files, outside the transaction: a rolled-back thread leaves them, and the
      // next import writes the same ones again.
      const kept = yield* Effect.promise(() =>
        keepSlicePictures(pictures, threadId, plan.entries.slice(from, to), read, root),
      );
      let built = recordsOf(c, plan, from, to, kept);
      while (to - from > 1 && sizeOf(built) > BATCH_BYTES) {
        to = from + Math.ceil((to - from) / 2);
        built = recordsOf(c, plan, from, to, kept);
      }
      batch += 1;
      yield* commit(
        c,
        "v1-recover-batch:" + key + "/" + batch,
        [...built.records, { _tag: "HistoryBatchImported", cursor: to } as EventDraft],
        startedAt,
        { details: built.details, data: writeRecords(built.data) },
      );
      from = to;
    }
    yield* commit(
      c,
      "v1-recover-end:" + key,
      [{ _tag: "HistoryImportEnded", outcome: "complete" } as EventDraft],
      endedAt,
    );
    if (target.archivedAt !== null)
      yield* commit(
        c,
        "v1-recover-archive:" + key,
        [{ _tag: "ConversationArchived", by: ENGINE } as EventDraft],
        target.archivedAt,
      );
    if (target.closes !== null)
      yield* commit(
        ConversationId.make(target.closes),
        "v1-recover-close:" + target.closes,
        [{ _tag: "HistoryImportEnded", outcome: "failed" } as EventDraft],
        endedAt,
      );
    const placed = placedMessages(plan);
    const counted = yield* importedMessages(target.conversationId);
    if (counted !== placed)
      return yield* new V1RecoverRefused({
        threadId,
        reason: `the plan placed ${placed} messages, ${target.conversationId} imported ${counted}`,
      });
  });

export interface V1RecoverOutcome {
  readonly threads: number;
  readonly whole: number;
  readonly imported: number;
  readonly resumed: number;
  readonly copied: number;
  readonly messages: number;
  /** Messages the events hold that no turn does (an ask whose turn never started): not imported. */
  readonly unplaced: number;
  readonly refused: ReadonlyArray<string>;
  /** V1 threads only the V1 tables hold: the tables stay for them. */
  readonly outside: number;
  readonly tablesDropped: boolean;
}

/** A thread's plan and what a chain of it must hold. */
interface Counted {
  readonly placed: number;
  readonly runs: number;
}

/** The archived conversation of a thread's whole history, closing its started import if any. */
const copyOf = (thread: V1Thread, closes: string | null): Target => {
  const updated = at(thread.meta.updatedAt, 0);
  return {
    conversationId: historyCopyOf(thread.meta.threadId),
    resumeFrom: null,
    archivedAt: at(thread.meta.archivedAt, updated),
    closes,
  };
};

/** Where a thread goes, from what the engine holds of it; none when it holds it whole. */
const targetOf = (
  thread: V1Thread,
  plan: Plan,
  imports: ReadonlyArray<HeldImport>,
  countedOf: ReadonlyMap<string, Counted>,
) =>
  Effect.gen(function* () {
    const threadId = thread.meta.threadId;
    const copy = historyCopyOf(threadId);
    // A copy is written in one transaction: present, it is whole.
    if (yield* conversationExists(copy)) return null;
    const home = imports.find(
      (held) => held.conversationId !== copy && held.threads.includes(threadId),
    );
    if (home === undefined) {
      if (!(yield* conversationExists(threadId)))
        return {
          conversationId: threadId,
          resumeFrom: null,
          archivedAt:
            thread.meta.archivedAt === null
              ? null
              : at(thread.meta.archivedAt, at(thread.meta.updatedAt, 0)),
          closes: null,
        } satisfies Target;
      // A conversation of its id that no import names holds it when it holds as many messages.
      return (yield* heldMessages(threadId)) >= placedMessages(plan) ? null : copyOf(thread, null);
    }
    const expected = home.threads.reduce(
      (sum, id) => {
        const counted = countedOf.get(id);
        return {
          placed: sum.placed + (counted?.placed ?? 0),
          runs: sum.runs + (counted?.runs ?? 0),
        };
      },
      { placed: 0, runs: 0 },
    );
    if (
      home.ended === "complete" &&
      (yield* importedMessages(home.conversationId)) === expected.placed &&
      (yield* importedRuns(home.conversationId)) >= expected.runs
    )
      return null;
    if (home.ended === null && home.threads.length === 1 && home.runs === plan.runs.length)
      return {
        conversationId: home.conversationId,
        resumeFrom: home.cursor,
        archivedAt:
          thread.meta.archivedAt === null
            ? null
            : at(thread.meta.archivedAt, at(thread.meta.updatedAt, 0)),
        closes: null,
      } satisfies Target;
    return copyOf(thread, home.ended === null ? home.conversationId : null);
  });

/**
 * Recover every V1 thread its events hold; none when the mark says it is done, or there is no V1
 * thread at all.
 */
export const recoverV1History = Effect.fn("recoverV1History")(function* () {
  const v1History = yield* V1History;
  const [last] = yield* v1History.recoveryProgress;
  if (last?.sequence == null) return Option.none<V1RecoverOutcome>();
  if (last.mark !== null && last.mark >= last.sequence) return Option.none<V1RecoverOutcome>();
  const config = yield* Effect.serviceOption(ServerConfig);
  const pictures = Option.isSome(config) ? contentAssetsAt(config.value.stateDir) : null;
  const ids = yield* v1EventThreads;
  // Every thread's count first: an import of a chain is whole when it holds all its threads'.
  const countedOf = new Map<string, Counted>();
  const live: Array<{ readonly thread: V1Thread; readonly plan: Plan }> = [];
  for (const id of ids) {
    const thread = yield* readV1Thread(id);
    const plan = planOfChain(
      [{ threadId: id, boundary: null, skeleton: thread.skeleton }],
      UNBOUNDED,
    );
    countedOf.set(id, { placed: placedMessages(plan), runs: plan.runs.length });
    if (!thread.meta.deleted) live.push({ thread, plan });
  }
  const imports = yield* heldImports;
  let whole = 0,
    imported = 0,
    resumed = 0,
    copied = 0,
    messages = 0,
    unplaced = 0;
  const refused: Array<string> = [];
  for (const { thread, plan } of live) {
    const id = thread.meta.threadId;
    const placed = placedMessages(plan);
    if (placed < thread.messages) {
      unplaced += thread.messages - placed;
      yield* Effect.logInfo("V1 messages no turn holds: not imported", {
        threadId: id,
        messages: thread.messages - placed,
      });
    }
    const target = yield* targetOf(thread, plan, imports, countedOf);
    if (target === null) {
      whole += 1;
      continue;
    }
    let landed = target;
    let exit = yield* Effect.exit(importThread(thread, plan, target, pictures));
    // A resume the events' plan cannot finish would fail the same way on every start.
    if (exit._tag === "Failure" && target.resumeFrom !== null) {
      yield* Effect.logWarning("V1 import could not resume: its whole history goes to a copy", {
        threadId: id,
        cause: exit.cause,
      });
      landed = copyOf(thread, target.conversationId);
      exit = yield* Effect.exit(importThread(thread, plan, landed, pictures));
    }
    if (exit._tag === "Failure") {
      refused.push(id);
      yield* Effect.logWarning("V1 thread not recovered: it stays in orchestration_events", {
        threadId: id,
        target: landed.conversationId,
        cause: exit.cause,
      });
      continue;
    }
    messages += placed;
    if (landed.conversationId === historyCopyOf(id)) copied += 1;
    else if (landed.resumeFrom !== null) resumed += 1;
    else imported += 1;
  }
  let tablesDropped = false;
  let outsideCount = 0;
  if (refused.length === 0) {
    const [tables] = yield* v1History.threadTableCount;
    if ((tables?.n ?? 0) > 0) {
      const outside = yield* v1History.liveThreadsWithoutEvents;
      if (outside.length > 0) {
        // No start can import them from the events: the tables keep them, and the mark is written.
        outsideCount = outside.length;
        yield* Effect.logWarning("V1 threads only the V1 tables hold: the V1 thread tables stay", {
          threads: outside.length,
        });
      } else {
        const transaction = yield* Transaction;
        yield* transaction.run(v1History.dropThreadTables);
        tablesDropped = true;
      }
    }
  }
  if (refused.length === 0) {
    const now = DateTime.formatIso(DateTime.makeUnsafe(yield* Clock.currentTimeMillis));
    yield* v1History.markRecovered(last.sequence, now);
  }
  return Option.some<V1RecoverOutcome>({
    threads: live.length,
    whole,
    imported,
    resumed,
    copied,
    messages,
    unplaced,
    refused,
    outside: outsideCount,
    tablesDropped,
  });
});

/** At the engine's start: what could not be recovered is logged, and the Mate runs on. */
export const recoverV1HistoryAtStart = recoverV1History().pipe(
  Effect.tap((outcome) =>
    Option.isSome(outcome)
      ? outcome.value.refused.length === 0
        ? Effect.logInfo("V1 history recovered from orchestration_events", outcome.value)
        : Effect.logWarning("V1 history not whole: the next start tries again", outcome.value)
      : Effect.void,
  ),
  Effect.catchCause((cause) =>
    Effect.logWarning("V1 history not recovered: the next start tries again", cause),
  ),
  Effect.asVoid,
);
