import * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Ref from "effect/Ref";
import * as Schedule from "effect/Schedule";
import * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import * as SynchronizedRef from "effect/SynchronizedRef";
import type {
  GitStatusError,
  VcsStatusInput,
  VcsStatusLocalResult,
  VcsStatusRemoteResult,
  VcsStatusResult,
  VcsStatusStreamEvent,
  VcsStatusSubscriptionInput,
} from "@t3tools/contracts";
import { mergeGitStatusParts } from "@t3tools/shared/git";

import * as BackgroundPolicy from "../background/BackgroundPolicy.ts";
import * as GitCheckout from "../git/GitCheckout.ts";

const DEFAULT_VCS_STATUS_REFRESH_INTERVAL = Duration.seconds(30);
const VCS_STATUS_REFRESH_FAILURE_BASE_DELAY = Duration.seconds(30);
const VCS_STATUS_REFRESH_FAILURE_MAX_DELAY = Duration.minutes(15);
// Paths whose status is kept, the most recently read first to stay: worktrees come and go over a
// Mate's life, and each kept status holds its changed-file list.
const VCS_STATUS_CACHE_CAPACITY = 256;
const MAX_FAILURE_DIAGNOSTIC_VALUES = 8;
const MAX_FAILURE_DIAGNOSTIC_VALUE_LENGTH = 128;

function boundedDiagnosticValue(value: string): string {
  return value.slice(0, MAX_FAILURE_DIAGNOSTIC_VALUE_LENGTH);
}

function diagnosticValueTag(value: unknown): string {
  try {
    if (
      typeof value === "object" &&
      value !== null &&
      "_tag" in value &&
      typeof value._tag === "string"
    ) {
      return boundedDiagnosticValue(value._tag);
    }
    if (value instanceof Error) {
      return boundedDiagnosticValue(value.name);
    }
    return typeof value;
  } catch {
    return "Uninspectable";
  }
}

