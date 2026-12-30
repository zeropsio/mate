import { providerUpdateSafetyLayer } from "./spi/ProviderUpdateSafety.ts";
import { rpcUpdateAdmissionLayer } from "./RpcUpdateAdmission.ts";
import { EnvironmentHttpApi } from "@t3tools/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as PtyAdapter from "./terminal/PtyAdapter.ts";
import * as Layer from "effect/Layer";
import { FetchHttpClient, HttpRouter, HttpServer } from "effect/http";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";

import * as BackgroundPolicy from "./background/BackgroundPolicy.ts";
import * as ServerConfig from "./config.ts";
import {
  otlpTracesProxyRouteLayer,
  assetRouteLayer,
  attachmentUploadRouteLayer,
  serverEnvironmentHttpApiLayer,
  staticAndDevRouteLayer,
  apiBodyLimitLayer,
  browserApiCorsLayer,
  httpCompressionLayer,
  withUntracedRequests,
} from "./http.ts";
import {
  guardHttpResponseWriteErrors,
  holdRequestsUntilServing,
} from "./httpResponseErrorGuard.ts";
import { websocketRpcRouteLayer } from "./ws.ts";
import { markLoaderReady } from "./update/UpdateCandidate.ts";
import * as ProviderMaintenanceRunner from "./provider/providerMaintenanceRunner.ts";
import * as ExternalLauncher from "./process/externalLauncher.ts";
import { layerConfig as SqlitePersistenceLayerLive } from "./persistence/Layers/Sqlite.ts";
import * as ServerLifecycleEvents from "./serverLifecycleEvents.ts";
import { loaderDarkLayer, mateUpdateRouteLayer } from "./zerops/mateUpdateHttp.ts";
import { designRouteLayer } from "./zerops/design/designHttp.ts";
import { ZeropsLayerLive, ZeropsConnectionsLive } from "./zerops/zeropsFeedsLayer.ts";
import { AgentCliReleaseLive } from "./spi/agentCliRelease.ts";
import { McpServersLayerLive } from "./zerops/mcp/McpServers.ts";
import * as ThreadFileWrites from "./zerops/ThreadFileWrites.ts";
import * as ComputerCommandShim from "./zerops/computer/CommandShim.ts";
import { ProviderRuntimeEventBusLive } from "./spi/ProviderRuntimeEventBus.ts";
import { ClaudeThreadExtensionRegistry } from "./spi/claudeThreadProfile.ts";
import { ServerCommandReadiness } from "./spi/serverCommandReadiness.ts";
import { ThreadToolPolicyRegistry } from "./spi/threadToolPolicy.ts";
import { ProviderSessionDirectoryLive } from "./provider/Layers/ProviderSessionDirectory.ts";
import * as ProviderSessionRuntime from "./persistence/ProviderSessionRuntime.ts";
import { ProviderAdapterRegistryLive } from "./provider/Layers/ProviderAdapterRegistry.ts";
import * as ModelManifest from "./provider/ModelManifest.ts";
import * as ResetCreditCoordinator from "./provider/Layers/resetCreditCoordinator.ts";
import * as ProviderEventLoggers from "./provider/Layers/ProviderEventLoggers.ts";
import * as DesignWriteGuardModule from "./spi/designWriteGuard.ts";
import * as DesignCopiesModule from "./spi/designCopies.ts";
import * as FilesBeingWrittenModule from "./spi/filesBeingWritten.ts";
import { ProviderServiceLive } from "./provider/Layers/ProviderService.ts";
import { ProviderStatusTriggersLive } from "./provider/Layers/ProviderStatusTriggers.ts";
import { ProviderUsageLimitsIngestionLive } from "./provider/Layers/ProviderUsageLimitsIngestion.ts";
import * as OpenCodeRuntime from "./provider/opencodeRuntime.ts";
import * as ZeropsWorkspaceObserver from "./zerops/ZeropsWorkspaceObserver.ts";
import { makeProviderInstanceRegistryHydration } from "./provider/Layers/ProviderInstanceRegistryHydration.ts";
import { BUILT_IN_DRIVERS, type BuiltInDriversEnv } from "./provider/builtInDrivers.ts";
import type { AnyProviderDriver } from "./provider/ProviderDriver.ts";
import * as TerminalManager from "./terminal/Manager.ts";
import * as TerminalsEndWithSession from "./terminal/terminalsEndWithSession.ts";
import * as CheckpointRefsSweep from "./vcs/checkpointRefsSweep.ts";
import * as GitCheckout from "./git/GitCheckout.ts";
import * as Keybindings from "./keybindings.ts";
import * as ServerRuntimeStartup from "./serverRuntimeStartup.ts";
import { ProviderRegistryLive } from "./provider/Layers/ProviderRegistry.ts";
import * as ServerSettings from "./serverSettings.ts";
import * as ProjectFaviconResolver from "./project/ProjectFaviconResolver.ts";
import * as T3ProjectFileLoader from "./project/T3ProjectFileLoader.ts";
import * as RepositoryIdentityResolver from "./project/RepositoryIdentityResolver.ts";
import * as WorkspaceEntries from "./workspace/WorkspaceEntries.ts";
import * as WorkspaceFileSystem from "./workspace/WorkspaceFileSystem.ts";
import * as WorkspacePaths from "./workspace/WorkspacePaths.ts";
import * as GitVcsDriver from "./vcs/GitVcsDriver.ts";
import * as VcsDriverRegistry from "./vcs/VcsDriverRegistry.ts";
import * as VcsProjectConfig from "./vcs/VcsProjectConfig.ts";
import * as VcsProcess from "./vcs/VcsProcess.ts";
import * as VcsStatusBroadcaster from "./vcs/VcsStatusBroadcaster.ts";
import * as ReviewService from "./review/ReviewService.ts";
import {
  ObservabilityLive,
  SIGNED_URL_PATH_PREFIXES,
} from "./observability/Layers/Observability.ts";
import * as HeapSnapshot from "./observability/HeapSnapshot.ts";
import * as EventLoopMonitor from "./observability/EventLoopMonitor.ts";
import * as ServerEnvironment from "./environment/ServerEnvironment.ts";
import * as RemoteOpenTargets from "./environment/RemoteOpenTargets.ts";
import { authHttpApiLayer, environmentAuthenticatedAuthLayer } from "./auth/http.ts";
import * as ZeropsGitSpawner from "./zerops/ZeropsGitSpawner.ts";
import * as GitExecutionPolicy from "./vcs/gitExecutionPolicy.ts";
import * as ChildHome from "./process/childHome.ts";
import * as ZeropsRepositorySource from "./zerops/ZeropsRepositorySource.ts";
import { computerEntryRouteLayer } from "./zerops/computerEntryHttp.ts";
import { hqKeyRouteLayer } from "./zerops/hqKeyHttp.ts";
import { zeropsSetupRouteLayer } from "./zerops/http.ts";
import { mcpSignInRouteLayer } from "./zerops/mcp/mcpSignInHttp.ts";
import * as ServerSecretStore from "./auth/ServerSecretStore.ts";
import * as AssetSigningKey from "./assets/AssetSigningKey.ts";
import * as RetainedMedia from "./assets/RetainedMedia.ts";
import * as EnvironmentAuth from "./auth/EnvironmentAuth.ts";
import * as ProcessDiagnostics from "./diagnostics/ProcessDiagnostics.ts";
import * as ProcessResourceMonitor from "./diagnostics/ProcessResourceMonitor.ts";
import * as TraceDiagnostics from "./diagnostics/TraceDiagnostics.ts";
import * as NativeTelemetryClient from "./resourceTelemetry/NativeTelemetryClient.ts";
import * as ResourceAttribution from "./resourceTelemetry/ResourceAttribution.ts";
import * as ResourceMonitorBinary from "./resourceTelemetry/ResourceMonitorBinary.ts";
import * as ResourceTelemetry from "./resourceTelemetry/ResourceTelemetry.ts";
import * as UsageLimitSources from "./usage/UsageLimitSources.ts";
import { OrchestrationLayerLive } from "./orchestration/runtimeLayer.ts";
import {
  clearPersistedServerRuntimeState,
  makePersistedServerRuntimeState,
  persistServerRuntimeState,
} from "./serverRuntimeState.ts";
import { orchestrationHttpApiLayer } from "./orchestration/http.ts";
import { makeRedactedHttpLogger } from "@t3tools/shared/httpObservability";
import * as NetService from "@t3tools/shared/Net";
import { ServerActivation } from "./serverActivation.ts";
import { listenOptions } from "./handover.ts";
import { closeIdleOnShutdown, HTTP_PREEMPTIVE_SHUTDOWN_GRACE_MS } from "./httpShutdownGrace.ts";

