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
import { type MateDoor, mateReach } from "@t3tools/shared/mateReach";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as RpcGroup from "effect/rpc/RpcGroup";
import * as RpcSchema from "effect/rpc/RpcSchema";

import type { KeyUnsafe, MateActing } from "../zerops/ZeropsHqLink.ts";
import type { ConnectionIdentity } from "../zerops/ZeropsConnections.ts";
import type { TicketAdmission } from "../zerops/ZeropsTicketDoor.ts";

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
  // The Mac's live view: its stream holds the read scope, a click or typing operate. Its door is
  // the operator's (`RPC_DOORS`): the Mac is the operator's own machine.
  [WS_METHODS.subscribeZeropsMacStream]: AuthOrchestrationReadScope,
  [WS_METHODS.zeropsMacInput]: AuthOrchestrationOperateScope,
  [WS_METHODS.zeropsMacForget]: AuthOrchestrationOperateScope,
  // These container operations need the same session scope as exec.run.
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
  // A height the person's own view laid a page out at: the read scope. Its door is operate
  // (`RPC_DOORS`): it writes to the Mate's conversation store.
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

/**
 * The door each RPC passes on a Zerops connection (`mateReach`): typed over the whole group like
 * the scopes, so an RPC added without a door is a type error.
 *
 * - `read`: the conversation and what Zerops shows Read only — engine reads, receipts, the
 *   thread's own file writes and its change's diff, assets, the server's config and its settings
 *   (secrets masked), lifecycle, health, attention, telemetry, the crew's feed and pages, the
 *   tools list, update checks and grant extension.
 * - `work`: what Zerops' Full access gives — the container's files, refs and data, its live
 *   browser view, the terminal, commands and personal runs, process diagnostics.
 * - `administer`: deploying a new version of the Mate.
 * - `operate`: what acts for the operator or through their agents and sign-ins — every engine
 *   write, MCP, crew and VCS write, file saves, attachments, agent sign-in, settings, the Mac.
 */
