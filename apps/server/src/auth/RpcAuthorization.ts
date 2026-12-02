import {
  AuthAccessReadScope,
  AuthOrchestrationOperateScope,
  AuthOrchestrationReadScope,
  AuthRelayReadScope,
  AuthRelayWriteScope,
  AuthReviewWriteScope,
  AuthTerminalOperateScope,
  AuthExecOperateScope,
  AuthZeropsClientScopes,
  ORCHESTRATION_WS_METHODS,
  type AuthEnvironmentScope,
  EnvironmentAuthorizationError,
  RpcScopeAuthorization,
  WS_METHODS,
  WsRpcGroup,
} from "@t3tools/contracts";
import { roleAtLeast } from "@t3tools/shared/zeropsRoles";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as RpcGroup from "effect/rpc/RpcGroup";
import * as RpcSchema from "effect/rpc/RpcSchema";

import type { KeyUnsafe, MateActing } from "../zerops/ZeropsHqLink.ts";
import type { ConnectionIdentity } from "../zerops/ZeropsConnections.ts";

type WsRpcMethod = RpcGroup.Rpcs<typeof WsRpcGroup>["_tag"];

/**
 * Keep authorization coverage coupled to the RPC group itself. Adding an RPC to
 * `WsRpcGroup` without choosing a scope is a type error instead of a production
 * runtime failure.
 */