// MCP handoff thread IDs include escaped provenance and can exceed find-my-way's
// 100-character default for one path segment.
const HTTP_ROUTER_CONFIG = {
  maxParamLength: 512,
} as const;

const ResourceAttributionLayerLive = ResourceAttribution.layer;
const ApplicationObservabilityLive = EventLoopMonitor.layer.pipe(
  Layer.provideMerge(ObservabilityLive),
  Layer.provideMerge(ResourceAttributionLayerLive),
);

const PtyAdapterLive = Layer.unwrap(
  Effect.gen(function* () {
    if (typeof Bun !== "undefined") {
      const BunPtyAdapter = yield* Effect.promise(() => import("./terminal/BunPtyAdapter.ts"));
      return BunPtyAdapter.layer;
    } else {
      const NodePtyAdapter = yield* Effect.promise(() => import("./terminal/NodePtyAdapter.ts"));
      return NodePtyAdapter.layer;
    }
  }),
);

const ServerSettingsLayerLive = ServerSettings.layer.pipe(
  Layer.provide(ServerSecretStore.layer),
  Layer.provideMerge(SqlitePersistenceLayerLive),
);

const NativeTelemetryLayerLive = NativeTelemetryClient.layer.pipe(
  Layer.provide(ResourceMonitorBinary.layer),
);