const RPC_DOORS = {
  [ORCHESTRATION_WS_METHODS.getWorkflowScript]: "read",
  [ORCHESTRATION_WS_METHODS.searchThreads]: "read",
  [ORCHESTRATION_WS_METHODS.subscribeShell]: "read",
  [ORCHESTRATION_WS_METHODS.getArchivedShellSnapshot]: "read",
  [WS_METHODS.execRun]: "work",
  [WS_METHODS.serverProbe]: "read",
  [WS_METHODS.serverGetConfig]: "read",
  [WS_METHODS.serverRefreshProviders]: "operate",
  [WS_METHODS.serverUpdateProvider]: "operate",
  [WS_METHODS.providerConsumeResetCredit]: "operate",
  [WS_METHODS.serverUpdateServer]: "operate",
  [WS_METHODS.serverUpdateServerWithProgress]: "operate",
  [WS_METHODS.serverUpsertKeybinding]: "operate",
  [WS_METHODS.serverRemoveKeybinding]: "operate",
  [WS_METHODS.serverGetSettings]: "read",
  [WS_METHODS.serverUpdateSettings]: "operate",
  [WS_METHODS.serverDiscoverSourceControl]: "work",
  [WS_METHODS.serverGetTraceDiagnostics]: "work",
  [WS_METHODS.serverGetProcessDiagnostics]: "work",
  [WS_METHODS.serverGetProcessResourceHistory]: "work",
  [WS_METHODS.serverGetResourceTelemetryHistory]: "read",
  [WS_METHODS.serverRetryResourceTelemetry]: "operate",
  [WS_METHODS.serverSignalProcess]: "operate",
  // The person's own client keeps the Mate's background work awake: the operator's call.
  [WS_METHODS.serverReportClientActivity]: "operate",
  [WS_METHODS.serverReportHostPowerState]: "operate",
  [WS_METHODS.serverGetBackgroundPolicy]: "read",
  [WS_METHODS.cloudGetRelayClientStatus]: "work",
  [WS_METHODS.cloudInstallRelayClient]: "operate",
  // Looks a repository up with the operator's source control sign-in.
  [WS_METHODS.sourceControlLookupRepository]: "operate",
  [WS_METHODS.sourceControlCloneRepository]: "operate",
  [WS_METHODS.projectsListEntries]: "work",
  [WS_METHODS.projectsReadFile]: "work",
  [WS_METHODS.projectsSearchContents]: "work",
  [WS_METHODS.projectsSearchEntries]: "work",
  [WS_METHODS.projectsWriteFile]: "operate",
  [WS_METHODS.shellOpenInEditor]: "operate",
  [WS_METHODS.filesystemBrowse]: "work",
  [WS_METHODS.assetsCreateUrl]: "read",
  [WS_METHODS.attachmentsCreateUploadUrl]: "operate",
  [WS_METHODS.attachmentsDelete]: "operate",
  [WS_METHODS.providerUploadFeedback]: "operate",
  [WS_METHODS.mcpServersList]: "read",
  [WS_METHODS.mcpServersAdd]: "operate",
  [WS_METHODS.mcpServersRemove]: "operate",
  [WS_METHODS.mcpServersSetEnabled]: "operate",
  [WS_METHODS.mcpServersReconnect]: "operate",
  [WS_METHODS.mcpServersSignIn]: "operate",
  [WS_METHODS.mcpServersFinishSignIn]: "operate",
  [WS_METHODS.mcpServersSignOut]: "operate",
  [WS_METHODS.mcpServersUpdate]: "operate",
  [WS_METHODS.subscribeVcsStatus]: "read",
  [WS_METHODS.zeropsGitProbeRemote]: "work",
  [WS_METHODS.threadsFileWrites]: "read",
  [WS_METHODS.threadsWrittenFile]: "read",
  [WS_METHODS.subscribeResourceTelemetry]: "read",
  [WS_METHODS.zeropsLifecycleGet]: "read",
  [WS_METHODS.zeropsStandUpRetry]: "operate",
  [WS_METHODS.subscribeZeropsLifecycle]: "read",
  [WS_METHODS.subscribeZeropsMateCopies]: "read",
  [WS_METHODS.subscribeZeropsAgentAuth]: "read",
  [WS_METHODS.subscribeZeropsHealth]: "read",
  [WS_METHODS.subscribeZeropsStandUpVerdict]: "read",
  [WS_METHODS.subscribeZeropsAttention]: "read",
  [WS_METHODS.zeropsAgentAuthCheck]: "operate",
  [WS_METHODS.zeropsAgentLoginStart]: "operate",
  [WS_METHODS.zeropsAgentLoginCancel]: "operate",
  [WS_METHODS.zeropsAgentLoginSubmitCode]: "operate",
  [WS_METHODS.zeropsAgentLoginSignOut]: "operate",
  [WS_METHODS.zeropsLoginAdd]: "operate",
  [WS_METHODS.zeropsLoginRemove]: "operate",
  [WS_METHODS.subscribeZeropsBrowserStream]: "work",
  [WS_METHODS.subscribeZeropsMacStream]: "operate",
  [WS_METHODS.zeropsMacInput]: "operate",
  [WS_METHODS.zeropsMacForget]: "operate",
  [WS_METHODS.zeropsRunVersionCheck]: "work",
  [WS_METHODS.zeropsRunVersionStart]: "work",
  [WS_METHODS.zeropsRunVersionStop]: "work",
  [WS_METHODS.zeropsMateUpdate]: "administer",
  [WS_METHODS.zeropsMateCheckUpdate]: "read",
  [WS_METHODS.zeropsExtendGrant]: "read",
  [WS_METHODS.zeropsDataConsoleCall]: "work",
  [WS_METHODS.subscribeZeropsDataConsole]: "work",
  [WS_METHODS.subscribeZeropsCrew]: "read",
  [WS_METHODS.zeropsCrewFilesGet]: "read",
  [WS_METHODS.zeropsCrewFilesPut]: "operate",
  [WS_METHODS.zeropsCrewCommand]: "operate",
  [WS_METHODS.zeropsCrewTaskPage]: "read",
  [WS_METHODS.subscribeEngineConversation]: "read",
  [WS_METHODS.subscribeEngineRows]: "read",
  [WS_METHODS.engineReadEarlier]: "read",
  [WS_METHODS.engineGetArchivedShellSnapshot]: "read",
  [WS_METHODS.engineReadRun]: "read",
  [WS_METHODS.engineReadDetail]: "read",
  [WS_METHODS.engineRecordPageHeight]: "operate",
  [WS_METHODS.engineReceipt]: "read",
  [WS_METHODS.engineSend]: "operate",
  [WS_METHODS.engineStop]: "operate",
  [WS_METHODS.engineContinue]: "operate",
  [WS_METHODS.engineAnswer]: "operate",
  [WS_METHODS.engineDismiss]: "operate",
  [WS_METHODS.engineSteer]: "operate",
  [WS_METHODS.engineSwitchModel]: "operate",
  [WS_METHODS.engineSetArchived]: "operate",
  [WS_METHODS.engineSetRuntimeMode]: "operate",
  [WS_METHODS.engineAssignAgent]: "operate",
  [WS_METHODS.vcsRefreshStatus]: "work",
  [WS_METHODS.vcsPull]: "operate",
  [WS_METHODS.gitRunStackedAction]: "operate",
  [WS_METHODS.gitResolvePullRequest]: "operate",
  [WS_METHODS.gitPreparePullRequestThread]: "operate",
  [WS_METHODS.vcsListRefs]: "work",
  [WS_METHODS.vcsCreateWorktree]: "operate",
  [WS_METHODS.vcsRemoveWorktree]: "operate",
  [WS_METHODS.vcsCreateRef]: "operate",
  [WS_METHODS.vcsSwitchRef]: "operate",
  [WS_METHODS.reviewGetDiffPreview]: "read",
  [WS_METHODS.reviewGetDiffFileContents]: "read",
  [WS_METHODS.terminalOpen]: "work",
  [WS_METHODS.terminalAttach]: "work",
  [WS_METHODS.terminalWrite]: "work",
  [WS_METHODS.terminalResize]: "work",
  [WS_METHODS.terminalClear]: "work",
  [WS_METHODS.terminalRestart]: "work",
  [WS_METHODS.terminalClose]: "work",
  [WS_METHODS.subscribeTerminalEvents]: "work",
  [WS_METHODS.subscribeTerminalMetadata]: "work",
  [WS_METHODS.subscribeServerConfig]: "read",
  [WS_METHODS.subscribeServerLifecycle]: "read",
  [WS_METHODS.subscribeAuthAccess]: "operate",
  [WS_METHODS.subscribeBackgroundPolicy]: "read",
} as const satisfies Readonly<Record<WsRpcMethod, MateDoor>>;

