/**
 * ProviderInstanceRegistryHydration — derive a `ProviderInstanceConfigMap`
 * from `ServerSettings` and keep `ProviderInstanceRegistry` in sync with it.
 *
 * `settings.providerInstances` is the one place a coding agent's settings live. A driver whose
 * default instance (`defaultInstanceIdForDriver`) nobody has changed has no entry there: it runs
 * on its driver's defaults (`defaultProviderInstanceConfig`).
 *
 * Hot-reload
 * ----------
 * On layer build we:
 *   1. Read the current `ServerSettings` once and use it to seed the
 *      registry's initial state via `ProviderInstanceRegistryMutableLayer`.
 *   2. Fork a daemon fiber (lifetime tied to the layer's scope) that
 *      acquires `ServerSettingsService.subscribeChanges` and calls
 *      `ProviderInstanceRegistryMutator.reconcile` on every emission.
 *
 * Failures inside the watcher are logged and swallowed so a single bad
 * settings emission cannot kill the registry. Unknown drivers and invalid
 * configs already round-trip through the registry's own "unavailable"
 * shadow bucket.
 *
 * @module provider/Layers/ProviderInstanceRegistryHydration
 */
import {
  defaultInstanceIdForDriver,
  defaultProviderInstanceConfig,
  type ProviderInstanceConfig,
  type ProviderInstanceConfigMap,
  ServerSettings,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import { ServerSettingsService } from "../../serverSettings.ts";
import type { AnyProviderDriver } from "../ProviderDriver.ts";
import { ProviderInstanceRegistry } from "../Services/ProviderInstanceRegistry.ts";
import { ProviderInstanceRegistryMutator } from "../Services/ProviderInstanceRegistryMutator.ts";
import { ProviderInstanceRegistryMutableLayer } from "./ProviderInstanceRegistryLive.ts";

/** Every configured instance, and the default one of each of `drivers` that has none. */
export const deriveProviderInstanceConfigMap = (
  settings: Pick<ServerSettings, "providerInstances">,
  drivers: ReadonlyArray<Pick<AnyProviderDriver<unknown>, "driverKind">>,
): ProviderInstanceConfigMap => {
  const instances: Record<string, ProviderInstanceConfig> = { ...settings.providerInstances };
  for (const { driverKind } of drivers) {
    instances[defaultInstanceIdForDriver(driverKind)] ??= defaultProviderInstanceConfig(driverKind);
  }
  return instances as ProviderInstanceConfigMap;
};

/**
 * Layer that consumes `ProviderInstanceRegistryMutator` and forks a
 * settings-watcher fiber. The fiber's lifetime is tied to the enclosing
 * layer scope (process lifetime in production), so it is interrupted on
 * shutdown without leaking.
 *
 * Errors inside the watcher are logged and swallowed — the registry's own
 * "unavailable" bucket already absorbs unknown drivers and invalid
 * configs, so the only way the watcher could fail is a settings stream
 * tear-down, which logs and exits cleanly.
 */
const settingsWatcher = (drivers: ReadonlyArray<AnyProviderDriver<unknown>>) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const mutator = yield* ProviderInstanceRegistryMutator;
      const serverSettings = yield* ServerSettingsService;
      const settingsChanges = yield* serverSettings.subscribeChanges;
      yield* settingsChanges.pipe(
        Stream.runForEach((next) =>
          mutator
            .reconcile(deriveProviderInstanceConfigMap(next, drivers))
            .pipe(
              Effect.catchCause((cause) =>
                Effect.logError("ProviderInstanceRegistry reconcile failed", cause),
              ),
            ),
        ),
        Effect.forkScoped,
      );
    }),
  );

/**
 * Hydrate `ProviderInstanceRegistry` from `ServerSettings` with `drivers` and
 * keep it in sync with subsequent `streamChanges` emissions. One list feeds
 * both the initial registry and every reconcile.
 *
 * The Layer's two halves:
 *   - `ProviderInstanceRegistryMutableLayer` produces the registry +
 *     mutator from the initial config map. Its scope owns every
 *     per-instance child scope created during reconcile.
 *   - `settingsWatcher` consumes the mutator, acquires its settings
 *     subscription before forking, and runs a daemon fiber in the same scope.
 *
 * Composing via `Layer.provideMerge` makes the watcher's deps available
 * from the mutable layer while still surfacing the registry as an output.
 * The mutator is exposed too: `spi/providerInstances.ts` has instances built again through it.
 */
export const makeProviderInstanceRegistryHydration = <R>(
  drivers: ReadonlyArray<AnyProviderDriver<R>>,
): Layer.Layer<
  ProviderInstanceRegistry | ProviderInstanceRegistryMutator,
  never,
  R | ServerSettingsService
> =>
  Layer.unwrap(
    Effect.gen(function* () {
      const serverSettings = yield* ServerSettingsService;
      const initialSettings: ServerSettings | undefined = yield* serverSettings.getSettings.pipe(
        Effect.orElseSucceed(() => undefined),
      );
      const initialConfigMap =
        initialSettings === undefined
          ? ({} as ProviderInstanceConfigMap)
          : deriveProviderInstanceConfigMap(initialSettings, drivers);

      const mutableLayer = ProviderInstanceRegistryMutableLayer({
        drivers,
        configMap: initialConfigMap,
      });

      return settingsWatcher(drivers).pipe(Layer.provideMerge(mutableLayer));
    }),
  ) as Layer.Layer<
    ProviderInstanceRegistry | ProviderInstanceRegistryMutator,
    never,
    R | ServerSettingsService
  >;
