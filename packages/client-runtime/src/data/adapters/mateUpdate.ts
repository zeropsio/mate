import {
  EnvironmentAuthorizationError,
  ZeropsMateUpdateError,
  WS_METHODS,
  type EnvironmentId,
  type ExecutionEnvironmentUpdate,
  type ZeropsMateUpdateTarget,
} from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import type { EnvironmentRegistry } from "../../connection/registry.ts";
import { EnvironmentSupervisor } from "../../connection/supervisor.ts";
import { request } from "../../rpc/client.ts";
import { updateAvailabilityScope, updateRequestScope } from "../families/mateUpdate.ts";
import { streamOf, type Row } from "../reducer.ts";
import { readsOfState, type AccountStore } from "../store.ts";
import { STREAM_POLICY, type StreamEvent } from "../streamMachine.ts";
import { makeOperations } from "../operations/coordinator.ts";
import { makeMateUpdateExecutor } from "../operations/executors/mateUpdate.ts";
import {
  updateAnswer,
  updateServer,
  updateVerdict,
  watchLoader,
  type LoaderWatch,
  type MateRestartTarget,
  type MateUpdateTargets,
  type UpdateServer,
} from "../operations/mateUpdate.ts";
import type { Settlement } from "../operations/kind.ts";
import { CONTAINER_CAPS_MS } from "../../zerops/environments/containerMachine.ts";

const isAuthorizationError = Schema.is(EnvironmentAuthorizationError);
const isUpdateError = Schema.is(ZeropsMateUpdateError);

/**
 * How long a press waits for its Mate's link before it is not sent: twice the p90 of an open as
 * measured (15 s), the bound every Mate action's lease waits (`MATE_HOLD_WAIT_MS`).
 */
const MATE_UPDATE_CONNECT_WAIT_MS = 30_000;

/** Waits, bounded, until the held Mate's link is up; a press made outside its view finds it down. */
const linkUp = (waitMs: number) =>
  Effect.gen(function* () {
    const supervisor = yield* EnvironmentSupervisor;
    yield* SubscriptionRef.changes(supervisor.session).pipe(
      Stream.filter(Option.isSome),
      Stream.take(1),
      Stream.runDrain,
      Effect.timeoutOption(waitMs),
    );
  });