/**
 * The client scope a Zerops connection's session carries for each door its reach opens: what its
 * HTTP requests and its session state show. A Zerops connection carries no other scope.
 */
const ZEROPS_SCOPE_DOORS = {
  [AuthOrchestrationReadScope]: "read",
  [AuthRelayReadScope]: "read",
  [AuthReviewWriteScope]: "read",
  [AuthTerminalOperateScope]: "work",
  [AuthExecOperateScope]: "work",
  [AuthOrchestrationOperateScope]: "operate",
} as const satisfies Readonly<Record<(typeof AuthZeropsClientScopes)[number], MateDoor>>;

/**
 * The scopes a Zerops connection's session carries, by its admission's reach before HQ's word on
 * who acts in the Mate: its HTTP requests and its session state.
 */
export const zeropsSessionScopes = (
  admission: TicketAdmission,
): ReadonlyArray<AuthEnvironmentScope> => {
  const reach = mateReach({
    conversation: admission.entry === "operates" ? "operates" : "reads",
    role: admission.role,
  });
  return AuthZeropsClientScopes.filter((scope) => reach[ZEROPS_SCOPE_DOORS[scope]]);
};

const rpcReadAlongError = (requiredScope: AuthEnvironmentScope) =>
  new EnvironmentAuthorizationError({
    message: "Only this Mate's owner can do this here; you can read along.",
    requiredScope,
  });

