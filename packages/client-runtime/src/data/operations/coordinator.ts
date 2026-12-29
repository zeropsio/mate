/**
 * Submitting an operation to its owner: the intent and its request id are recorded
 * before the request leaves; the owner's receipt goes through the store's one reducer. A lost answer
 * is never sent again blindly: the owner is asked by the original id first, and only an owner that
 * holds no such request is sent it again — under the same id, which the owner applies once. An owner
 * that answers a repeated id with what the first send made (`replayByRequestId`) is sent it again a
 * bounded few times, so a person whose network changed at the press is asked nothing. An
 * owner that keeps no ids has its facts read afresh where it offers that, and facts so read on the
 * person's ask that prove no effect end the request as not taken: only their press sends it again.
 *
 * @module data/operations/coordinator
 */
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";

import type {
  Authority,
  OperationIntent,
  OperationReceipt,
  OperationRecord,
  Unobservable,
} from "../model.ts";
import { readsOfState, type AccountStore, type ProjectionReads } from "../store.ts";
import type { StreamFault } from "../streamMachine.ts";
import { sameValue } from "../projections/equal.ts";
import { lostAnswerEffect } from "../projections/lostAnswer.ts";
import type { RegisteredOperationKind } from "./kind.ts";
import { OPERATION_KINDS, operationKind } from "./kinds.ts";
import { adoptedProcessReceipt } from "./processEnd.ts";

/**
 * The owner can no longer observe the operation — who must act, the named next action, the handles
 * it got as far as — the one way an operation becomes unresolved. A lookup may answer it, and so
 * may `submit` itself (a stop ran, its end is out of sight: the start is never sent blindly).
 */
interface OwnerUnobservable {
  readonly unobservable: Unobservable & { readonly handles?: ReadonlyArray<string> };
  /** Retained acceptance evidence for the steps the owner did finish before losing observation. */
  readonly receipt?: OperationReceipt;
}

/** What an owner answers when asked: its receipt; `null` for none; or that it cannot observe it. */
type OwnerAnswer = OperationReceipt | null | OwnerUnobservable;

/** The owner's answer was lost on the way: it may or may not have taken the request. */
export interface UncertainAcceptance {
  readonly outcome: "uncertain-acceptance";
  readonly message: string;
}

/** A submission's failure can carry proof that the target write itself was refused. */
export type SubmissionFault =
  | (StreamFault & { readonly synchronousRefusal?: true; readonly writeNotSent?: true })
  | UncertainAcceptance;

/**
 * The operation's owner. A lost answer is resolved by what the owner can be asked: by the request
 * id where it keeps one (HQ), by an external handle where one is known (a Zerops process), or else
 * by the intended effect in the owner's facts (the kind's `effectHandles`), read afresh where the
 * owner offers it (`holdEffects`) — never by sending again.
 */
export interface OperationExecutor {
  /** Whether this intent still belongs to the mounted account and accepting owner. */
  readonly isCurrent?: (intent: OperationIntent) => boolean;
  readonly submit: (
    requestId: string,
    intent: OperationIntent,
  ) => Effect.Effect<OperationReceipt | OwnerUnobservable, SubmissionFault>;
  /** The receipt the owner holds for this request id; `null` when it never took it. */
  readonly lookup?: (
    requestId: string,
    intent: OperationIntent,
  ) => Effect.Effect<OwnerAnswer, StreamFault>;
  /** Kinds for which this owner retains the original request id; other kinds use their source effects. */
  readonly lookupKinds?: ReadonlySet<string>;
  /** The receipt behind an external handle; `null` when the owner holds none for it. */
  readonly lookupHandle?: (handle: string) => Effect.Effect<OwnerAnswer, StreamFault>;
  /**
   * Reads afresh, and holds until released, the owner's facts the kind's `effectHandles` reads:
   * `absent` is what the person is told when they show no effect. `null` for a kind it has no
   * such read for; failing when the facts could not be read as the owner has them now.
   */
  readonly holdEffects?: (
    intent: OperationIntent,
  ) => Effect.Effect<{ readonly release: () => void; readonly absent: string }, StreamFault> | null;
}

