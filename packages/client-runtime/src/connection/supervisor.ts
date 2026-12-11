import type { EnvironmentId } from "@t3tools/contracts";
import { withRelayClientTracing } from "@t3tools/shared/relayTracing";
import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Random from "effect/Random";
import * as Ref from "effect/Ref";
import * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import * as Tracer from "effect/Tracer";

import type { ConnectionCatalogEntry } from "./catalog.ts";
import * as Connectivity from "./connectivity.ts";
import * as ConnectionDriver from "./driver.ts";
import {
  DPOP_ACCESS_TOKEN_REFRESH_SKEW_MS,
  type ConnectionAttemptError,
  type ConnectionBlockedError,
  type ConnectionTarget,
  ConnectionTransientError,
  type NetworkStatus,
  type PreparedConnection,
  type SupervisorConnectionState,
} from "./model.ts";
import * as RpcSession from "../rpc/session.ts";
import { safeErrorLogAttributes } from "../errors/safeLog.ts";
import * as ConnectionWakeups from "./wakeups.ts";
import { reconnectWaitMs } from "./reconnectSchedule.logic.ts";

const RETRY_BASE_DELAY_MS = 1_000;
/**
 * A Mate restart or update is routine, and a person watching the screen should not wait long for
 * it to come back, so the ladder tops out at 30 s.
 */
const RETRY_MAX_DELAY_MS = 30_000;
const CONNECTION_SETUP_PATIENCE = "15 seconds";
const SETUP_STAGE_ORDER = { preparing: 0, opening: 1, synchronizing: 2 } as const;
const CONNECTION_PROBE_TIMEOUT = "15 seconds";
/**
 * Mobile resumes, explicit retries and the network's return after an offline spell want a fast
 * answer: the person is waiting, or the socket may have died meanwhile.
 */
const QUICK_CONNECTION_PROBE_TIMEOUT = "3 seconds";
const BACKOFF_RESET_AFTER_MS = 30_000;

interface SupervisorIntent {
  readonly desired: boolean;
  readonly network: NetworkStatus;
}

type SupervisorSignal =
  | { readonly _tag: "ConnectRequested" }
  | { readonly _tag: "DisconnectRequested" }
  | { readonly _tag: "RetryRequested" }
  | { readonly _tag: "CredentialRotated" }
  | { readonly _tag: "NetworkChanged"; readonly network: NetworkStatus }
  | { readonly _tag: "Wakeup"; readonly reason: ConnectionWakeups.ConnectionWakeup }
  | { readonly _tag: "StreamDefect"; readonly session: RpcSession.RpcSession };

interface PendingRetryTrace {
  readonly previousAttempt: Tracer.Span;
  readonly failureCount: number;
  readonly delayMs: number;
  readonly reason: ConnectionAttemptError["reason"];
}

interface TracedAttemptFailure {
  readonly error: ConnectionAttemptError;
  readonly attemptSpan: Option.Option<Tracer.Span>;
}

interface ScopedConnection {
  readonly attemptSpan: Option.Option<Tracer.Span>;
  readonly lease: ConnectionDriver.EnvironmentConnectionLease;
  readonly scope: Scope.Closeable;
}

type AttemptOutcome =
  | {
      readonly _tag: "Interrupted";
      readonly established: boolean;
      readonly generation: number;
      readonly stable: boolean;
      readonly resetRetry: boolean;
      /**
       * A long mobile resume ended it. Only that reconnects through an offline report; a relay
       * token running out also resets the ladder, but waits for the network like any other.
       */
      readonly longResume?: boolean;
    }
  | {
      readonly _tag: "Failure";
      readonly established: boolean;
      readonly generation: number;
      readonly stable: boolean;
      readonly failure: TracedAttemptFailure;
    };

type EstablishmentEvent =
  | {
      readonly _tag: "Completed";
      readonly exit: Exit.Exit<ScopedConnection, TracedAttemptFailure>;
    }
  | { readonly _tag: "Interrupted"; readonly resetRetry: boolean }
  | { readonly _tag: "TimedOut" };

type ReplacementPreparationEvent =
  | { readonly _tag: "Completed"; readonly exit: Exit.Exit<ScopedConnection, TracedAttemptFailure> }
  | { readonly _tag: "TimedOut" }
  | { readonly _tag: "AuthorizationExpired" };

type ConnectedLeaseEvent =
  | {
      readonly _tag: "ActiveCompleted";
      readonly exit: Exit.Exit<boolean, TracedAttemptFailure>;
    }
  | {
      readonly _tag: "ReplacementCompleted";
      readonly exit: Exit.Exit<Option.Option<ScopedConnection>, TracedAttemptFailure>;
    };

interface EnvironmentSupervisorOptions {
  readonly initiallyDesired?: boolean;
  /**
   * The generation of the credential the store holds, read only once that
   * credential is safe to present: it waits out a replacement still being
   * written. An attempt carries the generation it started under, and a block
   * it reports after the credential was replaced is not published — it
   * answers a credential that is gone. Without it every attempt shares one
   * generation.
   */
  readonly credentialGeneration?: Effect.Effect<number>;
}

/**
 * Delay before the next attempt after `failureCount` consecutive failures (0 for the first
 * retry). The ceiling doubles from 2 s up to {@link RETRY_MAX_DELAY_MS}, and the delay is a random
 * point in its upper half: never quicker than half the ceiling, and spread out so the clients that
 * lost one Mate do not all come back in the same second. `random` is in [0, 1).
 *
 * Returning to the app, the network coming back and an explicit retry all skip the wait.
 */
export function retryDelayMs(failureCount: number, random: number): number {
  const ceiling = Math.min(RETRY_MAX_DELAY_MS, RETRY_BASE_DELAY_MS * 2 ** (failureCount + 1));
  return Math.round(ceiling / 2 + (ceiling / 2) * random);
}

/**
 * Where the person's attention is, for a Mate's reconnect schedule
 * (`zeropsio/mate-hq:docs/architecture/identity-and-access.md`, "Opening a Mate"): whether the
 * Mate is the one on screen (its steady wait is 60 s, else 5 min), and whether the tab is hidden
 * (no ticket is asked for until it is seen again). A client that says nothing has its Mates on a
 * visible screen.
 */
export class MatePresence extends Context.Reference<{
  readonly onScreen: (environmentId: EnvironmentId) => boolean;
  readonly hidden: () => boolean;
}>("@t3tools/client-runtime/connection/supervisor/MatePresence", {
  defaultValue: () => ({ onScreen: () => true, hidden: () => false }),
}) {}

function annotateTarget(target: ConnectionTarget) {
  return Effect.annotateCurrentSpan({
    "environment.id": target.environmentId,
    "environment.label": target.label,
    "environment.target.kind": target._tag,
  });
}

