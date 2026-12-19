import * as NodeOS from "node:os";
import { GrokSettings, ProviderDriverKind } from "@t3tools/contracts";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import { HttpClient } from "effect/http";
import { ChildProcessSpawner } from "effect/process";

import * as BackgroundPolicy from "../../background/BackgroundPolicy.ts";
import { ServerConfig } from "../../config.ts";
import { ServerSettingsService } from "../../serverSettings.ts";
import { ProviderDriverError } from "../Errors.ts";
import { makeGrokAdapter } from "../Layers/GrokAdapter.ts";
import {
  buildInitialGrokProviderSnapshot,
  checkGrokProviderStatus,
  enrichGrokSnapshot,
} from "../Layers/GrokProvider.ts";
import { ProviderEventLoggers } from "../Layers/ProviderEventLoggers.ts";
import { readGrokAccount } from "../Layers/grokUsageLimits.ts";
import { makeManagedServerProvider } from "../makeManagedServerProvider.ts";
import { watchProviderFiles } from "../providerFileWatch.ts";
import {
  defaultProviderContinuationIdentity,
  type ProviderDriver,
  type ProviderInstance,
} from "../ProviderDriver.ts";
import { withInstanceIdentity } from "./instanceIdentity.ts";
import { mergeProviderInstanceEnvironment } from "../ProviderInstanceEnvironment.ts";
import { discoverGrokSkills } from "./GrokSkills.ts";
import {
  makeCachedProviderMaintenanceResolution,
  makeManualOnlyProviderMaintenanceCapabilities,
  makeProviderMaintenanceCapabilities,
  type ProviderMaintenanceCapabilitiesResolver,
  resolveProviderMaintenanceCapabilitiesEffect,
} from "../providerMaintenance.ts";
import {
  haveProviderSnapshotSettingsChanged,
  makeLiveCustomModels,
  makeProviderSnapshotSettingsSource,
  type ProviderSnapshotSettings,
} from "../providerUpdateSettings.ts";
const decodeGrokSettings = Schema.decodeSync(GrokSettings);

const DRIVER_KIND = ProviderDriverKind.make("grok");
// Grok Build's own feed: its installer and a unified build's `grok update`
// read it, and its `latest` names the newest build. npm's @xai-official/grok
// is the legacy 1.x line and never reports a 2.x build.
const GROK_BUILD_FEED = "https://x.ai/cli/unified";
const GROK_BUILD_INSTALL = `curl -fsSL ${GROK_BUILD_FEED}/install.sh | bash`;
const GROK_BUILD_LATEST_TIMEOUT_MS = 4_000;
// Update runs the unified installer, which installs the feed's newest build
// over a unified one and over the legacy grok and agent a zcp@1 container
// carries, so one press moves such a Mate to Grok Build with its home kept
// (measured on zcp@1, 2026-12-12). It installs under `GROK_HOME`, so it runs
// with the instance's environment. No executable means nothing to update,
// not "whatever is on PATH".
const UPDATE: ProviderMaintenanceCapabilitiesResolver = {
  resolve: (context) =>
    Effect.succeed(
      context && context.platform !== "win32"
        ? makeProviderMaintenanceCapabilities({
            provider: DRIVER_KIND,
            packageName: null,
            updateExecutable: "bash",
            updateArgs: ["-c", GROK_BUILD_INSTALL],
            updateCommand: GROK_BUILD_INSTALL,
            updateLockKey: "grok",
            platform: context.platform,
            env: context.env,
          })
        : makeManualOnlyProviderMaintenanceCapabilities({
            provider: DRIVER_KIND,
            packageName: null,
          }),
    ),
};

/** The feed's newest build, or null when the feed does not answer one. */
const readGrokBuildLatest = Effect.fn("readGrokBuildLatest")(function* () {
  const client = yield* HttpClient.HttpClient;
  const response = yield* client.get(`${GROK_BUILD_FEED}/latest`).pipe(
    Effect.flatMap((answer) =>
      answer.status >= 200 && answer.status < 300 ? answer.text : Effect.succeed(""),
    ),
    Effect.timeoutOption(GROK_BUILD_LATEST_TIMEOUT_MS),
    Effect.orElseSucceed(() => Option.none<string>()),
  );
  const version = Option.getOrElse(response, () => "").trim();
  return /^\d+\.\d+\.\d+$/.test(version) ? version : null;
});

export type GrokDriverEnv =
  | BackgroundPolicy.BackgroundPolicy
  | ChildProcessSpawner.ChildProcessSpawner
  | SecureRandom.SecureRandom
  | FileSystem.FileSystem
  | HttpClient.HttpClient
  | Path.Path
  | ProviderEventLoggers
  | ServerConfig
  | ServerSettingsService;