const ResourceTelemetryLayerLive = ResourceTelemetry.layer.pipe(
  Layer.provideMerge(NativeTelemetryLayerLive),
);

const BackgroundLayerLive = BackgroundPolicy.layer.pipe(
  Layer.provideMerge(ServerSettingsLayerLive),
);

const ResourceDiagnosticsLayerLive = Layer.mergeAll(
  ResourceTelemetryLayerLive,
  ProcessDiagnostics.layer.pipe(Layer.provide(ResourceTelemetryLayerLive)),
  ProcessResourceMonitor.layer.pipe(Layer.provide(ResourceTelemetryLayerLive)),
);

const HttpServerLive = Layer.unwrap(
  Effect.gen(function* () {
    const config = yield* ServerConfig.ServerConfig;
    if (typeof Bun !== "undefined") {
      const BunHttpServer = yield* Effect.promise(
        () => import("@effect/platform-bun/BunHttpServer"),
      );
      return BunHttpServer.layer({
        port: config.port,
        hostname: config.host ?? "127.0.0.1",
        gracefulShutdownTimeout: HTTP_PREEMPTIVE_SHUTDOWN_GRACE_MS,
        websocket: {
          // Negotiate permessage-deflate with clients that offer it; clients
          // that don't still get uncompressed frames on their connection. A
          // dedicated compressor keeps a per-connection sliding window
          // (context takeover) so the compression dictionary is shared across
          // server-to-client frames. Decompression uses the shared
          // decompressor: uWebSockets' dedicated decompressor path can abort
          // connections (close 1006) on valid DEFLATE input — see
          // https://github.com/uNetworking/uWebSockets.js/issues/633.
          perMessageDeflate: {
            compress: "dedicated",
            decompress: "shared",
          },
        },
      });
    } else {
      const [NodeHttpServer, NodeHttp] = yield* Effect.all([
        Effect.promise(() => import("@effect/platform-node/NodeHttpServer")),
        Effect.promise(() => import("node:http")),
      ]);
      return NodeHttpServer.layer(
        () =>
          closeIdleOnShutdown(
            holdRequestsUntilServing(guardHttpResponseWriteErrors(NodeHttp.createServer())),
          ),
        {
          ...listenOptions(config),
          gracefulShutdownTimeout: HTTP_PREEMPTIVE_SHUTDOWN_GRACE_MS,
          // Negotiate permessage-deflate with clients that offer it; clients
          // that don't still get uncompressed frames on their connection.
          // Context takeover stays enabled (ws default) so the compression
          // window is shared across frames — that also makes small frames cheap
          // to compress, so no size threshold is set (ws only honors
          // `threshold` when context takeover is disabled). Level 1: a Mate's
          // shared CPU deflates every frame it sends, and level 1 costs half
          // the CPU of zlib's default 6 for about 17% more bytes of JSON.
          websocket: { perMessageDeflate: { zlibDeflateOptions: { level: 1 } } },
        },
      );
    }
  }),
);

