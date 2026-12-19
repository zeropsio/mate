/**
 * OpenCodeDriver — `ProviderDriver` for the OpenCode runtime.
 *
 * Mirrors the Codex / Claude drivers: a plain value whose `create()`
 * bundles `snapshot` / `adapter` closures over the
 * per-instance `OpenCodeSettings`.
 *
 * Two instances with different `serverUrl`s therefore talk to independent
 * OpenCode servers; when no `serverUrl` is set, the adapter spins up its own
 * scoped child processes, and those child
 * processes are released when the registry scope closes.
 *
 * @module provider/Drivers/OpenCodeDriver
 */
import { OpenCodeSettings, ProviderDriverKind } from "@t3tools/contracts";
import { HostProcessPlatform } from "@t3tools/shared/hostProcess";
import { mergePathValues } from "@t3tools/shared/shell";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import { HttpClient } from "effect/http";
import { ChildProcessSpawner } from "effect/process";

import * as BackgroundPolicy from "../../background/BackgroundPolicy.ts";
import { ServerConfig } from "../../config.ts";
import { ServerSettingsService } from "../../serverSettings.ts";
import { ProviderDriverError } from "../Errors.ts";
import { makeOpenCodeAdapter } from "../Layers/OpenCodeAdapter.ts";
import { readOpenCodeGoUsageLimits } from "../Layers/openCodeUsageLimits.ts";
import {
  checkOpenCodeProviderStatus,
  makePendingOpenCodeProvider,
  openCodeSkillsToServerProviderSkills,
  openCodeCommandsToServerProviderSlashCommands,
} from "../Layers/OpenCodeProvider.ts";
import { ProviderEventLoggers } from "../Layers/ProviderEventLoggers.ts";
import { makeManagedServerProvider } from "../makeManagedServerProvider.ts";
import { watchProviderFiles } from "../providerFileWatch.ts";
import { makeUnavailableUsageLimits } from "../providerUsageLimits.ts";
import type { OpenCodeClient } from "@opencode/client";
import {
  OpenCodeRuntime,
  loadOpenCodeCommands,
  loadOpenCodeModels,
  loadOpenCodeSkills,
  withZeropsMcpServerOff,
} from "../opencodeRuntime.ts";
import * as OpenCodeServerOwner from "../OpenCodeServerOwner.ts";
import {
  defaultProviderContinuationIdentity,
  type ProviderDriver,
  type ProviderInstance,
} from "../ProviderDriver.ts";
import { withInstanceIdentity } from "./instanceIdentity.ts";
import { mergeProviderInstanceEnvironment } from "../ProviderInstanceEnvironment.ts";
import {
  enrichProviderSnapshotWithVersionAdvisory,
  makeCachedProviderMaintenanceResolution,
  makePackageManagedProviderMaintenanceResolver,
  normalizeCommandPath,
  resolveProviderMaintenanceCapabilitiesEffect,
} from "../providerMaintenance.ts";
import {
  haveProviderSnapshotSettingsChanged,
  makeLiveCustomModels,
  makeProviderSnapshotSettingsSource,
  type ProviderSnapshotSettings,
} from "../providerUpdateSettings.ts";
const decodeOpenCodeSettings = Schema.decodeSync(OpenCodeSettings);

const DRIVER_KIND = ProviderDriverKind.make("opencode");

function isOpenCodeNativeCommandPath(commandPath: string): boolean {
  const normalized = normalizeCommandPath(commandPath);
  return (
    normalized.endsWith("/.opencode/bin/opencode") ||
    normalized.endsWith("/.opencode/bin/opencode.exe")
  );
}

/**
 * Puts the official installer's `~/.opencode/bin` on PATH after the inherited entries, as zcp's
 * OpenCode adapter looks: PATH first, then the installer's location. A Mate container's image installs
 * OpenCode there and only a login shell's rc adds it to PATH, so the supervised server never found it.
 */
export function withOpenCodeInstallerPath(
  environment: NodeJS.ProcessEnv,
  homeDir: string,
  platform: NodeJS.Platform,
  pathService: Path.Path,
): NodeJS.ProcessEnv {
  if (platform === "win32") return environment;
  const installerBin = pathService.join(homeDir, ".opencode", "bin");
  return { ...environment, PATH: mergePathValues(environment.PATH, installerBin, platform) };
}

const UPDATE = makePackageManagedProviderMaintenanceResolver({
  provider: DRIVER_KIND,
  npmPackageName: "@opencode/cli",
  nativeUpdate: {
    args: ["upgrade"],
    isCommandPath: isOpenCodeNativeCommandPath,
    // One version comes from OpenCode's installer, the one the image runs: it puts exactly that
    // version in `~/.opencode/bin` whatever is there. `opencode upgrade <version>` cannot: a late
    // OpenCode 1 (1.19.3) refuses to cross to 2 and exits 0, asking for `--major`, which installs
    // the latest instead, which 1.14.19 does not know and which OpenCode 2 rejects.
    pin: (version) => ({
      executable: "bash",
      args: [
        "-c",
        // A failed download fails the update, never an empty script run as a success.
        'set -o pipefail; curl -fsSL https://opencode.ai/install | bash -s -- --version "$1" --no-modify-path',
        "opencode-install",
        version,
      ],
    }),
  },
});

