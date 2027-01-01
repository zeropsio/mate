import { type ServerProvider, ServerSettingsError } from "@t3tools/contracts";
import { nextReadState, type ReadState } from "@t3tools/shared/readState";
import * as Cause from "effect/Cause";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as PubSub from "effect/PubSub";
import * as Ref from "effect/Ref";
import * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import * as Semaphore from "effect/Semaphore";
import * as SubscriptionRef from "effect/SubscriptionRef";

import * as BackgroundPolicy from "../background/BackgroundPolicy.ts";
import type { ProviderFiles } from "./providerFileWatch.ts";
import { applyUsageLimitsUpdate, resolveUsageLimitsAfterProbe } from "./providerUsageLimits.ts";
import type { ServerProviderShape } from "./Services/ServerProvider.ts";

interface ProviderSnapshotState {
  readonly snapshot: ServerProvider;
  readonly enrichmentGeneration: number;
}

/**
 * A kept answer a restart may serve without asking the agent again: one whose cause lives in the
 * agent's files (an installed, signed-in agent with its models, or one signed out). A warning or an
 * error can come from the probe itself (a timeout on a busy host), and a ready answer that lists no
 * models from a model list that failed to load (Antigravity's catalog read), or one whose model
 * list could not be read: each is asked again.
 */
function keptAnswerStands(kept: ServerProvider): boolean {
  return (
    kept.inventory !== "unreachable" &&
    ((kept.status === "ready" && kept.models.length > 0) ||
      (kept.installed && kept.auth.status === "unauthenticated"))
  );
}

function withUsageLimits(
  snapshot: ServerProvider,
  usageLimits: ServerProvider["usageLimits"],
): ServerProvider {
  if (snapshot.usageLimits === usageLimits) {
    return snapshot;
  }
  const { usageLimits: _previous, ...rest } = snapshot;
  return usageLimits ? { ...rest, usageLimits } : rest;
}

/**
 * A probe that could not read the driver's model list (`inventory: "unreachable"`) is followed by
 * another after 15 s, then 1, 4 and 15 minutes, then every 15 minutes until one reads it: a
 * timed-out read is usually a slow start, and nothing else would probe the agent again.
 */
const inventoryRetryDelay = (failures: number): Duration.Duration =>
  Duration.seconds(Math.min(15 * 4 ** failures, 15 * 60));

