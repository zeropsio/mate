// @effect-diagnostics nodeBuiltinImport:off
import * as NodeCrypto from "node:crypto";

import type {
  EditorId,
  FileManagerRevealKind,
  MateHqKey,
  ServerConfig as ServerConfigSnapshot,
  ServerConfigProvidersChangedPayload,
  ServerConfigWireEvent,
  ServerProvider,
  WsSubscribeServerConfigRpc,
} from "@t3tools/contracts";
import {
  sameUsageLimitCommandCoverage,
  withUsageLimitsCommands,
} from "@t3tools/shared/usageLimits";
import { HostProcessHostname } from "@t3tools/shared/hostProcess";
import * as Clock from "effect/Clock";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import type * as Rpc from "effect/rpc/Rpc";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import type { EnvironmentAuth } from "./auth/EnvironmentAuth.ts";
import type { ServerConfig } from "./config.ts";
import type { RemoteOpenTargets } from "./environment/RemoteOpenTargets.ts";
import type { ServerEnvironment } from "./environment/ServerEnvironment.ts";
import type { Keybindings } from "./keybindings.ts";
import type { ExternalLauncher } from "./process/externalLauncher.ts";
import type { ProviderRegistry } from "./provider/Services/ProviderRegistry.ts";
import * as ServerSettings from "./serverSettings.ts";
import type { UsageLimitSources } from "./usage/UsageLimitSources.ts";
import type { ZeropsAgentAuth } from "./zerops/ZeropsAgentAuth.ts";
import { providersForClients } from "./zerops/zeropsAgentProviderOverlay.ts";
import type { ZeropsHqLink } from "./zerops/ZeropsHqLink.ts";
import type { ZeropsMateUpdate } from "./zerops/ZeropsMateUpdate.ts";

const CONFIG_DISCOVERY_TIMEOUT = Duration.seconds(5);

const resolveDiscoveryForConfig = <A, E, R>(
  discovery: Effect.Effect<A, E, R>,
  onTimeout: () => A,
) =>
  discovery.pipe(
    Effect.timeoutOption(CONFIG_DISCOVERY_TIMEOUT),
    Effect.map(Option.getOrElse(onTimeout)),
  );

const resolveAvailableEditorsForConfig = <A, E, R>(
  discovery: Effect.Effect<ReadonlyArray<A>, E, R>,
) => resolveDiscoveryForConfig(discovery, () => []);

const resolveFileManagerRevealKindForConfig = <E, R>(
  discovery: Effect.Effect<FileManagerRevealKind | undefined, E, R>,
) => resolveDiscoveryForConfig(discovery, () => undefined);

/** The entries of `next` that differ from `sent`, or null when the list is unchanged. */
export function providersChangedSince(
  sent: ReadonlyArray<ServerProvider>,
  next: ReadonlyArray<ServerProvider>,
  keepCatalogs = false,
): ServerConfigProvidersChangedPayload | null {
  const sentById = new Map(sent.map((provider) => [provider.instanceId, provider]));
  const changed = next.filter(
    (provider) => JSON.stringify(sentById.get(provider.instanceId)) !== JSON.stringify(provider),
  );
  // A refresh restamps a provider's status; its catalogs are the bulk of its entry and seldom move.
  const catalogsKept = keepCatalogs
    ? changed.flatMap((provider) => {
        const previous = sentById.get(provider.instanceId);
        return previous !== undefined &&
          JSON.stringify(catalogsOfProvider(previous)) ===
            JSON.stringify(catalogsOfProvider(provider))
          ? [provider.instanceId]
          : [];
      })
    : [];
  const providers = changed.map((provider) =>
    catalogsKept.includes(provider.instanceId)
      ? { ...provider, models: [], slashCommands: [], skills: [] }
      : provider,
  );
  const instanceIds = next.map((provider) => provider.instanceId);
  const sameInstances =
    instanceIds.length === sent.length &&
    instanceIds.every((instanceId, index) => sent[index]?.instanceId === instanceId);
  if (providers.length === 0 && sameInstances) return null;
  return catalogsKept.length === 0
    ? { providers, instanceIds }
    : { providers, instanceIds, catalogsKept };
}