const RPC_REQUIRED_SCOPES = {
  [ORCHESTRATION_WS_METHODS.getWorkflowScript]: AuthOrchestrationReadScope,
  [ORCHESTRATION_WS_METHODS.searchThreads]: AuthOrchestrationReadScope,
  [ORCHESTRATION_WS_METHODS.subscribeShell]: AuthOrchestrationReadScope,
  [ORCHESTRATION_WS_METHODS.getArchivedShellSnapshot]: AuthOrchestrationReadScope,
  [WS_METHODS.execRun]: AuthExecOperateScope,
  [WS_METHODS.serverProbe]: AuthOrchestrationReadScope,
  [WS_METHODS.serverGetConfig]: AuthOrchestrationReadScope,
  [WS_METHODS.serverRefreshProviders]: AuthOrchestrationOperateScope,
  [WS_METHODS.serverUpdateProvider]: AuthOrchestrationOperateScope,
  [WS_METHODS.providerConsumeResetCredit]: AuthOrchestrationOperateScope,
  [WS_METHODS.serverUpdateServer]: AuthOrchestrationOperateScope,
  [WS_METHODS.serverUpdateServerWithProgress]: AuthOrchestrationOperateScope,
  [WS_METHODS.serverUpsertKeybinding]: AuthOrchestrationOperateScope,
  [WS_METHODS.serverRemoveKeybinding]: AuthOrchestrationOperateScope,
  [WS_METHODS.serverGetSettings]: AuthOrchestrationReadScope,
  [WS_METHODS.serverUpdateSettings]: AuthOrchestrationOperateScope,
  [WS_METHODS.serverDiscoverSourceControl]: AuthOrchestrationReadScope,
  [WS_METHODS.serverGetTraceDiagnostics]: AuthOrchestrationReadScope,
  [WS_METHODS.serverGetProcessDiagnostics]: AuthOrchestrationReadScope,
  [WS_METHODS.serverGetProcessResourceHistory]: AuthOrchestrationReadScope,
  [WS_METHODS.serverGetResourceTelemetryHistory]: AuthOrchestrationReadScope,
  [WS_METHODS.serverRetryResourceTelemetry]: AuthOrchestrationOperateScope,
  [WS_METHODS.serverSignalProcess]: AuthOrchestrationOperateScope,
  [WS_METHODS.serverReportClientActivity]: AuthOrchestrationReadScope,
  [WS_METHODS.serverReportHostPowerState]: AuthOrchestrationOperateScope,
  [WS_METHODS.serverGetBackgroundPolicy]: AuthOrchestrationReadScope,
  [WS_METHODS.cloudGetRelayClientStatus]: AuthRelayReadScope,
  [WS_METHODS.cloudInstallRelayClient]: AuthRelayWriteScope,
  [WS_METHODS.sourceControlLookupRepository]: AuthOrchestrationReadScope,
  [WS_METHODS.sourceControlCloneRepository]: AuthOrchestrationOperateScope,
  [WS_METHODS.projectsListEntries]: AuthOrchestrationReadScope,
  [WS_METHODS.projectsReadFile]: AuthOrchestrationReadScope,
  [WS_METHODS.projectsSearchContents]: AuthOrchestrationReadScope,
  [WS_METHODS.projectsSearchEntries]: AuthOrchestrationReadScope,
  [WS_METHODS.projectsWriteFile]: AuthOrchestrationOperateScope,
  [WS_METHODS.shellOpenInEditor]: AuthOrchestrationOperateScope,
  [WS_METHODS.filesystemBrowse]: AuthOrchestrationReadScope,
  [WS_METHODS.assetsCreateUrl]: AuthOrchestrationReadScope,
  [WS_METHODS.attachmentsCreateUploadUrl]: AuthOrchestrationOperateScope,
  [WS_METHODS.attachmentsDelete]: AuthOrchestrationOperateScope,
  [WS_METHODS.providerUploadFeedback]: AuthOrchestrationOperateScope,
  [WS_METHODS.mcpServersList]: AuthOrchestrationReadScope,
  [WS_METHODS.mcpServersAdd]: AuthOrchestrationOperateScope,
  [WS_METHODS.mcpServersRemove]: AuthOrchestrationOperateScope,
  [WS_METHODS.mcpServersSetEnabled]: AuthOrchestrationOperateScope,
  [WS_METHODS.mcpServersReconnect]: AuthOrchestrationOperateScope,
  [WS_METHODS.mcpServersSignIn]: AuthOrchestrationOperateScope,
  [WS_METHODS.mcpServersFinishSignIn]: AuthOrchestrationOperateScope,
  [WS_METHODS.mcpServersSignOut]: AuthOrchestrationOperateScope,
  [WS_METHODS.mcpServersUpdate]: AuthOrchestrationOperateScope,
  [WS_METHODS.subscribeVcsStatus]: AuthOrchestrationReadScope,
  // `git ls-remote` against the checkout's own remote: a read of what is
  // already there, with no ref written and nothing fetched (guide 4.5).
  [WS_METHODS.zeropsGitProbeRemote]: AuthOrchestrationReadScope,
  // What this thread's agent wrote, from its own record: the same read as the
  // thread itself. Nothing is read from disk.
  [WS_METHODS.threadsFileWrites]: AuthOrchestrationReadScope,
  [WS_METHODS.threadsWrittenFile]: AuthOrchestrationReadScope,
  [WS_METHODS.subscribeResourceTelemetry]: AuthOrchestrationReadScope,
  // Every Zerops feed method is a READ. Mutating the project stays the
  // agent's job through MCP, never a client RPC.
  [WS_METHODS.zeropsLifecycleGet]: AuthOrchestrationReadScope,
  [WS_METHODS.zeropsStandUpRetry]: AuthOrchestrationOperateScope,
  [WS_METHODS.subscribeZeropsLifecycle]: AuthOrchestrationReadScope,
  [WS_METHODS.subscribeZeropsMateCopies]: AuthOrchestrationReadScope,
  [WS_METHODS.subscribeZeropsAgentAuth]: AuthOrchestrationReadScope,
  [WS_METHODS.subscribeZeropsHealth]: AuthOrchestrationReadScope,
  [WS_METHODS.subscribeZeropsStandUpVerdict]: AuthOrchestrationReadScope,
  [WS_METHODS.subscribeZeropsAttention]: AuthOrchestrationReadScope,
  // A login session runs a real command in a real terminal on the user's
  // behalf — the same authority as `terminal.write`/`terminal.open`, not a
  // read.
  [WS_METHODS.zeropsAgentAuthCheck]: AuthTerminalOperateScope,
  [WS_METHODS.zeropsAgentLoginStart]: AuthTerminalOperateScope,
  [WS_METHODS.zeropsAgentLoginCancel]: AuthTerminalOperateScope,
  [WS_METHODS.zeropsAgentLoginSubmitCode]: AuthTerminalOperateScope,
  // Signs an agent out everywhere this Mate can reach — the same authority
  // as starting or cancelling a login, not a read.
  [WS_METHODS.zeropsAgentLoginSignOut]: AuthTerminalOperateScope,
  // Adding a login makes another place a sign-in can run, removing one signs
  // it out — the same authority as the login RPCs above.
  [WS_METHODS.zeropsLoginAdd]: AuthTerminalOperateScope,
  [WS_METHODS.zeropsLoginRemove]: AuthTerminalOperateScope,
  // Viewing the container's browser is a read, like every other Zerops feed;
  // clicking/typing into it is a real action on the user's behalf — the same
  // authority as any other environment-mutating RPC.
  [WS_METHODS.subscribeZeropsBrowserStream]: AuthOrchestrationReadScope,
  // The Mac's live view, the same pair: watching is a read, a click or typing operates.
  [WS_METHODS.subscribeZeropsMacStream]: AuthOrchestrationReadScope,
  [WS_METHODS.zeropsMacInput]: AuthOrchestrationOperateScope,
  [WS_METHODS.zeropsMacForget]: AuthOrchestrationOperateScope,
  // These container operations need the same session scope as exec.run.
  [WS_METHODS.zeropsDraftPreview]: AuthExecOperateScope,
  [WS_METHODS.zeropsRunVersionCheck]: AuthExecOperateScope,
  [WS_METHODS.zeropsRunVersionStart]: AuthExecOperateScope,
  [WS_METHODS.zeropsRunVersionStop]: AuthExecOperateScope,
  [WS_METHODS.zeropsMateUpdate]: AuthExecOperateScope,
  // A check reads the manifest; it does not operate.
  [WS_METHODS.zeropsMateCheckUpdate]: AuthOrchestrationReadScope,
  // Every connected person keeps their own connection open with a fresh ticket.
  [WS_METHODS.zeropsExtendGrant]: AuthOrchestrationReadScope,
  // Every Data Console request in this slice is a read (no write token ever
  // passed to the console); slice 2 splits mutating request kinds onto
  // AuthOrchestrationOperateScope.
  [WS_METHODS.zeropsDataConsoleCall]: AuthOrchestrationReadScope,
  [WS_METHODS.subscribeZeropsDataConsole]: AuthOrchestrationReadScope,
  // Crew mode (ARCHITECTURE §6): reading the feed and the crew home is a read;
  // saving the home or pressing anything on a crew surface starts crew work on
  // the person's behalf, the same authority as sending in a conversation (`engineSend`).
  [WS_METHODS.subscribeZeropsCrew]: AuthOrchestrationReadScope,
  [WS_METHODS.zeropsCrewFilesGet]: AuthOrchestrationReadScope,
  [WS_METHODS.zeropsCrewFilesPut]: AuthOrchestrationOperateScope,
  [WS_METHODS.zeropsCrewCommand]: AuthOrchestrationOperateScope,
  [WS_METHODS.zeropsCrewPropose]: AuthOrchestrationOperateScope,
  [WS_METHODS.zeropsCrewTaskPage]: AuthOrchestrationReadScope,
  // The Mate engine's conversation: reading it is the same read as any feed
  // (AuthOrchestrationReadScope); sending, stopping, continuing, answering, dismissing,
  // steering and the other engine writes operate the Mate's conversation on the person's
  // behalf (AuthOrchestrationOperateScope).
  [WS_METHODS.subscribeEngineConversation]: AuthOrchestrationReadScope,
  [WS_METHODS.subscribeEngineRows]: AuthOrchestrationReadScope,
  [WS_METHODS.engineReadEarlier]: AuthOrchestrationReadScope,
  [WS_METHODS.engineGetArchivedShellSnapshot]: AuthOrchestrationReadScope,
  [WS_METHODS.engineReadRun]: AuthOrchestrationReadScope,
  [WS_METHODS.engineReadDetail]: AuthOrchestrationReadScope,
  // A height the person's own view laid a page out at: anyone who can read the page records it.
  [WS_METHODS.engineRecordPageHeight]: AuthOrchestrationReadScope,
  [WS_METHODS.engineReceipt]: AuthOrchestrationReadScope,
  [WS_METHODS.engineSend]: AuthOrchestrationOperateScope,
  [WS_METHODS.engineStop]: AuthOrchestrationOperateScope,
  [WS_METHODS.engineContinue]: AuthOrchestrationOperateScope,
  [WS_METHODS.engineAnswer]: AuthOrchestrationOperateScope,
  [WS_METHODS.engineDismiss]: AuthOrchestrationOperateScope,
  [WS_METHODS.engineSteer]: AuthOrchestrationOperateScope,
  [WS_METHODS.engineSwitchModel]: AuthOrchestrationOperateScope,
  [WS_METHODS.engineSetArchived]: AuthOrchestrationOperateScope,
  [WS_METHODS.engineSetRuntimeMode]: AuthOrchestrationOperateScope,
  [WS_METHODS.engineAssignAgent]: AuthOrchestrationOperateScope,
  [WS_METHODS.vcsRefreshStatus]: AuthOrchestrationReadScope,
  [WS_METHODS.vcsPull]: AuthOrchestrationOperateScope,
  [WS_METHODS.gitRunStackedAction]: AuthOrchestrationOperateScope,
  [WS_METHODS.gitResolvePullRequest]: AuthOrchestrationOperateScope,
  [WS_METHODS.gitPreparePullRequestThread]: AuthOrchestrationOperateScope,
  [WS_METHODS.vcsListRefs]: AuthOrchestrationReadScope,
  [WS_METHODS.vcsCreateWorktree]: AuthOrchestrationOperateScope,
  [WS_METHODS.vcsRemoveWorktree]: AuthOrchestrationOperateScope,
  [WS_METHODS.vcsCreateRef]: AuthOrchestrationOperateScope,
  [WS_METHODS.vcsSwitchRef]: AuthOrchestrationOperateScope,
  [WS_METHODS.reviewGetDiffPreview]: AuthReviewWriteScope,
  [WS_METHODS.reviewGetDiffFileContents]: AuthReviewWriteScope,
  [WS_METHODS.terminalOpen]: AuthTerminalOperateScope,
  [WS_METHODS.terminalAttach]: AuthTerminalOperateScope,
  [WS_METHODS.terminalWrite]: AuthTerminalOperateScope,
  [WS_METHODS.terminalResize]: AuthTerminalOperateScope,
  [WS_METHODS.terminalClear]: AuthTerminalOperateScope,
  [WS_METHODS.terminalRestart]: AuthTerminalOperateScope,
  [WS_METHODS.terminalClose]: AuthTerminalOperateScope,
  [WS_METHODS.subscribeTerminalEvents]: AuthTerminalOperateScope,
  [WS_METHODS.subscribeTerminalMetadata]: AuthTerminalOperateScope,
  [WS_METHODS.subscribeServerConfig]: AuthOrchestrationReadScope,
  [WS_METHODS.subscribeServerLifecycle]: AuthOrchestrationReadScope,
  [WS_METHODS.subscribeAuthAccess]: AuthAccessReadScope,
  [WS_METHODS.subscribeBackgroundPolicy]: AuthOrchestrationReadScope,
} as const satisfies Readonly<Record<WsRpcMethod, AuthEnvironmentScope>>;