export const makeManagedServerProvider = Effect.fn("makeManagedServerProvider")(function* <
  Settings,
>(input: {
  readonly resolveMaintenance: ServerProviderShape["resolveMaintenance"];
  readonly getSettings: Effect.Effect<Settings, ServerSettingsError>;
  readonly streamSettings: Stream.Stream<Settings>;
  readonly haveSettingsChanged: (previous: Settings, next: Settings) => boolean;
  readonly initialSnapshot: (settings: Settings) => Effect.Effect<ServerProvider>;
  readonly checkProvider: Effect.Effect<ServerProvider, ServerSettingsError>;
  readonly enrichSnapshot?: (input: {
    readonly settings: Settings;
    readonly snapshot: ServerProvider;
    readonly getSnapshot: Effect.Effect<ServerProvider>;
    readonly publishSnapshot: (snapshot: ServerProvider) => Effect.Effect<void>;
  }) => Effect.Effect<void>;
  readonly checkProviderOnSettingsChange?: (previous: Settings, next: Settings) => boolean;
  /** The agent's own files: a change the app did not make (a sign-in, an install by hand) moves its status. */
  readonly files?: ProviderFiles;
  /** The account a snapshot was read under, where its provider names one. */
  readonly credentialOf?: (snapshot: ServerProvider) => string | null;
  /** A kept answer was taken for this run: a provider that holds its own state starts from it. */
  readonly onKept?: (kept: ServerProvider) => Effect.Effect<void>;
}): Effect.fn.Return<
  ServerProviderShape,
  ServerSettingsError,
  Scope.Scope | BackgroundPolicy.BackgroundPolicy
> {
  const backgroundPolicy = yield* BackgroundPolicy.BackgroundPolicy;
  const refreshSemaphore = yield* Semaphore.make(1);
  const changesPubSub = yield* Effect.acquireRelease(
    PubSub.unbounded<ServerProvider>(),
    PubSub.shutdown,
  );
  const initialSettings = yield* input.getSettings;
  // Until the first probe answers, the driver's own model list is still to come.
  const initialSnapshot = yield* input
    .initialSnapshot(initialSettings)
    .pipe(
      Effect.map((snapshot): ServerProvider =>
        snapshot.enabled ? { ...snapshot, inventory: "pending" } : snapshot,
      ),
    );
  const snapshotStateRef = yield* Ref.make<ProviderSnapshotState>({
    snapshot: initialSnapshot,
    enrichmentGeneration: 0,
  });
  const probe = yield* SubscriptionRef.make<ReadState>("pending");
  const finishProbe = (event: "answered" | "failed") =>
    SubscriptionRef.updateSome(probe, (state) => {
      const next = nextReadState(state, event);
      return state === next ? Option.none() : Option.some(next);
    });
  const settingsRef = yield* Ref.make(initialSettings);
  const enrichmentFiberRef = yield* Ref.make<Fiber.Fiber<void, unknown> | null>(null);
  const inventoryRetryRef = yield* Ref.make<{
    readonly fiber: Fiber.Fiber<void, unknown> | null;
    readonly failures: number;
  }>({ fiber: null, failures: 0 });
  const scope = yield* Effect.scope;
  // The boot's first read: an answer kept from the last run, until the server accepts commands.
  const startupRef = yield* Ref.make<"waiting" | "started" | { readonly kept: ServerProvider }>(
    "waiting",
  );

  // Runs under the refresh permit after every probe: the probe just made replaces a pending retry.
  const scheduleInventoryRetry = Effect.fn("scheduleInventoryRetry")(function* (
    snapshot: ServerProvider,
  ) {
    const previous = yield* Ref.get(inventoryRetryRef);
    if (previous.fiber !== null) yield* Fiber.interrupt(previous.fiber);
    if (snapshot.inventory !== "unreachable") {
      yield* Ref.set(inventoryRetryRef, { fiber: null, failures: 0 });
      return;
    }
    const fiber = yield* Effect.sleep(inventoryRetryDelay(previous.failures)).pipe(
      // Once due, the retry is no longer pending: the probe it starts must not interrupt it.
      Effect.andThen(Ref.update(inventoryRetryRef, (state) => ({ ...state, fiber: null }))),
      Effect.andThen(() => refreshSnapshot()),
      Effect.ignoreCause({ log: true }),
      Effect.forkIn(scope),
    );
    yield* Ref.set(inventoryRetryRef, { fiber, failures: previous.failures + 1 });
  });

  const publishEnrichedSnapshot = Effect.fn("publishEnrichedSnapshot")(function* (
    generation: number,
    nextSnapshot: ServerProvider,
  ) {
    const snapshotToPublish = yield* Ref.modify(snapshotStateRef, (state) => {
      if (state.enrichmentGeneration !== generation) {
        return [null, state] as const;
      }
      // Enrichment derives from the snapshot it was handed; a runtime usage
      // update that landed since must not be reverted by it.
      const merged = withUsageLimits(nextSnapshot, state.snapshot.usageLimits);
      if (Equal.equals(state.snapshot, merged)) {
        return [null, state] as const;
      }
      return [merged, { ...state, snapshot: merged }] as const;
    });
    if (snapshotToPublish === null) {
      return;
    }
    yield* PubSub.publish(changesPubSub, snapshotToPublish);
  });

  const restartSnapshotEnrichment = Effect.fn("restartSnapshotEnrichment")(function* (
    settings: Settings,
    snapshot: ServerProvider,
    generation: number,
  ) {
    const previousFiber = yield* Ref.getAndSet(enrichmentFiberRef, null);
    if (previousFiber) {
      yield* Fiber.interrupt(previousFiber).pipe(Effect.ignore);
    }

    if (!input.enrichSnapshot) {
      return;
    }

    const fiber = yield* input
      .enrichSnapshot({
        settings,
        snapshot,
        getSnapshot: Ref.get(snapshotStateRef).pipe(Effect.map((state) => state.snapshot)),
        publishSnapshot: (nextSnapshot) => publishEnrichedSnapshot(generation, nextSnapshot),
      })
      .pipe(Effect.ignoreCause({ log: true }), Effect.forkIn(scope));

    yield* Ref.set(enrichmentFiberRef, fiber);
  });

  /**
   * A check that broke off without an answer ends too: a first one leaves the snapshot saying the
   * check failed, never pending for good, and is made again as an unread model list is.
   */
  const endBrokenCheck = Effect.fn("endBrokenCheck")(function* () {
    yield* finishProbe("failed");
    const broken = yield* Ref.modify(snapshotStateRef, (state) => {
      if (state.snapshot.inventory !== "pending") return [null, state] as const;
      const snapshot: ServerProvider = {
        ...state.snapshot,
        status: "error",
        message: "Its check broke off. The Mate checks it again on its own.",
        inventory: "unreachable",
      };
      return [snapshot, { ...state, snapshot }] as const;
    });
    if (broken !== null) yield* PubSub.publish(changesPubSub, broken);
    yield* scheduleInventoryRetry(
      yield* Ref.get(snapshotStateRef).pipe(Effect.map((state) => state.snapshot)),
    );
  });

  const applySnapshotBase = Effect.fn("applySnapshot")(function* (
    nextSettings: Settings,
    options?: { readonly forceRefresh?: boolean },
  ) {
    const forceRefresh = options?.forceRefresh === true;
    const previousSettings = yield* Ref.get(settingsRef);
    if (!forceRefresh && !input.haveSettingsChanged(previousSettings, nextSettings)) {
      yield* Ref.set(settingsRef, nextSettings);
      return yield* Ref.get(snapshotStateRef).pipe(Effect.map((state) => state.snapshot));
    }

    if (
      !forceRefresh &&
      input.checkProviderOnSettingsChange?.(previousSettings, nextSettings) === false
    ) {
      const state = yield* Ref.get(snapshotStateRef);
      const nextGeneration = state.enrichmentGeneration + 1;
      yield* Ref.set(snapshotStateRef, {
        ...state,
        enrichmentGeneration: nextGeneration,
      });
      yield* Ref.set(settingsRef, nextSettings);
      yield* restartSnapshotEnrichment(nextSettings, state.snapshot, nextGeneration);
      return state.snapshot;
    }

    const probedSnapshot = yield* input.checkProvider.pipe(
      Effect.tapCause((cause) => (Cause.hasInterruptsOnly(cause) ? Effect.void : endBrokenCheck())),
    );
    const { snapshot: nextSnapshot, generation: nextGeneration } = yield* Ref.modify(
      snapshotStateRef,
      (state) => {
        const generation = input.enrichSnapshot
          ? state.enrichmentGeneration + 1
          : state.enrichmentGeneration;
        const former = input.credentialOf?.(state.snapshot) ?? null;
        const read = input.credentialOf?.(probedSnapshot) ?? null;
        const snapshot = withUsageLimits(
          probedSnapshot,
          resolveUsageLimitsAfterProbe({
            published: state.snapshot.usageLimits,
            probed: probedSnapshot.usageLimits,
            accountChanged: former !== null && read !== null && former !== read,
          }),
        );
        return [
          { snapshot, generation },
          { snapshot, enrichmentGeneration: generation },
        ] as const;
      },
    );
    yield* finishProbe("answered");
    yield* Ref.set(settingsRef, nextSettings);
    yield* PubSub.publish(changesPubSub, nextSnapshot);
    yield* restartSnapshotEnrichment(nextSettings, nextSnapshot, nextGeneration);
    yield* scheduleInventoryRetry(nextSnapshot);
    return nextSnapshot;
  });
  const applySnapshot = (nextSettings: Settings, options?: { readonly forceRefresh?: boolean }) =>
    refreshSemaphore.withPermits(1)(applySnapshotBase(nextSettings, options));

  /**
   * Runtime usage updates arrive between probes. They patch only
   * `usageLimits` on whatever snapshot is published and leave the enrichment
   * generation alone, so an in-flight enrichment still lands.
   */
  const applyUsageLimits: ServerProviderShape["applyUsageLimits"] = (update) =>
    Effect.gen(function* () {
      const snapshotToPublish = yield* Ref.modify(snapshotStateRef, (state) => {
        const usageLimits = applyUsageLimitsUpdate({
          previous: state.snapshot.usageLimits,
          update,
          checkedAt: update.checkedAt,
        });
        // `applyUsageLimitsUpdate` hands back the same object when nothing
        // moved, which is the common case for Codex's per-tick notification.
        if (usageLimits === state.snapshot.usageLimits) {
          return [null, state] as const;
        }
        const snapshot = withUsageLimits(state.snapshot, usageLimits);
        return [snapshot, { ...state, snapshot }] as const;
      });
      if (snapshotToPublish !== null) {
        yield* PubSub.publish(changesPubSub, snapshotToPublish);
      }
    });

  // Typed: a due inventory retry calls it from inside the probe it schedules.
  const refreshSnapshot: () => Effect.Effect<ServerProvider, ServerSettingsError> = Effect.fn(
    "refreshSnapshot",
  )(function* () {
    const nextSettings = yield* input.getSettings;
    return yield* applySnapshot(nextSettings, { forceRefresh: true });
  });

  yield* Stream.runForEach(input.streamSettings, (nextSettings) =>
    Effect.asVoid(applySnapshot(nextSettings)),
  ).pipe(Effect.forkScoped);

  const keep: NonNullable<ServerProviderShape["keep"]> = (kept) =>
    Effect.gen(function* () {
      const files = input.files;
      if (files === undefined || !keptAnswerStands(kept)) return;
      const taken = yield* Ref.modify(startupRef, (state) =>
        state === "waiting" ? ([true, { kept }] as const) : ([false, state] as const),
      );
      if (!taken) return;
      yield* Ref.update(snapshotStateRef, (state) => ({ ...state, snapshot: kept }));
      if (input.onKept !== undefined) yield* input.onKept(kept);
    });

  /**
   * The first read starts the agent's CLI, so it waits for the server to accept commands. A kept
   * answer whose files did not change since it was checked stands: the agent is not asked again.
   */
  const startup = Effect.gen(function* () {
    const state = yield* Ref.getAndSet(startupRef, "started");
    const settings = yield* Ref.get(settingsRef);
    if (
      typeof state === "object" &&
      input.files !== undefined &&
      !(yield* input.files.changedSince(
        Date.parse(state.kept.checkedAt),
        state.kept.auth.status === "authenticated",
      ))
    ) {
      const settled = yield* refreshSemaphore.withPermits(1)(
        Effect.gen(function* () {
          // A file change read the agent meanwhile: that answer is newer than the kept one.
          if ((yield* SubscriptionRef.get(probe)) !== "pending") return true;
          const { snapshot, generation } = yield* Ref.modify(snapshotStateRef, (current) => {
            const generation = current.enrichmentGeneration + 1;
            return [
              { snapshot: current.snapshot, generation },
              { ...current, enrichmentGeneration: generation },
            ] as const;
          });
          yield* finishProbe("answered");
          yield* restartSnapshotEnrichment(settings, snapshot, generation);
          return true;
        }),
      );
      if (settled) return;
    }
    yield* applySnapshot(settings, { forceRefresh: true });
  });
  yield* backgroundPolicy.startupSettled.pipe(
    Effect.andThen(startup),
    Effect.ignoreCause({ log: true }),
    Effect.forkScoped,
  );
  if (input.files !== undefined) {
    yield* Stream.runForEach(input.files.changes, () =>
      refreshSnapshot().pipe(Effect.ignoreCause({ log: true })),
    ).pipe(Effect.forkScoped);
  }

  return {
    resolveMaintenance: input.resolveMaintenance,
    getSnapshot: Ref.get(snapshotStateRef).pipe(Effect.map((state) => state.snapshot)),
    probe: SubscriptionRef.get(probe),
    probeChanges: SubscriptionRef.changes(probe),
    refresh: refreshSnapshot().pipe(Effect.tapError(Effect.logError), Effect.orDie),
    keep,
    applyUsageLimits,
    get streamChanges() {
      return Stream.fromPubSub(changesPubSub);
    },
  } satisfies ServerProviderShape;
});