const catalogsOfProvider = (provider: ServerProvider) => [
  provider.models,
  provider.slashCommands,
  provider.skills,
];

/**
 * A socket's first config answer. The revision is the snapshot's own content, so a client that
 * names it holds exactly this config and is told so instead of being sent it again.
 */
export function openingConfigEvent(
  config: ServerConfigSnapshot,
  heldRevision: string | undefined,
  catalogsLater = false,
  workspacesLater = false,
): ServerConfigWireEvent {
  const revision = NodeCrypto.createHash("sha256")
    .update(JSON.stringify(config))
    .digest("base64url");
  if (heldRevision === revision) return { version: 1, type: "snapshotHeld" };
  // The whole snapshot is for clients that do not ask catalogsLater: the mobile app's installed
  // bundles from before its MOBILE_SERVER_CONFIG_SUBSCRIPTION (apps/mobile/src/connection/runtime.ts)
  // asked it. Deletable once no device runs an update older than the commit that added it.
  if (!catalogsLater) return { version: 1, type: "snapshot", config, revision };
  return {
    version: 1,
    type: "snapshot",
    config: {
      ...config,
      keybindings: [],
      providers: config.providers.map(({ workspaceSnapshots, ...provider }) => ({
        ...provider,
        slashCommands: [],
        skills: [],
        ...(workspacesLater || workspaceSnapshots === undefined ? {} : { workspaceSnapshots }),
      })),
    },
    revision,
    later: true,
  };
}

/** What a `later` snapshot of `config` left out. */
export function catalogsOf(
  config: ServerConfigSnapshot,
  workspacesLater = false,
): ServerConfigWireEvent {
  return {
    version: 1,
    type: "catalogs",
    payload: {
      providers: config.providers.map(
        ({ instanceId, slashCommands, skills, workspaceSnapshots }) => ({
          instanceId,
          slashCommands,
          skills,
          ...(workspacesLater && workspaceSnapshots !== undefined ? { workspaceSnapshots } : {}),
        }),
      ),
      keybindings: config.keybindings,
    },
  };
}

const encodeJsonExit = Schema.encodeUnknownExit(Schema.fromJsonString(Schema.Unknown));
/** An event's JSON length, or -1 where it does not encode. */
const jsonLength = (value: unknown): number => {
  const encoded = encodeJsonExit(value);
  return Exit.isSuccess(encoded) ? encoded.value.length : -1;
};

/** A snapshot's JSON length by its top-level fields, and each provider's with its model count. */
const snapshotParts = (config: ServerConfigSnapshot) => ({
  fields: Object.fromEntries(
    Object.entries(config).map(([field, value]) => [field, jsonLength(value)] as const),
  ),
  providers: config.providers.map(
    (provider) =>
      `${provider.instanceId} ${jsonLength(provider)} B: ${provider.models.length} models ${jsonLength(provider.models)} B, workspaces ${jsonLength(provider.workspaceSnapshots ?? [])} B`,
  ),
});

/** How long after a subscription opens its events are logged by type and size. */
const LOGGED_OPENING_MS = 15_000;

/**
 * Names what a page's config subscription sends while it opens: each event's type, its JSON size
 * and when it went, and the provider instances a change carries. A page's first seconds are where
 * a byte counts; a record of the socket has sizes only.
 */
