/**
 * ProviderStatusTriggersLive — probes an agent again when something it did says its status may
 * have moved, and never on a clock: a run that ended (its usage moved, its sign-in may have
 * lapsed), a session that exited or reported an error, a session that failed to start (a missing
 * binary, a lost sign-in). A run's end also reads again each usage-limit source whose reading is
 * no longer fresh (`UsageLimitSources.refreshStale`).
 *
 * The other moments have their own owners: a settings change re-probes in
 * `makeManagedServerProvider`, a maintenance action re-probes when it ends
 * (`providerMaintenanceRunner`), every probe re-reads the model manifest (`ProviderRegistry`), and a
 * sign-in or an install made in a terminal is seen by the file watch on the agent's credential
 * and binary paths.
 *
 * Asks never queue: while a probe runs, any number of asks for the same target leave one more
 * probe after it, so a burst of runs ending costs at most two probes.
 *
 * @module provider/Layers/ProviderStatusTriggers
 */
import type { ProviderInstanceId, ProviderRuntimeEvent } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import * as SynchronizedRef from "effect/SynchronizedRef";

import { UsageLimitSources } from "../../usage/UsageLimitSources.ts";
import { ProviderRegistry } from "../Services/ProviderRegistry.ts";
import { ProviderService } from "../Services/ProviderService.ts";

/** The runtime events after which an instance's status may differ from its last probe. */
const STATUS_MOVES: ReadonlySet<ProviderRuntimeEvent["type"]> = new Set([
  "turn.completed",
  "turn.aborted",
  "session.exited",
  "runtime.error",
]);

/** The runtime events that end a run's work, after which usage may differ. */
const RUN_ENDS: ReadonlySet<ProviderRuntimeEvent["type"]> = new Set([
  "turn.completed",
  "turn.aborted",
]);

/** What a runtime event asks for: a probe of its agent, a read of the usage sources, or neither. */
export const asksOf = (event: ProviderRuntimeEvent) => ({
  probe: STATUS_MOVES.has(event.type) ? event.providerInstanceId : undefined,
  readUsage: RUN_ENDS.has(event.type),
});

/** `work` run by one fiber in `scope`; an ask while it runs leaves at most one more run. */
export const coalesced = <A, E>(scope: Scope.Scope, work: Effect.Effect<A, E>) =>
  Effect.gen(function* () {
    const asks = yield* Queue.sliding<void>(1);
    yield* Queue.take(asks).pipe(
      Effect.andThen(work.pipe(Effect.ignoreCause({ log: true }))),
      Effect.forever,
      Effect.forkIn(scope),
    );
    return Queue.offer(asks, undefined).pipe(Effect.asVoid);
  });

export const ProviderStatusTriggersLive = Layer.effectDiscard(
  Effect.gen(function* () {
    const providerService = yield* ProviderService;
    const providerRegistry = yield* ProviderRegistry;
    const usageLimitSources = yield* UsageLimitSources;
    const scope = yield* Effect.scope;

    const probes = yield* SynchronizedRef.make(new Map<ProviderInstanceId, Effect.Effect<void>>());
    const probeInstance = (instanceId: ProviderInstanceId) =>
      SynchronizedRef.modifyEffect(probes, (current) => {
        const known = current.get(instanceId);
        return known !== undefined
          ? Effect.succeed([known, current] as const)
          : coalesced(scope, providerRegistry.refreshInstance(instanceId)).pipe(
              Effect.map((ask) => [ask, new Map(current).set(instanceId, ask)] as const),
            );
      }).pipe(Effect.flatten);
    const readUsageSources = yield* coalesced(scope, usageLimitSources.refreshStale);

    yield* providerService.streamEvents.pipe(
      Stream.runForEach((event) =>
        Effect.gen(function* () {
          const asks = asksOf(event);
          if (asks.probe !== undefined) yield* probeInstance(asks.probe);
          if (asks.readUsage) yield* readUsageSources;
        }),
      ),
      Effect.forkScoped,
    );
    yield* providerService.streamStartFailures.pipe(
      Stream.runForEach(probeInstance),
      Effect.forkScoped,
    );
  }),
);
