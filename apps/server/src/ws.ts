import type { MateReach } from "@t3tools/shared/mateReach";
import * as Deferred from "effect/Deferred";
import * as Socket from "effect/socket/Socket";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import { type ConnectionIdentity, ZeropsConnections } from "./zerops/ZeropsConnections.ts";
import { ZeropsToldToStop } from "./zerops/ZeropsToldToStop.ts";
import { withStreamWindows } from "./RpcStreamWindow.ts";
import { RpcUpdateAdmission, rpcAdmitOf } from "./RpcUpdateAdmission.ts";
import { ZeropsSetup } from "./zerops/ZeropsSetup.ts";
import { browserWords, ZeropsComputerDoors } from "./zerops/ZeropsComputerDoors.ts";
import { hqKeyOf, ZeropsHqLink } from "./zerops/ZeropsHqLink.ts";
import { ZeropsMateOwner } from "./zerops/ZeropsMateOwner.ts";
import { mateActingChanges, mateActingOf } from "./zerops/mateActing.ts";
import { ThreadFileWrites } from "./zerops/ThreadFileWrites.ts";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import {
  AuthSessionId,
  ClientSurface,
  type OrchestrationClientOrigin,
  OrchestrationGetSnapshotError,
  RpcClientId,
  type ServerProvider,
  SessionSubject,
  WS_METHODS,
  zeropsSubjectOf,
  zeropsUserIdOf,
} from "@t3tools/contracts";
import { HttpRouter, HttpServerRequest, HttpServerRespondable } from "effect/http";
import { RpcSerialization, RpcServer } from "effect/rpc";