const logOpeningEvents = <E, R>(
  events: Stream.Stream<ServerConfigWireEvent, E, R>,
): Stream.Stream<ServerConfigWireEvent, E, R> =>
  Stream.unwrap(
    Effect.map(Clock.currentTimeMillis, (openedAt) =>
      events.pipe(
        Stream.tap((event) =>
          Effect.gen(function* () {
            const afterMs = (yield* Clock.currentTimeMillis) - openedAt;
            if (afterMs > LOGGED_OPENING_MS) return;
            yield* Effect.logInfo("config feed: sent", {
              type: event.type,
              bytes: jsonLength(event),
              afterMs,
              ...(event.type === "snapshot" && event.later === true ? { later: true } : {}),
              ...(event.type === "snapshot" ? { parts: snapshotParts(event.config) } : {}),
              ...(event.type === "providersChanged" || event.type === "providerStatuses"
                ? { instances: event.payload.providers.map((provider) => provider.instanceId) }
                : {}),
            });
          }),
        ),
      ),
    ),
  );

/**
 * How long the catalogs after a `later` snapshot wait: the conversation a page opens is asked on the same
 * socket at once and is drawn within a few hundred milliseconds (web-trace: first chunk median
 * 155 ms, complete 281), so they go out behind it.
 */
const CATALOGS_AFTER = Duration.seconds(1);

const PROVIDER_STATUS_DEBOUNCE_MS = 200;

interface ServerConfigFeedDeps {
  readonly keybindings: Keybindings["Service"];
  readonly providerRegistry: ProviderRegistry["Service"];
  readonly usageLimitSources: UsageLimitSources["Service"];
  readonly serverSettings: ServerSettings.ServerSettingsService["Service"];
  readonly serverEnvironment: ServerEnvironment["Service"];
  readonly serverAuth: EnvironmentAuth["Service"];
  readonly externalLauncher: ExternalLauncher["Service"];
  readonly remoteOpenTargets: RemoteOpenTargets["Service"];
  readonly config: ServerConfig["Service"];
  readonly zeropsAgentAuth: ZeropsAgentAuth["Service"];
  readonly zeropsMateUpdate: ZeropsMateUpdate["Service"];
  readonly hqKeyLink: ZeropsHqLink["Service"] | undefined;
  readonly currentHqKey: Effect.Effect<MateHqKey | null>;
  readonly withZeropsAgentAuth: (
    providers: ReadonlyArray<ServerProvider>,
  ) => Effect.Effect<ReadonlyArray<ServerProvider>>;
}

