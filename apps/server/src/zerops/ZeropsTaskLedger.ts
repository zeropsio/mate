/**
 * What an automated Mate keeps of each task beyond its conversation's record: what the task may
 * spend (`MateTaskLimits`), what it spent (the minutes its runs took, its turns' reported cost), and
 * how people or its limits ended it. Kept in the server's state directory (`automated-tasks.json`)
 * so a restart neither starts a stopped task again nor forgets what one spent.
 *
 * Each change replaces the file atomically. If a write fails, spending and stops stay in memory.
 * A claim needs a successful write before the Mate asks HQ.
 *
 * @module ZeropsTaskLedger
 */
import { ConversationId, MateTask, MateTaskLimits, TakeNumber } from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import type * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";

import { writeFileStringAtomically } from "../atomicWrite.ts";
import * as ServerConfig from "../config.ts";
import { readKeptLedger } from "./keptFile.ts";

/** How many tasks the ledger keeps: the oldest go first, long after HQ stopped asking of them. */
const KEPT_TASKS = 200;

/** How many tasks' answers a new link repeats: a follow-up worked while HQ was away is among them. */
const MESSAGED_TASKS = 20;

const TaskEntry = Schema.Struct({
  take: Schema.optionalKey(TakeNumber),
  claims: Schema.optionalKey(Schema.Array(TakeNumber)),
  limits: Schema.optionalKey(MateTaskLimits),
  /**
   * The assignment this Mate claimed and then could not start, and why: HQ never hands it again
   * under the same number, so a Try again or a comment starts it from here.
   */
  unstarted: Schema.optionalKey(
    Schema.Struct({ take: TakeNumber, task: MateTask, detail: Schema.String }),
  ),
  /** People stopped it (`task-stop`), with HQ's reason: it takes no more messages. */
  stopped: Schema.optionalKey(Schema.String),
  /**
   * How many times HQ put it back in line after the Mate took it (`task-stop` `requeued`), and at
   * how many of them the Mate took it again: dropped while the first is ahead.
   */
  requeued: Schema.optionalKey(Schema.Number),
  retaken: Schema.optionalKey(Schema.Number),
  /**
   * When the Mate's working copies were last put on this task (`ZeropsWorkingCopy`): the task they
   * hold is the one put there last.
   */
  workingCopyAt: Schema.optionalKey(Schema.Number),
  /** The working copies left as they were then (`WorkingCopiesHeld`). */
  workingCopiesLeft: Schema.optionalKey(
    Schema.Struct({ missed: Schema.Array(Schema.String), unlisted: Schema.Boolean }),
  ),
  /** The brief it was taken with: told again with a follow-up the agent's session no longer holds. */
  brief: Schema.optionalKey(Schema.String),
  /**
   * The run started by the one word the Mate told the agent when a run of the task's ended with
   * its work never delivered (deliver it, or say why not): told once per task, and a run ending so
   * after it ends the task saying where its work was left.
   */
  nudgeRun: Schema.optionalKey(Schema.String),
  /** The run that ended the task with its work still undelivered, and the dev services it is on. */
  undelivered: Schema.optionalKey(
    Schema.Struct({
      run: Schema.String,
      where: Schema.Array(Schema.String),
      /** The ones git couldn't read: whether they hold work isn't known. */
      unread: Schema.optionalKey(Schema.Array(Schema.String)),
    }),
  ),
  /**
   * The comments on its change whose reply HQ has not taken yet, by the comment's id: the change, the conversation the
   * comment went into, and when.
   */
  replies: Schema.optionalKey(
    Schema.Record(
      Schema.String,
      Schema.Struct({ number: Schema.Number, conversationId: ConversationId, at: Schema.Number }),
    ),
  ),
  /**
   * The follow-ups heard on its giving `take`, by HQ's id: worked once the conversation, read at
   * `seq` or later, has the task ended; `refused`, turned away for good. Kept before HQ hears the
   * frame was worked, so the answer can be said again after a restart.
   */
  messages: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        id: Schema.String,
        take: TakeNumber,
        seq: Schema.optionalKey(Schema.Number),
        refused: Schema.optionalKey(Schema.Literal(true)),
      }),
    ),
  ),
  /** The run whose undelivered work its agent is still to be told of: the word was not recorded. */
  deliverDue: Schema.optionalKey(Schema.String),
  /** The limit that stopped it, or turned a follow-up away. */
  limitHit: Schema.optionalKey(Schema.Literals(["minutes", "cost"])),
  /** Each ended run of the task's, by its id: how long it ran. */
  runMs: Schema.Record(Schema.String, Schema.Number),
  /**
   * When each run of the task's on now was last seen live, by its id, at most a minute apart: a
   * run a restart cut ends at the recovery, so the time the Mate was down is never its own.
   */
  liveAt: Schema.optionalKey(Schema.Record(Schema.String, Schema.Number)),
  /** US dollars in billionths (the usage record's scale 9), summed over the counted turns. */
  costNano: Schema.String,
  /** The provider turns counted in `costNano`: a turn's usage told twice counts once. */
  turns: Schema.Array(Schema.String),
});
export type TaskEntry = typeof TaskEntry.Type;