export interface Operations {
  /**
   * Records, sends and reconciles one intent; answers with its request id — the one its caller
   * names (a creation's step, found again by it), else a new one.
   */
  readonly submit: (intent: OperationIntent, requestId?: string) => Effect.Effect<string>;
  /**
   * The person's try-now, under the original id. Send an unsent request or replay a request
   * whose owner keeps the first answer. Ask after an uncertain request whose owner cannot replay it.
   */
  readonly retry: (requestId: string) => Effect.Effect<void>;
  /**
   * Picks up a request this account sent before — after a restart — by its original id, or by the
   * external handles it was accepted with where they are known.
   */
  readonly resume: (
    requestId: string,
    intent: OperationIntent,
    handles?: ReadonlyArray<string>,
    /** The owner's effects saved before the original send; never recaptured on reload. */
    before?: ReadonlyArray<string>,
  ) => Effect.Effect<void>;
}

/** How long after each lost answer the same request leaves again, to an owner that answers it once. */
const RESEND_AFTER_MS = [1_000, 3_000, 10_000, 30_000];

/** The last moment after the first lost answer at which another send leaves: a person waits on it. */
const RESEND_WITHIN_MS = 60_000;

/** Held back before it left: the owner said nothing, so what an earlier send did stays unknown. */
const notSent = (fault: SubmissionFault): boolean =>
  "writeNotSent" in fault && fault.writeNotSent === true;