const PlatformServicesLive = Layer.unwrap(
  Effect.gen(function* () {
    if (typeof Bun !== "undefined") {
      const [services, crypto] = yield* Effect.promise(() =>
        Promise.all([
          import("@effect/platform-bun/BunServices"),
          import("@effect/platform-bun/BunCrypto"),
        ]),
      );
      return Layer.mergeAll(services.layer, crypto.layer);
    } else {
      const [services, crypto] = yield* Effect.promise(() =>
        Promise.all([
          import("@effect/platform-node/NodeServices"),
          import("@effect/platform-node/NodeCrypto"),
        ]),
      );
      return Layer.mergeAll(services.layer, crypto.layer);
    }
  }),
);

const ProviderSessionDirectoryLayerLive = ProviderSessionDirectoryLive.pipe(
  Layer.provide(ProviderSessionRuntime.layer),
);

// `ProviderAdapterRegistryLive` is now a facade that resolves kind → adapter
// by looking up the default `ProviderInstance` per driver in the instance
// registry. Adapter construction itself moved inside each driver's
// `create()`; `ProviderEventLoggers.layer` owns the shared native/canonical
// NDJSON writers and is provided at the outer runtime layer so both
// `ProviderService` and the per-instance drivers read the same logger pair.
const ProviderLayerLive = ProviderServiceLive.pipe(
  Layer.provide(ProviderAdapterRegistryLive),
  Layer.provideMerge(ProviderSessionDirectoryLayerLive),
);

const PersistenceLayerLive = Layer.empty.pipe(Layer.provideMerge(SqlitePersistenceLayerLive));

const VcsDriverRegistryLayerLive = VcsDriverRegistry.layer.pipe(
  Layer.provide(VcsProjectConfig.layer),
);

const GitCheckoutLayerLive = GitCheckout.layer.pipe(
  Layer.provideMerge(GitVcsDriver.layer),
  Layer.provideMerge(VcsDriverRegistryLayerLive),
);

const ReviewLayerLive = ReviewService.layer.pipe(
  Layer.provideMerge(GitVcsDriver.layer),
  Layer.provideMerge(VcsDriverRegistryLayerLive),
);

const VcsLayerLive = Layer.empty.pipe(
  Layer.provideMerge(VcsProjectConfig.layer),
  Layer.provideMerge(VcsDriverRegistryLayerLive),
  Layer.provideMerge(GitCheckoutLayerLive),
  Layer.provideMerge(ReviewLayerLive),
  Layer.provideMerge(VcsStatusBroadcaster.layer.pipe(Layer.provide(GitCheckoutLayerLive))),
);