export function requiredScopeForRpcMethod(method: string): AuthEnvironmentScope {
  if (!Object.hasOwn(RPC_REQUIRED_SCOPES, method)) {
    throw new Error(`RPC method ${method} has no declared authorization scope.`);
  }
  const requiredScope = RPC_REQUIRED_SCOPES[method as WsRpcMethod];
  if (requiredScope === undefined) {
    throw new Error(`RPC method ${method} has no declared authorization scope.`);
  }
  return requiredScope;
}

export const rpcAuthorizationError = (requiredScope: AuthEnvironmentScope) =>
  new EnvironmentAuthorizationError({
    message: `The authenticated token is missing required scope: ${requiredScope}.`,
    requiredScope,
  });

/** The scopes whose calls act in the Mate: on someone else's Mate, its owner's alone. */
const OPERATING_SCOPES: ReadonlySet<AuthEnvironmentScope> = new Set([
  AuthOrchestrationOperateScope,
  AuthTerminalOperateScope,
  AuthExecOperateScope,
]);

/**
 * The calls under an operating scope that only watch: what a colleague reading along still
 * subscribes to. Every other operating call acts, so the client's read-along (`agentAdmission`)
 * holds on the server too.
 */
const WATCHING_UNDER_OPERATE: ReadonlySet<string> = new Set([
  WS_METHODS.subscribeTerminalEvents,
  WS_METHODS.subscribeTerminalMetadata,
]);

