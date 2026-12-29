/**
 * EffectWorker: fibers over the outbox. Each claims a row, finds the handler for its kind, lets
 * the handler adopt prior evidence (a previous attempt that landed before a crash) before it acts,
 * and sends a terminal outcome back as `EffectSettled` through the owner's actor, which records it
 * in the same transaction as its consequences. The outcome is written to its row first, so a tell
 * that fails is told again (with backoff, and at boot) instead of leaving the row running, and a
 * write of a claimed row's fate that storage refuses (a full disk, a lock) is written again until
 * it lands, the effect never run twice for it. A
 * replay-safe handler's failure backs off and retries by its owner kind's policy (a conversation's
 * five quick tries; the crew's ten, minutes apart, so an ssh hiccup passes); past it, it fails for
 * good. A process-bound handler's failure is its outcome: it may have acted, so it is never tried
 * again. A fiber sleeps until the next row comes due or the outbox changes: every writer rings
 * (the actor's commit that queues a row or records an outcome, and the worker's own backoff,
 * deferred settle and close), so a fiber of the pool that did not write looks again.
 *
 * The conversations' effects and every other owner's run on fibers of their own: a crew check or
 * setup may hold its fiber for minutes, and never holds a conversation's send.
 *
 * While an update drains, a row whose handler waits out an update is put back untried and held
 * (`UpdateHold`): it starts once the update is called off, once a row queued behind it in its lane
 * lets it go (the person's own, which the hold would otherwise hold too), or after the restart. A
 * row whose
 * handler says it waits on its owner's other work is put back untried too, and claimed again
 * only once an owner recorded an outcome (the receipt it waits on), never on a timer.
 *
 * Boot reconcile runs before the worker starts: replay-safe rows are requeued, and every
 * conversation with process-bound work left behind, a live run or an open session is told
 * `Recovered`, as is every owner of another kind (the crew reconciles its hosts at each boot).
 *
 * @module engine/outbox/EffectWorker
 */
import * as Cause from "effect/Cause";
import { awaitUpdateCommitted } from "../../update/UpdateCandidate.ts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import type * as Scope from "effect/Scope";
import type {
  MateRestart,
  BootId,
  ConversationId,
  EffectId,
  EffectOutcome,
  RunId,
} from "@t3tools/contracts";

import type { StepFailure } from "../ConversationActor.ts";
import { Conversations } from "../Conversations.ts";
import { effectSettledCommandId, recoveredCommandId } from "../domain/ids.ts";
import { EngineSignals } from "../EngineSignals.ts";
import { advanceBoot } from "../../spi/serverCommandReadiness.ts";
import { isEngineStoreError, type EngineStoreError } from "../store/EngineStore.ts";
import {
  backoffMs,
  EffectOutbox,
  OWNER_RETRY,
  retryPolicyOf,
  type EffectPool,
  type EffectRow,
} from "./EffectOutbox.ts";

/** What a handler's attempt came to. */
export type HandlerResult =
  | { readonly _tag: "Done"; readonly outcome: EffectOutcome }
  | {
      readonly _tag: "Retry";
      readonly reason: string;
      /**
       * It waits on something outside the engine that comes back (a crewmate's copy over ssh): it
       * is tried again as an owner's effect is, over minutes, whatever owns it.
       */
      readonly patient?: boolean;
    };

export interface EffectHandler {
  readonly kind: string;
  /** Evidence the effect already happened; when found, the worker settles with it and never acts. */
  readonly adopt?: (row: EffectRow) => Effect.Effect<Option.Option<EffectOutcome>>;
  readonly run: (row: EffectRow) => Effect.Effect<HandlerResult>;
  /**
   * What an update that drains does with it. `waits`: it starts a turn that may as well wait for
   * the update to pass, so it is held back untried and the update finds a moment with no turn
   * running. `report`: it waits too, and also while other work runs, since it would start the
   * Mate's next turn behind the one running. `lets-go`: it is the person's own, which no update holds, so what the update holds
   * before it in its lane, which it would wait behind, goes too: that work is its owner's as well,
   * and the person asked. Neither: it runs, in its lane's order.
   */
  readonly underUpdate?: (row: EffectRow) => "waits" | "report" | "lets-go" | undefined;
  /**
   * It may not start yet: other work of its owner must settle first (a crewmate's turn waits for
   * the boot's sweep of its copy). It is put back untried and looked at again once an outcome is
   * recorded. A wait that cannot be read fails the attempt, as the handler's own failure would.
   */
  readonly waitsOn?: (row: EffectRow) => Effect.Effect<boolean, EngineStoreError>;
}