function availableState(intent: SupervisorIntent, generation: number): SupervisorConnectionState {
  return {
    desired: false,
    network: intent.network,
    phase: "available",
    stage: null,
    attempt: 0,
    generation,
    lastFailure: null,
    retryAt: null,
  };
}

function offlineState(
  intent: SupervisorIntent,
  generation: number,
  attempt: number,
  lastFailure: ConnectionAttemptError | null,
): SupervisorConnectionState {
  return {
    desired: true,
    network: intent.network,
    phase: "offline",
    stage: null,
    attempt,
    generation,
    lastFailure,
    retryAt: null,
  };
}

function connectingState(
  intent: SupervisorIntent,
  generation: number,
  attempt: number,
  lastFailure: ConnectionAttemptError | null,
  stage: SupervisorConnectionState["stage"] = "preparing",
): SupervisorConnectionState {
  return {
    desired: true,
    network: intent.network,
    phase: "connecting",
    stage,
    attempt,
    generation,
    lastFailure,
    retryAt: null,
  };
}

function failureFromExit<A>(
  target: ConnectionTarget,
  exit: Exit.Exit<A, TracedAttemptFailure>,
  established: boolean,
  generation: number,
  stable: boolean,
): AttemptOutcome {
  if (Exit.isSuccess(exit)) {
    return { _tag: "Interrupted", established, generation, stable, resetRetry: false };
  }
  // An interruption from inside (a probe the closing socket interrupted, a lease torn down under
  // it) fails the attempt like a defect: only the supervisor's own shutdown ends its loop.
  const typedFailure = exit.cause.reasons.find(Cause.isFailReason);
  if (typedFailure) {
    return {
      _tag: "Failure",
      established,
      generation,
      stable,
      failure: typedFailure.error,
    };
  }
  return {
    _tag: "Failure",
    established,
    generation,
    stable,
    failure: {
      error: new ConnectionTransientError({
        reason: "transport",
        detail: `${target.label} connection failed unexpectedly.`,
      }),
      attemptSpan: Option.none(),
    },
  };
}

export class EnvironmentSupervisor extends Context.Service<
  EnvironmentSupervisor,
  {
    readonly target: ConnectionTarget;
    readonly state: SubscriptionRef.SubscriptionRef<SupervisorConnectionState>;
    readonly session: SubscriptionRef.SubscriptionRef<Option.Option<RpcSession.RpcSession>>;
    readonly prepared: SubscriptionRef.SubscriptionRef<Option.Option<PreparedConnection>>;
    readonly connect: Effect.Effect<void>;
    readonly disconnect: Effect.Effect<void>;
    readonly retryNow: Effect.Effect<void>;
    /**
     * The stored credential was replaced. A socket stays authorized as whoever opened it, so the
     * live one is closed and the next attempt presents the new credential, on a fresh ladder.
     */
    readonly credentialRotated: Effect.Effect<void>;
    /** A durable subscription on `session` died of a defect; a session already replaced is ignored. */
    readonly reportStreamDefect: (session: RpcSession.RpcSession) => Effect.Effect<void>;
  }
>()("@t3tools/client-runtime/connection/supervisor/EnvironmentSupervisor") {}