const WorkspaceEntriesLayerLive = WorkspaceEntries.layer.pipe(Layer.provide(WorkspacePaths.layer));

const WorkspaceFileSystemLayerLive = WorkspaceFileSystem.layer.pipe(
  Layer.provide(WorkspacePaths.layer),
  Layer.provide(WorkspaceEntriesLayerLive),
);

const WorkspaceLayerLive = Layer.mergeAll(
  WorkspacePaths.layer,
  WorkspaceEntriesLayerLive,
  WorkspaceFileSystemLayerLive,
);

const ProjectFaviconResolverLayerLive = ProjectFaviconResolver.layer.pipe(
  Layer.provide(WorkspacePaths.layer),
  Layer.provide(T3ProjectFileLoader.layer),
);

const StoredAuthLayerLive = EnvironmentAuth.layer.pipe(
  Layer.provideMerge(PersistenceLayerLive),
  Layer.provide(ServerSecretStore.layer),
);
const AuthLayerLive = Layer.unwrap(
  Effect.gen(function* () {
    const config = yield* ServerConfig.ServerConfig;
    const auth: Layer.Layer<
      Layer.Success<typeof EnvironmentAuth.zeropsLayer>,
      Layer.Error<typeof EnvironmentAuth.zeropsLayer> | Layer.Error<typeof StoredAuthLayerLive>,
      | Layer.Services<typeof EnvironmentAuth.zeropsLayer>
      | Layer.Services<typeof StoredAuthLayerLive>
    > = config.zerops !== undefined ? EnvironmentAuth.zeropsLayer : StoredAuthLayerLive;
    return auth;
  }),
).pipe(Layer.provideMerge(ZeropsConnectionsLive));

const ProviderRuntimeLayerLive = Layer.mergeAll(
  // Subscribes to `account.rate-limits.updated` so usage bars track live
  // telemetry instead of waiting for the next status probe.
  ProviderUsageLimitsIngestionLive,
  ProviderStatusTriggersLive,
).pipe(Layer.provideMerge(ProviderLayerLive), Layer.provideMerge(OrchestrationLayerLive));

/** What a server is built from: production boots `BUILT_IN_DRIVERS`, a scenario Mate its scripted driver. */
export interface ServerLayerOptions {
  readonly drivers: ReadonlyArray<AnyProviderDriver<BuiltInDriversEnv>>;
  /** External native sources for integration tests; product services stay real. */
  readonly nativeServices?: Layer.Layer<
    FileSystem.FileSystem | ChildProcessSpawner.ChildProcessSpawner | PtyAdapter.PtyAdapter,
    never,
    FileSystem.FileSystem | ChildProcessSpawner.ChildProcessSpawner | PtyAdapter.PtyAdapter
  >;
}