/** The handlers by effect kind. Provider handlers register here later; tests register their own. */
export class EffectHandlers extends Context.Service<
  EffectHandlers,
  ReadonlyMap<string, EffectHandler>
>()("t3/engine/outbox/EffectWorker/EffectHandlers") {}

export const handlersOf = (...handlers: ReadonlyArray<EffectHandler>) =>
  new Map(handlers.map((handler) => [handler.kind, handler]));

/** A recovery the boot could not tell is told again after `min(30 s, 1 s · 2^(n − 1))`. */
export const recoveryRetryMs = (attempt: number): number =>
  Math.min(30_000, 1_000 * 2 ** Math.max(0, attempt - 1));

const ENGINE = { kind: "engine" } as const;

/** The outcomes a boot told already, each with the store's refusal where that is how it ended. */
type Told = Map<EffectId, EngineStoreError | undefined>;

/** The store's refusal that failed a telling; none where the owner itself could not take it. */
const storeRefusal = <E>(cause: Cause.Cause<E>): EngineStoreError | undefined =>
  Option.getOrUndefined(Option.filter(Cause.findErrorOption(cause), isEngineStoreError));

/** Fibers for the conversations' effects. */
const CONVERSATION_FIBERS = 4;
/** Fibers for every other owner's effects (the crew's): one per lane it may run at once. */
const OWNER_FIBERS = 8;