export type OpenCodeDriverEnv =
  | BackgroundPolicy.BackgroundPolicy
  | ChildProcessSpawner.ChildProcessSpawner
  | SecureRandom.SecureRandom
  | FileSystem.FileSystem
  | HttpClient.HttpClient
  | OpenCodeRuntime
  | Path.Path
  | ProviderEventLoggers
  | ServerConfig
  | ServerSettingsService;

export const OpenCodeDriver: ProviderDriver<OpenCodeSettings, OpenCodeDriverEnv> = {
  driverKind: DRIVER_KIND,
  metadata: {
    displayName: "OpenCode",
    supportsMultipleInstances: true,
  },
  configSchema: OpenCodeSettings,
  defaultConfig: (): OpenCodeSettings => decodeOpenCodeSettings({}),
  create: ({ instanceId, displayName, accentColor, environment, enabled, config }) =>
    Effect.gen(function* () {
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const fileSystem = yield* FileSystem.FileSystem;
      const pathService = yield* Path.Path;
      const openCodeRuntime = yield* OpenCodeRuntime;
      const serverConfig = yield* ServerConfig;
      const httpClient = yield* HttpClient.HttpClient;
      const serverSettings = yield* ServerSettingsService;
      const eventLoggers = yield* ProviderEventLoggers;
      const processEnv = withOpenCodeInstallerPath(
        mergeProviderInstanceEnvironment(environment),
        serverConfig.homeDir,
        yield* HostProcessPlatform,
        pathService,
      );
      const continuationIdentity = defaultProviderContinuationIdentity({
        driverKind: DRIVER_KIND,
        instanceId,
      });
      const stampIdentity = withInstanceIdentity({
        instanceId,
        driverKind: DRIVER_KIND,
        displayName,
        accentColor,
        continuationGroupKey: continuationIdentity.continuationKey,
      });
      const effectiveConfig = { ...config, enabled } satisfies OpenCodeSettings;
      const liveConfig = yield* makeLiveCustomModels(effectiveConfig);
      const resolveMaintenance = yield* makeCachedProviderMaintenanceResolution(
        resolveProviderMaintenanceCapabilitiesEffect(UPDATE, {
          binaryPath: effectiveConfig.binaryPath,
          env: processEnv,
        }).pipe(
          Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
          Effect.provideService(FileSystem.FileSystem, fileSystem),
          Effect.provideService(Path.Path, pathService),
        ),
      );

      const adapter = yield* makeOpenCodeAdapter(effectiveConfig, {
        instanceId,
        environment: processEnv,
        ...(eventLoggers.native ? { nativeEventLogger: eventLoggers.native } : {}),
      });
      const serverOwner = yield* OpenCodeServerOwner.make({
        binaryPath: effectiveConfig.binaryPath,
        ...(effectiveConfig.serverPassword
          ? { serverPassword: effectiveConfig.serverPassword }
          : {}),
        environment: withZeropsMcpServerOff(processEnv),
      });

      const usageUnavailable = (
        unavailable: Omit<Parameters<typeof makeUnavailableUsageLimits>[0], "checkedAt">,
      ) =>
        Effect.map(DateTime.now, (now) =>
          makeUnavailableUsageLimits({ checkedAt: DateTime.formatIso(now), ...unavailable }),
        );
      /** A use of the instance's OpenCode server: its own, or the external one its settings name. */
      const withOpenCodeClient = <A, E>(use: (client: OpenCodeClient) => Effect.Effect<A, E>) =>
        effectiveConfig.serverUrl.trim().length > 0
          ? Effect.scoped(
              Effect.gen(function* () {
                const server = yield* openCodeRuntime.connectToOpenCodeServer({
                  binaryPath: effectiveConfig.binaryPath,
                  serverUrl: effectiveConfig.serverUrl,
                  ...(effectiveConfig.serverPassword
                    ? { serverPassword: effectiveConfig.serverPassword }
                    : {}),
                  environment: processEnv,
                });
                return yield* use(
                  openCodeRuntime.createOpenCodeClient({
                    baseUrl: server.url,
                    ...(effectiveConfig.serverPassword
                      ? { serverPassword: effectiveConfig.serverPassword }
                      : {}),
                  }),
                );
              }),
            )
          : serverOwner.withServer((server) =>
              use(
                openCodeRuntime.createOpenCodeClient({
                  baseUrl: server.url,
                  serverPassword: server.serverPassword,
                }),
              ),
            );

      const checkProvider = Effect.all(
        {
          provider: liveConfig.settings.pipe(
            Effect.flatMap((settings) =>
              checkOpenCodeProviderStatus(settings, serverConfig.cwd, processEnv),
            ),
          ),
          usageLimits: effectiveConfig.enabled
            ? withOpenCodeClient((client) =>
                readOpenCodeGoUsageLimits(client, serverConfig.cwd),
              ).pipe(
                Effect.catch((error) =>
                  usageUnavailable({ reason: "probeFailed", message: error.detail }),
                ),
              )
            : usageUnavailable({ reason: "unsupported" }),
        },
        { concurrency: "unbounded" },
      ).pipe(
        Effect.map(({ provider, usageLimits }) => ({ ...provider, usageLimits })),
        Effect.map(stampIdentity),
        Effect.provideService(FileSystem.FileSystem, fileSystem),
        Effect.provideService(Path.Path, pathService),
        Effect.provideService(OpenCodeServerOwner.OpenCodeServerOwner, serverOwner),
        Effect.provideService(OpenCodeRuntime, openCodeRuntime),
      );
      // A directory OpenCode has not read before lists no skills or commands until its catalog
      // loads, and the catalog loads whole: once its models are listed, so are the rest.
      const loadWorkspaceInventory = (client: OpenCodeClient, cwd: string) =>
        loadOpenCodeModels(client, cwd).pipe(
          Effect.timeout("10 seconds"),
          Effect.ignore,
          Effect.andThen(
            Effect.all(
              {
                skills: loadOpenCodeSkills(client, cwd),
                commands: loadOpenCodeCommands(client, cwd).pipe(
                  Effect.timeout("10 seconds"),
                  Effect.orElseSucceed(() => []),
                ),
              },
              { concurrency: "unbounded" },
            ),
          ),
        );
      const loadWorkspaceForCwd = (cwd: string) =>
        withOpenCodeClient((client) => loadWorkspaceInventory(client, cwd));

      const snapshotSettings = makeProviderSnapshotSettingsSource(
        liveConfig.settings,
        serverSettings,
      );
      const files = yield* watchProviderFiles({
        binaryPath: effectiveConfig.binaryPath,
        environment: processEnv,
        // OpenCode 2 keeps its sign-ins in its database, beside every session: no file of
        // their own to watch, only the binary.
        credentialFiles: () => [],
      });
      const snapshot = yield* makeManagedServerProvider<ProviderSnapshotSettings<OpenCodeSettings>>(
        {
          resolveMaintenance,
          getSettings: snapshotSettings.getSettings,
          streamSettings: snapshotSettings.streamSettings,
          files,
          haveSettingsChanged: haveProviderSnapshotSettingsChanged,
          checkProviderOnSettingsChange: () => false,
          initialSnapshot: (settings) =>
            makePendingOpenCodeProvider(settings.provider).pipe(Effect.map(stampIdentity)),
          checkProvider,
          enrichSnapshot: ({ settings, snapshot, publishSnapshot }) =>
            resolveMaintenance().pipe(
              Effect.flatMap((maintenanceCapabilities) =>
                enrichProviderSnapshotWithVersionAdvisory(snapshot, maintenanceCapabilities, {
                  enableProviderUpdateChecks: settings.enableProviderUpdateChecks,
                }),
              ),
              Effect.provideService(HttpClient.HttpClient, httpClient),
              Effect.flatMap((enrichedSnapshot) => publishSnapshot(enrichedSnapshot)),
            ),
        },
      ).pipe(
        Effect.mapError(
          (cause) =>
            new ProviderDriverError({
              driver: DRIVER_KIND,
              instanceId,
              detail: `Failed to build OpenCode snapshot: ${cause.message ?? String(cause)}`,
              cause,
            }),
        ),
      );

      return {
        instanceId,
        driverKind: DRIVER_KIND,
        continuationIdentity,
        displayName,
        accentColor,
        enabled,
        snapshot,
        snapshotForCwd: (cwd) =>
          !effectiveConfig.enabled
            ? snapshot.getSnapshot
            : Effect.all([
                snapshot.getSnapshot,
                loadWorkspaceForCwd(cwd).pipe(Effect.timeout("20 seconds")),
              ]).pipe(
                Effect.map(([machineSnapshot, { skills, commands }]) => ({
                  ...machineSnapshot,
                  skills: openCodeSkillsToServerProviderSkills(skills),
                  slashCommands: openCodeCommandsToServerProviderSlashCommands(commands),
                })),
                Effect.mapError(
                  (cause) =>
                    new ProviderDriverError({
                      driver: DRIVER_KIND,
                      instanceId,
                      detail: `Failed to probe OpenCode commands and skills for '${cwd}'`,
                      cause,
                    }),
                ),
              ),
        adapter,
        setCustomModels: (customModels) =>
          liveConfig
            .set(customModels)
            .pipe(Effect.andThen(snapshot.refresh), Effect.ignoreCause({ log: true })),
      } satisfies ProviderInstance;
    }),
};