function diagnosticFailureOperation(value: unknown): string | undefined {
  try {
    if (
      typeof value === "object" &&
      value !== null &&
      "operation" in value &&
      typeof value.operation === "string"
    ) {
      return boundedDiagnosticValue(value.operation);
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function addUniqueDiagnosticValue(values: Array<string>, value: string | undefined): void {
  if (
    value !== undefined &&
    values.length < MAX_FAILURE_DIAGNOSTIC_VALUES &&
    !values.includes(value)
  ) {
    values.push(value);
  }
}

export function remoteRefreshFailureDiagnostics(cause: Cause.Cause<unknown>) {
  const failureTags: Array<string> = [];
  const failureOperations: Array<string> = [];
  const defectTags: Array<string> = [];
  let failureCount = 0;
  let defectCount = 0;
  let interruptionCount = 0;

  for (const reason of cause.reasons) {
    if (Cause.isFailReason(reason)) {
      failureCount += 1;
      addUniqueDiagnosticValue(failureTags, diagnosticValueTag(reason.error));
      addUniqueDiagnosticValue(failureOperations, diagnosticFailureOperation(reason.error));
      continue;
    }
    if (Cause.isDieReason(reason)) {
      defectCount += 1;
      addUniqueDiagnosticValue(defectTags, diagnosticValueTag(reason.defect));
      continue;
    }
    interruptionCount += 1;
  }

  return {
    reasonCount: cause.reasons.length,
    failureCount,
    failureTags,
    failureOperations,
    defectCount,
    defectTags,
    interruptionCount,
  };
}

interface VcsStatusChange {
  readonly cwd: string;
  /** Counts every published change, so a subscriber skips those its snapshot already holds. */
  readonly revision: number;
  readonly event: VcsStatusStreamEvent;
}

interface VcsStatusParts {
  readonly local: VcsStatusLocalResult;
  readonly remote: VcsStatusRemoteResult | null;
}

const MAX_PENDING_CHANGES = 16;

interface PendingChanges {
  readonly recent: ReadonlyArray<VcsStatusChange>;
  readonly droppedRevision: number;
  readonly latest: VcsStatusParts;
}

const applyChange = (latest: VcsStatusParts, event: VcsStatusStreamEvent): VcsStatusParts =>
  event._tag === "snapshot"
    ? { local: event.local, remote: event.remote }
    : event._tag === "localUpdated"
      ? { ...latest, local: event.local }
      : { ...latest, remote: event.remote };

/**
 * A subscriber's changes, its snapshot first. The subscription is drained into a one-slot buffer
 * from the stream's first pull, so a client that stops reading (a frozen tab holds back its acks)
 * keeps at most MAX_PENDING_CHANGES of its checkout's changes and none of another checkout's. A
 * client that keeps up gets every change; one further behind is sent the latest status as one
 * snapshot.
 */
const withBoundedBacklog = (
  changes: Stream.Stream<VcsStatusChange>,
  snapshot: VcsStatusParts,
  snapshotRevision: number,
): Stream.Stream<VcsStatusStreamEvent> =>
  changes.pipe(
    Stream.scan(
      (): PendingChanges => ({ recent: [], droppedRevision: 0, latest: snapshot }),
      (pending, change) => {
        const recent = [...pending.recent, change];
        const dropped = recent.length > MAX_PENDING_CHANGES ? recent.shift() : undefined;
        return {
          recent,
          droppedRevision: dropped?.revision ?? pending.droppedRevision,
          latest: applyChange(pending.latest, change.event),
        };
      },
    ),
    Stream.buffer({ capacity: 1, strategy: "sliding" }),
    Stream.mapAccum(
      (): number | null => null,
      (previousRevision, pending) => {
        const sentRevision = previousRevision ?? snapshotRevision;
        const unsent: ReadonlyArray<VcsStatusStreamEvent> =
          pending.droppedRevision > sentRevision
            ? [{ _tag: "snapshot", ...pending.latest }]
            : pending.recent
                .filter((change) => change.revision > sentRevision)
                .map((change) => change.event);
        return [
          Math.max(sentRevision, pending.recent.at(-1)?.revision ?? sentRevision),
          previousRevision === null
            ? [{ _tag: "snapshot" as const, ...snapshot }, ...unsent]
            : unsent,
        ] as const;
      },
    ),
  );

interface CachedValue<T> {
  readonly fingerprint: string;
  readonly value: T;
}

interface CachedVcsStatus {
  readonly local: CachedValue<VcsStatusLocalResult> | null;
  readonly remote: CachedValue<VcsStatusRemoteResult | null> | null;
}

interface ActiveRemotePoller {
  readonly fiber: Fiber.Fiber<void, never>;
  readonly subscriberCount: number;
  readonly demandCwds: Ref.Ref<ReadonlyMap<string, number>>;
}

interface StreamStatusOptions {
  readonly automaticRemoteRefreshInterval?: Effect.Effect<Duration.Duration, never>;
}

export function remoteRefreshFailureDelay(
  consecutiveFailures: number,
  configuredInterval: Duration.Duration,
) {
  const exponent = Math.max(0, consecutiveFailures - 1);
  const backoffMs =
    Duration.toMillis(VCS_STATUS_REFRESH_FAILURE_BASE_DELAY) * Math.pow(2, exponent);
  const cappedBackoff = Duration.min(
    Duration.millis(backoffMs),
    VCS_STATUS_REFRESH_FAILURE_MAX_DELAY,
  );
  return Duration.max(configuredInterval, cappedBackoff);
}

export class VcsStatusBroadcaster extends Context.Service<
  VcsStatusBroadcaster,
  {
    readonly getStatus: (input: VcsStatusInput) => Effect.Effect<VcsStatusResult, GitStatusError>;
    readonly refreshLocalStatus: (
      cwd: string,
    ) => Effect.Effect<VcsStatusLocalResult, GitStatusError>;
    readonly refreshStatus: (cwd: string) => Effect.Effect<VcsStatusResult, GitStatusError>;
    /**
     * Another repository may sit at `cwd` now (a lease's checkout bound or released): nothing kept
     * of the one before is served again, and whoever watches `cwd` hears it read afresh. Returns at
     * once; the forget and the read run on the broadcaster's own fiber.
     */
    readonly forgetStatus: (cwd: string) => Effect.Effect<void>;
    readonly streamStatus: (
      input: VcsStatusSubscriptionInput,
      options?: StreamStatusOptions,
    ) => Stream.Stream<VcsStatusStreamEvent, GitStatusError>;
  }
>()("t3/vcs/VcsStatusBroadcaster") {}

function fingerprintStatusPart(status: unknown): string {
  return JSON.stringify(status);
}

const normalizeCwd = (cwd: string) =>
  Effect.service(FileSystem.FileSystem).pipe(
    Effect.flatMap((fs) => fs.realPath(cwd)),
    Effect.orElseSucceed(() => cwd),
  );

/** @public Service construction is part of the canonical Effect module API. */
export const make = Effect.gen(function* () {
  const checkout = yield* GitCheckout.GitCheckout;
  const backgroundPolicy = yield* BackgroundPolicy.BackgroundPolicy;
  const fs = yield* FileSystem.FileSystem;
  const changesPubSub = yield* Effect.acquireRelease(
    PubSub.unbounded<VcsStatusChange>(),
    (pubsub) => PubSub.shutdown(pubsub),
  );
  // Numbered and published in one synchronous step, so revisions reach subscribers in order.
  let statusRevision = 0;
  const publishChange = (cwd: string, event: VcsStatusStreamEvent) =>
    Effect.sync(() => {
      PubSub.publishUnsafe(changesPubSub, { cwd, revision: ++statusRevision, event });
    });
  const broadcasterScope = yield* Effect.acquireRelease(Scope.make(), (scope) =>
    Scope.close(scope, Exit.void),
  );
  // What was read of each path, and how many times each path was forgotten: a read begun before the
  // last forget of its path never lands over what was read after it. One Ref, so a write checks the
  // count it began under and lays its read down in one step.
  const cacheRef = yield* Ref.make<{
    readonly entries: ReadonlyMap<string, CachedVcsStatus>;
    readonly forgotten: ReadonlyMap<string, number>;
  }>({ entries: new Map(), forgotten: new Map() });
  const pollersRef = yield* SynchronizedRef.make(new Map<string, ActiveRemotePoller>());

  const getCachedStatus = Effect.fn("VcsStatusBroadcaster.getCachedStatus")(function* (
    cwd: string,
  ) {
    return yield* Ref.get(cacheRef).pipe(Effect.map((cache) => cache.entries.get(cwd) ?? null));
  });

  /** How many times `cwd` was forgotten: what a read begun now lands under. */
  const forgottenCount = (cwd: string) =>
    Effect.map(Ref.get(cacheRef), (cache) => cache.forgotten.get(cwd) ?? 0);

  /**
   * Lays a read of `cwd` begun under the forgotten count `began` into the cache, unless the path was
   * forgotten since; whether it changed what was kept.
   */
  const landRead = (
    cwd: string,
    began: number,
    next: (previous: CachedVcsStatus) => CachedVcsStatus,
  ): Effect.Effect<boolean> =>
    Ref.modify(cacheRef, (cache) => {
      if ((cache.forgotten.get(cwd) ?? 0) !== began) return [false, cache] as const;
      const previous = cache.entries.get(cwd) ?? { local: null, remote: null };
      const entry = next(previous);
      const entries = new Map(cache.entries);
      entries.delete(cwd);
      entries.set(cwd, entry);
      for (const oldest of entries.keys()) {
        if (entries.size <= VCS_STATUS_CACHE_CAPACITY) break;
        entries.delete(oldest);
      }
      return [
        previous.local?.fingerprint !== entry.local?.fingerprint ||
          previous.remote?.fingerprint !== entry.remote?.fingerprint,
        { ...cache, entries },
      ] as const;
    });

  const updateCachedLocalStatus = Effect.fn("VcsStatusBroadcaster.updateCachedLocalStatus")(
    function* (
      cwd: string,
      began: number,
      local: VcsStatusLocalResult,
      options?: { publish?: boolean },
    ) {
      const nextLocal = {
        fingerprint: fingerprintStatusPart(local),
        value: local,
      } satisfies CachedValue<VcsStatusLocalResult>;
      const shouldPublish = yield* landRead(cwd, began, (previous) => ({
        ...previous,
        local: nextLocal,
      }));

      if (options?.publish && shouldPublish) {
        yield* publishChange(cwd, { _tag: "localUpdated", local });
      }

      return local;
    },
  );

  const updateCachedRemoteStatus = Effect.fn("VcsStatusBroadcaster.updateCachedRemoteStatus")(
    function* (
      cwd: string,
      began: number,
      remote: VcsStatusRemoteResult | null,
      options?: { publish?: boolean },
    ) {
      const nextRemote = {
        fingerprint: fingerprintStatusPart(remote),
        value: remote,
      } satisfies CachedValue<VcsStatusRemoteResult | null>;
      const shouldPublish = yield* landRead(cwd, began, (previous) => ({
        ...previous,
        remote: nextRemote,
      }));

      if (options?.publish && shouldPublish) {
        yield* publishChange(cwd, { _tag: "remoteUpdated", remote });
      }

      return remote;
    },
  );

  const updateCachedStatus = Effect.fn("VcsStatusBroadcaster.updateCachedStatus")(function* (
    cwd: string,
    began: number,
    local: VcsStatusLocalResult,
    remote: VcsStatusRemoteResult | null,
    options?: { publish?: boolean },
  ) {
    const nextLocal = {
      fingerprint: fingerprintStatusPart(local),
      value: local,
    } satisfies CachedValue<VcsStatusLocalResult>;
    const nextRemote = {
      fingerprint: fingerprintStatusPart(remote),
      value: remote,
    } satisfies CachedValue<VcsStatusRemoteResult | null>;
    const shouldPublish = yield* landRead(cwd, began, () => ({
      local: nextLocal,
      remote: nextRemote,
    }));

    if (options?.publish && shouldPublish) {
      yield* publishChange(cwd, { _tag: "snapshot", local, remote });
    }

    return mergeGitStatusParts(local, remote);
  });

  const readLocal = (cwd: string) => checkout.localStatus(cwd);

  // A cached status is served without asking git: every git read of a Mate's checkout is an ssh
  // round trip under the host's session cap. Another checkout at the same path (a lease's handed
  // on) is told through `forgetStatus`.
  const loadLocalStatus = Effect.fn("VcsStatusBroadcaster.loadLocalStatus")(function* (
    cwd: string,
  ) {
    const began = yield* forgottenCount(cwd);
    return yield* updateCachedLocalStatus(cwd, began, yield* readLocal(cwd));
  });

  const getOrLoadLocalStatus = Effect.fn("VcsStatusBroadcaster.getOrLoadLocalStatus")(function* (
    cwd: string,
  ) {
    const cached = yield* getCachedStatus(cwd);
    if (cached?.local) {
      return cached.local.value;
    }
    return yield* loadLocalStatus(cwd);
  });

  const withFileSystem = Effect.provideService(FileSystem.FileSystem, fs);

  const getStatus: VcsStatusBroadcaster["Service"]["getStatus"] = Effect.fn(
    "VcsStatusBroadcaster.getStatus",
  )(function* (input) {
    const cwd = yield* withFileSystem(normalizeCwd(input.cwd));
    const began = yield* forgottenCount(cwd);
    const cached = yield* getCachedStatus(cwd);
    if (cached?.local && cached.remote) {
      return mergeGitStatusParts(cached.local.value, cached.remote.value);
    }
    const [local, remote] = yield* Effect.all(
      [
        cached?.local ? Effect.succeed(cached.local.value) : readLocal(cwd),
        cached?.remote ? Effect.succeed(cached.remote.value) : checkout.remoteStatus(cwd),
      ],
      { concurrency: "unbounded" },
    );
    return yield* updateCachedStatus(cwd, began, local, remote);
  });

  const refreshLocalStatusCore = Effect.fn("VcsStatusBroadcaster.refreshLocalStatusCore")(
    function* (cwd: string) {
      const began = yield* forgottenCount(cwd);
      yield* checkout.invalidateLocalStatus(cwd);
      return yield* updateCachedLocalStatus(cwd, began, yield* readLocal(cwd), { publish: true });
    },
  );

  const refreshLocalStatus: VcsStatusBroadcaster["Service"]["refreshLocalStatus"] = Effect.fn(
    "VcsStatusBroadcaster.refreshLocalStatus",
  )(function* (rawCwd) {
    const cwd = yield* withFileSystem(normalizeCwd(rawCwd));
    return yield* refreshLocalStatusCore(cwd);
  });

  const refreshRemoteStatus = Effect.fn("VcsStatusBroadcaster.refreshRemoteStatus")(function* (
    cwd: string,
    options?: { readonly refreshUpstream?: boolean },
  ) {
    const began = yield* forgottenCount(cwd);
    if (options?.refreshUpstream !== false) {
      yield* checkout.invalidateRemoteStatus(cwd);
    }
    const remote = yield* checkout.remoteStatus(cwd, options);
    return yield* updateCachedRemoteStatus(cwd, began, remote, { publish: true });
  });

  const refreshStatus: VcsStatusBroadcaster["Service"]["refreshStatus"] = Effect.fn(
    "VcsStatusBroadcaster.refreshStatus",
  )(function* (rawCwd) {
    const cwd = yield* withFileSystem(normalizeCwd(rawCwd));
    const began = yield* forgottenCount(cwd);
    // An explicit refresh drops both cached halves, local and remote.
    yield* checkout.invalidateStatus(cwd);
    const [local, remote] = yield* Effect.all([readLocal(cwd), checkout.remoteStatus(cwd)], {
      concurrency: "unbounded",
    });
    return yield* updateCachedStatus(cwd, began, local, remote, { publish: true });
  });

  // A request made while a refresh runs needs a read that starts after it, so the requests made
  // meanwhile share one follow-up: every client watching a Mate asks at once when a turn ends.
  // Missing means idle; null means running with no follow-up queued.
  type SharedRefresh = Deferred.Deferred<VcsStatusResult, GitStatusError>;
  const queuedRefreshesRef = yield* Ref.make(new Map<string, SharedRefresh | null>());

  const runQueuedRefreshes = Effect.fn("VcsStatusBroadcaster.runQueuedRefreshes")(function* (
    rawCwd: string,
    first: SharedRefresh,
  ) {
    let next: SharedRefresh | null = first;
    while (next !== null) {
      yield* Deferred.into(refreshStatus(rawCwd), next);
      next = yield* Ref.modify(queuedRefreshesRef, (queued) => {
        const followUp = queued.get(rawCwd) ?? null;
        const nextQueued = new Map(queued);
        if (followUp === null) nextQueued.delete(rawCwd);
        else nextQueued.set(rawCwd, null);
        return [followUp, nextQueued] as const;
      });
    }
  });

  const shareQueuedRefreshStatus: VcsStatusBroadcaster["Service"]["refreshStatus"] = Effect.fn(
    "VcsStatusBroadcaster.shareQueuedRefreshStatus",
  )(function* (rawCwd) {
    const requested = yield* Deferred.make<VcsStatusResult, GitStatusError>();
    // Registering and forking together keeps an interrupt from leaving an entry with no worker.
    const shared = yield* Effect.uninterruptible(
      Effect.gen(function* () {
        const followUp = yield* Ref.modify(
          queuedRefreshesRef,
          (queued): readonly [SharedRefresh | undefined, Map<string, SharedRefresh | null>] => {
            if (!queued.has(rawCwd)) return [undefined, new Map(queued).set(rawCwd, null)];
            const followUp = queued.get(rawCwd) ?? requested;
            return [followUp, new Map(queued).set(rawCwd, followUp)];
          },
        );
        if (followUp !== undefined) return followUp;
        // The broadcaster's scope owns the work, so one caller's interrupt does not cancel it for
        // the rest.
        yield* runQueuedRefreshes(rawCwd, requested).pipe(Effect.forkIn(broadcasterScope));
        return requested;
      }),
    );
    return yield* Deferred.await(shared);
  });

  const forget = Effect.fn("VcsStatusBroadcaster.forgetStatus")(function* (rawCwd: string) {
    const cwd = yield* withFileSystem(normalizeCwd(rawCwd));
    yield* checkout.forgetRepository(cwd);
    const began = yield* Ref.modify(cacheRef, (cache) => {
      const count = (cache.forgotten.get(cwd) ?? 0) + 1;
      const entries = new Map(cache.entries);
      entries.delete(cwd);
      return [count, { entries, forgotten: new Map(cache.forgotten).set(cwd, count) }] as const;
    });
    // Read afresh for whoever watches.
    const [local, remote] = yield* Effect.all([readLocal(cwd), checkout.remoteStatus(cwd)], {
      concurrency: "unbounded",
    });
    yield* updateCachedStatus(cwd, began, local, remote, { publish: true });
  });

  // All of it off the caller's fiber, the path's own resolution included: the checkout may sit
  // behind a mount that stopped answering, and a forget is told from a feed whose one fiber serves
  // every thread.
  const forgetStatus: VcsStatusBroadcaster["Service"]["forgetStatus"] = (rawCwd) =>
    forget(rawCwd).pipe(
      Effect.ignoreCause({ log: true }),
      Effect.forkIn(broadcasterScope),
      Effect.asVoid,
    );

  const makeRemoteRefreshLoop = (
    cwd: string,
    demandCwdsRef: Ref.Ref<ReadonlyMap<string, number>>,
    automaticRemoteRefreshInterval: Effect.Effect<Duration.Duration, never>,
    refreshImmediately: boolean,
  ) => {
    return Effect.gen(function* () {
      const consecutiveFailuresRef = yield* Ref.make(0);
      const needsInitialRefreshRef = yield* Ref.make(refreshImmediately);
      const refreshRemoteStatusIfEnabled = Effect.gen(function* () {
        const configuredInterval = yield* automaticRemoteRefreshInterval;
        const activeInterval = Duration.isZero(configuredInterval)
          ? DEFAULT_VCS_STATUS_REFRESH_INTERVAL
          : configuredInterval;
        const needsInitialRefresh = yield* Ref.get(needsInitialRefreshRef);
        if (Duration.isZero(configuredInterval) && !needsInitialRefresh) {
          return activeInterval;
        }

        const demandCwds = yield* Ref.get(demandCwdsRef);
        const shouldRun =
          needsInitialRefresh ||
          (yield* Effect.forEach(
            [...demandCwds.keys()],
            (demandCwd) =>
              backgroundPolicy.shouldRunScopeWork({
                type: "vcs-status",
                cwd: demandCwd,
              }),
            { concurrency: "unbounded" },
          )).some(Boolean);
        if (!shouldRun) {
          return activeInterval;
        }

        const exit = yield* refreshRemoteStatus(cwd, {
          refreshUpstream: !Duration.isZero(configuredInterval),
        }).pipe(Effect.exit);
        if (Exit.isSuccess(exit)) {
          yield* Ref.set(needsInitialRefreshRef, false);
          yield* Ref.set(consecutiveFailuresRef, 0);
          return activeInterval;
        }

        const interruptionReasons = exit.cause.reasons.filter(Cause.isInterruptReason);
        if (interruptionReasons.length > 0) {
          return yield* Effect.failCause(Cause.fromReasons<never>(interruptionReasons));
        }

        const consecutiveFailures = yield* Ref.updateAndGet(
          consecutiveFailuresRef,
          (count) => count + 1,
        );
        const nextDelay = remoteRefreshFailureDelay(consecutiveFailures, activeInterval);
        yield* Effect.logWarning("VCS remote status refresh failed", {
          cwdLength: cwd.length,
          ...remoteRefreshFailureDiagnostics(exit.cause),
          consecutiveFailures,
          nextDelayMs: Duration.toMillis(nextDelay),
        });
        return nextDelay;
      });

      if (!refreshImmediately) {
        const configuredInterval = yield* automaticRemoteRefreshInterval;
        yield* Effect.sleep(
          Duration.isZero(configuredInterval)
            ? DEFAULT_VCS_STATUS_REFRESH_INTERVAL
            : configuredInterval,
        );
      }

      return yield* refreshRemoteStatusIfEnabled.pipe(
        Effect.repeat(
          Schedule.identity<Duration.Duration>().pipe(
            Schedule.addDelay(({ output: delay }) => Effect.succeed(delay)),
          ),
        ),
        Effect.asVoid,
      );
    });
  };

  const retainRemotePoller = Effect.fn("VcsStatusBroadcaster.retainRemotePoller")(function* (
    cwd: string,
    demandCwd: string,
    automaticRemoteRefreshInterval: Effect.Effect<Duration.Duration, never>,
    refreshImmediately: boolean,
  ) {
    yield* SynchronizedRef.modifyEffect(pollersRef, (activePollers) => {
      const existing = activePollers.get(cwd);
      if (existing) {
        return Ref.update(existing.demandCwds, (demandCwds) => {
          const next = new Map(demandCwds);
          next.set(demandCwd, (next.get(demandCwd) ?? 0) + 1);
          return next;
        }).pipe(
          Effect.map(() => {
            const nextPollers = new Map(activePollers);
            nextPollers.set(cwd, {
              ...existing,
              subscriberCount: existing.subscriberCount + 1,
            });
            return [undefined, nextPollers] as const;
          }),
        );
      }

      return Ref.make<ReadonlyMap<string, number>>(new Map([[demandCwd, 1]])).pipe(
        Effect.flatMap((demandCwds) =>
          makeRemoteRefreshLoop(
            cwd,
            demandCwds,
            automaticRemoteRefreshInterval,
            refreshImmediately,
          ).pipe(
            Effect.forkIn(broadcasterScope),
            Effect.map((fiber) => {
              const nextPollers = new Map(activePollers);
              nextPollers.set(cwd, {
                fiber,
                subscriberCount: 1,
                demandCwds,
              });
              return [undefined, nextPollers] as const;
            }),
          ),
        ),
      );
    });
  });

  const releaseRemotePoller = Effect.fn("VcsStatusBroadcaster.releaseRemotePoller")(function* (
    cwd: string,
    demandCwd: string,
  ) {
    const pollerToInterrupt = yield* SynchronizedRef.modifyEffect(pollersRef, (activePollers) => {
      const existing = activePollers.get(cwd);
      if (!existing) {
        return Effect.succeed([null, activePollers] as const);
      }

      if (existing.subscriberCount > 1) {
        return Ref.update(existing.demandCwds, (demandCwds) => {
          const nextDemandCwds = new Map(demandCwds);
          const count = nextDemandCwds.get(demandCwd) ?? 0;
          if (count <= 1) {
            nextDemandCwds.delete(demandCwd);
          } else {
            nextDemandCwds.set(demandCwd, count - 1);
          }
          return nextDemandCwds;
        }).pipe(
          Effect.as([
            null,
            new Map(activePollers).set(cwd, {
              ...existing,
              subscriberCount: existing.subscriberCount - 1,
            }),
          ] as const),
        );
      }

      return Effect.succeed([
        existing.fiber,
        new Map([...activePollers].filter(([activeCwd]) => activeCwd !== cwd)),
      ] as const);
    });

    if (pollerToInterrupt) {
      yield* Fiber.interrupt(pollerToInterrupt).pipe(Effect.ignore);
    }
  });

  const streamStatus: VcsStatusBroadcaster["Service"]["streamStatus"] = (input, options) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const cwd = yield* withFileSystem(normalizeCwd(input.cwd));
        const subscription = yield* PubSub.subscribe(changesPubSub);
        const loadedLocal = yield* getOrLoadLocalStatus(cwd);
        // The snapshot and the last published revision are read together: every change up to it is
        // already in the cache, so replaying one could only roll the snapshot back.
        const [snapshotRevision, cachedStatus] = yield* Ref.get(cacheRef).pipe(
          Effect.map((cache) => [statusRevision, cache.entries.get(cwd) ?? null] as const),
        );
        const initialLocal = cachedStatus?.local?.value ?? loadedLocal;
        const initialRemote = cachedStatus?.remote?.value ?? null;
        if (input.includeRemote !== false) {
          yield* retainRemotePoller(
            cwd,
            input.cwd,
            options?.automaticRemoteRefreshInterval ??
              Effect.succeed(DEFAULT_VCS_STATUS_REFRESH_INTERVAL),
            cachedStatus?.remote === null || cachedStatus?.remote === undefined,
          );
        }
        const release =
          input.includeRemote === false
            ? Effect.void
            : releaseRemotePoller(cwd, input.cwd).pipe(Effect.ignore, Effect.asVoid);

        return withBoundedBacklog(
          Stream.fromSubscription(subscription).pipe(
            Stream.filter((change) => change.cwd === cwd && change.revision > snapshotRevision),
          ),
          { local: initialLocal, remote: initialRemote },
          snapshotRevision,
        ).pipe(Stream.ensuring(release));
      }),
    );

  return VcsStatusBroadcaster.of({
    getStatus,
    refreshLocalStatus,
    refreshStatus: shareQueuedRefreshStatus,
    forgetStatus,
    streamStatus,
  });
});

export const layer = Layer.effect(VcsStatusBroadcaster, make);
