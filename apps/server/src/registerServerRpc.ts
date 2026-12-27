import { type AuthSessionId, RpcClientId, WS_METHODS, type WsRpcGroup } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import type * as Rpc from "effect/rpc/Rpc";
import type * as RpcGroup from "effect/rpc/RpcGroup";
import * as Stream from "effect/Stream";

import type { BackgroundPolicy } from "./background/BackgroundPolicy.ts";
import type { ServerConfig } from "./config.ts";
import type { ProcessDiagnostics } from "./diagnostics/ProcessDiagnostics.ts";
import type { ProcessResourceMonitor } from "./diagnostics/ProcessResourceMonitor.ts";
import * as TraceDiagnostics from "./diagnostics/TraceDiagnostics.ts";
import type { Keybindings } from "./keybindings.ts";
import type { ExternalLauncher } from "./process/externalLauncher.ts";
import type { ResourceTelemetry } from "./resourceTelemetry/ResourceTelemetry.ts";
import type { RpcAdmit } from "./RpcUpdateAdmission.ts";
import type { makeServerConfigFeed } from "./serverConfigFeed.ts";
import type { ServerLifecycleEvents } from "./serverLifecycleEvents.ts";
import * as ServerSettings from "./serverSettings.ts";

type ServerRpcTag =
  | typeof WS_METHODS.serverProbe
  | typeof WS_METHODS.serverUpsertKeybinding
  | typeof WS_METHODS.serverRemoveKeybinding
  | typeof WS_METHODS.serverUpdateSettings
  | typeof WS_METHODS.serverGetTraceDiagnostics
  | typeof WS_METHODS.serverGetProcessDiagnostics
  | typeof WS_METHODS.serverGetProcessResourceHistory
  | typeof WS_METHODS.serverGetResourceTelemetryHistory
  | typeof WS_METHODS.serverRetryResourceTelemetry
  | typeof WS_METHODS.serverSignalProcess
  | typeof WS_METHODS.serverReportClientActivity
  | typeof WS_METHODS.shellOpenInEditor
  | typeof WS_METHODS.subscribeServerConfig
  | typeof WS_METHODS.subscribeServerLifecycle
  | typeof WS_METHODS.subscribeResourceTelemetry;

type ServerRpc = Extract<RpcGroup.Rpcs<typeof WsRpcGroup>, { readonly _tag: ServerRpcTag }>;

type ServerRpcHandlers = {
  readonly [Current in ServerRpc as Rpc.Tag<Current>]: Rpc.ToHandlerFn<
    Current,
    Rpc.Tag<Current> extends typeof WS_METHODS.serverGetTraceDiagnostics
      ? TraceDiagnostics.TraceDiagnostics
      : never
  >;
};

interface RegisterServerRpcDeps {
  readonly configFeed: ReturnType<typeof makeServerConfigFeed>;
  readonly keybindings: Keybindings["Service"];
  readonly serverSettings: ServerSettings.ServerSettingsService["Service"];
  readonly config: ServerConfig["Service"];
  readonly processDiagnostics: ProcessDiagnostics["Service"];
  readonly processResourceMonitor: ProcessResourceMonitor["Service"];
  readonly resourceTelemetry: ResourceTelemetry["Service"];
  readonly backgroundPolicy: BackgroundPolicy["Service"];
  readonly rpcClientIds: Ref.Ref<Set<RpcClientId>>;
  readonly currentSessionId: AuthSessionId;
  readonly externalLauncher: ExternalLauncher["Service"];
  readonly lifecycleEvents: ServerLifecycleEvents["Service"];
  readonly admit: RpcAdmit;
}

const writeKeybindings = (
  keybindings: RegisterServerRpcDeps["keybindings"],
  writes: {
    readonly remove: ReadonlyArray<
      Parameters<RegisterServerRpcDeps["keybindings"]["removeKeybindingRule"]>[0]
    >;
    readonly upsert?: Parameters<RegisterServerRpcDeps["keybindings"]["upsertKeybindingRule"]>[0];
  },
) =>
  Effect.forEach(writes.remove, (rule) => keybindings.removeKeybindingRule(rule), {
    discard: true,
  }).pipe(
    Effect.andThen(
      writes.upsert === undefined ? Effect.void : keybindings.upsertKeybindingRule(writes.upsert),
    ),
  );

type SettingsInput = Parameters<ServerRpcHandlers[typeof WS_METHODS.serverUpdateSettings]>[0];

