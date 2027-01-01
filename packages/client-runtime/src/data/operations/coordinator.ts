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
import type { HqPressSettlement } from "@t3tools/shared/hqStream";
import { knownRefusalWords } from "../../zerops/hq/refusals.ts";
import { CHANGE_PRESS_WORDS } from "../../zerops/work/changePress.ts";
import type { RegisteredOperationKind, SavedPress } from "./kind.ts";
import { OPERATION_KINDS, operationKind, replays } from "./kinds.ts";
import { adoptedProcessReceipt } from "./processEnd.ts";
import { isSavedProjectPress, projectRecordOf } from "./projectPress.ts";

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
  | (StreamFault & {
      readonly closed?: true;
      /** The owner keeps this refusal under the request's ID: sending it again says the same. */
      readonly kept?: true;
      readonly synchronousRefusal?: true;
      readonly writeNotSent?: true;
    })
  | UncertainAcceptance;

/**
 * The operation's owner. A lost answer is resolved by what the owner can be asked: by the request
 * id where it keeps one (HQ), or else
 * by the intended effect in the owner's facts (the kind's `effectHandles`), read afresh where the
 * owner offers it (`holdEffects`) — never by sending again.
 */
export interface OperationExecutor {
  /** Whether this intent still belongs to the mounted account and accepting owner. */
  readonly isCurrent?: (intent: OperationIntent) => boolean;
  readonly submit: (
    requestId: string,
    intent: OperationIntent,
    canSend?: () => boolean,
  ) => Effect.Effect<OperationReceipt | OwnerUnobservable, SubmissionFault>;
  /** The receipt the owner holds for this request id; `null` when it never took it. */
  readonly lookup?: (
    requestId: string,
    intent: OperationIntent,
  ) => Effect.Effect<OwnerAnswer, StreamFault>;
  /** Kinds for which this owner retains the original request id; other kinds use their source effects. */
  readonly lookupKinds?: ReadonlySet<string>;
  readonly settlePress?: (
    press: SavedPress,
    signal: AbortSignal,
  ) => Effect.Effect<HqPressSettlement, "missing" | "retry">;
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
  readonly resumePress: (press: SavedPress) => Effect.Effect<void>;
}

export type PressEvent =
  | "save"
  | "lost"
  | "forget"
  | "checking"
  | "missing"
  | "retry"
  | {
      readonly became: "done";
      readonly recovered?: true;
      readonly committed: NonNullable<HqPressSettlement["committed"]>;
    }
  | {
      readonly became: "refused" | "never_arrived";
      readonly message: string;
      readonly code: string;
    };

/** The original words never leave a returning page. */
export const CHECK_AFTER_MS = 10_000;

/** How long after each lost answer the same request leaves again, to an owner that answers it once. */
export const RESEND_AFTER_MS = [1_000, 3_000, 10_000, 30_000];

/** The last moment after the first lost answer at which another send leaves: a person waits on it. */
export const RESEND_WITHIN_MS = 60_000;

/** Held back before it left: the owner said nothing, so what an earlier send did stays unknown. */
const notSent = (fault: SubmissionFault): boolean =>
  "writeNotSent" in fault && fault.writeNotSent === true;

/** What keeps presses past this page, and ends their reads with the organization shown. */
export interface PressPort {
  readonly onPress?: (press: SavedPress, event: PressEvent) => void;
  readonly pressSignal?: (orgId: string) => AbortSignal;
}