/** Readers can check and run an Accepted version for themselves. Stop checks who started it. */
const PERSONAL_RUNS_UNDER_OPERATE: ReadonlySet<string> = new Set([
  WS_METHODS.zeropsRunVersionCheck,
  WS_METHODS.zeropsRunVersionStart,
  WS_METHODS.zeropsRunVersionStop,
]);

/** Whether the RPC acts in the Mate, so only the Mate's owner may call it. */
const ownerOnlyRpcMethod = (method: string): boolean =>
  OPERATING_SCOPES.has(requiredScopeForRpcMethod(method)) &&
  !WATCHING_UNDER_OPERATE.has(method) &&
  !PERSONAL_RUNS_UNDER_OPERATE.has(method);

/**
 * The acting calls an admin of the Mate's project may make on someone else's Mate too: keeping
 * it current. The update waits for the Mate to be idle and keeps its conversations.
 */
const ADMINISTERED_UNDER_OPERATE: ReadonlySet<string> = new Set([WS_METHODS.zeropsMateUpdate]);

export const rpcReadAlongError = (requiredScope: AuthEnvironmentScope) =>
  new EnvironmentAuthorizationError({
    message: "Only this Mate's owner can do this here; you can read along.",
    requiredScope,
  });

const rpcAdministeredError = (requiredScope: AuthEnvironmentScope) =>
  new EnvironmentAuthorizationError({
    message: "Only this Mate's owner or an admin of its project can do this.",
    requiredScope,
  });