const makeRuntimeCoreDependencies = (options: ServerLayerOptions) =>
  Layer.empty
    .pipe(
      Layer.provideMerge(TerminalsEndWithSession.layer),
      Layer.provideMerge(CheckpointRefsSweep.layer),
      // Core Services
      Layer.provideMerge(ServerSettingsLayerLive),
      Layer.provideMerge(GitVcsDriver.layer),
      Layer.provideMerge(VcsLayerLive),
      Layer.provideMerge(ProviderRuntimeLayerLive),
      Layer.provideMerge(TerminalManager.layer),
      Layer.provideMerge(PersistenceLayerLive),
      // Both read a user-owned file out of the state directory and stream changes
      // to clients; neither depends on the other.
      Layer.provideMerge(Layer.mergeAll(Keybindings.layer, UsageLimitSources.layer)),
      Layer.provideMerge(ProviderRegistryLive),
      // The instance registry is the new routing keystone — adapter lookup
      // and runtime ingestion both resolve `ProviderInstanceId`
      // through this layer. Its drivers come from `options.drivers`,
      // its instances from `settings.providerInstances`.
      Layer.provideMerge(makeProviderInstanceRegistryHydration(options.drivers)),
    )
    .pipe(
      // Shared native/canonical NDJSON writers used by both the per-instance
      // drivers (native stream, written from inside each `<X>Adapter`) and
      // `ProviderService` (canonical stream, written after event normalization).
      // Provided once at the runtime level so every consumer sees the same
      // logger instances.
      // `ModelManifest.layer` is the legacy-model classification data, refreshed
      // from the repo's `model-manifest.json` on `main` and applied by the
      // Codex/Claude drivers.
      Layer.provideMerge(
        Layer.mergeAll(
          ProviderEventLoggers.layer,
          ModelManifest.layer,
          ResetCreditCoordinator.layer,
          // Asked by Claude's sessions, answered by the designs: one instance for both.
          DesignWriteGuardModule.layer,
          // Asked by the engine before words go, answered by the designs.
          DesignCopiesModule.layer,
          // Told by Claude's sessions, read by the designs: one instance for both.
          FilesBeingWrittenModule.layer,
        ),
      ),
      // `OpenCodeDriver.create()` yields `OpenCodeRuntime`; previously the old
      // `ProviderRegistryLive` pulled `OpenCodeRuntimeLive` in for itself, but
      // the rewritten registry reads snapshots off the instance registry and
      // no longer transitively provides it. Exposing it at the runtime level
      // keeps a single Live for all opencode consumers.
      Layer.provideMerge(OpenCodeRuntime.OpenCodeRuntimeLive),
      Layer.provideMerge(WorkspaceLayerLive),
      Layer.provideMerge(ProjectFaviconResolverLayerLive),
      Layer.provideMerge(RepositoryIdentityResolver.layer),
      Layer.provideMerge(ServerEnvironment.layer),
      Layer.provideMerge(AuthLayerLive),
      Layer.provideMerge(AssetSigningKey.layer),
      Layer.provideMerge(RetainedMedia.layer),
      Layer.provideMerge(ServerSecretStore.layer),
    );

const makeRuntimeBaseDependencies = (options: ServerLayerOptions) =>
  makeRuntimeCoreDependencies(options).pipe(
    // Misc.
    Layer.provideMerge(BackgroundLayerLive),
    Layer.provideMerge(ResourceDiagnosticsLayerLive),
    Layer.provideMerge(TraceDiagnostics.layer),
    Layer.provideMerge(ExternalLauncher.layer),
    Layer.provideMerge(RemoteOpenTargets.layer),
    Layer.provideMerge(ServerLifecycleEvents.layer),
    Layer.provide(NetService.layer),
  );

/**
 * `apps/server/src/zerops/**` depends on `ProviderRuntimeEventBus`
 * (`spi/ProviderRuntimeEventBus.ts`), never on `ProviderService` directly —
 * that is the SPI seam that keeps the Zerops feeds decoupled from
 * `~/provider/**`. This composition root is where the bus's own
 * `ProviderService` requirement is resolved, reusing `ProviderLayerLive`
 * (memoized, so this does not construct a second provider runtime).
 */
const ProviderRuntimeEventBusLayerLive = ProviderRuntimeEventBusLive.pipe(
  Layer.provide(ProviderLayerLive),
);

/**
 * The Zerops feeds READ from services the runtime already assembles — the
 * provider runtime event bus and the sqlite store — so they sit on TOP of it
 * rather than beside it. Listed among the `provideMerge` calls above they
 * would be treated as a dependency OF the runtime, and their own
 * requirements would leak out to every caller instead of being satisfied.
 */