export function makeOperations(
  options: PressPort & {
    readonly store: AccountStore;
    /** Each owner's executor; an intent goes to the one its kind names. */
    readonly executors: Partial<Readonly<Record<Authority, OperationExecutor>>>;
    /** The operation kinds it submits; the account's registry unless a test brings its own. */
    readonly kinds?: ReadonlyArray<RegisteredOperationKind>;
    readonly makeId: () => string;
  },
): Operations {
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
      return {
        sentAt,
        ...(before == null ? {} : { before }),
      };
    });

  const checking = new Map<string, AbortSignal>();
  const signalOf = (press: SavedPress) =>
    options.pressSignal?.(press.orgId) ?? new AbortController().signal;
  const registeredFor = (press: SavedPress) =>
    (options.kinds ?? OPERATION_KINDS).find((k) => k.kind === press.kind);
  /** A creation's attempt is recorded under an id of its own, never its press's. */
  const recordOf = (press: SavedPress) => {
    const { operations } = store.state();
    return isSavedProjectPress(press) ? projectRecordOf(operations, press) : press.requestId;
  };
  /** HQ took it and keeps its whole answer: the same request under the same ID reads it. */
  const readAnswer = (press: SavedPress, recordId: string, intent: OperationIntent) =>
    Effect.matchEffect(executorOf(intent).executor.submit(recordId, intent), {
      onSuccess: (answer) => admit(answer, recordId),
      onFailure: (fault) => {
        if (fault.outcome === "definitive-refusal" && (fault.kept || fault.closed)) {
          return Effect.andThen(
            settleFault(fault, recordId, intent),
            Effect.sync(() => options.onPress?.(press, "forget")),
          );
        }
        store.dispatch({ kind: "operation-lookup-failed", requestId: recordId });
        options.onPress?.(press, "retry");
        return Effect.void;
      },
    });
  const recovered = (press: SavedPress, answer: HqPressSettlement): Effect.Effect<void> => {
    const recordId = recordOf(press);
    const requestId = recordId ?? press.requestId;
    const record = store.state().operations.get(requestId);
    const registered = registeredFor(press);
    if (answer.became === "done") {
      if (record && recordId !== undefined && isSavedProjectPress(press))
        return readAnswer(press, recordId, record.intent);
      const committed = answer.committed ?? [];
      // Only a kind its own scope or facts end stays open past HQ's answer.
      const followed = registered?.endsReflected === true || registered?.settledBy !== undefined;
      const outcome = followed
        ? ({ kind: "pending" } as const)
        : ({ kind: "succeeded", evidence: "This change was answered." } as const);
      if (record)
        store.dispatch({
          kind: "operation-receipt",
          receipt: {
            requestId,
            operationId: requestId,
            executor: "hq",
            affected: [],
            handles: [],
            acceptance: { kind: "accepted", committed },
            outcome,
          },
        });
      options.onPress?.(press, { became: "done", committed, recovered: true });
      return Effect.void;
    }
    const code = answer.reason ?? answer.code ?? "";
    const message =
      answer.became === "never_arrived"
        ? CHANGE_PRESS_WORDS.notSent
        : (registered?.pressRefusal?.(press, { code: answer.code ?? "", reason: answer.reason }) ??
          (answer.line?.trim()
            ? answer.line
            : code === "revision_moved"
              ? CHANGE_PRESS_WORDS.moved
              : (knownRefusalWords({ code: answer.code ?? "", reason: answer.reason }) ??
                CHANGE_PRESS_WORDS.refused)));
    // Its receipt first: a press let go of while it has none is taken for unanswered.
    if (record)
      store.dispatch({
        kind: "operation-receipt",
        receipt: {
          requestId,
          operationId: requestId,
          executor: "hq",
          affected: [],
          handles: [],
          acceptance: { kind: "refused", reason: message, code },
          outcome: { kind: "pending" },
        },
      });
    options.onPress?.(press, { became: answer.became, message, code });
    return Effect.void;
  };

  /** Its organisation was left before the answer: a press again there asks the owner for it. */
  const unasked = (requestId: string) =>
    Effect.sync(() => store.dispatch({ kind: "operation-lookup-failed", requestId }));

  const resumePress = (press: SavedPress) =>
    Effect.gen(function* () {
      const { requestId } = press;
      const registered = registeredFor(press);
      const settle = registered?.keptPress && options.executors[registered.executor]?.settlePress;
      if (!settle) return;
      const recordId = recordOf(press);
      const held = recordId === undefined ? undefined : store.state().operations.get(recordId);
      if (isSavedProjectPress(press) && held && held.receipt !== null) {
        const { acceptance } = held.receipt;
        options.onPress?.(
          press,
          acceptance.kind === "accepted"
            ? { became: "done", committed: acceptance.committed ?? [] }
            : "forget",
        );
        return;
      }
      /** Its window closed while HQ was asked: the person's Try again asks for it. */
      const left = recordId === undefined ? Effect.void : unasked(recordId);
      const signal = signalOf(press);
      if (signal.aborted || checking.get(requestId)?.aborted === false) return;
      checking.set(requestId, signal);
      options.onPress?.(press, "checking");
      try {
        const remaining = press.sentAt + CHECK_AFTER_MS - (yield* Clock.currentTimeMillis);
        if (remaining > 0) yield* Effect.sleep(remaining);
        if (signal.aborted) return yield* left;
        let result = yield* Effect.match(settle(press, signal), {
          onFailure: (failure) => failure,
          onSuccess: (answer) => answer,
        });
        if (signal.aborted) return yield* left;
        const record = store.state().operations.get(requestId);
        if (
          typeof result === "object" &&
          result.became === "done" &&
          registered.answerByReplay === true &&
          record !== undefined
        ) {
          const said = yield* Effect.match(
            executorOf(record.intent).executor.submit(
              requestId,
              record.intent,
              () => !signal.aborted,
            ),
            {
              onFailure: (fault) =>
                fault.outcome === "uncertain-acceptance" || fault.outcome === "transient"
                  ? ("retry" as const)
                  : null,
              onSuccess: (answer) => answer,
            },
          );
          if (signal.aborted) return yield* left;
          if (typeof said === "object" && said !== null) return yield* admit(said, requestId);
          // What it made can't be told to this person any more; that it was made still is.
          if (said === "retry") result = said;
        }
        if (typeof result === "string") {
          yield* left;
          options.onPress?.(press, result);
        } else yield* recovered(press, result);
      } finally {
        if (checking.get(requestId) === signal) checking.delete(requestId);
      }
    });

  const saved = (requestId: string, intent: OperationIntent) => {
    const press = kindOf(intent).keptPress?.(
      intent,
      requestId,
      store.state().operations.get(requestId)?.sentAt ?? 0,
    );
    // With no window open, a project's press is this tab's alone, as any other start.
    return press && isSavedProjectPress(press) && signalOf(press).aborted ? undefined : press;
  };
  /** A change's or a task's answer is its window's alone; a project's is its record's too, window or none. */
  const boundTo = (press: SavedPress | undefined) =>
    press && !isSavedProjectPress(press) ? signalOf(press) : undefined;

  /** `lost`: an earlier send of this request may have been taken. */
  const send = (
    requestId: string,
    intent: OperationIntent,
    resend: boolean,
    lost = false,
  ): Effect.Effect<void> =>
    Effect.suspend(() => {
      const press = saved(requestId, intent);
      const signal = boundTo(press);
      if (signal?.aborted) return unasked(requestId);
      if (press) options.onPress?.(press, "save");
      return Effect.matchEffect(
        executorOf(intent).executor.submit(
          requestId,
          intent,
          press ? () => !signal?.aborted : undefined,
        ),
        {
          onSuccess: (answer) => {
            if (signal?.aborted) return unasked(requestId);
            return admit(answer, requestId);
          },
          onFailure: (fault) => {
            if (signal?.aborted) return unasked(requestId);
            if (fault.outcome === "uncertain-acceptance") {
              if (press) options.onPress?.(press, "lost");
              store.dispatch({ kind: "operation-uncertain", requestId, reason: fault.message });
              return press || replays(kindOf(intent), intent)
                ? sendAgain(requestId, intent)
                : reconcile(requestId, intent, resend, false);
            }
            if (press && fault.closed)
              return recovered(press, {
                became: "never_arrived",
                code: "never_arrived",
                reason: "never_arrived",
              });
            return Effect.andThen(
              lost && notSent(fault)
                ? admit(null, requestId)
                : settleFault(fault, requestId, intent),
              Effect.sync(() => {
                if (press) options.onPress?.(press, "forget");
              }),
            );
          },
        },
      );
    });

  /**
   * A replayed request whose answer was lost leaves again under its id until the owner answers it,
   * its facts show it taken, or the time a person waits is over; it stands as asking meanwhile. An
   * owner out of reach took nothing now, and may have taken the first send: only its answer ends it.
   */
  const sendAgain = (requestId: string, intent: OperationIntent): Effect.Effect<void> =>
    Effect.gen(function* () {
      const { owner, executor } = executorOf(intent);
      const press = saved(requestId, intent);
      const signal = boundTo(press);
      const clock = yield* Clock.Clock;
      const lostAt = press?.sentAt ?? (yield* Clock.currentTimeMillis);
      for (const wait of RESEND_AFTER_MS) {
        if ((yield* Clock.currentTimeMillis) - lostAt + wait >= RESEND_WITHIN_MS) break;
        yield* Effect.sleep(wait);
        // A laptop can wake hours after the delay ended.
        if ((yield* Clock.currentTimeMillis) - lostAt > RESEND_WITHIN_MS) break;
        if (store.state().operations.get(requestId)?.receipt !== null) return;
        if (signal?.aborted) return yield* unasked(requestId);
        if (executor.isCurrent?.(intent) === false) break;
        const adopted = adoptable(requestId, intent, false);
        if (adopted !== null && adopted !== "none")
          return yield* admit(adoptedReceipt(requestId, intent, owner, adopted), requestId);
        const canSend = press
          ? () => !signal?.aborted && clock.currentTimeMillisUnsafe() - lostAt < RESEND_WITHIN_MS
          : undefined;
        const settled = yield* Effect.matchEffect(executor.submit(requestId, intent, canSend), {
          onSuccess: (answer) => {
            if (signal?.aborted) return Effect.as(unasked(requestId), true);
            return Effect.as(admit(answer, requestId), true);
          },
          onFailure: (fault) => {
            if (signal?.aborted) return Effect.as(unasked(requestId), true);
            if (press && fault.outcome !== "uncertain-acceptance" && fault.closed) {
              return Effect.as(
                recovered(press, {
                  became: "never_arrived",
                  code: "never_arrived",
                  reason: "never_arrived",
                }),
                true,
              );
            }
            // The owner keeps this answer under the ID: a later settle would say the same.
            const kept = fault.outcome === "definitive-refusal" && fault.kept === true;
            const refused =
              (!press || kept) &&
              (fault.outcome === "definitive-refusal" ||
                fault.outcome === "authoritative-denial") &&
              !notSent(fault);
            return Effect.gen(function* () {
              if (refused) yield* settleFault(fault, requestId, intent);
              // Let go only once its refusal is recorded: one still unanswered is another window's to end.
              if (press && kept) options.onPress?.(press, "forget");
              return refused;
            });
          },
        });
        if (settled) return;
      }
      if (press && saved(requestId, intent)) {
        const left = lostAt + RESEND_WITHIN_MS - (yield* Clock.currentTimeMillis);
        if (left > 0) yield* Effect.sleep(left);
        if (signal?.aborted) return yield* unasked(requestId);
        if (saved(requestId, intent)) return yield* resumePress(press);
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
      // Files the answer, then tells its end.
      const record = store.state().operations.get(requestId);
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
      if (answer === null || !("acceptance" in answer) || answer.acceptance.kind !== "accepted")
        return;
      const press = record && saved(requestId, record.intent);
      if (press)
        options.onPress?.(press, {
          became: "done",
          committed: answer.acceptance.committed ?? [],
        });
    });

  /**
   * Resolves a lost answer. By the request id, sending again — once, under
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
    if (replays(kindOf(intent), intent)) {
      const adopted = adoptable(requestId, intent, false);
      return admit(
        adopted === null || adopted === "none"
          ? null
          : adoptedReceipt(requestId, intent, owner, adopted),
        requestId,
      );
    }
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
            store.dispatch({
              kind: "operation-absent",
              requestId,
              ...(yield* baselineOf(intent)),
            });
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
        const press = saved(requestId, record.intent);
        if (press && record.submission !== "unsent")
          return record.submission === "uncertain-unasked" ? resumePress(press) : Effect.void;
        const replayed =
          record.submission === "uncertain-unasked" &&
          replays(kindOf(record.intent), record.intent);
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
    resumePress,
  };
}