export const make = Effect.fn("EnvironmentSupervisor.make")(function* (
  entry: ConnectionCatalogEntry,
  options?: EnvironmentSupervisorOptions,
): Effect.fn.Return<
  EnvironmentSupervisor["Service"],
  never,
  | Connectivity.Connectivity
  | ConnectionDriver.ConnectionDriver
  | Scope.Scope
  | ConnectionWakeups.ConnectionWakeups
> {
  const target = entry.target;
  const presence = yield* MatePresence;
  yield* annotateTarget(target);

  const connectivity = yield* Connectivity.Connectivity;
  const driver = yield* ConnectionDriver.ConnectionDriver;
  const wakeups = yield* ConnectionWakeups.ConnectionWakeups;
  const initialIntent: SupervisorIntent = {
    desired: options?.initiallyDesired ?? false,
    network: yield* connectivity.status,
  };
  const intent = yield* Ref.make(initialIntent);
  const signals = yield* Queue.unbounded<SupervisorSignal>();
  const resetRetryState = yield* Ref.make(false);
  /**
   * Whether an attempt has run since the connection was last asked for. Only the first may dial
   * its socket ahead of its ticket (`driver.ts`): a retry, whoever asks for it, a reconnect and a
   * replacement beside the live socket ask for their ticket first.
   */
  const attempted = yield* Ref.make(false);
  const credentialGeneration = options?.credentialGeneration ?? Effect.succeed(0);
  // Set while a probe of the live session runs, and kept when it fails or times
  // out: something asked whether the connection still works and it closed or
  // failed before answering, so the follow-up reconnect skips the first backoff
  // rung instead of sleeping.
  const probeUnanswered = yield* Ref.make(false);
  const state = yield* SubscriptionRef.make<SupervisorConnectionState>(
    !initialIntent.desired
      ? availableState(initialIntent, 0)
      : initialIntent.network === "offline"
        ? offlineState(initialIntent, 0, 0, null)
        : connectingState(initialIntent, 0, 1, null),
  );
  const session = yield* SubscriptionRef.make<Option.Option<RpcSession.RpcSession>>(Option.none());
  const prepared = yield* SubscriptionRef.make<Option.Option<PreparedConnection>>(Option.none());
  const setup = yield* SubscriptionRef.make({ stage: 0, queued: false });

  const clearLease = Effect.all(
    [SubscriptionRef.set(session, Option.none()), SubscriptionRef.set(prepared, Option.none())],
    { discard: true },
  );

  const setState = Effect.fn("EnvironmentSupervisor.setState")(function* (
    next: SupervisorConnectionState,
  ) {
    yield* SubscriptionRef.set(state, next);
  });

  const signal = Effect.fn("EnvironmentSupervisor.signal")(function* (next: SupervisorSignal) {
    yield* Queue.offer(signals, next);
  });

  const logManagedRelayAccountChange = Effect.logInfo(
    "Managed relay account changed; restarting the environment connection.",
  ).pipe(
    Effect.annotateLogs({
      "environment.id": target.environmentId,
      "environment.label": target.label,
    }),
  );

  const reportProgress = Effect.fn("EnvironmentSupervisor.reportProgress")(function* (
    attempt: number,
    generation: number,
    lastFailure: ConnectionAttemptError | null,
    progress: ConnectionDriver.ConnectionDriverProgress,
  ) {
    // A ticket becomes an HTTP handle only once the Mate has admitted its socket.
    if ("prepared" in progress && target._tag !== "ZeropsMateConnectionTarget") {
      yield* SubscriptionRef.set(prepared, Option.some(progress.prepared));
    }
    yield* setState(
      connectingState(yield* Ref.get(intent), generation, attempt, lastFailure, progress.stage),
    );
  });

  /**
   * The attempt waits in the browser's socket queue (`admission.ts`): time there is another
   * Mate's, so patience runs only outside it, and afresh after each wait. Only a strictly
   * advancing stage earns more patience; the finite stages need no whole-attempt ceiling.
   */
  const setupTimeout = Effect.gen(function* () {
    for (;;) {
      const current = yield* SubscriptionRef.changes(setup).pipe(
        Stream.filter((progress) => !progress.queued),
        Stream.runHead,
        Effect.map(Option.getOrThrow),
      );
      // A Mate's ticket is HQ's to answer: HQ holds the ask while the Mate relinks and answers when
      // its link opens or its relink grace ends, so that stage runs on no patience of ours.
      const patience =
        target._tag === "ZeropsMateConnectionTarget" &&
        current.stage === SETUP_STAGE_ORDER.preparing
          ? Effect.never
          : Effect.sleep(CONNECTION_SETUP_PATIENCE);
      const expired = yield* Effect.raceFirst(
        patience.pipe(Effect.as(true)),
        SubscriptionRef.changes(setup).pipe(
          Stream.filter((progress) => progress.queued || progress.stage > current.stage),
          Stream.runHead,
          Effect.as(false),
        ),
      );
      if (expired) return;
    }
  });

  const establishConnection = Effect.fnUntraced(function* (
    attempt: number,
    generation: number,
    lastFailure: ConnectionAttemptError | null,
    publishProgress: boolean,
  ) {
    const first = !(yield* Ref.getAndSet(attempted, true));
    return yield* driver.connect(
      entry,
      (progress) =>
        Effect.gen(function* () {
          // Replacement attempts advance patience without replacing the live connection's face.
          yield* SubscriptionRef.update(setup, (current) => ({
            ...current,
            stage: Math.max(current.stage, SETUP_STAGE_ORDER[progress.stage]),
          }));
          if (publishProgress) yield* reportProgress(attempt, generation, lastFailure, progress);
        }),
      (queued) => SubscriptionRef.update(setup, (current) => ({ ...current, queued })),
      { ahead: first },
    );
  });

  const traceRelayEstablishment = (
    effect: Effect.Effect<
      ConnectionDriver.EnvironmentConnectionLease,
      ConnectionAttemptError,
      Scope.Scope
    >,
    attempt: number,
    generation: number,
    pendingRetry: Option.Option<PendingRetryTrace>,
  ) => {
    const traced = Effect.gen(function* () {
      const attemptSpan = yield* Effect.currentSpan.pipe(Effect.orDie);
      yield* annotateTarget(target);
      yield* Effect.annotateCurrentSpan({
        "connection.attempt": attempt,
        "connection.generation": generation,
        "connection.retry.failure_count": Option.match(pendingRetry, {
          onNone: () => 0,
          onSome: (retry) => retry.failureCount,
        }),
      });
      const lease = yield* effect.pipe(
        Effect.mapError((error): TracedAttemptFailure => ({
          error,
          attemptSpan: Option.some(attemptSpan),
        })),
      );
      return { attemptSpan: Option.some(attemptSpan), lease };
    }).pipe(Effect.withSpan("relay.connection.attempt", { root: true }));

    return Option.match(pendingRetry, {
      onNone: () => traced,
      onSome: (retry) =>
        traced.pipe(
          Effect.linkSpans(retry.previousAttempt, {
            "connection.retry.delay_ms": retry.delayMs,
            "connection.retry.reason": retry.reason,
          }),
        ),
    }).pipe(withRelayClientTracing);
  };

  const establishTracedConnection = Effect.fnUntraced(function* (
    attempt: number,
    generation: number,
    lastFailure: ConnectionAttemptError | null,
    pendingRetry: Option.Option<PendingRetryTrace>,
    publishProgress: boolean,
  ) {
    if (target._tag === "RelayConnectionTarget") {
      return yield* traceRelayEstablishment(
        establishConnection(attempt, generation, lastFailure, publishProgress),
        attempt,
        generation,
        pendingRetry,
      );
    }
    return yield* establishConnection(attempt, generation, lastFailure, publishProgress).pipe(
      Effect.map((lease) => ({
        attemptSpan: Option.none<Tracer.Span>(),
        lease,
      })),
      Effect.mapError((error): TracedAttemptFailure => ({
        error,
        attemptSpan: Option.none(),
      })),
    );
  });

  const forkScopedTracedConnection = Effect.fnUntraced(function* (
    attempt: number,
    generation: number,
    lastFailure: ConnectionAttemptError | null,
    pendingRetry: Option.Option<PendingRetryTrace>,
    publishProgress: boolean,
  ) {
    const parentScope = yield* Scope.Scope;
    return yield* Effect.uninterruptibleMask((restore) =>
      Effect.gen(function* () {
        const connectionScope = yield* Scope.fork(parentScope, "sequential");
        const fiber = yield* restore(
          establishTracedConnection(
            attempt,
            generation,
            lastFailure,
            pendingRetry,
            publishProgress,
          ).pipe(
            Scope.provide(connectionScope),
            Effect.map(
              (established) =>
                ({ ...established, scope: connectionScope }) satisfies ScopedConnection,
            ),
          ),
        ).pipe(Effect.forkChild);
        return { fiber, scope: connectionScope };
      }),
    );
  });

  const waitForEstablishmentInterrupt = Effect.fnUntraced(function* (ignoreOffline: boolean) {
    for (;;) {
      const next = yield* Queue.take(signals);
      switch (next._tag) {
        case "DisconnectRequested":
        case "CredentialRotated":
          return false;
        case "RetryRequested":
          // Once the loop has taken this retry's flag, the running attempt is the one it asked for.
          if (yield* Ref.get(resetRetryState)) return false;
          break;
        case "NetworkChanged":
          // An attempt the person asked for, or a long resume's replacement, rides out an offline
          // report: the report is often wrong.
          if (next.network === "offline" && !ignoreOffline) {
            return false;
          }
          break;
        case "ConnectRequested":
        case "StreamDefect":
          break;
        case "Wakeup":
          if (next.reason === "application-active-reconnect") {
            return true;
          }
          if (next.reason === "credentials-changed" && target._tag === "RelayConnectionTarget") {
            yield* logManagedRelayAccountChange;
            return false;
          }
          break;
      }
    }
  });

  /**
   * A durable subscription on this lease died of a defect: the lease is no longer trusted, and
   * the supervisor reconnects on its backoff ladder, showing reconnecting meanwhile.
   */
  const streamDefect = () =>
    Effect.fail(
      new ConnectionTransientError({
        reason: "transport",
        detail: `${target.label} sent data this client could not read.`,
      }),
    );

  /**
   * How long a signal gives the live session to answer a probe, or undefined when the signal does
   * not question the connection. An offline report never probes: the lease rides the spell out,
   * and the network's return probes it.
   */
  const probeTimeoutFor = (
    next: SupervisorSignal,
    coveringOfflineSpell: boolean,
  ): Duration.Input | undefined => {
    switch (next._tag) {
      case "RetryRequested":
        return QUICK_CONNECTION_PROBE_TIMEOUT;
      case "NetworkChanged":
        return next.network !== "offline" && coveringOfflineSpell
          ? QUICK_CONNECTION_PROBE_TIMEOUT
          : undefined;
      case "Wakeup":
        if (next.reason === "application-active") return CONNECTION_PROBE_TIMEOUT;
        return next.reason === "application-active-probe"
          ? QUICK_CONNECTION_PROBE_TIMEOUT
          : undefined;
      case "ConnectRequested":
      case "DisconnectRequested":
      case "CredentialRotated":
      case "StreamDefect":
        return undefined;
    }
  };

  /** The probe a return to the app sends, which allows a busy Mate its longer answer. */
  const isReturnProbe = (next: SupervisorSignal) =>
    next._tag === "Wakeup" && next.reason === "application-active";

  /**
   * Watches a connected lease until it must end, and returns whether to restart the retry
   * ladder. Returning to the app, an explicit retry and the network's return after an offline
   * spell probe the live session instead of replacing it, so a healthy socket is never torn down;
   * a probe that fails or runs out of time is a dead transport, and the reconnect skips the first
   * backoff rung. Only a long mobile resume replaces the session without a probe.
   *
   * An offline spell keeps the lease: a socket a short drop left alive answers the probe the
   * network's return sends, and the Mate is back without a new socket — each of which waits its
   * turn for the browser's one connecting slot. A socket the drop killed closes by itself or fails
   * that probe, and is replaced at once.
   */
  const monitorConnectedLease = Effect.fnUntraced(function* (
    lease: ConnectionDriver.EnvironmentConnectionLease,
  ) {
    /** The live state an offline spell covered: the face shows offline, never a live link. */
    const spell: { covered: SupervisorConnectionState | null } = { covered: null };
    // A probe answers an explicit retry here, so the retry must not also reset
    // the backoff of a later, unrelated failure.
    const takeSignal = Queue.take(signals).pipe(
      Effect.tap((next) =>
        next._tag === "RetryRequested" ? Ref.set(resetRetryState, false) : Effect.void,
      ),
    );
    /**
     * Applies a signal whatever the socket's health: "reset" ends the lease and restarts the
     * retry ladder, "end" ends it, undefined keeps it. An offline report covers the live face.
     */
    const settle = Effect.fnUntraced(function* (next: SupervisorSignal) {
      switch (next._tag) {
        case "DisconnectRequested":
        // The live socket is authorized as the replaced credential's holder.
        case "CredentialRotated":
          return "end" as const;
        case "StreamDefect":
          if (next.session === lease.session) return yield* streamDefect();
          return undefined;
        case "NetworkChanged":
          if (next.network === "offline") {
            const current = yield* SubscriptionRef.get(state);
            spell.covered ??= current;
            yield* setState({
              ...current,
              network: "offline",
              phase: "offline",
              stage: null,
              retryAt: null,
            });
          }
          return undefined;
        case "Wakeup":
          if (next.reason === "application-active-reconnect") {
            // Mobile operating systems often kill a suspended socket without a
            // close event. A probe would show a dead socket as live until it
            // times out, so a long background resume replaces the session at once.
            return "reset" as const;
          }
          if (next.reason === "credentials-changed" && target._tag === "RelayConnectionTarget") {
            yield* logManagedRelayAccountChange;
            return "end" as const;
          }
          return undefined;
        case "ConnectRequested":
        case "RetryRequested":
          return undefined;
      }
    });

    for (;;) {
      const next = yield* takeSignal;
      const end = yield* settle(next);
      if (end !== undefined) return end === "reset";
      const probeTimeout = probeTimeoutFor(next, spell.covered !== null);
      if (probeTimeout === undefined) continue;

      yield* Ref.set(probeUnanswered, true);
      let probe = yield* Effect.forkChild(lease.session.probe);
      // A busy Mate can miss the return-to-the-tab probe while its socket is healthy, as when it
      // sends a long catch-up the answer queues behind. The first miss asks again; only the second
      // replaces the session. A dead socket does not wait for it: three unanswered pings close it.
      let toleratesMiss = isReturnProbe(next);
      // Monotonic nanoseconds, so a wall-clock correction cannot move the deadline.
      let deadline = (yield* Clock.monotonicTimeNanos) + Duration.toNanosUnsafe(probeTimeout);
      let answered = false;
      for (;;) {
        const remaining = deadline - (yield* Clock.monotonicTimeNanos);
        const probeEvent = yield* Effect.raceAllFirst([
          Fiber.await(probe).pipe(
            Effect.map((exit) => ({ _tag: "ProbeCompleted" as const, exit })),
          ),
          takeSignal.pipe(Effect.map((signal) => ({ _tag: "Signal" as const, signal }))),
          Effect.sleep(Duration.nanos(remaining > 0n ? remaining : 0n)).pipe(
            Effect.as({ _tag: "TimedOut" as const }),
          ),
        ]);
        if (probeEvent._tag === "TimedOut") {
          yield* Fiber.interrupt(probe);
          if (toleratesMiss) {
            toleratesMiss = false;
            probe = yield* Effect.forkChild(lease.session.probe);
            deadline = (yield* Clock.monotonicTimeNanos) + Duration.toNanosUnsafe(probeTimeout);
            continue;
          }
          return yield* new ConnectionTransientError({
            reason: "timeout",
            detail: `${target.label} did not respond to a connection health check.`,
          });
        }
        if (probeEvent._tag === "ProbeCompleted") {
          if (Exit.isSuccess(probeEvent.exit)) {
            yield* Ref.set(probeUnanswered, false);
          }
          yield* probeEvent.exit;
          answered = true;
          break;
        }
        const endDuringProbe = yield* settle(probeEvent.signal).pipe(
          Effect.tapCause(() => Fiber.interrupt(probe)),
        );
        if (endDuringProbe !== undefined) {
          yield* Fiber.interrupt(probe);
          return endDuringProbe === "reset";
        }
        if (
          probeEvent.signal._tag === "NetworkChanged" &&
          probeEvent.signal.network === "offline"
        ) {
          // A probe sent into an offline spell says nothing of the socket: the
          // network's return sends another.
          yield* Fiber.interrupt(probe);
          yield* Ref.set(probeUnanswered, false);
          break;
        }
        // A retry, or the network's return, during a slower probe wants its
        // quicker answer, so it shortens the running probe.
        const signalTimeout = probeTimeoutFor(probeEvent.signal, spell.covered !== null);
        if (signalTimeout !== undefined) {
          // A retry or the network's return wants a definite answer.
          if (!isReturnProbe(probeEvent.signal)) toleratesMiss = false;
          const signalDeadline =
            (yield* Clock.monotonicTimeNanos) + Duration.toNanosUnsafe(signalTimeout);
          if (signalDeadline < deadline) deadline = signalDeadline;
        }
      }
      // The socket answered a probe with the network back: the face is live again at once.
      const network = (yield* Ref.get(intent)).network;
      if (answered && spell.covered !== null && network !== "offline") {
        yield* setState({ ...spell.covered, network });
        spell.covered = null;
      }
    }
  });

  const waitForAuthorizationDeadline = Effect.fnUntraced(function* (
    preparedConnection: PreparedConnection,
    skewMs: number,
  ) {
    const authorization = preparedConnection.httpAuthorization;
    if (authorization?._tag !== "Dpop") {
      return yield* Effect.never;
    }
    const now = yield* Clock.currentTimeMillis;
    yield* Effect.sleep(Math.max(0, authorization.expiresAtEpochMs - now - skewMs));
  });

  const waitForActiveCompletion = Effect.fnUntraced(function* (active: ScopedConnection) {
    const exit = yield* Effect.exit(
      Effect.raceAllFirst([
        active.lease.session.closed.pipe(
          Effect.mapError((error): TracedAttemptFailure => ({
            error,
            attemptSpan: active.attemptSpan,
          })),
        ),
        monitorConnectedLease(active.lease).pipe(
          Effect.mapError((error): TracedAttemptFailure => ({
            error,
            attemptSpan: active.attemptSpan,
          })),
        ),
      ]),
    );
    return { _tag: "ActiveCompleted", exit } satisfies ConnectedLeaseEvent;
  });

  const prepareReplacement = Effect.fnUntraced(function* (
    active: ScopedConnection,
    generation: number,
  ) {
    yield* waitForAuthorizationDeadline(active.lease.prepared, DPOP_ACCESS_TOKEN_REFRESH_SKEW_MS);
    yield* Effect.logDebug(
      "Preparing a replacement environment connection before its DPoP token expires.",
    );

    let failureCount = 0;
    for (;;) {
      yield* SubscriptionRef.set(setup, { stage: 0, queued: false });
      const candidate = yield* forkScopedTracedConnection(
        failureCount + 1,
        generation,
        null,
        Option.none(),
        false,
      );
      const replacement = yield* Effect.raceAllFirst([
        Fiber.await(candidate.fiber).pipe(
          Effect.map((exit): ReplacementPreparationEvent => ({ _tag: "Completed", exit })),
        ),
        waitForAuthorizationDeadline(active.lease.prepared, 0).pipe(
          Effect.as<ReplacementPreparationEvent>({ _tag: "AuthorizationExpired" }),
        ),
        setupTimeout.pipe(Effect.as<ReplacementPreparationEvent>({ _tag: "TimedOut" })),
      ]);

      if (replacement._tag !== "Completed") {
        yield* Fiber.interrupt(candidate.fiber);
        yield* Fiber.await(candidate.fiber);
        yield* Scope.close(candidate.scope, Exit.void).pipe(Effect.ignore);
      } else if (Exit.isFailure(replacement.exit)) {
        yield* Scope.close(candidate.scope, Exit.void).pipe(Effect.ignore);
      }
      if (replacement._tag === "AuthorizationExpired") {
        return Option.none<ScopedConnection>();
      }
      if (replacement._tag === "Completed" && Exit.isSuccess(replacement.exit)) {
        return Option.some(replacement.exit.value);
      }

      let replacementError: ConnectionTransientError;
      if (replacement._tag === "Completed") {
        if (Exit.isSuccess(replacement.exit)) {
          return yield* Effect.die("A successful replacement was not installed.");
        }
        const failure = Cause.findErrorOption(replacement.exit.cause);
        if (Option.isNone(failure) || failure.value.error._tag === "ConnectionBlockedError") {
          return yield* Effect.failCause(replacement.exit.cause);
        }
        replacementError = failure.value.error;
      } else {
        replacementError = new ConnectionTransientError({
          reason: "timeout",
          detail: `${target.label} did not respond during connection setup.`,
        });
      }

      const retryDelay = retryDelayMs(failureCount, yield* Random.next);
      failureCount += 1;
      yield* Effect.logWarning(
        "Could not prepare a replacement environment connection; keeping the active connection.",
      ).pipe(
        Effect.annotateLogs({
          "authorization.refresh.retry_delay_ms": retryDelay,
          ...safeErrorLogAttributes(replacementError),
        }),
      );
      const retryBeforeExpiry = yield* Effect.raceFirst(
        Effect.sleep(retryDelay).pipe(Effect.as(true)),
        waitForAuthorizationDeadline(active.lease.prepared, 0).pipe(Effect.as(false)),
      );
      if (!retryBeforeExpiry) {
        return Option.none<ScopedConnection>();
      }
    }
  });

  // A live session ending is otherwise invisible in the client trace, so record
  // why, and how long it lasted, as its own root span.
  const recordConnectionLost = Effect.fnUntraced(function* (
    outcome: AttemptOutcome,
    connectedAt: number,
  ) {
    if (outcome._tag !== "Failure") return outcome;
    const connectedForMs = (yield* Clock.currentTimeMillis) - connectedAt;
    yield* Effect.void.pipe(
      Effect.withSpan("EnvironmentSupervisor.connectionLost", {
        root: true,
        attributes: {
          "environment.id": target.environmentId,
          "environment.label": target.label,
          "environment.target.kind": target._tag,
          "connection.connected_ms": connectedForMs,
          "connection.failure.reason": outcome.failure.error.reason,
          "connection.failure.detail": outcome.failure.error.detail,
        },
      }),
    );
    return outcome;
  });

  /** Advanced as sessions go live; kept across the loop's restarts, so no two sessions share one. */
  let generation = 0;

  /** Logs a failure no part of the loop expected: a defect, or an interruption from inside. */
  const logUnexpected = (failed: "attempt" | "loop" | "listener", cause: Cause.Cause<unknown>) => {
    const died = cause.reasons.find(Cause.isDieReason);
    return Effect.logError(
      `Connection ${failed} failed with an unexpected ${died ? "defect" : "interruption"}.`,
    ).pipe(
      Effect.annotateLogs({
        "environment.id": target.environmentId,
        "environment.label": target.label,
        "cause.reason_count": cause.reasons.length,
        ...(died ? safeErrorLogAttributes(died.defect) : {}),
      }),
    );
  };

  /**
   * Set as the supervisor's scope begins to close, before its fibers are interrupted: from then
   * on a failure in the loop or a listener is that shutdown, never one to recover from.
   */
  let closing = false;

  const runAttempt = Effect.fnUntraced(function* (
    attempt: number,
    previousGeneration: number,
    lastFailure: ConnectionAttemptError | null,
    pendingRetry: Option.Option<PendingRetryTrace>,
    ignoreOffline: boolean,
  ) {
    const initialGeneration = previousGeneration + 1;
    yield* SubscriptionRef.set(prepared, Option.none());
    yield* SubscriptionRef.set(setup, { stage: 0, queued: false });
    const initial = yield* forkScopedTracedConnection(
      attempt,
      initialGeneration,
      lastFailure,
      pendingRetry,
      true,
    );
    const establishment = yield* Effect.raceAllFirst([
      Fiber.await(initial.fiber).pipe(
        Effect.map((exit): EstablishmentEvent => ({
          _tag: "Completed",
          exit,
        })),
      ),
      waitForEstablishmentInterrupt(ignoreOffline).pipe(
        Effect.map((resetRetry): EstablishmentEvent => ({
          _tag: "Interrupted",
          resetRetry,
        })),
      ),
      setupTimeout.pipe(Effect.as<EstablishmentEvent>({ _tag: "TimedOut" })),
    ]);

    if (establishment._tag !== "Completed") {
      yield* Fiber.interrupt(initial.fiber);
      yield* Fiber.await(initial.fiber);
      yield* Scope.close(initial.scope, Exit.void).pipe(Effect.ignore);
    } else if (Exit.isFailure(establishment.exit)) {
      yield* Scope.close(initial.scope, Exit.void).pipe(Effect.ignore);
    }
    if (establishment._tag === "Interrupted") {
      return {
        _tag: "Interrupted",
        established: false,
        generation: previousGeneration,
        stable: false,
        resetRetry: establishment.resetRetry,
        longResume: establishment.resetRetry,
      } satisfies AttemptOutcome;
    }
    if (establishment._tag === "TimedOut") {
      return {
        _tag: "Failure",
        established: false,
        generation: previousGeneration,
        stable: false,
        failure: {
          error: new ConnectionTransientError({
            reason: "timeout",
            detail: `${target.label} did not respond during connection setup.`,
          }),
          attemptSpan: Option.none(),
        },
      } satisfies AttemptOutcome;
    }
    if (Exit.isFailure(establishment.exit)) {
      if (!establishment.exit.cause.reasons.some(Cause.isFailReason))
        yield* logUnexpected("attempt", establishment.exit.cause);
      return failureFromExit(target, establishment.exit, false, previousGeneration, false);
    }

    const currentIntent = yield* Ref.get(intent);
    if (!currentIntent.desired || (currentIntent.network === "offline" && !ignoreOffline)) {
      return {
        _tag: "Interrupted",
        established: false,
        generation: previousGeneration,
        stable: false,
        resetRetry: false,
      } satisfies AttemptOutcome;
    }

    const connectedAt = yield* Clock.currentTimeMillis;
    let active = establishment.exit.value;
    let activeGeneration = initialGeneration;
    yield* SubscriptionRef.set(prepared, Option.some(active.lease.prepared));
    yield* SubscriptionRef.set(session, Option.some(active.lease.session));
    yield* setState({
      desired: true,
      network: currentIntent.network,
      phase: "connected",
      stage: null,
      attempt,
      generation: activeGeneration,
      lastFailure: null,
      retryAt: null,
    });

    for (;;) {
      const connectedEvent = yield* Effect.raceAllFirst([
        waitForActiveCompletion(active),
        Effect.exit(prepareReplacement(active, activeGeneration + 1)).pipe(
          Effect.map((exit): ConnectedLeaseEvent => ({ _tag: "ReplacementCompleted", exit })),
        ),
      ]);
      const stable = (yield* Clock.currentTimeMillis) - connectedAt >= BACKOFF_RESET_AFTER_MS;
      if (connectedEvent._tag === "ActiveCompleted") {
        if (Exit.isSuccess(connectedEvent.exit)) {
          return {
            _tag: "Interrupted",
            established: true,
            generation: activeGeneration,
            stable,
            resetRetry: connectedEvent.exit.value,
            longResume: connectedEvent.exit.value,
          } satisfies AttemptOutcome;
        }
        return yield* recordConnectionLost(
          failureFromExit(target, connectedEvent.exit, true, activeGeneration, stable),
          connectedAt,
        );
      }
      if (Exit.isFailure(connectedEvent.exit)) {
        return yield* recordConnectionLost(
          failureFromExit(target, connectedEvent.exit, true, activeGeneration, stable),
          connectedAt,
        );
      }
      if (Option.isNone(connectedEvent.exit.value)) {
        return {
          _tag: "Interrupted",
          established: true,
          generation: activeGeneration,
          stable,
          resetRetry: true,
        } satisfies AttemptOutcome;
      }

      const candidate = connectedEvent.exit.value.value;
      const replacementIntent = yield* Ref.get(intent);
      if (!replacementIntent.desired || replacementIntent.network === "offline") {
        yield* Scope.close(candidate.scope, Exit.void).pipe(Effect.ignore);
        return {
          _tag: "Interrupted",
          established: true,
          generation: activeGeneration,
          stable,
          resetRetry: false,
        } satisfies AttemptOutcome;
      }

      const previous = active;
      yield* Effect.uninterruptible(
        Effect.gen(function* () {
          active = candidate;
          activeGeneration += 1;
          // A probe of the replaced lease asked nothing of this one.
          yield* Ref.set(probeUnanswered, false);
          yield* SubscriptionRef.set(prepared, Option.some(active.lease.prepared));
          yield* SubscriptionRef.set(session, Option.some(active.lease.session));
          yield* setState({
            desired: true,
            network: replacementIntent.network,
            phase: "connected",
            stage: null,
            attempt: 1,
            generation: activeGeneration,
            lastFailure: null,
            retryAt: null,
          });
          yield* Scope.close(previous.scope, Exit.void).pipe(Effect.ignore);
        }),
      );
    }
  }, Effect.ensuring(clearLease));

  const waitForRetrySignal = Effect.fnUntraced(function* (delayMs: number) {
    // @effect-diagnostics-next-line raceFirstWithSleepToTimeout:off - the sleep is the retry delay (false), not a timeout around the signal loop
    return yield* Effect.raceFirst(
      Effect.sleep(delayMs).pipe(Effect.as(false)),
      Effect.gen(function* () {
        for (;;) {
          const next = yield* Queue.take(signals);
          switch (next._tag) {
            case "Wakeup":
              return ConnectionWakeups.isApplicationActiveWakeup(next.reason);
            case "ConnectRequested":
            case "DisconnectRequested":
            case "RetryRequested":
            case "CredentialRotated":
            case "NetworkChanged":
              return false;
            case "StreamDefect":
              // A defect of a lease already gone.
              break;
          }
        }
      }),
    );
  });

  const waitForSignal = Effect.gen(function* () {
    for (;;) {
      const next = yield* Queue.take(signals);
      // A defect of a lease already gone asks for nothing.
      if (next._tag === "StreamDefect") continue;
      return next._tag === "Wakeup" && ConnectionWakeups.isApplicationActiveWakeup(next.reason);
    }
  });

  /**
   * A stored bearer its server refused stays refused — expired, revoked or unknown, the answer
   * is final for that token — and only its owner can replace it: the door's rotation, which
   * retries the link, or a disconnect. A wake or the network coming back changes nothing, so it
   * never sends the dead bearer again (a tab left open past its sessions' day did so on every
   * wake, to every Mate at once).
   */
  const holdsUntilReplaced = (error: ConnectionBlockedError) =>
    target._tag === "BearerConnectionTarget" && error.reason === "authentication";

  const waitForReplacement = Effect.gen(function* () {
    for (;;) {
      const next = yield* Queue.take(signals);
      switch (next._tag) {
        case "ConnectRequested":
        case "DisconnectRequested":
        case "RetryRequested":
        case "CredentialRotated":
          return false;
        case "NetworkChanged":
        case "Wakeup":
        case "StreamDefect":
          break;
      }
    }
  });

  const run = Effect.fnUntraced(function* () {
    let failureCount = 0;
    let latestFailure: ConnectionAttemptError | null = null;
    let pendingRetry = Option.none<PendingRetryTrace>();
    /**
     * The one attempt since the ladder last reset made without a wait was already made: after a
     * link that was up ended, or a Mate's `4401` took back its ticket.
     */
    let askedAtOnce = false;
    const resetRetryLadder = () => {
      failureCount = 0;
      pendingRetry = Option.none();
      askedAtOnce = false;
    };
    // Set after a long resume ends an attempt or a session. The fresh attempt
    // runs even while the network reports offline: the report is often wrong,
    // and the replaced session must not leave the client offline. A relay token
    // running out also restarts the ladder but is no resume: it waits for the network.
    let replacing = false;

    for (;;) {
      const retryRequested: boolean = yield* Ref.getAndSet(resetRetryState, false);
      if (retryRequested) {
        resetRetryLadder();
        latestFailure = null;
      }
      const currentIntent = yield* Ref.get(intent);
      if (!currentIntent.desired) {
        resetRetryLadder();
        latestFailure = null;
        yield* Ref.set(attempted, false);
        yield* clearLease;
        yield* setState(availableState(currentIntent, generation));
        yield* waitForSignal;
        continue;
      }
      // The platform's offline report can stay wrong after the network is back, so the person's
      // Reconnect still tries instead of waiting for the report to change.
      const ignoreOffline: boolean = replacing || retryRequested;
      if (currentIntent.network === "offline" && !ignoreOffline) {
        yield* clearLease;
        yield* setState(offlineState(currentIntent, generation, failureCount + 1, latestFailure));
        const applicationActivated = yield* waitForSignal;
        if (applicationActivated) {
          resetRetryLadder();
        }
        continue;
      }

      const attempt = failureCount + 1;
      const attemptCredentialGeneration = yield* credentialGeneration;
      const outcome: AttemptOutcome = yield* Effect.scoped(
        runAttempt(attempt, generation, latestFailure, pendingRetry, ignoreOffline),
      ).pipe(
        // A defect anywhere in the attempt (its lease, a replacement, closing its scope) is a
        // failed attempt on the ladder, never the end of the loop. The published state holds
        // the newest generation it reached.
        Effect.catchCause((cause) =>
          closing
            ? Effect.failCause(cause)
            : Effect.gen(function* () {
                yield* logUnexpected("attempt", cause);
                const reached = Math.max(
                  generation,
                  (yield* SubscriptionRef.get(state)).generation,
                );
                return failureFromExit(target, Exit.failCause(cause), false, reached, false);
              }),
        ),
      );
      replacing = false;
      // Consumed on every iteration so a stale marker can never leak into a
      // later, unrelated failure.
      const failedProbe = yield* Ref.getAndSet(probeUnanswered, false);
      generation = outcome.generation;
      if (outcome.established) {
        if (outcome.stable) {
          resetRetryLadder();
          latestFailure = null;
        }
      }
      if (outcome._tag === "Interrupted") {
        if (outcome.resetRetry) {
          resetRetryLadder();
          replacing = outcome.longResume === true;
        }
        continue;
      }

      const attemptSpan: Option.Option<Tracer.Span> = outcome.failure.attemptSpan;
      const error: ConnectionAttemptError = outcome.failure.error;
      latestFailure = error;
      if (error._tag === "ConnectionBlockedError") {
        // The credential this attempt presented was replaced while it was in
        // flight, so the block answers one that is gone. Published, it would
        // read as a rejection of the new one. The replacement's retry signal
        // re-attempts with the new credential.
        if ((yield* credentialGeneration) === attemptCredentialGeneration) {
          const blockedIntent = yield* Ref.get(intent);
          yield* setState({
            desired: blockedIntent.desired,
            network: blockedIntent.network,
            phase: "blocked",
            stage: null,
            attempt,
            generation,
            lastFailure: error,
            retryAt: null,
          });
        }
        const applicationActivated = yield* holdsUntilReplaced(error)
          ? waitForReplacement
          : waitForSignal;
        if (applicationActivated) {
          resetRetryLadder();
        }
        continue;
      }

      if ((yield* Ref.get(intent)).network === "offline") {
        // A lease kept through an offline spell that died meanwhile: the network's return, not a
        // backoff, starts the next attempt.
        continue;
      }

      if (failedProbe) {
        // A probe found a dead transport, or the transport closed while a probe
        // waited for an answer (the user returned to the app, asked to retry,
        // or the network came back), so reconnect immediately instead of
        // sleeping the first backoff rung. Only this first attempt skips the
        // ladder; if it fails too, normal backoff resumes.
        resetRetryLadder();
        yield* setState(connectingState(yield* Ref.get(intent), generation, 1, error));
        continue;
      }

      // A link that was up and ended, or a Mate's `4401` taking back its ticket, says nothing of
      // the next attempt: it is made without a wait, once since the ladder last reset, and what HQ
      // or the Mate answers decides. A second such end in a row is on the ladder.
      const asksAtOnce =
        (outcome.established || error.reason === "mate-access-ended") && !askedAtOnce;
      if (asksAtOnce) askedAtOnce = true;
      else failureCount += 1;
      const delayMs = asksAtOnce
        ? 0
        : target._tag === "ZeropsMateConnectionTarget"
          ? reconnectWaitMs(failureCount, presence.onScreen(target.environmentId))
          : retryDelayMs(failureCount - 1, yield* Random.next);
      pendingRetry = Option.map(attemptSpan, (previousAttempt) => ({
        previousAttempt,
        failureCount,
        delayMs,
        reason: error.reason,
      }));
      const failedIntent = yield* Ref.get(intent);
      yield* setState({
        desired: failedIntent.desired,
        network: failedIntent.network,
        phase: "backoff",
        stage: null,
        attempt,
        generation,
        lastFailure: error,
        retryAt: (yield* Clock.currentTimeMillis) + delayMs,
      });
      let applicationActivated = yield* waitForRetrySignal(delayMs);
      // A hidden tab asks a Mate for no ticket: the wait holds until the tab is seen again, and
      // names no time for a try that is not timed.
      while (
        !applicationActivated &&
        target._tag === "ZeropsMateConnectionTarget" &&
        presence.hidden()
      ) {
        const held = yield* SubscriptionRef.get(state);
        if (held.retryAt !== null) yield* setState({ ...held, retryAt: null });
        applicationActivated = yield* waitForSignal;
      }
      if (applicationActivated) {
        resetRetryLadder();
      }
    }
  });

  // Registered before the fibers below, so closing the scope interrupts them before the queue
  // they wait on shuts down: a loop still running then would take the shutdown for a failure.
  yield* Effect.addFinalizer(() => Queue.shutdown(signals).pipe(Effect.andThen(clearLease)));

  /**
   * A background listener that fails is logged and started again after a second, never left
   * ended: a network listener gone for good would never hear the network return.
   */
  const keepListening = (listener: Effect.Effect<void>, onRestart: Effect.Effect<void>) =>
    Effect.gen(function* () {
      let current = listener;
      for (;;) {
        const exit = yield* Effect.exit(current);
        if (Exit.isSuccess(exit) || closing) return yield* exit;
        yield* logUnexpected("listener", exit.cause);
        yield* Effect.sleep(RETRY_BASE_DELAY_MS);
        current = onRestart.pipe(Effect.andThen(listener));
      }
    }).pipe(Effect.forkScoped);

  const applyNetwork = (network: NetworkStatus) =>
    Ref.modify(intent, (current) =>
      current.network === network ? [false, current] : ([true, { ...current, network }] as const),
    ).pipe(
      Effect.flatMap((changed) =>
        changed ? signal({ _tag: "NetworkChanged", network }) : Effect.void,
      ),
    );
  // A restarted network listener reads the status first: it may have changed meanwhile.
  yield* keepListening(
    connectivity.changes.pipe(Stream.runForEach(applyNetwork)),
    connectivity.status.pipe(Effect.flatMap(applyNetwork)),
  );
  yield* keepListening(
    wakeups.changes.pipe(
      Stream.runForEach((reason) =>
        Effect.gen(function* () {
          // Visibility releases a Mate's pending retry even after a short tab switch. Healthy
          // sockets and definitive refusals still wait for their existing recovery signals.
          if (
            reason === "application-visible" &&
            (target._tag !== "ZeropsMateConnectionTarget" ||
              (yield* SubscriptionRef.get(state)).phase !== "backoff")
          )
            return;
          yield* signal({ _tag: "Wakeup", reason });
        }),
      ),
    ),
    Effect.void,
  );
  // A loop that failed outside an attempt starts again with its ladder forgotten, so it says so
  // and waits out the ladder's ceiling unless a signal (Reconnect, the network, a return) comes
  // first. The lease it held is cleared: no session outlives the loop that watched it.
  yield* run().pipe(
    Effect.catchCause((cause) =>
      closing
        ? Effect.failCause(cause)
        : Effect.gen(function* () {
            yield* logUnexpected("loop", cause);
            yield* clearLease;
            generation = Math.max(generation, (yield* SubscriptionRef.get(state)).generation);
            const currentIntent = yield* Ref.get(intent);
            const lastFailure = new ConnectionTransientError({
              reason: "transport",
              detail: `${target.label} connection failed unexpectedly.`,
            });
            yield* setState(
              !currentIntent.desired
                ? availableState(currentIntent, generation)
                : currentIntent.network === "offline"
                  ? offlineState(currentIntent, generation, 1, lastFailure)
                  : {
                      desired: true,
                      network: currentIntent.network,
                      phase: "backoff",
                      stage: null,
                      attempt: 1,
                      generation,
                      lastFailure,
                      retryAt: (yield* Clock.currentTimeMillis) + RETRY_MAX_DELAY_MS,
                    },
            );
            yield* waitForRetrySignal(RETRY_MAX_DELAY_MS);
          }),
    ),
    Effect.forever,
    Effect.forkScoped,
  );
  // Registered after the fibers above, so it runs first as the scope closes.
  yield* Effect.addFinalizer(() =>
    Effect.sync(() => {
      closing = true;
    }),
  );

  const connect = Ref.update(intent, (current) => ({
    ...current,
    desired: true,
  })).pipe(
    Effect.andThen(signal({ _tag: "ConnectRequested" })),
    Effect.withSpan("EnvironmentSupervisor.connect"),
  );

  const disconnect = Ref.update(intent, (current) => ({
    ...current,
    desired: false,
  })).pipe(
    Effect.andThen(signal({ _tag: "DisconnectRequested" })),
    Effect.withSpan("EnvironmentSupervisor.disconnect"),
  );

  const retryNow = Ref.set(resetRetryState, true).pipe(
    Effect.andThen(signal({ _tag: "RetryRequested" })),
    Effect.withSpan("EnvironmentSupervisor.retryNow"),
  );

  const credentialRotated = Ref.set(resetRetryState, true).pipe(
    Effect.andThen(signal({ _tag: "CredentialRotated" })),
    Effect.withSpan("EnvironmentSupervisor.credentialRotated"),
  );

  const reportStreamDefect = (defective: RpcSession.RpcSession) =>
    signal({ _tag: "StreamDefect", session: defective }).pipe(
      Effect.withSpan("EnvironmentSupervisor.reportStreamDefect"),
    );

  return EnvironmentSupervisor.of({
    target,
    state,
    session,
    prepared,
    connect,
    disconnect,
    retryNow,
    credentialRotated,
    reportStreamDefect,
  });
});
