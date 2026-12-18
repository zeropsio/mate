/**
 * EngineBoot: the engine's start, in order, in two steps.
 *
 * The boot reads and rewrites this Mate's records; nothing of it acts outside the state directory:
 *
 * 1. A new boot id; the platform's restart evidence, read once. The receipts of commands only a
 *    sender of a server process tells (a boot's `Recovered`, each kind's `processCommandPrefixes`)
 *    are deleted: every such sender ended with the previous process and none can tell its
 *    command again. A receipt another sender can ask about after a restart stays.
 * 2. Every owner's record whose read writes is read now (`Conversations.refolds`): with no snapshot
 *    of this version's key, or one a staged build folded before it went live (`mate prefold`),
 *    this version folds it as far as its head (`EngineStore.load`). Any other record's read writes
 *    nothing, so it is read at its first use and costs the start nothing. Then every snapshot of
 *    another key goes: no build that runs after this one reads it.
 * 3. Replay-safe work another boot was running goes back to its queue (an admission, an import).
 * 4. Every conversation the restart touched — process-bound work left behind, a live run, a
 *    session still open — is told `Recovered`, with typed platform restart evidence: what was
 *    cut is recorded, a live run ends cut by the restart, its continuation is armed when its guards
 *    pass (no newer person message, no Stop, no archive, no maintenance turn), and every open
 *    session is closed, since its process died with the server. On state restored from a backup
 *    (`RestoredBackup`) nothing is requeued, every unfinished effect is cut, every run not ended
 *    ends cut and none is continued, and each one-time wake already due is cancelled: the copy's
 *    unfinished work may have gone on after it was taken. `Recovered` only commits events
 *    and outbox rows and arms wakes: the effects and wakes it leaves run once the engine opens.
 *
 * Each page of events a load folds is one unit of the boot receipt's progress (`EngineStore.load`),
 * and so is each outcome told again and each conversation recovered (`reconcileAtBoot`): the boot
 * keeps it moving however many records there are. A record that cannot be read or told is
 * logged, and a conversation that cannot be told is retried on its own with backoff once the
 * engine opens; its cut work is closed first, so none of it runs meanwhile.
 *
 * The opening acts outward and cannot fail: the pump drains the subscription its layer made, the
 * scheduler fires what came due, the worker takes the outbox, deferred recoveries are retried.
 *
 * An idle session is the engine's own to close: a run that
 * ends with nothing queued arms a `session-idle` wake, and its close keeps a session whose
 * background work still lives.
 *
 * @module engine/EngineBoot
 */
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type * as Scope from "effect/Scope";
import * as SqlClient from "effect/sql/SqlClient";
import { ConversationId, RunId, type BootId } from "@t3tools/contracts";

import { Conversations } from "./Conversations.ts";
import { conversationDomain } from "./conversationDomain.ts";
import { RECOVERED_COMMAND_PREFIX } from "./domain/ids.ts";
import { tailOf } from "./domain/state.ts";
import { makeEffectWorker } from "./outbox/EffectWorker.ts";
import { OwnerDomains } from "./owners.ts";
import { RestartEvidence, RestoredBackup } from "./ports.ts";
import { bootFolds, type BootFolds, type FoldRead } from "./bootFolds.ts";
import { EngineStoreError, dropOtherSnapshots } from "./store/EngineStore.ts";
import { TurnPump } from "./pump/TurnPump.ts";
import { makeWakeScheduler } from "./wakes/WakeScheduler.ts";

export interface BootReport {
  readonly bootId: BootId;
  /** Owner records read at boot. */
  readonly read: number;
  /** Replay-safe effects put back in their queues. */
  readonly requeued: number;
  /** Conversations told `Recovered`. */
  readonly recovered: number;
  /** Conversations that could not be told yet: each is retried on its own. */
  readonly deferred: number;
  /** What the reads folded, and the slow ones by owner. */
  readonly folds: BootFolds;
  /** Each boot step's ms, in order: what a slow boot spent its time on. */
  readonly ms: {
    readonly setup: number;
    readonly receipts: number;
    readonly plan: number;
    readonly reads: number;
    readonly drop: number;
    readonly reconcile: number;
  };
}

/** The booted engine: what its boot did, and its opening, run in the engine's scope. */
export interface BootedEngine {
  readonly report: BootReport;
  readonly open: Effect.Effect<void, never, Scope.Scope>;
}