export function makeOperations(options: {
  readonly store: AccountStore;
  /** Each owner's executor; an intent goes to the one its kind names. */
  readonly executors: Partial<Readonly<Record<Authority, OperationExecutor>>>;
  /** The operation kinds it submits; the account's registry unless a test brings its own. */
  readonly kinds?: ReadonlyArray<RegisteredOperationKind>;
  readonly makeId: () => string;
}): Operations {
  const { store } = options;
  const kindOf = (intent: OperationIntent) =>
    operationKind(options.kinds ?? OPERATION_KINDS, intent);
  const executorOf = (intent: OperationIntent) => {
    const owner = kindOf(intent).executor;
    const executor = options.executors[owner];
    if (executor === undefined) throw new Error(`No executor for ${owner} is wired.`);
    return { owner, executor };
  };

  const heldRequest = (requestId: string, intent: OperationIntent) => {
    const held = store.state().operations.get(requestId);
    if (held !== undefined && !sameValue(held.intent, intent))
      throw new Error(`Operation ${requestId} already names another intent.`);
    return held;
  };

  /**
   * When a send leaves and what the owner's facts show then (the kind's `effectHandles`): none of
   * it can be that send's effect. Taken for every send — a re-send is a new send, so nothing seen
   * between an earlier send and this one is taken for its answer. Without a `before` (no
   * `effectHandles`, or facts that cannot tell) a lost answer adopts nothing.
   */
  const baselineOf = (intent: OperationIntent) =>
    Effect.map(Clock.currentTimeMillis, (sentAt) => {
      const before = kindOf(intent).effectHandles?.(readsOfState(store.state()), intent, sentAt);
      return { sentAt, ...(before == null ? {} : { before }) };
    });

  /** `lost`: an earlier send of this request may have been taken. */
  const send = (
    requestId: string,
    intent: OperationIntent,
    resend: boolean,
    lost = false,
  ): Effect.Effect<void> =>
    Effect.matchEffect(executorOf(intent).executor.submit(requestId, intent), {
      onSuccess: (answer) => admit(answer, requestId),
      onFailure: (fault) => {
        if (fault.outcome === "uncertain-acceptance") {
          store.dispatch({ kind: "operation-uncertain", requestId, reason: fault.message });
          return kindOf(intent).replayByRequestId === true
            ? sendAgain(requestId, intent)
            : reconcile(requestId, intent, resend, false);
        }
        if (lost && notSent(fault)) return admit(null, requestId);
        return settleFault(fault, requestId, intent);
      },
    });

  /**
   * A replayed request whose answer was lost leaves again under its id until the owner answers it,
   * its facts show it taken, or the time a person waits is over; it stands as asking meanwhile. An
   * owner out of reach took nothing now, and may have taken the first send: only its answer ends it.
   */
  const sendAgain = (requestId: string, intent: OperationIntent): Effect.Effect<void> =>
    Effect.gen(function* () {
      const { owner, executor } = executorOf(intent);
      const lostAt = yield* Clock.currentTimeMillis;
      for (const wait of RESEND_AFTER_MS) {
        if ((yield* Clock.currentTimeMillis) - lostAt + wait > RESEND_WITHIN_MS) break;
        yield* Effect.sleep(wait);
        // A laptop that slept wakes here hours later: the press is the person's to repeat by then.
        if ((yield* Clock.currentTimeMillis) - lostAt > RESEND_WITHIN_MS) break;
        if (store.state().operations.get(requestId)?.receipt !== null) return;
        if (executor.isCurrent?.(intent) === false) break;
        const adopted = adoptable(requestId, intent, false);
        if (adopted !== null && adopted !== "none")
          return yield* admit(adoptedReceipt(requestId, intent, owner, adopted), requestId);
        const settled = yield* Effect.matchEffect(executor.submit(requestId, intent), {
          onSuccess: (answer) => Effect.as(admit(answer, requestId), true),
          onFailure: (fault) =>
            (fault.outcome === "definitive-refusal" || fault.outcome === "authoritative-denial") &&
            !notSent(fault)
              ? Effect.as(settleFault(fault, requestId, intent), true)
              : Effect.succeed(false),
        });
        if (settled) return;
      }
      yield* reconcile(requestId, intent, false, false);
    });

  /** Files a send its owner did not take: refused in its words, or unsent and sendable again. */
  const settleFault = (
    fault: Exclude<SubmissionFault, UncertainAcceptance>,
    requestId: string,
    intent: OperationIntent,
  ): Effect.Effect<void> => {
    if (fault.outcome === "definitive-refusal" || fault.outcome === "authoritative-denial")
      return Effect.sync(() =>
        store.dispatch({
          kind: "operation-receipt",
          receipt: {
            requestId,
            operationId: requestId,
            executor: executorOf(intent).owner,
            affected: [],
            handles: [],
            acceptance: {
              kind: "refused",
              reason: fault.message,
              ...(fault.problems === undefined ? {} : { problems: fault.problems }),
              ...(fault.code === undefined ? {} : { code: fault.code }),
              ...(fault.change === undefined ? {} : { change: fault.change }),
              ...(fault.recipe === undefined ? {} : { recipe: fault.recipe }),
              ...(fault.synchronousRefusal === true ? { synchronousRefusal: true as const } : {}),
              ...(fault.writeNotSent === true ? { writeNotSent: true as const } : {}),
            },
            outcome: { kind: "pending" },
          },
        }),
      );
    // Not taken: shown as unsent, sent again under the same id when the person asks.
    return Effect.sync(() =>
      store.dispatch({ kind: "operation-unsent", requestId, reason: fault.message }),
    );
  };

  /** Whether an operation has ended — by its owner's receipt, or by its owner's facts. */
  const ended = (read: ProjectionReads, record: OperationRecord) =>
    record.receipt !== null &&
    (record.receipt.outcome.kind !== "pending" ||
      (kindOf(record.intent).settledBy?.(read, record.intent, record.receipt) ?? null) !== null);

  /** What the owner's facts in the store show of this operation (`lostAnswerEffect`). */
  const adoptable = (
    requestId: string,
    intent: OperationIntent,
    proving: boolean,
  ): string | "none" | null => {
    const state = store.state();
    const read = readsOfState(state);
    const record = state.operations.get(requestId);
    const before = record?.before ?? undefined;
    const effectHandles = kindOf(intent).effectHandles;
    if (before === undefined || effectHandles === undefined) return null;
    // An ended operation holds its handles no more: a later one may show the same target.
    const claimed = new Set<string>();
    for (const [other, held] of state.operations)
      if (other !== requestId && !ended(read, held))
        for (const handle of held.handles) claimed.add(handle);
    return lostAnswerEffect({
      shown: effectHandles(read, intent, record?.sentAt, before),
      before,
      claimed,
      proving,
    });
  };

  /** The owner's receipt for the one effect handle a lost answer adopts. */
  const adoptedReceipt = (
    requestId: string,
    intent: OperationIntent,
    owner: Authority,
    adopted: string,
  ): OperationReceipt => {
    const process = adoptedProcessReceipt(requestId, intent, adopted);
    if (process !== undefined) return process;
    const resultOf = kindOf(intent).adoptedResult;
    return {
      requestId,
      operationId: adopted,
      executor: owner,
      affected: [],
      handles: [adopted],
      acceptance: {
        kind: "accepted",
        ...(resultOf === undefined ? {} : { result: resultOf(adopted) }),
      },
      outcome: { kind: "pending" },
    };
  };

  /** Files the owner's answer under this account's request id, whatever id the owner knows. */
  const admit = (answer: OwnerAnswer, requestId: string) =>
    Effect.sync(() => {
      if (answer !== null && "unobservable" in answer && answer.receipt !== undefined)
        store.dispatch({ kind: "operation-receipt", receipt: { ...answer.receipt, requestId } });
      store.dispatch(
        answer === null
          ? { kind: "operation-lookup-failed", requestId }
          : "unobservable" in answer
            ? {
                kind: "operation-exhausted",
                requestId,
                unobservable: {
                  nextActor: answer.unobservable.nextActor,
                  ...(answer.unobservable.nextAction === undefined
                    ? {}
                    : { nextAction: answer.unobservable.nextAction }),
                  ...(answer.unobservable.reason === undefined
                    ? {}
                    : { reason: answer.unobservable.reason }),
                },
                ...(answer.unobservable.handles === undefined
                  ? {}
                  : { handles: answer.unobservable.handles }),
              }
            : { kind: "operation-receipt", receipt: { ...answer, requestId } },
      );
    });

  /**
   * Resolves a lost answer. By a known handle; else by the request id, sending again — once, under
   * that id — only to an owner that holds none; else by the intended effect in the owner's facts,
   * read afresh where the owner offers it: facts so read on the person's own ask (`asked`) that
   * show no effect end it as not taken; read in the send's own reconcile they only adopt, since the
   * owner may still be taking the request. What none of these settles stays uncertain, with asking
   * again as the person's next step.
   */
  const reconcile = (
    requestId: string,
    intent: OperationIntent,
    resend: boolean,
    asked: boolean,
  ): Effect.Effect<void> => {
    const { owner, executor } = executorOf(intent);
    if (executor.isCurrent?.(intent) === false)
      return admit(
        {
          unobservable: {
            nextActor: "person",
            nextAction: "Return to the original account to check this operation",
          },
        },
        requestId,
      );
    // Shown by the owner's facts, it was taken; else the person's own press sends it again.
    if (kindOf(intent).replayByRequestId === true) {
      const adopted = adoptable(requestId, intent, false);
      return admit(
        adopted === null || adopted === "none"
          ? null
          : adoptedReceipt(requestId, intent, owner, adopted),
        requestId,
      );
    }
    // Every ask goes by the handles the record holds first, whoever learned them.
    const handle = store.state().operations.get(requestId)?.handles[0];
    if (handle !== undefined && executor.lookupHandle !== undefined)
      return Effect.matchEffect(executor.lookupHandle(handle), {
        onSuccess: (receipt) => admit(receipt, requestId),
        onFailure: () => admit(null, requestId),
      });
    if (executor.lookup === undefined || executor.lookupKinds?.has(intent.kind) === false) {
      const held = executor.holdEffects?.(intent) ?? null;
      if (held === null) {
        const adopted = adoptable(requestId, intent, false);
        return admit(
          adopted === null || adopted === "none"
            ? null
            : adoptedReceipt(requestId, intent, owner, adopted),
          requestId,
        );
      }
      // Judged while the facts read afresh are held: a detail's last release forgets them.
      return Effect.matchEffect(
        Effect.acquireUseRelease(
          held,
          ({ absent }) =>
            Effect.suspend(() => {
              const adopted = adoptable(requestId, intent, asked);
              if (adopted === null) return admit(null, requestId);
              // The owner's facts, read afresh on the person's ask, show no effect: never taken.
              if (adopted === "none")
                return Effect.sync(() =>
                  store.dispatch({ kind: "operation-unsent", requestId, reason: absent }),
                );
              return admit(adoptedReceipt(requestId, intent, owner, adopted), requestId);
            }),
          ({ release }) => Effect.sync(release),
        ),
        {
          onSuccess: () => Effect.void,
          // The facts could not be read as the owner has them now: asking again is the next step.
          onFailure: () => admit(null, requestId),
        },
      );
    }
    return Effect.matchEffect(executor.lookup(requestId, intent), {
      onSuccess: (answer) => {
        if (answer !== null) return admit(answer, requestId);
        // Never taken: sent again now, once; after that it waits, unsent, for the person.
        if (!resend)
          return Effect.sync(() => store.dispatch({ kind: "operation-unsent", requestId }));
        return Effect.andThen(baselineOf(intent), (baseline) => {
          store.dispatch({ kind: "operation-absent", requestId, ...baseline });
          return send(requestId, intent, false);
        });
      },
      // The owner could not be asked: uncertain, with asking again as the next step.
      onFailure: () => admit(null, requestId),
    });
  };

  return {
    submit: (intent, named) =>
      Effect.gen(function* () {
        const requestId = named ?? options.makeId();
        const held = heldRequest(requestId, intent);
        if (held !== undefined) {
          // Only a definitively unsent step can be sent by another deliberate press.
          if (held.receipt === null && held.submission === "unsent") {
            store.dispatch({ kind: "operation-absent", requestId, ...(yield* baselineOf(intent)) });
            yield* send(requestId, intent, true);
          }
          return requestId;
        }
        store.dispatch({
          kind: "operation-recorded",
          requestId,
          intent,
          ...(yield* baselineOf(intent)),
        });
        yield* send(requestId, intent, true);
        return requestId;
      }),
    retry: (requestId) =>
      Effect.suspend(() => {
        const record = store.state().operations.get(requestId);
        if (record === undefined || record.receipt !== null) return Effect.void;
        const replayed =
          record.submission === "uncertain-unasked" &&
          kindOf(record.intent).replayByRequestId === true;
        // The owner's facts may have come to show it since.
        const adopted = replayed ? adoptable(requestId, record.intent, false) : null;
        if (adopted !== null && adopted !== "none")
          return admit(
            adoptedReceipt(requestId, record.intent, executorOf(record.intent).owner, adopted),
            requestId,
          );
        if (record.submission === "unsent" || replayed)
          return Effect.andThen(baselineOf(record.intent), (baseline) => {
            store.dispatch({ kind: "operation-absent", requestId, ...baseline });
            return send(requestId, record.intent, true, replayed);
          });
        if (record.submission === "uncertain-unasked")
          return reconcile(requestId, record.intent, true, true);
        return Effect.void;
      }),
    resume: (requestId, intent, handles, before) =>
      Effect.gen(function* () {
        const held = heldRequest(requestId, intent);
        if (
          held?.receipt?.acceptance.kind === "refused" ||
          (held !== undefined && ended(readsOfState(store.state()), held))
        )
          return;
        store.dispatch({
          kind: "operation-recorded",
          requestId,
          intent,
          ...(handles === undefined ? {} : { handles }),
          ...(before === undefined ? {} : { before }),
        });
        yield* reconcile(requestId, intent, true, false);
      }),
  };
}