export const makeServerConfigFeed = ({
  keybindings,
  providerRegistry,
  usageLimitSources,
  serverSettings,
  serverEnvironment,
  serverAuth,
  externalLauncher,
  remoteOpenTargets,
  config,
  zeropsAgentAuth,
  zeropsMateUpdate,
  hqKeyLink,
  currentHqKey,
  withZeropsAgentAuth,
}: ServerConfigFeedDeps) => {
  // Only clients that answer /usage-limits themselves see it in the catalogs;
  // an older client would send the injected command to the provider.
  const loadServerConfig = (options: { readonly usageLimitsCommand: boolean }) =>
    Effect.gen(function* () {
      const keybindingsConfig = yield* keybindings.loadConfigState;
      const currentProviders = yield* providerRegistry.getProviders.pipe(
        Effect.flatMap(withZeropsAgentAuth),
      );
      const providers = options.usageLimitsCommand
        ? withUsageLimitsCommands(currentProviders, yield* usageLimitSources.current)
        : currentProviders;
      const settings = ServerSettings.redactServerSettingsForClient(
        yield* serverSettings.getSettings,
      );
      const environment = yield* serverEnvironment.getDescriptor;
      const auth = yield* serverAuth.getDescriptor();
      const hqKey = yield* currentHqKey;
      const hostname = (yield* HostProcessHostname).trim();
      const availableEditors: ReadonlyArray<EditorId> = yield* resolveAvailableEditorsForConfig(
        externalLauncher.resolveAvailableEditors(),
      );
      const fileManagerRevealKind = availableEditors.includes("file-manager")
        ? yield* resolveFileManagerRevealKindForConfig(
            externalLauncher.resolveFileManagerRevealKind(),
          )
        : undefined;

      return {
        environment,
        auth,
        cwd: config.cwd,
        keybindingsConfigPath: config.keybindingsConfigPath,
        keybindings: keybindingsConfig.keybindings,
        issues: keybindingsConfig.issues,
        providers,
        availableEditors,
        // Same discovery-with-timeout treatment as editors: a slow probe
        // must not stall server.getConfig, so it degrades to no targets.
        remoteOpenTargets: yield* resolveAvailableEditorsForConfig(
          remoteOpenTargets.resolveTargets(),
        ),
        ...(hostname.length > 0 ? { hostname } : {}),
        observability: {
          logsDirectoryPath: config.logsDir,
          localTracingEnabled: true,
          ...(config.otlpTracesUrl !== undefined ? { otlpTracesUrl: config.otlpTracesUrl } : {}),
          otlpTracesEnabled: config.otlpTracesUrl !== undefined,
          ...(config.otlpMetricsUrl !== undefined ? { otlpMetricsUrl: config.otlpMetricsUrl } : {}),
          otlpMetricsEnabled: config.otlpMetricsUrl !== undefined,
          ...(config.otlpLogsUrl !== undefined ? { otlpLogsUrl: config.otlpLogsUrl } : {}),
          otlpLogsEnabled: config.otlpLogsUrl !== undefined,
        },
        settings,
        ...(hqKey === null ? {} : { hqKey }),
        shellResumeCompletionMarker: true,
        ...(fileManagerRevealKind === undefined
          ? {}
          : {
              shellRevealInFileManager: true,
              shellRevealInFileManagerKind: fileManagerRevealKind,
            }),
      };
    });

  const subscribe = (input: Rpc.Payload<typeof WsSubscribeServerConfigRpc>) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const usageLimitsCommand = input.usageLimitsCommand === true;
        // Subscribe before the snapshot so changes made while it loads are buffered.
        const keybindingsChanges = yield* keybindings.subscribeChanges;
        const settingsChanges = yield* serverSettings.subscribeChanges;
        const config = yield* loadServerConfig({ usageLimitsCommand });
        const keybindingsUpdates = keybindingsChanges.pipe(
          Stream.map((event) => ({
            version: 1 as const,
            type: "keybindingsUpdated" as const,
            payload: {
              keybindings: event.keybindings,
              issues: event.issues,
            },
          })),
        );
        const providerStatuses = Stream.zipLatestWith(
          // The registry stream carries changes only. Seed it with the current
          // providers so a source refresh that lands before any provider change
          // still pairs up and reaches the client. On Zerops the agents' sign-in
          // flag changes what the picker offers, so its feed drives this too.
          Stream.zipLatestWith(
            Stream.concat(
              Stream.fromEffect(providerRegistry.getProviders),
              providerRegistry.streamChanges,
            ),
            Stream.concat(Stream.fromEffect(zeropsAgentAuth.latest), zeropsAgentAuth.changes),
            (providers, snapshot) => providersForClients(providers, snapshot),
          ),
          usageLimitSources.streamChanges.pipe(
            // Quota updates already have their own stream. Republish the model
            // catalog only when the set of providers offered the command changes.
            Stream.changesWith(usageLimitsCommand ? sameUsageLimitCommandCoverage : () => true),
          ),
          (providers, sources) =>
            usageLimitsCommand ? withUsageLimitsCommands(providers, sources) : providers,
        ).pipe(
          // Both sides replay their current value, so the first pairing normally
          // repeats the snapshot the client already holds. Compare against that
          // snapshot rather than dropping blindly: a refresh that landed between
          // the snapshot and the subscription still goes out.
          (updates) => Stream.concat(Stream.make(config.providers), updates),
          Stream.changesWith((previous, next) => JSON.stringify(previous) === JSON.stringify(next)),
          Stream.drop(1),
          Stream.debounce(Duration.millis(PROVIDER_STATUS_DEBOUNCE_MS)),
        );
        // A provider entry carries its whole model and command catalog, and a
        // refresh restamps only the one it looked at: a capable client is sent
        // just the entries that differ from what it was last sent.
        const providerUpdates: Stream.Stream<ServerConfigWireEvent> =
          input.providerChanges === true
            ? providerStatuses.pipe(
                Stream.mapAccum(
                  (): ReadonlyArray<ServerProvider> => config.providers,
                  (sent, providers) => {
                    const payload = providersChangedSince(
                      sent,
                      providers,
                      input.catalogsKept === true,
                    );
                    return [
                      providers,
                      payload === null
                        ? []
                        : [
                            {
                              version: 1 as const,
                              type: "providersChanged" as const,
                              payload,
                            },
                          ],
                    ] as const;
                  },
                ),
              )
            : providerStatuses.pipe(
                Stream.map((providers) => ({
                  version: 1 as const,
                  type: "providerStatuses" as const,
                  payload: { providers },
                })),
              );
        // The only source of reported quota: the stream emits the
        // current set before any change, so the snapshot carrying it too
        // would just send every client the same array twice per connect.
        // Gated on the subscriber's capability flag because an
        // already-shipped client decodes this stream against the old
        // event union and its whole config subscription dies on an
        // unknown member.
        const usageLimitSourceUpdates =
          input.usageLimitSources === true
            ? usageLimitSources.streamChanges.pipe(
                Stream.map((sources) => ({
                  version: 1 as const,
                  type: "usageLimitSourcesUpdated" as const,
                  payload: { sources },
                })),
              )
            : Stream.empty;
        const settingsUpdates = settingsChanges.pipe(
          Stream.map((settings) => ServerSettings.redactServerSettingsForClient(settings)),
          Stream.map((settings) => ({
            version: 1 as const,
            type: "settingsUpdated" as const,
            payload: { settings },
          })),
        );

        const mateUpdates =
          input.mateUpdate === true
            ? zeropsMateUpdate.changes.pipe(
                Stream.map((update) => ({
                  version: 1 as const,
                  type: "mateUpdate" as const,
                  payload: { update: update ?? null },
                })),
              )
            : Stream.empty;
        // Seeded with the snapshot's word so only a change goes out.
        const hqKeyUpdates =
          input.hqKey === true && hqKeyLink !== undefined
            ? hqKeyLink.changes.pipe(
                Stream.mapEffect(() => currentHqKey),
                (words) => Stream.concat(Stream.make(config.hqKey ?? null), words),
                Stream.changesWith(
                  (previous, next) => JSON.stringify(previous) === JSON.stringify(next),
                ),
                Stream.drop(1),
                Stream.map((hqKey) => ({
                  version: 1 as const,
                  type: "hqKey" as const,
                  payload: { hqKey },
                })),
              )
            : Stream.empty;
        const liveUpdates = Stream.merge(
          Stream.merge(mateUpdates, hqKeyUpdates),
          Stream.merge(
            keybindingsUpdates,
            Stream.merge(providerUpdates, Stream.merge(settingsUpdates, usageLimitSourceUpdates)),
          ),
        );

        const opening = openingConfigEvent(
          config,
          input.heldRevision,
          input.catalogsLater === true,
          input.workspacesLater === true,
        );
        // From the same read as the snapshot: with it, the client holds exactly the config its
        // revision names, and the live changes after it are measured against that config.
        const catalogs: Stream.Stream<ServerConfigWireEvent> =
          opening.type === "snapshot" && opening.later === true
            ? Stream.fromEffect(
                Effect.as(
                  Effect.sleep(CATALOGS_AFTER),
                  catalogsOf(config, input.workspacesLater === true),
                ),
              )
            : Stream.empty;

        // The live changes go after the catalogs, so the client holds the snapshot's config whole
        // before any change: they are subscribed already, so none is lost.
        return Stream.make(opening).pipe(
          Stream.concat(catalogs),
          Stream.concat(liveUpdates),
          logOpeningEvents,
        );
      }),
    );

  return { subscribe };
};