export const GrokDriver: ProviderDriver<GrokSettings, GrokDriverEnv> = {
  driverKind: DRIVER_KIND,
  metadata: {
    displayName: "Grok Build",
    supportsMultipleInstances: true,
  },
  configSchema: GrokSettings,
  defaultConfig: (): GrokSettings => decodeGrokSettings({}),
  create: ({ instanceId, displayName, accentColor, environment, enabled, config }) =>
    Effect.gen(function* () {
      const crypto = yield* SecureRandom.SecureRandom;
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const httpClient = yield* HttpClient.HttpClient;
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const serverSettings = yield* ServerSettingsService;
      const { cwd } = yield* ServerConfig;
      const eventLoggers = yield* ProviderEventLoggers;
      const processEnv = mergeProviderInstanceEnvironment(environment);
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
      const effectiveConfig = { ...config, enabled } satisfies GrokSettings;
      const liveConfig = yield* makeLiveCustomModels(effectiveConfig);
      const resolveMaintenance = yield* makeCachedProviderMaintenanceResolution(
        resolveProviderMaintenanceCapabilitiesEffect(UPDATE, {
          binaryPath: effectiveConfig.binaryPath,
          env: processEnv,
        }).pipe(
          Effect.flatMap((capabilities) =>
            readGrokBuildLatest().pipe(
              Effect.map((latestVersion) => ({ ...capabilities, latestVersion })),
            ),
          ),
          Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
          Effect.provideService(FileSystem.FileSystem, fileSystem),
          Effect.provideService(Path.Path, path),
          Effect.provideService(HttpClient.HttpClient, httpClient),
        ),
      );
      const adapter = yield* makeGrokAdapter(effectiveConfig, {
        environment: processEnv,
        ...(eventLoggers.native ? { nativeEventLogger: eventLoggers.native } : {}),
        instanceId,
      });

      const checkProvider = liveConfig.settings.pipe(
        Effect.flatMap((settings) => checkGrokProviderStatus(settings, processEnv, cwd)),
        Effect.filterOrElse(
          (snapshot) =>
            !(
              effectiveConfig.enabled &&
              snapshot.installed &&
              snapshot.auth.status === "authenticated"
            ),
          (snapshot) =>
            readGrokAccount(processEnv).pipe(
              // The email lets clients recognize one account signed in on several environments.
              Effect.map(({ email, usageLimits }) => ({
                ...snapshot,
                auth: email ? { ...snapshot.auth, email } : snapshot.auth,
                usageLimits,
              })),
            ),
        ),
        Effect.map(stampIdentity),
        Effect.provideService(HttpClient.HttpClient, httpClient),
        Effect.provideService(FileSystem.FileSystem, fileSystem),
        Effect.provideService(Path.Path, path),
        Effect.provideService(SecureRandom.SecureRandom, crypto),
        Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
      );

      const snapshotSettings = makeProviderSnapshotSettingsSource(
        liveConfig.settings,
        serverSettings,
      );
      const files = yield* watchProviderFiles({
        binaryPath: effectiveConfig.binaryPath,
        environment: processEnv,
        credentialFiles: (path) => [
          path.join(
            processEnv.GROK_HOME?.trim() ||
              path.join(processEnv.HOME || processEnv.USERPROFILE || NodeOS.homedir(), ".grok"),
            "auth.json",
          ),
        ],
      });
      const snapshot = yield* makeManagedServerProvider<ProviderSnapshotSettings<GrokSettings>>({
        resolveMaintenance,
        getSettings: snapshotSettings.getSettings,
        streamSettings: snapshotSettings.streamSettings,
        files,
        haveSettingsChanged: haveProviderSnapshotSettingsChanged,
        initialSnapshot: (settings) =>
          buildInitialGrokProviderSnapshot(settings.provider).pipe(Effect.map(stampIdentity)),
        checkProvider,
        enrichSnapshot: ({ settings, snapshot: currentSnapshot, publishSnapshot }) =>
          resolveMaintenance().pipe(
            Effect.flatMap((maintenanceCapabilities) =>
              enrichGrokSnapshot({
                snapshot: currentSnapshot,
                maintenanceCapabilities,
                enableProviderUpdateChecks: settings.enableProviderUpdateChecks,
                publishSnapshot,
                httpClient,
              }),
            ),
          ),
      }).pipe(
        Effect.mapError(
          (cause) =>
            new ProviderDriverError({
              driver: DRIVER_KIND,
              instanceId,
              detail: `Failed to build Grok snapshot: ${cause.message ?? String(cause)}`,
              cause,
            }),
        ),
      );
      const snapshotForCwd = (workspaceCwd: string) =>
        !effectiveConfig.enabled
          ? snapshot.getSnapshot
          : Effect.all([
              snapshot.getSnapshot,
              discoverGrokSkills(effectiveConfig, processEnv, workspaceCwd).pipe(
                Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
                Effect.mapError(
                  (cause) =>
                    new ProviderDriverError({
                      driver: DRIVER_KIND,
                      instanceId,
                      detail: `Failed to discover Grok skills for '${workspaceCwd}'`,
                      cause,
                    }),
                ),
              ),
            ]).pipe(Effect.map(([machineSnapshot, skills]) => ({ ...machineSnapshot, skills })));

      return {
        instanceId,
        driverKind: DRIVER_KIND,
        continuationIdentity,
        displayName,
        accentColor,
        enabled,
        snapshot,
        snapshotForCwd,
        adapter,
        setCustomModels: (customModels) =>
          liveConfig
            .set(customModels)
            .pipe(Effect.andThen(snapshot.refresh), Effect.ignoreCause({ log: true })),
      } satisfies ProviderInstance;
    }),
};