import * as ServerConfig from "./config.ts";
import * as Keybindings from "./keybindings.ts";
import * as ExternalLauncher from "./process/externalLauncher.ts";
import { registerOrchestrationRpc } from "./orchestration/registerOrchestrationRpc.ts";
import * as ProjectionSnapshotQuery from "./orchestration/Services/ProjectionSnapshotQuery.ts";
import { rpcInstrumentationLayer } from "./observability/RpcInstrumentation.ts";
import * as ProviderRegistry from "./provider/Services/ProviderRegistry.ts";
import * as ModelManifest from "./provider/ModelManifest.ts";
import * as ProviderMaintenance from "./provider/providerMaintenance.ts";
import * as ProviderService from "./provider/Services/ProviderService.ts";
import * as ProviderMaintenanceRunner from "./provider/providerMaintenanceRunner.ts";
import * as DefectReporter from "./observability/DefectReporter.ts";
import { ProviderInstanceRegistry } from "./provider/Services/ProviderInstanceRegistry.ts";
import { registerServerRpc } from "./registerServerRpc.ts";
import { makeConversationOpenings } from "./conversationOpenings.ts";
import { makeServerConfigFeed } from "./serverConfigFeed.ts";
import { registerProviderRpc } from "./registerProviderRpc.ts";
import * as ServerLifecycleEvents from "./serverLifecycleEvents.ts";
import * as ServerSettings from "./serverSettings.ts";
import { registerTerminalRpc } from "./terminal/registerTerminalRpc.ts";
import { terminalsEndWithOperator } from "./terminal/terminalsEndWithOperator.ts";
import * as TerminalManager from "./terminal/Manager.ts";
import { terminalOutputWindows } from "./terminal/OutputProtocol.ts";
import { callerFolders } from "./workspace/callerFolders.ts";
import { registerWorkspaceRpc } from "./workspace/registerWorkspaceRpc.ts";
import * as WorkspaceEntries from "./workspace/WorkspaceEntries.ts";
import * as WorkspaceFileSystem from "./workspace/WorkspaceFileSystem.ts";
import { registerVcsRpc } from "./vcs/registerVcsRpc.ts";
import * as VcsStatusBroadcaster from "./vcs/VcsStatusBroadcaster.ts";
import * as GitCheckout from "./git/GitCheckout.ts";
import * as ReviewService from "./review/ReviewService.ts";
import * as ServerEnvironment from "./environment/ServerEnvironment.ts";
import * as RemoteOpenTargets from "./environment/RemoteOpenTargets.ts";
import * as BackgroundPolicy from "./background/BackgroundPolicy.ts";
import * as EnvironmentAuth from "./auth/EnvironmentAuth.ts";
import {
  rpcCallerReach,
  rpcCallerOperateLost,
  rpcScopeAuthorizationLayer,
  zeropsSessionScopes,
} from "./auth/RpcAuthorization.ts";
import * as ProcessDiagnostics from "./diagnostics/ProcessDiagnostics.ts";
import * as ProcessResourceMonitor from "./diagnostics/ProcessResourceMonitor.ts";
import * as ResourceTelemetry from "./resourceTelemetry/ResourceTelemetry.ts";
import * as ZeropsAgentAuth from "./zerops/ZeropsAgentAuth.ts";
import { engineArchiveSnapshotOf } from "./zerops/engineOverview.ts";
import { providersForClients } from "./zerops/zeropsAgentProviderOverlay.ts";
import * as ZeropsAgentLoginModule from "./zerops/ZeropsAgentLogin.ts";
import * as ZeropsLoginsModule from "./zerops/ZeropsLogins.ts";
import { registerMcpRpc } from "./zerops/mcp/registerMcpRpc.ts";
import { McpServers } from "./zerops/mcp/McpServers.ts";
import * as ZeropsSignOutModule from "./zerops/ZeropsSignOut.ts";
import * as ZeropsBrowserStreamModule from "./zerops/ZeropsBrowserStream.ts";
import * as ZeropsComputersModule from "./zerops/ZeropsComputers.ts";
import { isZeropsEnvironment } from "./zerops/ZeropsEnvironment.ts";
import * as ZeropsDataConsoleModule from "./zerops/ZeropsDataConsole.ts";
import * as ZeropsFrameCheckModule from "./zerops/ZeropsFrameCheck.ts";
import * as ZeropsMatePeersModule from "./zerops/ZeropsMatePeers.ts";
import * as ZeropsGitRemoteProbeModule from "./zerops/ZeropsGitRemoteProbe.ts";
import * as ZeropsLifecycle from "./zerops/ZeropsLifecycle.ts";
import { ZeropsMateUpdate } from "./zerops/ZeropsMateUpdate.ts";
import { CrewEngine } from "./zerops/crew/CrewEngine.ts";
import { registerCrewRpc } from "./zerops/crew/registerCrewRpc.ts";
import { MateEngine } from "./engine/MateEngine.ts";
import { currentProviderThread } from "./engineSessionDirectory.ts";
import {
  engineStreamWindows,
  registerEngineRpc,
  ServedWsRpcGroup,
} from "./engine/registerEngineRpc.ts";
import { registerZeropsRpc } from "./zerops/registerZeropsRpc.ts";
import { registerDesignRpc } from "./zerops/design/registerDesignRpc.ts";
import * as DesignsModule from "./zerops/design/Designs.ts";
import { DesignMakes } from "./zerops/design/designMakesLayer.ts";
import { registerVoiceRpc } from "./voice/registerVoiceRpc.ts";
import { ZeropsMateAttention } from "./zerops/ZeropsMateAttention.ts";
import * as UsageLimitSources from "./usage/UsageLimitSources.ts";
import * as SessionStore from "./auth/SessionStore.ts";
import { awaitSessionEnd } from "./auth/sessionLifetime.ts";
import { failEnvironmentCredentialRejected, failEnvironmentInternal } from "./auth/http.ts";
import * as ProcessRunner from "./processRunner.ts";
import { makeConnectionTiming } from "./connectionTiming.ts";

const isClientSurface = Schema.is(ClientSurface);
const MAX_CLIENT_APP_VERSION_LENGTH = 64;

// Optional client identity announced on the /ws upgrade URL next to wsTicket.
// Lenient by design: absent or malformed values degrade to {} so a connection
// never fails over attribution metadata.
function readClientConnectionOrigin(
  request: HttpServerRequest.HttpServerRequest,
): OrchestrationClientOrigin {
  const url = HttpServerRequest.toURL(request);
  if (Option.isNone(url)) {
    return {};
  }
  const surface = url.value.searchParams.get("clientSurface");
  const appVersion = url.value.searchParams.get("clientAppVersion")?.trim() ?? "";
  return {
    ...(isClientSurface(surface) ? { surface } : {}),
    ...(appVersion !== "" && appVersion.length <= MAX_CLIENT_APP_VERSION_LENGTH
      ? { appVersion }
      : {}),
  };
}