const rpcWatcherError = (requiredScope: AuthEnvironmentScope) =>
  new EnvironmentAuthorizationError({
    message: "This ticket only lets you watch the Mate's conversation.",
    requiredScope,
  });

const KEY_UNSAFE_MESSAGES: Record<KeyUnsafe, string> = {
  key_too_wide:
    "Nobody can act in this Mate: HQ does not accept its Zerops key, which reaches more than this Mate's project. Replace it with a key for this project only.",
  key_not_sensitive:
    "Nobody can act in this Mate: HQ does not accept its Zerops key, which is not stored as a sensitive variable. Store the key as a sensitive variable again.",
};

const rpcKeyUnsafeError = (requiredScope: AuthEnvironmentScope, reason: KeyUnsafe) =>
  new EnvironmentAuthorizationError({ message: KEY_UNSAFE_MESSAGES[reason], requiredScope });

interface RpcConnectionAccess {
  readonly scopes: ReadonlyArray<AuthEnvironmentScope>;
  readonly watching?: boolean;
  readonly administers?: boolean;
  readonly operatingEnded?: Effect.Effect<void> | undefined;
}

const WATCHER_SCOPES: ReadonlyArray<AuthEnvironmentScope> = [
  AuthOrchestrationReadScope,
  AuthRelayReadScope,
];

/** The same live ticket authorizes a socket's RPCs and its authenticated HTTP requests. */
export function zeropsConnectionAccess(
  connection: ConnectionIdentity | undefined,
): RpcConnectionAccess {
  if (connection === undefined) return { scopes: [] };
  const { admission, operatingEnded } = connection;
  if (admission.entry === "watches") {
    return {
      scopes: WATCHER_SCOPES,
      watching: true,
    };
  }
  return {
    scopes: AuthZeropsClientScopes,
    administers: roleAtLeast(admission.role, "ADMIN"),
    operatingEnded,
  };
}

/**
 * The conversation and Mate reads a watcher (`watches`) may call. Personal runs are admitted
 * separately. Grant extension uses a fresh ticket for the same socket's HQ session.
 */