export const bootEngine = (bootId: BootId) =>
  Effect.gen(function* () {
    const startedAt = yield* Clock.currentTimeMillis;
    const pump = yield* TurnPump;
    const conversations = yield* Conversations;
    const restart = yield* RestartEvidence;
    const sql = yield* SqlClient.SqlClient;
    const facts = yield* restart.read;
    const bootAt = yield* Clock.currentTimeMillis;
    const worker = yield* makeEffectWorker(bootId);
    const scheduler = yield* makeWakeScheduler();
    // The conversation's last commit is its last sign of life before the restart.
    const restartFor = (conversation: ConversationId) =>
      sql<{ readonly updated_at: number }>`
        SELECT updated_at FROM engine_conversation WHERE conversation_id = ${conversation}
      `.pipe(
        Effect.map((rows) =>
          restart.explain(facts, { lastActivityAt: rows[0]?.updated_at ?? bootAt, bootAt }),
        ),
        Effect.orElseSucceed(() => undefined),
      );
    // The end of a long answer the restart cut, from its whole text: its body holds 16 KiB.
    const lastWordsFor = (conversation: ConversationId) =>
      sql<{ readonly run_id: string | null; readonly detail: string | null }>`
        SELECT i.run_id, d.body AS detail FROM engine_item i
        LEFT JOIN engine_item_detail d ON d.item_id = i.item_id
        WHERE i.conversation_id = ${conversation} AND i.kind = 'note'
          AND json_extract(i.by_json, '$.kind') = 'mate'
        ORDER BY i.opened_seq DESC LIMIT 1
      `.pipe(
        Effect.map((rows) => {
          const row = rows[0];
          return row?.run_id == null || row.detail === null
            ? undefined
            : { runId: RunId.make(row.run_id), tail: tailOf(row.detail) };
        }),
        Effect.orElseSucceed(() => undefined),
      );
    // Every sender of the previous process is gone: the receipts only such a sender could look up
    // again go before anything is loaded or told (this boot's own `Recovered` included).
    const registered = Option.getOrElse(yield* Effect.serviceOption(OwnerDomains), () => []);
    const processPrefixes = [
      RECOVERED_COMMAND_PREFIX,
      ...[conversationDomain, ...registered].flatMap((domain) => domain.processCommandPrefixes),
    ];
    const receiptsAt = yield* Clock.currentTimeMillis;
    yield* sql`
      DELETE FROM engine_receipt WHERE ${sql.or(
        processPrefixes.map((prefix) => sql`substr(command_id, 1, ${prefix.length}) = ${prefix}`),
      )}
    `.pipe(Effect.mapError((cause) => new EngineStoreError({ operation: "boot", cause })));
    const planAt = yield* Clock.currentTimeMillis;
    const folds = yield* conversations.refolds;
    const readsAt = yield* Clock.currentTimeMillis;
    const reads: Array<FoldRead> = [];
    for (const fold of folds) {
      const readAt = yield* Clock.currentTimeMillis;
      const read = yield* Effect.exit(conversations.read(fold.owner));
      reads.push({ fold, ms: (yield* Clock.currentTimeMillis) - readAt });
      if (read._tag === "Failure") {
        yield* Effect.logWarning("engine boot: a record could not be read", {
          conversation: fold.owner,
          cause: read.cause,
        });
      }
    }
    const dropAt = yield* Clock.currentTimeMillis;
    yield* dropOtherSnapshots([conversationDomain, ...registered]).pipe(
      Effect.mapError((cause) => new EngineStoreError({ operation: "boot", cause })),
    );
    const reconcileAt = yield* Clock.currentTimeMillis;
    const restoredBackup = yield* Effect.serviceOption(RestoredBackup);
    const restored = Option.isSome(restoredBackup) ? yield* restoredBackup.value.read : null;
    if (restored !== null) {
      yield* Effect.logInfo(
        "engine boot: state restored from a backup, nothing unfinished goes on",
        {
          point: restored.point,
        },
      );
    }
    const { deferred, ...reconciled } = yield* worker.reconcileAtBoot(
      restartFor,
      lastWordsFor,
      restored !== null,
    );
    // Settled only when every conversation took it: a boot cut short settles it again.
    if (restored !== null && deferred.length === 0 && Option.isSome(restoredBackup)) {
      yield* restoredBackup.value.settled;
    }
    const endedAt = yield* Clock.currentTimeMillis;
    const report = {
      bootId,
      read: folds.length,
      ...reconciled,
      deferred: deferred.length,
      folds: bootFolds(reads),
      ms: {
        setup: receiptsAt - startedAt,
        receipts: planAt - receiptsAt,
        plan: readsAt - planAt,
        reads: dropAt - readsAt,
        drop: reconcileAt - dropAt,
        reconcile: endedAt - reconcileAt,
      },
    } satisfies BootReport;
    const open = Effect.gen(function* () {
      yield* pump.start;
      yield* scheduler.start;
      yield* worker.start;
      // A conversation that could not be recovered is told again on its own; the engine runs.
      yield* worker.retryRecoveries(deferred);
    });
    return { report, open } satisfies BootedEngine;
  });