export const makeEffectWorker = Effect.fn("makeEffectWorker")(function* (boot: BootId) {
  const outbox = yield* EffectOutbox;
  const conversations = yield* Conversations;
  const handlers = yield* EffectHandlers;
  const signals = yield* EngineSignals;
  const hold = conversations.updateHold;
  /** Rows put back until the next outcome an owner records (`waitsOn`). */
  const waiting = new Set<EffectId>();
  /**
   * Owners whose recovery the store refused: their work waits until it is recorded, for a recovery
   * cuts whatever runs by then, and the message that run took would not go out once.
   */
  const recovering = new Set<ConversationId>();
  /** Outcomes recorded so far: a row whose wait read an older count looks again. */
  let recorded = 0;
  /** Rows no pool may claim now; a held row a row behind it lets go (`underUpdate`) is claimable. */
  const held = Effect.gen(function* () {
    if (hold === undefined) return [...waiting];
    let parked = yield* hold.parked;
    if (parked.length > 0) {
      for (const { behind, row } of yield* outbox.queuedBehind(parked))
        if (handlers.get(row.kind)?.underUpdate?.(row) === "lets-go") yield* hold.letGo(behind);
      parked = yield* hold.parked;
    }
    return waiting.size === 0 ? parked : [...parked, ...waiting];
  });
  /** A write that changes what the pools may claim or when: the pools look again. */
  const rung = <A, E>(write: Effect.Effect<A, E>) => Effect.tap(write, () => signals.effects.ring);

  /**
   * Writes what became of a row this fiber claimed. Nothing else moves it on: a running row holds
   * its lane until the next boot. So a write storage refuses (a full disk, a lock) is written
   * again, `backoffMs` apart, until storage takes it; the effect itself is never run again for it.
   * The wait is interruptible: a server that stops leaves the row to the next boot.
   */
  const written = Effect.fnUntraced(function* <A>(write: Effect.Effect<A, EngineStoreError>) {
    for (let refused = 1; ; refused++) {
      const result = yield* Effect.result(write);
      if (Result.isSuccess(result)) return result.success;
      if (refused === 1 || refused % 10 === 0)
        yield* Effect.logWarning("engine effect outcome not written yet", {
          refused,
          cause: result.failure,
        });
      yield* Effect.sleep(backoffMs(refused));
    }
  });

  const attempt = (row: EffectRow): Effect.Effect<HandlerResult> => {
    const handler = handlers.get(row.kind);
    if (handler === undefined) {
      return Effect.succeed({
        _tag: "Done",
        outcome: { kind: "failed", reason: `no handler for ${row.kind}` },
      });
    }
    // A process-bound handler that failed may already have acted (a message may be out), so it is
    // never tried again: its failure is the outcome. A replay-safe one is retried.
    // An interruption (the server stopping) is no outcome: the next boot cuts or requeues it.
    const act = handler
      .run(row)
      .pipe(
        Effect.catchCause((cause) =>
          Cause.hasInterrupts(cause)
            ? Effect.failCause(cause as Cause.Cause<never>)
            : Effect.succeed<HandlerResult>(
                row.class === "process-bound"
                  ? { _tag: "Done", outcome: { kind: "failed", reason: String(cause) } }
                  : { _tag: "Retry", reason: String(cause) },
              ),
        ),
      );
    if (handler.adopt === undefined) return act;
    return handler.adopt(row).pipe(
      Effect.catchCause(() => Effect.succeed(Option.none<EffectOutcome>())),
      Effect.flatMap(
        Option.match({
          onNone: () => act,
          onSome: (outcome) => Effect.succeed<HandlerResult>({ _tag: "Done", outcome }),
        }),
      ),
    );
  };

  /** Tells the owner an outcome already written to its row, and answers how the telling ended. */
  const tellOnce = Effect.fnUntraced(function* (row: EffectRow, outcome: EffectOutcome) {
    // A failed commit reloads the actor's state, so the same settle is retried as it is.
    const told = yield* Effect.exit(
      Effect.retry(
        conversations.tell({
          commandId: effectSettledCommandId(row.effectId),
          conversationId: row.conversationId,
          principal: ENGINE,
          command: { _tag: "EffectSettled", effectId: row.effectId, outcome },
        }),
        { times: 3 },
      ),
    );
    if (told._tag === "Success") {
      // The receipt rows put back wait on: each is looked at again.
      recorded += 1;
      if (waiting.size > 0) {
        waiting.clear();
        yield* signals.effects.ring;
      }
    }
    // The owner no longer tracks it (a bug or a lost state): close the row so its lane moves on.
    if (told._tag === "Success" && told.value._tag === "Rejected") {
      yield* rung(
        outbox.close(
          row.effectId,
          outcome.kind === "ok" ? "done" : outcome.kind === "cut" ? "cut" : "failed",
          `settle rejected: ${told.value.rejection.reason}`,
        ),
      );
    }
    return told;
  });

  /**
   * Tells the owner an outcome already written to its row; a failed tell is told again later.
   * Answers the store's refusal, if that is what failed it.
   */
  const tell = Effect.fnUntraced(function* (row: EffectRow, outcome: EffectOutcome) {
    const told = yield* tellOnce(row, outcome);
    if (told._tag === "Success") return undefined;
    yield* Effect.logWarning("engine effect outcome not recorded yet", told.cause);
    yield* rung(outbox.settleLater(row, yield* Clock.currentTimeMillis));
    return storeRefusal(told.cause);
  });

  /**
   * Tells an owner's outcomes still waiting before its recovery, which records every effect it
   * holds open as cut. One the store refuses fails here, so the recovery waits for it; one the
   * owner itself cannot take does not hold the recovery. One of `told` is not told again: its
   * answer stands.
   */
  const tellWaiting = Effect.fnUntraced(function* (owner: ConversationId, told: Told) {
    for (const row of yield* outbox.settlingOf(owner)) {
      if (row.outcome === null) continue;
      let refusal = told.get(row.effectId);
      if (!told.has(row.effectId)) {
        const answer = yield* tellOnce(row, row.outcome);
        refusal = answer._tag === "Success" ? undefined : storeRefusal(answer.cause);
      }
      if (refusal !== undefined) return yield* refusal;
    }
  });

  const settle = Effect.fnUntraced(function* (row: EffectRow, outcome: EffectOutcome) {
    yield* written(outbox.settling(row.effectId, outcome, yield* Clock.currentTimeMillis));
    yield* tell(row, outcome);
  });

  /** Tells one settling row again, if one is due and not in `told`, and adds it; false when none was. */
  const sweepOnce = (now: number, told: Told = new Map()) =>
    Effect.gen(function* () {
      const due = yield* outbox.nextSettling(now, [...told.keys()], [...recovering]);
      if (Option.isNone(due) || due.value.outcome === null) return false;
      told.set(due.value.effectId, yield* tell(due.value, due.value.outcome));
      return true;
    });

  /**
   * Tells a settling row again or claims and processes one row of the pool (any, by default);
   * false when nothing was due.
   */
  const runFrom = (pool?: EffectPool) =>
    Effect.gen(function* () {
      const now = yield* Clock.currentTimeMillis;
      if (yield* sweepOnce(now)) return true;
      const claimed = yield* outbox.claim(boot, now, pool, yield* held, [...recovering]);
      if (Option.isNone(claimed)) return false;
      const row = claimed.value;
      const under = handlers.get(row.kind)?.underUpdate?.(row);
      if (
        hold !== undefined &&
        (under === "waits" || under === "report") &&
        (yield* hold.park(row.effectId, under === "report" ? "report" : "turn"))
      ) {
        // Rung: an update called off while it was claimed finds it pending again.
        yield* rung(written(outbox.putBack(row)));
        return true;
      }
      const waitsOn = handlers.get(row.kind)?.waitsOn;
      const before = recorded;
      const waits = waitsOn === undefined ? undefined : yield* Effect.exit(waitsOn(row));
      if (waits?._tag === "Success" && waits.value) {
        // An outcome recorded while it looked is the receipt: rung, it looks again at once.
        if (recorded === before) waiting.add(row.effectId);
        yield* rung(written(outbox.putBack(row)));
        return true;
      }
      const result: HandlerResult =
        waits?._tag === "Failure"
          ? { _tag: "Retry", reason: `its wait could not be read: ${Cause.pretty(waits.cause)}` }
          : yield* Effect.uninterruptible(attempt(row));
      if (result._tag === "Retry") {
        const policy = result.patient === true ? OWNER_RETRY : retryPolicyOf(row);
        if (row.attempt >= policy.maxAttempts) {
          yield* settle(row, { kind: "failed", reason: result.reason });
        } else {
          yield* rung(
            written(
              outbox.retry(
                row,
                yield* Clock.currentTimeMillis,
                result.reason,
                policy.delayMs(row.attempt),
              ),
            ),
          );
        }
        return true;
      }
      yield* settle(row, result.outcome);
      return true;
    });
  const runOnce = runFrom();

  /** Each pool's own doorbell: a fiber of one pool arming never hides a ring from the other. */
  const bells = {
    conversations: yield* signals.effects.consumer,
    owners: yield* signals.effects.consumer,
  };
  const bellOf = (pool: EffectPool) => bells[pool];

  /** Sleeps to the pool's next due row, or until a writer rings; with nothing due, the ring. */
  const idle = (pool: EffectPool) =>
    Effect.gen(function* () {
      const now = yield* Clock.currentTimeMillis;
      const next = yield* outbox.nextAvailableAt(pool, yield* held, [...recovering]);
      const due = Option.match(next, {
        onNone: () => Effect.never,
        onSome: (at) => Effect.sleep(Math.max(0, at - now)),
      });
      yield* Effect.raceFirst(due, bellOf(pool).wait);
    });

  const loop = (pool: EffectPool) =>
    Effect.gen(function* () {
      yield* bellOf(pool).arm;
      const worked = yield* runFrom(pool);
      if (!worked) yield* idle(pool);
    }).pipe(
      Effect.catchCause((cause) =>
        Effect.logWarning("engine effect worker step failed", cause).pipe(
          Effect.andThen(Effect.sleep(1_000)),
        ),
      ),
      Effect.forever,
    );

  /**
   * Boot: requeue replay-safe rows, tell each conversation the restart touched what it cut and
   * what never started (with the platform's words for the restart, when it has some), and close
   * those rows. Each outcome told again and each conversation recovered is one unit of the boot's
   * progress (`advanceBoot`): how many there are depends on this Mate's state.
   */
  const reconcileAtBoot = (
    restartFor: (conversation: ConversationId) => Effect.Effect<MateRestart | undefined> = () =>
      Effect.succeed(undefined),
    lastWordsFor: (
      conversation: ConversationId,
    ) => Effect.Effect<{ readonly runId: RunId; readonly tail: string } | undefined> = () =>
      Effect.succeed(undefined),
  ) =>
    Effect.gen(function* () {
      const now = yield* Clock.currentTimeMillis;
      const requeued = yield* outbox.requeueReplaySafe(boot, now);
      // Outcomes decided before the restart are recorded before anything is cut: each is told once
      // here, and one that cannot be told yet is told again by the worker, never holding the boot.
      const told: Told = new Map();
      while (yield* sweepOnce(Number.POSITIVE_INFINITY, told)) yield* advanceBoot;
      const owners = yield* outbox.recoveryOwners(boot);
      const deferred: Array<Effect.Effect<void, StepFailure | EngineStoreError>> = [];
      for (const owner of owners) {
        const restart = yield* restartFor(owner.conversationId);
        const lastWords = yield* lastWordsFor(owner.conversationId);
        const recover = Effect.gen(function* () {
          yield* tellWaiting(owner.conversationId, told);
          // An outcome told only now may have asked for work, which nothing took meanwhile.
          const since = recovering.has(owner.conversationId)
            ? (yield* outbox.recoveryOwners(boot)).find(
                (left) => left.conversationId === owner.conversationId,
              )
            : undefined;
          const later = { cut: since?.cut ?? [], unstarted: since?.unstarted ?? [] };
          yield* conversations.tell({
            commandId: recoveredCommandId(boot, owner.conversationId),
            conversationId: owner.conversationId,
            principal: ENGINE,
            command: {
              _tag: "Recovered",
              bootId: boot,
              cutEffects: [...owner.cut, ...later.cut],
              unstartedEffects: [...owner.unstarted, ...later.unstarted],
              ...(restart === undefined ? {} : { restart }),
              ...(lastWords === undefined ? {} : { lastWords }),
            },
          });
          for (const effect of [...later.cut, ...later.unstarted]) {
            yield* outbox.close(effect, "cut", "the server restarted");
          }
        }).pipe(
          Effect.onExit((exit) =>
            Effect.suspend(() => {
              if (exit._tag === "Failure" && storeRefusal(exit.cause) !== undefined) {
                recovering.add(owner.conversationId);
                return Effect.void;
              }
              // A server going down recovers nothing: the next boot does.
              if (exit._tag === "Failure" && Cause.hasInterrupts(exit.cause)) return Effect.void;
              return recovering.delete(owner.conversationId) ? signals.effects.ring : Effect.void;
            }),
          ),
        );
        // One conversation that cannot be told never stops the boot: it is told again later.
        const recovery = yield* Effect.exit(recover);
        // Told first, its rows closed after: a server that dies between the two leaves them for the
        // next boot to tell. Closed also when it could not be told, so nothing of them runs meanwhile.
        for (const effect of [...owner.cut, ...owner.unstarted]) {
          yield* outbox.close(effect, "cut", "the server restarted");
        }
        if (recovery._tag === "Failure") {
          yield* Effect.logWarning("engine boot: a conversation could not be recovered yet", {
            conversation: owner.conversationId,
            cause: recovery.cause,
          });
          deferred.push(recover);
        }
        yield* advanceBoot;
      }
      // A deferred recovery tells them itself.
      told.clear();
      return { requeued, recovered: owners.length - deferred.length, deferred };
    });

  /** Tells each deferred recovery again with backoff until it is taken; for the boot's scope. */
  const retryRecoveries = (
    deferred: ReadonlyArray<Effect.Effect<void, StepFailure | EngineStoreError>>,
  ) =>
    Effect.forEach(
      deferred,
      (recover) =>
        Effect.forkScoped(
          Effect.gen(function* () {
            for (let attempt = 1; ; attempt++) {
              yield* Effect.sleep(recoveryRetryMs(attempt));
              const told = yield* Effect.exit(recover);
              if (told._tag === "Success") return;
              if (attempt % 10 === 0) {
                yield* Effect.logWarning("engine: a conversation still cannot be recovered", {
                  attempt,
                  cause: told.cause,
                });
              }
            }
          }),
        ),
      { discard: true },
    );

  return {
    runOnce,
    /** One row of one pool, as a fiber of that pool takes it. */
    runFrom,
    reconcileAtBoot,
    retryRecoveries,
    /** Starts the fibers in the caller's scope: the conversations' pool and the owners'. */
    start: Effect.forEach(
      [
        ...Array.from({ length: CONVERSATION_FIBERS }, () => "conversations" as const),
        ...Array.from({ length: OWNER_FIBERS }, () => "owners" as const),
      ],
      // A dark candidate's outbox delivers nothing until the loader commits it (C3c).
      (pool) => Effect.forkScoped(awaitUpdateCommitted.pipe(Effect.andThen(loop(pool)))),
      { discard: true },
    ) as Effect.Effect<void, never, Scope.Scope>,
  };
});