/** A comment on a task's change whose reply HQ has not taken yet. */
export interface ReplyOwed {
  readonly taskId: string;
  readonly commentId: string;
  readonly number: number;
  readonly conversationId: ConversationId;
  readonly at: number;
}

/** The task the working copies were put on last, and the ones left as they were. */
export interface WorkingCopyHeld {
  readonly taskId: string;
  readonly left: TaskEntry["workingCopiesLeft"];
}

/** Whether every working copy was put on the task. */
export const allMoved = (left: WorkingCopyHeld["left"]): boolean =>
  left === undefined || (!left.unlisted && left.missed.length === 0);

/** Whether the task's work started clean on a dev service: the new files there are its own. */
export const startedClean =
  (holds: WorkingCopyHeld | undefined, taskId: string) =>
  (host: string): boolean =>
    holds?.taskId === taskId &&
    holds.left?.unlisted !== true &&
    holds.left?.missed.includes(host) !== true;

export const emptyTaskEntry: TaskEntry = { runMs: {}, costNano: "0", turns: [] };

const encodeEntry = Schema.encodeSync(Schema.fromJsonString(TaskEntry));
const decodeEntry = Schema.decodeUnknownOption(TaskEntry);
const encodeEntryValue = Schema.encodeSync(TaskEntry);

export class ZeropsTaskLedger extends Context.Service<
  ZeropsTaskLedger,
  {
    /** The task's entry; none for a task the ledger holds nothing of. */
    readonly entry: (taskId: string) => Effect.Effect<TaskEntry | undefined>;
    readonly recordClaim: (taskId: string, take: number) => Effect.Effect<boolean>;
    /** Changes the task's entry only where the file keeps it; whether it did. */
    readonly record: (
      taskId: string,
      change: (entry: TaskEntry) => TaskEntry,
    ) => Effect.Effect<boolean>;
    /** The tasks with follow-ups answered or to answer, the latest moved first, at most 20. */
    readonly messaged: Effect.Effect<ReadonlyArray<string>>;
    /** Every kept task's comments still without a reply. */
    readonly repliesOwed: Effect.Effect<ReadonlyArray<ReplyOwed>>;
    /** The task the Mate's working copies were put on last; none before the first. */
    readonly workingCopyHolds: Effect.Effect<WorkingCopyHeld | undefined>;
    /** Changes the task's entry (an empty one when it has none) and keeps it; the entry after. */
    readonly update: (
      taskId: string,
      change: (entry: TaskEntry) => TaskEntry,
    ) => Effect.Effect<TaskEntry>;
  }
>()("t3/zerops/ZeropsTaskLedger") {}