const makeWsRpcLayer = (
  currentSession: EnvironmentAuth.AuthenticatedSession,
  /** The registry that admitted this socket on HQ's ticket; none where no ticket did. */
  zeropsConnections: ZeropsConnections["Service"] | undefined,
  /** The doors this socket's caller reaches now, for a handler whose answer a door narrows. */
  callerReach: Effect.Effect<MateReach>,
  /** Returns once the caller does not operate the Mate. */
  callerOperateLost: Effect.Effect<void>,
) =>
  ServedWsRpcGroup.toLayer(
    Effect.gen(function* () {
      const currentSessionId = currentSession.sessionId;
      const projectionSnapshotQuery = yield* ProjectionSnapshotQuery.ProjectionSnapshotQuery;
      const keybindings = yield* Keybindings.Keybindings;
      const usageLimitSources = yield* UsageLimitSources.UsageLimitSources;
      const externalLauncher = yield* ExternalLauncher.ExternalLauncher;
      const remoteOpenTargets = yield* RemoteOpenTargets.RemoteOpenTargets;
      const gitCheckout = yield* GitCheckout.GitCheckout;
      const review = yield* ReviewService.ReviewService;
      const vcsStatusBroadcaster = yield* VcsStatusBroadcaster.VcsStatusBroadcaster;
      const terminalManager = yield* TerminalManager.TerminalManager;
      const providerRegistry = yield* ProviderRegistry.ProviderRegistry;
      const modelManifest = yield* ModelManifest.ModelManifest;
      const providerVersionCache = yield* ProviderMaintenance.ProviderVersionCache;
      const providerService = yield* ProviderService.ProviderService;
      const providerMaintenanceRunner = yield* ProviderMaintenanceRunner.ProviderMaintenanceRunner;
      const providerInstances = yield* ProviderInstanceRegistry;
      const config = yield* ServerConfig.ServerConfig;
      const lifecycleEvents = yield* ServerLifecycleEvents.ServerLifecycleEvents;
      const serverSettings = yield* ServerSettings.ServerSettingsService;
      const workspaceEntries = yield* WorkspaceEntries.WorkspaceEntries;
      const workspaceFileSystem = yield* WorkspaceFileSystem.WorkspaceFileSystem;
      const serverEnvironment = yield* ServerEnvironment.ServerEnvironment;
      const { serverVersion, bootId } = yield* serverEnvironment.getDescriptor;
      const backgroundPolicy = yield* BackgroundPolicy.BackgroundPolicy;
      const rpcClientIds = yield* Ref.make(new Set<RpcClientId>());
      yield* Effect.addFinalizer(() =>
        Ref.get(rpcClientIds).pipe(
          Effect.flatMap((clientIds) =>
            Effect.forEach(
              clientIds,
              (clientId) => backgroundPolicy.removeRpcClient(currentSessionId, clientId),
              {
                discard: true,
              },
            ),
          ),
          Effect.ignore,
        ),
      );
      const serverAuth = yield* EnvironmentAuth.EnvironmentAuth;
      const processDiagnostics = yield* ProcessDiagnostics.ProcessDiagnostics;
      const processResourceMonitor = yield* ProcessResourceMonitor.ProcessResourceMonitor;
      const resourceTelemetry = yield* ResourceTelemetry.ResourceTelemetry;
      const zeropsLifecycle = yield* ZeropsLifecycle.ZeropsLifecycle;
      const zeropsAgentAuth = yield* ZeropsAgentAuth.ZeropsAgentAuth;
      const zeropsSetup = Option.getOrUndefined(yield* Effect.serviceOption(ZeropsSetup));
      // A Mate's own server starts its stand-up; absent where no Zerops layer runs.
      const zeropsAgentLogin = yield* ZeropsAgentLoginModule.ZeropsAgentLogin;
      const mateOwner = yield* Effect.serviceOption(ZeropsMateOwner);
      const zeropsLogins = yield* ZeropsLoginsModule.ZeropsLogins;
      // The MCP tab's servers; absent where no Zerops layer runs.
      const mcpServers = yield* Effect.serviceOption(McpServers);
      const zeropsSignOut = yield* ZeropsSignOutModule.ZeropsSignOut;
      const zeropsBrowserStream = yield* ZeropsBrowserStreamModule.ZeropsBrowserStream;
      const zeropsComputers = yield* ZeropsComputersModule.ZeropsComputers;
      const zeropsMateAttention = yield* ZeropsMateAttention;
      const mateEngine = yield* MateEngine;
      const sessionThread = yield* currentProviderThread;
      const updateAdmission = Option.getOrUndefined(
        yield* Effect.serviceOption(RpcUpdateAdmission),
      );
      const zeropsMateUpdate = yield* ZeropsMateUpdate;
      // HQ's word on the Mate's key, as every connected person is told it; none outside Zerops.
      const hqKeyLink = Option.getOrUndefined(yield* Effect.serviceOption(ZeropsHqLink));
      const currentHqKey =
        hqKeyLink === undefined ? Effect.succeed(null) : Effect.map(hqKeyLink.standing, hqKeyOf);
      const zeropsDataConsole = yield* ZeropsDataConsoleModule.ZeropsDataConsole;
      const zeropsGitRemoteProbe = yield* ZeropsGitRemoteProbeModule.ZeropsGitRemoteProbe;
      const zeropsFrameCheck = yield* ZeropsFrameCheckModule.ZeropsFrameCheck;
      const zeropsMatePeers = yield* ZeropsMatePeersModule.ZeropsMatePeers;
      // What a thread's agent wrote, read back; absent where no store backs it.
      const threadFileWrites = Option.getOrUndefined(yield* Effect.serviceOption(ThreadFileWrites));
      const crew = yield* CrewEngine;
      const designs = yield* DesignsModule.Designs;
      const makes = yield* DesignMakes;
      const admit = rpcAdmitOf(updateAdmission);
      const opensFolder = callerFolders(callerReach, review);

      const withZeropsAgentAuth = (providers: ReadonlyArray<ServerProvider>) =>
        zeropsAgentAuth.latest.pipe(
          Effect.map((snapshot) => providersForClients(providers, snapshot)),
        );

      const openings = yield* makeConversationOpenings;
      const configFeed = makeServerConfigFeed({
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
        openings,
      });

      return ServedWsRpcGroup.of({
        ...registerOrchestrationRpc({ projectionSnapshotQuery }),
        [WS_METHODS.engineGetArchivedShellSnapshot]: (input) =>
          mateEngine.wire.readArchived(input.protocol).pipe(
            Effect.map((archived) => engineArchiveSnapshotOf(archived, config.cwd)),
            Effect.mapError(
              (cause) =>
                new OrchestrationGetSnapshotError({
                  message: "Failed to load the engine archive",
                  cause,
                }),
            ),
          ),
        ...registerServerRpc({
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
        }),
        ...registerProviderRpc({
          modelManifest,
          providerInstances,
          providerVersionCache,
          usageLimitSources,
          externalLauncher,
          providerRegistry,
          withZeropsAgentAuth,
          providerService,
          providerMaintenanceRunner,
          sessionThread,
          admit,
        }),
        ...registerMcpRpc({ mcpServers, admit, reach: callerReach }),
        ...registerZeropsRpc({
          zeropsSetup,
          zeropsLifecycle,
          zeropsAgentAuth,
          zeropsAgentLogin,
          zeropsSignOut,
          zeropsLogins,
          zeropsBrowserStream,
          zeropsComputers,
          zeropsMateAttention,
          zeropsMateUpdate,
          isZeropsEnvironment: isZeropsEnvironment(config),
          serverVersion,
          bootId,
          zeropsDataConsole,
          zeropsGitRemoteProbe,
          zeropsFrameCheck,
          zeropsMatePeers,
          subject: SessionSubject.make(currentSession.subject),
          connectionId: currentSessionId,
          zeropsConnections,
          admit,
        }),
        ...registerCrewRpc({
          crew,
          subject: SessionSubject.make(currentSession.subject),
          admit,
        }),
        ...registerEngineRpc({
          engine: mateEngine,
          source: Effect.map(zeropsMateAttention.current, (attention) => attention.source),
          subject: currentSession.subject,
          admit,
          openings,
        }),
        ...registerVcsRpc({
          vcsStatusBroadcaster,
          gitCheckout,
          review,
          serverSettings,
          admit,
          opensFolder,
          operateLost: callerOperateLost,
        }),
        ...registerWorkspaceRpc({
          workspaceEntries,
          workspaceFileSystem,
          threadFileWrites,
          projectionSnapshotQuery,
          admit,
          reach: callerReach,
          opensFolder,
        }),
        ...registerDesignRpc({
          designs,
          makes,
          frameCheck: zeropsFrameCheck,
          admit,
          subject: currentSession.subject,
        }),
        ...registerTerminalRpc({
          terminalManager,
          currentSessionId,
          person: zeropsUserIdOf(SessionSubject.make(currentSession.subject)),
          owner: Option.match(mateOwner, {
            onNone: () => Effect.succeed(undefined),
            onSome: ({ owner }) => owner,
          }),
          isTheirs: (threadId) =>
            zeropsAgentLogin.terminalIsFor(threadId, SessionSubject.make(currentSession.subject)),
          admit,
        }),
        ...registerVoiceRpc({ settings: serverSettings, admit }),
      });
    }),
  );