const WATCHER_READS: ReadonlySet<string> = new Set<WsRpcMethod>([
  ORCHESTRATION_WS_METHODS.subscribeShell,
  ORCHESTRATION_WS_METHODS.getArchivedShellSnapshot,
  ORCHESTRATION_WS_METHODS.searchThreads,
  ORCHESTRATION_WS_METHODS.getWorkflowScript,
  WS_METHODS.subscribeEngineConversation,
  WS_METHODS.subscribeEngineRows,
  WS_METHODS.engineReadEarlier,
  WS_METHODS.engineGetArchivedShellSnapshot,
  WS_METHODS.engineReadRun,
  WS_METHODS.engineReadDetail,
  WS_METHODS.engineReceipt,
  WS_METHODS.threadsFileWrites,
  WS_METHODS.threadsWrittenFile,
  WS_METHODS.assetsCreateUrl,
  WS_METHODS.reviewGetDiffPreview,
  WS_METHODS.reviewGetDiffFileContents,
  WS_METHODS.serverProbe,
  WS_METHODS.serverGetConfig,
  WS_METHODS.subscribeServerConfig,
  WS_METHODS.subscribeServerLifecycle,
  WS_METHODS.serverGetBackgroundPolicy,
  WS_METHODS.subscribeBackgroundPolicy,
  WS_METHODS.zeropsExtendGrant,
  WS_METHODS.zeropsLifecycleGet,
  WS_METHODS.subscribeZeropsLifecycle,
  WS_METHODS.subscribeZeropsMateCopies,
  WS_METHODS.subscribeZeropsAgentAuth,
  WS_METHODS.subscribeZeropsHealth,
  WS_METHODS.subscribeZeropsStandUpVerdict,
  WS_METHODS.subscribeZeropsAttention,
  WS_METHODS.subscribeZeropsCrew,
  WS_METHODS.zeropsCrewTaskPage,
  WS_METHODS.subscribeVcsStatus,
  WS_METHODS.subscribeResourceTelemetry,
]);

/**
 * Authorizes every RPC on one connection against that connection's session scopes, and refuses
 * an acting call unless `acting` says the session's person acts in the Mate. A reader can check
 * and run Accepted versions for themselves. Acting calls and personal runs honor HQ's key
 * safety refusals.
 */
export const rpcScopeAuthorizationLayer = (
  access: RpcConnectionAccess | Effect.Effect<RpcConnectionAccess>,
  acting: Effect.Effect<MateActing>,
) =>
  Layer.succeed(RpcScopeAuthorization)((effect, { rpc }) => {
    const requiredScope = requiredScopeForRpcMethod(rpc._tag);
    const canWatch = WATCHER_READS.has(rpc._tag);
    const personalRun = PERSONAL_RUNS_UNDER_OPERATE.has(rpc._tag);
    return Effect.flatMap(Effect.isEffect(access) ? access : Effect.succeed(access), (current) => {
      const inScope = current.scopes.includes(requiredScope);
      if (current.watching && !personalRun) {
        return canWatch ? effect : Effect.fail(rpcWatcherError(requiredScope));
      }
      if (!current.watching && !inScope) return Effect.fail(rpcAuthorizationError(requiredScope));
      const admittedEffect =
        !canWatch &&
        current.operatingEnded !== undefined &&
        RpcSchema.isStreamSchema(rpc.successSchema)
          ? Effect.raceFirst(
              effect,
              Effect.andThen(current.operatingEnded, Effect.fail(rpcWatcherError(requiredScope))),
            )
          : effect;
      if (!personalRun && !ownerOnlyRpcMethod(rpc._tag)) return admittedEffect;
      return Effect.flatMap(acting, (verdict) => {
        if (verdict === "acts" || (verdict === "reads-along" && personalRun)) return admittedEffect;
        if (verdict !== "reads-along")
          return Effect.fail(rpcKeyUnsafeError(requiredScope, verdict));
        if (!ADMINISTERED_UNDER_OPERATE.has(rpc._tag))
          return Effect.fail(rpcReadAlongError(requiredScope));
        return current.administers ? effect : Effect.fail(rpcAdministeredError(requiredScope));
      });
    });
  });