/** A ledger over `entries`, each change kept by `keep`. */
const ledgerOver = (
  entries: Map<string, TaskEntry>,
  keep: (entries: ReadonlyMap<string, TaskEntry>) => Effect.Effect<boolean>,
) =>
  Effect.gen(function* () {
    const writing = yield* Semaphore.make(1);
    const put = (target: Map<string, TaskEntry>, taskId: string, next: TaskEntry) => {
      target.delete(taskId);
      target.set(taskId, next);
      for (const oldest of target.keys()) {
        if (target.size <= KEPT_TASKS) break;
        target.delete(oldest);
      }
    };
    const update: ZeropsTaskLedger["Service"]["update"] = (taskId, change) =>
      Effect.gen(function* () {
        const before = entries.get(taskId);
        const next = change(before ?? emptyTaskEntry);
        if (before !== undefined && encodeEntry(before) === encodeEntry(next)) return next;
        put(entries, taskId, next);
        yield* keep(entries);
        return next;
      }).pipe(writing.withPermit);
    const record: ZeropsTaskLedger["Service"]["record"] = (taskId, change) =>
      Effect.gen(function* () {
        const staged = new Map(entries);
        put(staged, taskId, change(entries.get(taskId) ?? emptyTaskEntry));
        if (!(yield* keep(staged))) return false;
        entries = staged;
        return true;
      }).pipe(Effect.uninterruptible, writing.withPermit);
    return ZeropsTaskLedger.of({
      entry: (taskId) => Effect.sync(() => entries.get(taskId)),
      record,
      recordClaim: (taskId, take) =>
        record(taskId, (entry) => ({ ...entry, claims: [...(entry.claims ?? []), take] })),
      messaged: Effect.sync(() =>
        [...entries]
          .flatMap(([taskId, entry]) => (entry.messages === undefined ? [] : [taskId]))
          .slice(-MESSAGED_TASKS)
          .reverse(),
      ),
      repliesOwed: Effect.sync(() =>
        [...entries].flatMap(([taskId, entry]) =>
          Object.entries(entry.replies ?? {}).map(([commentId, owed]) => ({
            taskId,
            commentId,
            ...owed,
          })),
        ),
      ),
      workingCopyHolds: Effect.sync(() => {
        let holds: (WorkingCopyHeld & { readonly at: number }) | undefined;
        for (const [taskId, entry] of entries) {
          const at = entry.workingCopyAt;
          if (at !== undefined && (holds === undefined || at >= holds.at))
            holds = { taskId, left: entry.workingCopiesLeft, at };
        }
        return holds;
      }),
      update,
    });
  });

export const make = Effect.gen(function* () {
  const path = yield* Path.Path;
  const { stateDir } = yield* ServerConfig.ServerConfig;
  const file = path.join(stateDir, "automated-tasks.json");
  const read = yield* Effect.result(readKeptLedger(file));
  if (read._tag === "Failure") return yield* ledgerOver(new Map(), () => Effect.succeed(false));
  const fileServices = yield* Effect.context<FileSystem.FileSystem | Path.Path>();
  const kept = new Map<string, TaskEntry>();
  const unread = new Map<string, unknown>();
  for (const [id, value] of Object.entries(read.success)) {
    const entry = decodeEntry(value);
    if (Option.isNone(entry)) unread.set(id, value);
    else kept.set(id, entry.value);
  }
  return yield* ledgerOver(kept, (entries) =>
    writeFileStringAtomically({
      filePath: file,
      contents: JSON.stringify({
        ...Object.fromEntries(unread),
        ...Object.fromEntries([...entries].map(([id, entry]) => [id, encodeEntryValue(entry)])),
      }),
      replaceSymlink: true,
    }).pipe(
      Effect.provideContext(fileServices),
      Effect.as(true),
      Effect.catch((error) =>
        Effect.logWarning("zerops tasks: the task ledger could not be kept", {
          reason: error.reason._tag,
        }).pipe(Effect.as(false)),
      ),
    ),
  );
});

export const layer = Layer.effect(ZeropsTaskLedger, make);