// A defect in a handler's effect fails only its own request. RpcServer's default
// sends a socket-level Defect frame instead, and the client ends every pending
// request on the socket with it. DefectReporter logs these defects.
const WS_RPC_SERVER_OPTIONS = {
  disableTracing: true,
  disableFatalDefects: true,
} as const;

const decodeFirstWebSocketFrame = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));

export const websocketRpcRouteLayer = HttpRouter.add(
  "GET",
  "/ws",
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const serverAuth = yield* EnvironmentAuth.EnvironmentAuth;
    const config = yield* ServerConfig.ServerConfig;
    const sessions = yield* Effect.serviceOption(SessionStore.SessionStore);
    const connections = yield* Effect.serviceOption(ZeropsConnections);
    const connectionEnded = yield* Deferred.make<void>();
    let rpcRequest = request;
    let handle: string | undefined;
    let ticketed: ConnectionIdentity | undefined;
    const timing = yield* makeConnectionTiming();
    let session: EnvironmentAuth.AuthenticatedSession;
    if (config.zerops !== undefined) {
      if (Option.isNone(connections)) return HttpServerResponse.empty({ status: 503 });
      const socket = yield* Effect.orDie(request.upgrade);
      const reader = yield* Effect.orDie(socket.reader);
      const writer = yield* socket.writer;
      // A process told to stop says it is restarting, or updating for the release loader's
      // switch (`1012` `update`); runs before the socket's own close.
      const toldToStop = yield* Effect.serviceOption(ZeropsToldToStop);
      yield* Effect.addFinalizer(() =>
        Effect.flatMap(
          Option.isSome(toldToStop) ? toldToStop.value.told : Effect.succeed(null),
          (told) =>
            told === null
              ? Effect.void
              : writer.write(new Socket.CloseEvent(1012, told)).pipe(Effect.ignore),
        ),
      );
      const first = yield* reader.pull.pipe(
        Effect.timeoutOption(Duration.seconds(5)),
        Effect.orDie,
      );
      const frame = Option.isSome(first)
        ? yield* decodeFirstWebSocketFrame(
            typeof first.value[0] === "string"
              ? first.value[0]
              : new TextDecoder().decode(first.value[0]),
          ).pipe(Effect.orElseSucceed(() => undefined))
        : undefined;
      timing.ticket();
      const registry = connections.value;
      const terminals = yield* TerminalManager.TerminalManager;
      const admitted = yield* registry.admit(
        frame,
        writer
          .write(new Socket.CloseEvent(4401, "Access ended"))
          .pipe(Effect.ignore, Effect.ensuring(Deferred.succeed(connectionEnded, undefined))),
      );
      if (admitted.kind !== "admitted") {
        // HQ's refusal ends the person's access here; no answer from HQ decides nothing, so the
        // socket closes as unavailable and the browser comes again with a new ticket.
        yield* writer
          .write(
            admitted.kind === "refused"
              ? new Socket.CloseEvent(4401, "Ticket refused")
              : new Socket.CloseEvent(1013, "Try again later"),
          )
          .pipe(Effect.ignore);
        return HttpServerResponse.empty();
      }
      timing.yes();
      yield* Effect.addFinalizer(() => timing.ended);
      const { connection } = admitted;
      yield* Effect.addFinalizer(() =>
        terminals.closeOpenedBy(AuthSessionId.make(connection.connectionId)).pipe(Effect.asVoid),
      );
      handle = connection.ticket;
      ticketed = connection;
      session = {
        sessionId: AuthSessionId.make(connection.connectionId),
        subject: zeropsSubjectOf(connection.userId),
        method: "bearer-access-token",
        scopes: zeropsSessionScopes(connection.admission),
      };
      let buffered = Option.isSome(first) ? first.value.slice(1) : [];
      const restReader: Socket.Reader = {
        ...reader,
        pull: Effect.suspend(() => {
          if (buffered.length === 0) return reader.pull;
          const batch = buffered;
          buffered = [];
          return Effect.succeed([batch[0]!, ...batch.slice(1)] as const);
        }),
      };
      rpcRequest = Object.defineProperty(request.modify({}), "upgrade", {
        value: Effect.succeed({ ...socket, reader: Effect.succeed(restReader) }),
      });
    } else {
      session = yield* serverAuth.authenticateWebSocketUpgrade(request).pipe(
        Effect.catchIf(
          EnvironmentAuth.isServerAuthCredentialError,
          failEnvironmentCredentialRejected,
        ),
        Effect.catchIf(EnvironmentAuth.isServerAuthInternalError, (error) =>
          failEnvironmentInternal("internal_error", error),
        ),
      );
      if (Option.isSome(sessions))
        yield* sessions.value.recordClientConnection(
          session.sessionId,
          readClientConnectionOrigin(request),
        );
    }
    const access =
      handle !== undefined && Option.isSome(connections)
        ? connections.value
            .current(handle)
            .pipe(Effect.map((current) => ({ connection: Option.getOrUndefined(current) })))
        : { scopes: session.scopes };
    // Asked on every operating ticket's call behind the operate door: HQ may name another owner,
    // or refuse the key, while the socket stays open.
    const acting = yield* mateActingOf(session.subject);
    const actingChanges = yield* mateActingChanges;
    const checkBrowser =
      ticketed &&
      (yield* ZeropsComputerDoors).acts(ticketed.sessionId, {
        userId: ticketed.userId,
        from: browserWords(
          Option.getOrUndefined(HttpServerRequest.toURL(request))?.searchParams ??
            new URLSearchParams(),
        ),
      });
    if (ticketed !== undefined)
      yield* terminalsEndWithOperator({
        connection: ticketed,
        openedBy: session.sessionId,
        acting,
        actingChanges,
        terminals: yield* TerminalManager.TerminalManager,
      }).pipe(Effect.forkScoped);
    const rpcWebSocketHttpEffect = yield* Effect.gen(function* () {
      const { protocol, httpEffect } = yield* RpcServer.makeProtocolWithHttpEffectWebsocket;
      // Terminal output and a conversation's opening run ahead of the client's acks, each inside
      // its window, so a chunk of theirs no longer costs a round trip.
      yield* RpcServer.make(ServedWsRpcGroup, WS_RPC_SERVER_OPTIONS).pipe(
        Effect.provideService(
          RpcServer.Protocol,
          withStreamWindows(timing.over(protocol), {
            ...terminalOutputWindows,
            ...engineStreamWindows,
          }),
        ),
        Effect.provide(
          Layer.merge(
            rpcScopeAuthorizationLayer(access, acting, actingChanges, checkBrowser),
            rpcInstrumentationLayer,
          ),
        ),
        Effect.forkScoped,
      );
      // @effect-diagnostics-next-line returnEffectInGen:off
      return httpEffect;
    }).pipe(
      Effect.provide(
        makeWsRpcLayer(
          session,
          handle !== undefined ? Option.getOrUndefined(connections) : undefined,
          rpcCallerReach(access, acting),
          rpcCallerOperateLost(access, acting, actingChanges),
        ).pipe(
          Layer.provideMerge(RpcSerialization.layerJson),
          // Request fibers run in the handlers' context, so this reporter sees
          // their defects, not the rest of the server's.
          Layer.provide(DefectReporter.layer),
          Layer.provide(ProcessRunner.layer),
        ),
      ),
    );
    const endWhenSessionEnds =
      handle !== undefined
        ? Deferred.await(connectionEnded).pipe(Effect.andThen(Effect.interrupt))
        : Option.isSome(sessions)
          ? awaitSessionEnd({
              sessionId: session.sessionId,
              expiresAt: session.expiresAt,
              changes: sessions.value.streamChanges,
            }).pipe(Effect.andThen(Effect.interrupt))
          : Effect.never;
    const serve = Effect.raceFirst(
      rpcWebSocketHttpEffect.pipe(
        Effect.provideService(HttpServerRequest.HttpServerRequest, rpcRequest),
      ),
      endWhenSessionEnds,
    );
    if (handle !== undefined || Option.isNone(sessions)) return yield* serve;
    const store = sessions.value;
    return yield* Effect.acquireUseRelease(
      store.markConnected(session.sessionId),
      () => serve,
      () => store.markDisconnected(session.sessionId),
    );
  }).pipe(
    Effect.catchTags({
      EnvironmentAuthInvalidError: HttpServerRespondable.toResponse,
      EnvironmentInternalError: HttpServerRespondable.toResponse,
    }),
  ),
);