const settingsWritten = (
  serverSettings: RegisterServerRpcDeps["serverSettings"],
  input: SettingsInput,
) => {
  if (
    input.patch !== undefined &&
    ("providerInstances" in input.patch || "projectScriptOverrides" in input.patch)
  )
    // A defect, since a page this old cannot decode an error it does not know.
    return Effect.die(new Error("This page is older than the Mate. Reload the page."));
  if (input.personaPatch !== undefined) return serverSettings.updateSettings(input.personaPatch);
  if (input.patch !== undefined) return serverSettings.updateSettings(input.patch);
  const write =
    "providerInstance" in input
      ? { providerInstance: input.providerInstance }
      : { projectScript: input.projectScript };
  return serverSettings
    .updateSettingsFrom(() => Effect.succeed([write, undefined]))
    .pipe(Effect.map(([settings]) => settings));
};

export const registerServerRpc = ({
  configFeed,
  keybindings,
  serverSettings,
  config,
  processDiagnostics,
  processResourceMonitor,
  resourceTelemetry,
  backgroundPolicy,
  rpcClientIds,
  currentSessionId,
  externalLauncher,
  lifecycleEvents,
  admit,
}: RegisterServerRpcDeps) =>
  ({
    [WS_METHODS.serverProbe]: (_input) => Effect.succeed({}),
    [WS_METHODS.serverUpsertKeybinding]: (rule) =>
      admit(WS_METHODS.serverUpsertKeybinding, keybindings.upsertKeybindingRule(rule)),
    [WS_METHODS.serverRemoveKeybinding]: (rule) =>
      admit(WS_METHODS.serverRemoveKeybinding, keybindings.removeKeybindingRule(rule)),
    [WS_METHODS.serverUpdateSettings]: (input) =>
      admit(
        WS_METHODS.serverUpdateSettings,
        settingsWritten(serverSettings, input).pipe(
          // A project action's shortcut, written with its action in this one request.
          Effect.tap(() =>
            "keybindings" in input && input.keybindings !== undefined
              ? writeKeybindings(keybindings, input.keybindings)
              : Effect.void,
          ),
          Effect.map(ServerSettings.redactServerSettingsForClient),
        ),
      ),
    [WS_METHODS.serverGetTraceDiagnostics]: (_input) =>
      TraceDiagnostics.readTraceDiagnostics({
        traceFilePath: config.serverTracePath,
        maxFiles: config.traceMaxFiles,
      }),
    [WS_METHODS.serverGetProcessDiagnostics]: (_input) => processDiagnostics.read,
    [WS_METHODS.serverGetProcessResourceHistory]: (input) =>
      processResourceMonitor.readHistory(input),
    [WS_METHODS.serverGetResourceTelemetryHistory]: (input) => resourceTelemetry.readHistory(input),
    [WS_METHODS.serverRetryResourceTelemetry]: (_input) =>
      admit(WS_METHODS.serverRetryResourceTelemetry, resourceTelemetry.retry),
    [WS_METHODS.serverSignalProcess]: (input) =>
      admit(WS_METHODS.serverSignalProcess, processDiagnostics.signal(input)),
    [WS_METHODS.serverReportClientActivity]: (input, metadata) =>
      Ref.update(rpcClientIds, (clientIds) => {
        const next = new Set(clientIds);
        next.add(RpcClientId.make(metadata.client.id));
        return next;
      }).pipe(
        Effect.andThen(
          backgroundPolicy.reportClientActivity(
            currentSessionId,
            RpcClientId.make(metadata.client.id),
            input,
          ),
        ),
      ),
    [WS_METHODS.shellOpenInEditor]: (input) =>
      admit(WS_METHODS.shellOpenInEditor, externalLauncher.launchEditor(input)),
    [WS_METHODS.subscribeServerConfig]: (input) => configFeed.subscribe(input),
    [WS_METHODS.subscribeServerLifecycle]: (_input) =>
      Stream.unwrap(
        Effect.gen(function* () {
          const snapshot = yield* lifecycleEvents.snapshot;
          const snapshotEvents = Array.from(snapshot.events).toSorted(
            (left, right) => left.sequence - right.sequence,
          );
          const liveEvents = lifecycleEvents.stream.pipe(
            Stream.filter((event) => event.sequence > snapshot.sequence),
          );
          return Stream.concat(Stream.fromIterable(snapshotEvents), liveEvents);
        }),
      ),
    [WS_METHODS.subscribeResourceTelemetry]: (_input) =>
      Stream.unwrap(
        Effect.map(resourceTelemetry.subscribe, ({ latest, changes }) =>
          Stream.concat(Stream.make(latest), changes),
        ),
      ),
  }) satisfies ServerRpcHandlers;