const makeRuntimeDependencies = (options: ServerLayerOptions) =>
  Layer.mergeAll(
    ZeropsLayerLive,
    McpServersLayerLive.pipe(Layer.provide(ZeropsLayerLive)),
    // It reads the Mate engine the Zerops feeds compose (the same instance, memoized by reference).
    ThreadFileWrites.layer.pipe(Layer.provide(ZeropsLayerLive)),
    // Puts `computer` (work on the person's own computers) on the agents' PATH in a Zerops container.
    ComputerCommandShim.layer,
    // A Mate's agent CLIs move to the versions this release names, through the one runner below.
    AgentCliReleaseLive,
  ).pipe(
    // One runner for the server: an update outlives the socket that started it, and its lock
    // holds across every client.
    Layer.provideMerge(ProviderMaintenanceRunner.layer),
    Layer.provideMerge(providerUpdateSafetyLayer),
    Layer.provideMerge(ProviderRuntimeEventBusLayerLive),
    Layer.provideMerge(makeRuntimeBaseDependencies(options)),
  );

const commandReadinessLayer = HttpRouter.middleware(
  (httpEffect) =>
    Effect.flatMap(ServerRuntimeStartup.ServerRuntimeStartup, (startup) =>
      startup.awaitCommandReady.pipe(Effect.orDie, Effect.andThen(httpEffect)),
    ),
  { global: true },
);

const makeRoutesLayer = Layer.mergeAll(
  HttpApiBuilder.layer(EnvironmentHttpApi).pipe(
    Layer.provide(authHttpApiLayer),
    Layer.provide(orchestrationHttpApiLayer),
    Layer.provide(serverEnvironmentHttpApiLayer),
    Layer.provide(environmentAuthenticatedAuthLayer),
    Layer.provide(apiBodyLimitLayer),
  ),
  otlpTracesProxyRouteLayer,
  assetRouteLayer,
  attachmentUploadRouteLayer,
  zeropsSetupRouteLayer,
  hqKeyRouteLayer,
  computerEntryRouteLayer,
  mcpSignInRouteLayer,
  mateUpdateRouteLayer,
  designRouteLayer,
  staticAndDevRouteLayer,
  websocketRpcRouteLayer,
).pipe(
  Layer.provide(commandReadinessLayer),
  // A dark candidate answers `starting` before any route waits on readiness.
  Layer.provide(loaderDarkLayer),
  Layer.provide(browserApiCorsLayer),
  Layer.provide(httpCompressionLayer),
);

const redactedHttpLogger = makeRedactedHttpLogger(SIGNED_URL_PATH_PREFIXES);

// HttpRouter.serve builds the routes in a private memo map, so the server's
// one TracerDisabledWhen is provided to the served layer, never merged into
// the routes. Its own response logger would log signed URL tokens, so it stays
// off and the redacting one takes its place.
const serveRoutes = (options: {
  readonly routerConfig: typeof HTTP_ROUTER_CONFIG;
  readonly disableLogger?: boolean;
  readonly disableListenLog?: boolean;
}) =>
  HttpRouter.serve(makeRoutesLayer, {
    routerConfig: options.routerConfig,
    disableLogger: true,
    ...(options.disableListenLog === undefined
      ? {}
      : { disableListenLog: options.disableListenLog }),
    ...(options.disableLogger ? {} : { middleware: redactedHttpLogger }),
  }).pipe(withUntracedRequests);