export const makeMateUpdateWire = (
  registry: EnvironmentRegistry["Service"],
  options: { readonly connectWaitMs?: number } = {},
) => ({
  // The press's id goes with it: under the release loader it names the loader's request.
  // Under the loader the components the person confirmed go too: the request asks for those alone.
  update: (
    environmentId: EnvironmentId,
    requestId: string,
    targets?: ReadonlyArray<ZeropsMateUpdateTarget>,
  ) =>
    registry.run(
      environmentId,
      linkUp(options.connectWaitMs ?? MATE_UPDATE_CONNECT_WAIT_MS).pipe(
        Effect.andThen(
          request(WS_METHODS.zeropsMateUpdate, {
            request: requestId,
            ...(targets === undefined ? {} : { targets }),
          }).pipe(Effect.timeout(STREAM_POLICY.baselineTimeoutMs)),
        ),
      ),
    ),
  check: (environmentId: EnvironmentId) =>
    registry
      .run(environmentId, request(WS_METHODS.zeropsMateCheckUpdate, {}))
      .pipe(Effect.timeout(STREAM_POLICY.baselineTimeoutMs)),
});
export interface MateUpdateHost {
  readonly update: (
    environmentId: EnvironmentId,
    server: UpdateServer,
    to: string,
    /** The press found that only a container restart gets the Mate current, and what it installs. */
    restart?: MateRestartTarget,
    /** Under the release loader: the components the person confirmed, at their offered versions. */
    targets?: MateUpdateTargets,
  ) => Promise<void>;
  readonly check: (
    environmentId: EnvironmentId,
  ) => Promise<ExecutionEnvironmentUpdate | null | undefined>;
  readonly observe: (environmentId: EnvironmentId, server: UpdateServer | null) => void;
  readonly close: () => void;
}
export function makeMateUpdates(options: {
  readonly store: AccountStore;
  readonly wire: ReturnType<typeof makeMateUpdateWire>;
  readonly isCurrent: () => boolean;
  readonly demand?: (environmentId: EnvironmentId) => () => void;
  readonly makeId: () => string;
  /**
   * Runs `run` after `ms`, answering a cancel: how long a Mate back from its restart may leave
   * its reading unable to say before the press reads unconfirmed. A timer unless a test says.
   */
  readonly after?: (ms: number, run: () => void) => () => void;
}): MateUpdateHost {
  const { store, wire } = options;
  const after =
    options.after ??
    ((ms: number, run: () => void) => {
      const wait = Effect.runFork(Effect.sleep(ms).pipe(Effect.andThen(Effect.sync(run))));
      return () => {
        Effect.runFork(Fiber.interrupt(wait));
      };
    });
  // The press waiting on a reading that can say, by its request: the wait's cancel.
  const unconfirmed = new Map<string, () => void>();
  let closed = false;
  const current = () => !closed && options.isCurrent();
  const signal = (scope: ReturnType<typeof updateAvailabilityScope>, event: StreamEvent) =>
    store.dispatch({
      kind: "stream",
      key: scope,
      event,
      now: Effect.runSync(Clock.currentTimeMillis),
    });
  const publish = (scope: ReturnType<typeof updateAvailabilityScope>, row: Row) => {
    signal(scope, { kind: "demand", demanded: true });
    signal(scope, { kind: "attempt" });
    signal(scope, { kind: "handshake" });
    const generation = streamOf(store.state(), scope).generation;
    store.dispatch({ kind: "baseline-begin", scope, generation });
    store.dispatch({
      kind: "baseline-commit",
      scope,
      generation,
      via: "mate-direct",
      members: [row.id],
      rows: [row],
    });
    signal(scope, { kind: "baseline-committed" });
  };
  const revision = (family: Row["family"], id: string) => {
    const prior = store.state().facts.get(`${family}:${id}`)?.revision;
    return {
      kind: "mate-link" as const,
      sequence: prior?.kind === "mate-link" ? prior.sequence + 1 : 1,
    };
  };
  const observe = (environmentId: string, server: UpdateServer | null) => {
    if (!current()) return;
    const ref = readsOfState(store.state()).fact("mateUpdateRequest", environmentId);
    if (ref.kind !== "known" || ref.value.requestId === null) return;
    const record = store.state().operations.get(ref.value.requestId);
    if (
      record?.intent.kind !== "mate-update" ||
      record.receipt?.acceptance.kind === "refused" ||
      (record.receipt !== null && record.receipt.outcome.kind !== "pending")
    )
      return;
    // What it saw of the loader since the press, from its first sight on (`watchLoader`).
    const loader = server?.update?.loader;
    const watch =
      loader === undefined
        ? loaderWatches.get(record.requestId)
        : watchLoader(loaderWatches.get(record.requestId), record.requestId, loader);
    if (watch !== undefined) loaderWatches.set(record.requestId, watch);
    // While the send is pending, a different version may predate this press. Owner
    // acceptance, or a lost answer, is needed before its return can settle the receipt.
    if (
      record.receipt === null &&
      record.submission !== "uncertain" &&
      record.submission !== "uncertain-unasked"
    )
      return;
    const answer = record.receipt === null ? undefined : updateAnswer(record.receipt);
    const verdict = updateVerdict(
      { ...record.intent, requestId: record.requestId },
      server,
      answer,
      watch,
    );
    if (verdict === null) return;
    if (verdict === "unconfirmed") {
      // Back, but its reading cannot say yet: bounded by the restart's own wait, never forever.
      if (!unconfirmed.has(record.requestId))
        unconfirmed.set(
          record.requestId,
          after(CONTAINER_CAPS_MS.restarting, () => {
            unconfirmed.delete(record.requestId);
            const now = store.state().operations.get(record.requestId);
            if (now?.receipt !== null && now?.receipt.outcome.kind !== "pending") return;
            settle(record.requestId, server!.serverVersion, {
              kind: "failed",
              reason: "This Mate came back, but couldn't confirm the update.",
            });
          }),
        );
      return;
    }
    unconfirmed.get(record.requestId)?.();
    unconfirmed.delete(record.requestId);
    settle(record.requestId, server!.serverVersion, verdict);
  };
  const loaderWatches = new Map<string, LoaderWatch>();
  const settle = (requestId: string, version: string, end: Settlement) => {
    loaderWatches.delete(requestId);
    store.dispatch({
      kind: "operation-receipt",
      receipt: {
        requestId,
        operationId: requestId,
        executor: "mate",
        affected: [],
        handles: [],
        acceptance: {
          kind: "accepted",
          result: { alreadyCurrent: false, version },
        },
        outcome:
          end.kind === "failed"
            ? { kind: "failed", evidence: end.reason }
            : { kind: "succeeded", evidence: `Mate returned on ${version}.` },
      },
    });
  };
  const demands = new Map<string, () => void>();
  const stop = store.subscribe(() => {
    const reads = readsOfState(store.state());
    for (const environmentId of reads.index("mateUpdateRequests", "all"))
      observe(environmentId, updateServer(reads, environmentId));
    for (const [requestId, release] of demands) {
      const record = store.state().operations.get(requestId);
      if (
        record?.receipt !== null &&
        record?.receipt !== undefined &&
        (record.receipt.acceptance.kind === "refused" || record.receipt.outcome.kind !== "pending")
      ) {
        demands.delete(requestId);
        release();
      }
    }
  });
  const operations = makeOperations({
    store,
    makeId: options.makeId,
    executors: { mate: makeMateUpdateExecutor({ call: wire.update, isCurrent: current }) },
  });
  const checks = new Map<EnvironmentId, Promise<ExecutionEnvironmentUpdate | null | undefined>>();
  return {
    observe,
    async update(environmentId, server, to, restart, targets) {
      if (!current()) return;
      const previous = readsOfState(store.state()).fact("mateUpdateRequest", environmentId);
      if (previous.kind === "known" && previous.value.requestId !== null) {
        const record = store.state().operations.get(previous.value.requestId);
        if (
          record === undefined ||
          (record.receipt?.acceptance.kind !== "refused" &&
            (record.receipt === null || record.receipt.outcome.kind === "pending"))
        )
          return;
      }
      if (checks.has(environmentId)) return;
      const requestId = options.makeId();
      publish(updateRequestScope(environmentId), {
        family: "mateUpdateRequest",
        id: environmentId,
        value: { requestId },
        revision: revision("mateUpdateRequest", environmentId),
      });
      // Observation starts before the call: the restart may lose the answer entirely.
      if (options.demand !== undefined) demands.set(requestId, options.demand(environmentId));
      await Effect.runPromise(
        operations.submit(
          {
            kind: "mate-update",
            environmentId,
            from: server.serverVersion,
            bootId: server.bootId,
            to,
            pressedAt: Effect.runSync(Clock.currentTimeMillis),
            ...(restart === undefined ? {} : { restart }),
            ...(targets === undefined ? {} : { targets }),
          },
          requestId,
        ),
      );
    },
    check(environmentId) {
      if (!current()) return Promise.resolve(undefined);
      const prior = checks.get(environmentId);
      if (prior !== undefined) return prior;
      const latest = readsOfState(store.state()).fact("mateUpdateRequest", environmentId);
      if (latest.kind === "known" && latest.value.requestId !== null) {
        const record = store.state().operations.get(latest.value.requestId);
        if (
          record === undefined ||
          record.receipt === null ||
          record.receipt.outcome.kind === "pending"
        )
          return Promise.resolve(undefined);
        publish(updateRequestScope(environmentId), {
          family: "mateUpdateRequest",
          id: environmentId,
          value: { requestId: null },
          revision: revision("mateUpdateRequest", environmentId),
        });
      }
      const scope = updateAvailabilityScope(environmentId);
      signal(scope, { kind: "demand", demanded: true });
      signal(scope, { kind: "manual-retry" });
      signal(scope, { kind: "handshake" });
      const read = Effect.runPromise(
        wire.check(environmentId).pipe(
          Effect.matchCause({
            onFailure: (cause) => {
              if (!current()) return undefined;
              const error = Cause.squash(cause);
              const authoritative = isAuthorizationError(error);
              signal(scope, {
                kind: "fault",
                jitter: 0,
                fault: {
                  outcome: authoritative
                    ? "authoritative-denial"
                    : isUpdateError(error)
                      ? "definitive-refusal"
                      : "transient",
                  message:
                    error instanceof Error && !/SocketCloseError|1006/.test(error.message)
                      ? error.message
                      : "This Mate is not reachable right now. Check the connection again.",
                },
              });
              if (authoritative)
                store.dispatch({
                  kind: "access",
                  family: "mateUpdateAvailability",
                  id: environmentId,
                  access: "denied",
                });
              return undefined;
            },
            onSuccess: (value) => {
              if (!current()) return undefined;
              publish(scope, {
                family: "mateUpdateAvailability",
                id: environmentId,
                value,
                revision: revision("mateUpdateAvailability", environmentId),
              });
              return value;
            },
          }),
        ),
      ).finally(() => checks.delete(environmentId));
      checks.set(environmentId, read);
      return read;
    },
    close() {
      closed = true;
      stop();
      for (const cancel of unconfirmed.values()) cancel();
      unconfirmed.clear();
      for (const release of demands.values()) release();
      demands.clear();
    },
  };
}