/** Why a door stays shut for a project role, as Zerops shuts the same thing for it. */
const ROLE_DOOR_MESSAGES: Record<Exclude<MateDoor, "operate">, string> = {
  read: "Your role on this Mate's project does not let you see it.",
  work: "Zerops gives this with Basic user or above on this Mate's project; your role there is Read only.",
  administer:
    "Zerops deploys with Basic user or above on this Mate's project; your role there is Read only.",
};

const KEY_UNSAFE_MESSAGES: Record<KeyUnsafe, string> = {
  key_too_wide:
    "Nobody can act in this Mate: HQ does not accept its Zerops key, which reaches more than this Mate's project. Replace it with a key for this project only.",
  key_not_sensitive:
    "Nobody can act in this Mate: HQ does not accept its Zerops key, which is not stored as a sensitive variable. Store the key as a sensitive variable again.",
};

const rpcDoorError = (door: MateDoor, requiredScope: AuthEnvironmentScope, acting: MateActing) =>
  door !== "operate"
    ? new EnvironmentAuthorizationError({ message: ROLE_DOOR_MESSAGES[door], requiredScope })
    : acting === "acts" || acting === "reads-along"
      ? rpcReadAlongError(requiredScope)
      : new EnvironmentAuthorizationError({ message: KEY_UNSAFE_MESSAGES[acting], requiredScope });

/**
 * What one socket's RPCs are authorized against: a session's scopes, or the Zerops connection a
 * ticket opened (none once it closed).
 */
export type RpcAccess =
  | { readonly scopes: ReadonlyArray<AuthEnvironmentScope> }
  | { readonly connection: ConnectionIdentity | undefined };

/**
 * Authorizes every RPC on one connection. A session outside Zerops is admitted by its scopes. A
 * Zerops connection is admitted by the RPC's door (`mateReach`) over its ticket's admission, where
 * the conversation is operated only while `acting` says its person acts in the Mate; a stream
 * ends when a later ticket's admission shuts its door.
 */
export const rpcScopeAuthorizationLayer = (
  access: RpcAccess | Effect.Effect<RpcAccess>,
  acting: Effect.Effect<MateActing>,
) =>
  Layer.succeed(RpcScopeAuthorization)((effect, { rpc }) => {
    const requiredScope = requiredScopeForRpcMethod(rpc._tag);
    const door = RPC_DOORS[rpc._tag as WsRpcMethod];
    return Effect.flatMap(Effect.isEffect(access) ? access : Effect.succeed(access), (current) => {
      if ("scopes" in current)
        return current.scopes.includes(requiredScope)
          ? effect
          : Effect.fail(rpcAuthorizationError(requiredScope));
      const { connection } = current;
      // A Zerops connection never carries a scope beyond a Mate client's (access, relay writes).
      if (connection === undefined || !Object.hasOwn(ZEROPS_SCOPE_DOORS, requiredScope))
        return Effect.fail(rpcAuthorizationError(requiredScope));
      const { admission } = connection;
      // Who acts in the Mate decides only the operate door of an operating ticket.
      const verdict: Effect.Effect<MateActing> =
        door === "operate" && admission.entry === "operates" ? acting : Effect.succeed("acts");
      return Effect.flatMap(verdict, (actingNow) => {
        const conversation =
          admission.entry === "operates" && actingNow === "acts" ? "operates" : "reads";
        if (!mateReach({ conversation, role: admission.role })[door])
          return Effect.fail(rpcDoorError(door, requiredScope, actingNow));
        if (!RpcSchema.isStreamSchema(rpc.successSchema)) return effect;
        // A stream ends once a later ticket gives the connection an admission its door refuses.
        const opens = (next: TicketAdmission) =>
          mateReach({
            conversation: next.entry === "operates" ? "operates" : "reads",
            role: next.role,
          })[door];
        return Effect.raceFirst(
          effect,
          Effect.andThen(
            connection.admissionLost(opens),
            Effect.fail(rpcDoorError(door, requiredScope, "reads-along")),
          ),
        );
      });
    });
  });