const makeServerLayer = (options: ServerLayerOptions) =>
  Layer.unwrap(
    Effect.gen(function* () {
      const config = yield* ServerConfig.ServerConfig;
      const activation = yield* Deferred.make<void>();
      const awaitActivation = Deferred.await(activation);
      const activationLayer = Layer.succeed(ServerActivation, awaitActivation);
      const runtimeStateParked = yield* Deferred.make<void>();
      const routesReady = yield* Deferred.make<void>();

      const httpListeningLayer = Layer.effectDiscard(
        Effect.gen(function* () {
          yield* HttpServer.HttpServer;
          const startup = yield* ServerRuntimeStartup.ServerRuntimeStartup;
          yield* startup.markHttpListening;
          yield* markLoaderReady("listening");
        }),
      );
      const runtimeStateLayer = Layer.effectDiscard(
        Effect.acquireRelease(
          Effect.gen(function* () {
            yield* Deferred.succeed(runtimeStateParked, undefined).pipe(Effect.orDie);
            yield* awaitActivation;
            const server = yield* HttpServer.HttpServer;
            const address = server.address;
            if (typeof address === "string" || !("port" in address)) {
              return;
            }

            const state = yield* makePersistedServerRuntimeState({
              config,
              port: address.port,
            });
            yield* persistServerRuntimeState({
              path: config.serverRuntimeStatePath,
              state,
            }).pipe(
              Effect.catchCause((cause) =>
                Effect.logWarning("Failed to persist server runtime state", { cause }),
              ),
            );
          }),
          () =>
            clearPersistedServerRuntimeState(config.serverRuntimeStatePath).pipe(
              Effect.catchCause((cause) =>
                Effect.logWarning("Failed to clear server runtime state", { cause }),
              ),
            ),
        ),
      );
      const runtimeServicesLive = ServerRuntimeStartup.layerWithOptions({
        activate: Deferred.succeed(activation, undefined).pipe(Effect.asVoid),
        abort: (error) => Deferred.die(activation, error).pipe(Effect.asVoid),
        awaitAuxiliaryParked: Effect.all(
          [Deferred.await(runtimeStateParked), Deferred.await(routesReady)],
          { concurrency: "unbounded" },
        ).pipe(Effect.asVoid),
      }).pipe(Layer.provideMerge(makeRuntimeDependencies(options)));

      const routesLayer = serveRoutes({
        disableLogger: !config.logWebSocketEvents,
        routerConfig: HTTP_ROUTER_CONFIG,
      }).pipe(Layer.tap(() => Deferred.succeed(routesReady, undefined).pipe(Effect.orDie)));
      const serverApplicationLayer = Layer.mergeAll(
        routesLayer,
        httpListeningLayer,
        runtimeStateLayer,
        HeapSnapshot.layer,
      );

      return serverApplicationLayer.pipe(
        Layer.provideMerge(runtimeServicesLive),
        Layer.provide(activationLayer),
        Layer.provide(ApplicationObservabilityLive),
        Layer.provideMerge(FetchHttpClient.layer),
        Layer.provideMerge(VcsProcess.layer),
        // Zero-dependency seams below the provider runtime and the runtime
        // startup: the thread tool policy registries a driver reads when it
        // builds its adapter, and the command readiness startup completes for
        // layers that sit beneath it.
        Layer.provideMerge(
          Layer.mergeAll(
            ThreadToolPolicyRegistry.layer,
            ClaudeThreadExtensionRegistry.layer,
            ServerCommandReadiness.layer,
            rpcUpdateAdmissionLayer,
          ),
        ),
        // Inside a Zerops container every git spawn above this line is rewritten
        // into `ssh <service> git -C /var/www …`; everything else reaches the
        // platform spawner below unchanged. The repository source reads the
        // container's own mount table (FileSystem, no spawn at all) and is
        // merged here rather than buried in the spawner because the checkpoint
        // reactor reads it too.
        // Every Git, local or on a service, starts no hook and no file-system monitor
        // (gitExecutionPolicy.ts, Jan's re-audit L-3).
        Layer.provideMerge(GitExecutionPolicy.layer),
        Layer.provideMerge(ZeropsGitSpawner.layer),
        Layer.provideMerge(ZeropsWorkspaceObserver.layer),
        Layer.provideMerge(ZeropsRepositorySource.layer),
        Layer.provideMerge(ChildHome.layer),
        Layer.provideMerge(options.nativeServices ?? Layer.empty),
        // The HTTP layer also exports platform services; keep it below native sources.
        Layer.provideMerge(HttpServerLive),
        Layer.provideMerge(PtyAdapterLive),
        Layer.provideMerge(PlatformServicesLive),
      );
    }),
  );

// The CLI supplies configuration. A boot that fails fails the build (`abort`): every step that can
// fail, the engine's boot included, comes before activation.
export const runServer = Layer.launch(makeServerLayer({ drivers: BUILT_IN_DRIVERS }));
