import { Connection } from "@t3tools/client-runtime/connection";
import { SharedEnvironmentDescriptorsRef } from "@t3tools/client-runtime/environment";
import { shellSnapshotLoaderLayer } from "@t3tools/client-runtime/state/shell";
import * as Layer from "effect/Layer";
import { Atom } from "effect/reactivity";

import type { FoundationHotModule } from "../lib/foundation-fast-refresh";
import { hotSwappableAtomRuntime } from "../lib/hot-swappable-atom-runtime";
import { runtimeContextLayer } from "../lib/runtime";
import { mateDescriptors } from "../features/zerops/mate-descriptors";
import { appAtomRegistry } from "../state/atom-registry";
import {
  mobileBackgroundActivityObserverLayer,
  mobileBackgroundActivityReporterLayer,
} from "./background-activity";
import { connectionPlatformLayer } from "./platform";

declare const module: { readonly hot?: FoundationHotModule } | undefined;

const providedConnectionPlatformLayer = connectionPlatformLayer.pipe(
  Layer.provide(runtimeContextLayer),
);

const snapshotLoaderLayer = shellSnapshotLoaderLayer;

type ConnectionLayerSource =
  | typeof Connection.layer
  | typeof snapshotLoaderLayer
  | typeof runtimeContextLayer
  | typeof connectionPlatformLayer
  | typeof mobileBackgroundActivityObserverLayer
  | typeof mobileBackgroundActivityReporterLayer;

/**
 * What this app asks of a Mate's config feed. The catalogs follow the snapshot (`catalogsLater`)
 * as they do for the web; builds before this one ask the whole snapshot.
 */
export const MOBILE_SERVER_CONFIG_SUBSCRIPTION = {
  usageLimitSources: true,
  usageLimitsCommand: true,
  catalogsLater: true,
  workspacesLater: true,
} as const;

const providedClientConnectionLayer = Layer.merge(
  // The same input as the config state's (state/server.ts), so the state reads this session's feed.
  Connection.layerWithOptions(MOBILE_SERVER_CONFIG_SUBSCRIPTION),
  snapshotLoaderLayer,
).pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      runtimeContextLayer,
      providedConnectionPlatformLayer,
      mobileBackgroundActivityObserverLayer,
      // A Mate's connect reads its descriptor through the tab's share, beside the probe and the door.
      Layer.succeed(SharedEnvironmentDescriptorsRef, { descriptor: mateDescriptors.descriptor }),
    ),
  ),
);

const connectionLayer = mobileBackgroundActivityReporterLayer.pipe(
  Layer.provideMerge(providedClientConnectionLayer),
);

export const connectionAtomRuntime: Atom.AtomRuntime<
  Layer.Success<ConnectionLayerSource>,
  Layer.Error<ConnectionLayerSource>
> = hotSwappableAtomRuntime({
  id: "t3.mobile.connection-runtime",
  hotModule: typeof module === "undefined" ? undefined : module.hot,
  registry: appAtomRegistry,
  layer: connectionLayer,
});
