import {
  AuthOrchestrationOperateScope,
  AuthOrchestrationReadScope,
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
  crewCommandReach,
  type CrewCommandInput,
  type TerminalAttachInput,
  type TerminalWriteInput,
  type ZeropsComputerAct,
  type ZeropsComputerActInput,
} from "@t3tools/contracts";
import { type MateDoor, type MateReach, mateReach } from "@t3tools/shared/mateReach";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import type * as RpcGroup from "effect/rpc/RpcGroup";
import * as RpcSchema from "effect/rpc/RpcSchema";

import type { KeyUnsafe, MateActing } from "../zerops/ZeropsHqLink.ts";
import type { ConnectionIdentity } from "../zerops/ZeropsConnections.ts";
import type { TicketAdmission } from "../zerops/ZeropsTicketDoor.ts";

type WsRpcMethod = RpcGroup.Rpcs<typeof WsRpcGroup>["_tag"];

/** What a page sends by itself of the operator's calls: it starts no work of the Mate's. */
const PAGE_CALLS: ReadonlySet<string> = new Set([
  WS_METHODS.serverReportClientActivity,
  WS_METHODS.engineRecordPageHeight,
  WS_METHODS.subscribeZeropsComputers,
  WS_METHODS.subscribeTerminalEvents,
  WS_METHODS.subscribeTerminalMetadata,
  WS_METHODS.zeropsComputerPicture,
  WS_METHODS.enginePrepareSession,
  WS_METHODS.serverRefreshProviders,
  WS_METHODS.terminalResize,
  WS_METHODS.designsMadeOffer,
  WS_METHODS.designsPageFraming,
] satisfies WsRpcMethod[]);
/** The page's own variables (`projectScriptRuntimeEnv`): a shell started with another one could run code by it. */
const PAGE_ENV = new Set(["T3CODE_PROJECT_ROOT", "T3CODE_WORKTREE_PATH"]);
const TERMINAL_ANSWERS =
  // eslint-disable-next-line no-control-regex
  /^(?:\u001b(?:\[[0-9:;<=>?$!"' ]*[A-Za-z]|[\]P][\w;:/?>|+=$!. -]*(?:\u0007|\u001b\\)))+$/;
/** What an open terminal's page sends by itself: it shows the screen again and its renderer answers the shell. */
const pageSends = (method: string, payload: unknown): boolean => {
  if (PAGE_CALLS.has(method)) return true;
  if (method === WS_METHODS.terminalAttach)
    return Object.keys((payload as TerminalAttachInput).env ?? {}).every((name) =>
      PAGE_ENV.has(name),
    );
  if (method !== WS_METHODS.terminalWrite) return false;
  const { reply, data } = payload as TerminalWriteInput;
  return reply === true && TERMINAL_ANSWERS.test(data);
};

/**
 * What only takes away: a Stop, an end, a right taken back. HQ's word on the browser is asked before
 * something is given, so none of these waits for it. Exhaustive over the computer's presses.
 */
const COMPUTER_ACT_TAKES: {
  readonly [Kind in ZeropsComputerAct["kind"]]:
    | boolean
    | ((act: Extract<ZeropsComputerAct, { kind: Kind }>) => boolean);
} = {
  click: false,
  text: false,
  stop: true,
  apps: (act) => !act.on,
  "stop-all": true,
  "go-on": false,
  "open-door": false,
  "go-ahead": (act) => !act.on,
  "files-only": true,
  "lend-less": true,
  "ask-on-entry": true,
  "forget-devices": true,
  move: false,
  "let-in": false,
  refuse: true,
  forget: true,
};
const TAKES_AWAY: { readonly [Method in WsRpcMethod]?: (payload: never) => boolean } = {
  [WS_METHODS.engineStop]: () => true,
  [WS_METHODS.terminalClose]: () => true,
  [WS_METHODS.serverSignalProcess]: () => true,
  [WS_METHODS.zeropsAgentLoginCancel]: () => true,
  [WS_METHODS.zeropsAgentLoginSignOut]: () => true,
  [WS_METHODS.zeropsLoginRemove]: () => true,
  [WS_METHODS.mcpServersRemove]: () => true,
  [WS_METHODS.mcpServersSignOut]: () => true,
  [WS_METHODS.zeropsCrewCommand]: (command: CrewCommandInput) =>
    crewCommandReach(command).kind === "stops",
  [WS_METHODS.zeropsComputerAct]: ({ act }: ZeropsComputerActInput) => {
    const takes = COMPUTER_ACT_TAKES[act.kind];
    return typeof takes === "boolean" ? takes : takes(act as never);
  },
};
const takesAway = (method: string, payload: unknown): boolean =>
  TAKES_AWAY[method as WsRpcMethod]?.(payload as never) === true;

/**
 * Who may call each RPC, declared once (docs/architecture/server-doors.md). Typed over the whole
 * group, so an RPC added without an entry is a type error; a name outside the group is refused.
 *
 * `scope`: what a session outside Zerops must carry. A Zerops connection carries only the client
 * scopes (`ZEROPS_SCOPE_DOORS`), so an entry with any other scope admits no Zerops caller.
 *
 * `door`: what a Zerops connection must reach (`mateReach`).
 *
 * - `read`: the conversation and what Zerops shows Read only, never a byte of the container's
 *   files or Git objects — engine reads, receipts, the thread's own recorded file writes, the
 *   pictures its record shows, the workspace's Git structure (branch, changed paths and counts, no
 *   content), the server's config and its settings
 *   (secrets masked), lifecycle, health, attention, telemetry, the crew's feed and pages, the
 *   tools list, update checks and grant extension.
 * - `work`: what whoever has Full access to the project reads — the project's files, refs, diffs
 *   (`callerFolders`) and data, the live browser view, a workflow's script, process diagnostics.
 * - `administer`: deploying a new version of the Mate.
 * - `operate`: what acts for the operator or through their agents and sign-ins — the Mate's own
 *   terminal, every engine write, MCP, crew and VCS write, file saves, attachments, agent sign-in,
 *   settings, the Mac.
 */
const RPC_ACCESS = {
  [ORCHESTRATION_WS_METHODS.getWorkflowScript]: { scope: AuthOrchestrationReadScope, door: "work" },
  [ORCHESTRATION_WS_METHODS.subscribeShell]: { scope: AuthOrchestrationReadScope, door: "read" },
  [WS_METHODS.serverProbe]: { scope: AuthOrchestrationReadScope, door: "read" },
  [WS_METHODS.serverRefreshProviders]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.serverUpdateProvider]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.providerConsumeResetCredit]: {
    scope: AuthOrchestrationOperateScope,
    door: "operate",
  },
  [WS_METHODS.serverUpsertKeybinding]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.serverRemoveKeybinding]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.serverUpdateSettings]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.serverGetTraceDiagnostics]: { scope: AuthOrchestrationReadScope, door: "work" },
  [WS_METHODS.serverGetProcessDiagnostics]: { scope: AuthOrchestrationReadScope, door: "work" },
  [WS_METHODS.serverGetProcessResourceHistory]: { scope: AuthOrchestrationReadScope, door: "work" },
  [WS_METHODS.serverGetResourceTelemetryHistory]: {
    scope: AuthOrchestrationReadScope,
    door: "read",
  },
  [WS_METHODS.serverRetryResourceTelemetry]: {
    scope: AuthOrchestrationOperateScope,
    door: "operate",
  },
  [WS_METHODS.serverSignalProcess]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  // The person's own client keeps the Mate's background work awake: the operator's call.
  [WS_METHODS.serverReportClientActivity]: { scope: AuthOrchestrationReadScope, door: "operate" },
  [WS_METHODS.projectsListEntries]: { scope: AuthOrchestrationReadScope, door: "work" },
  [WS_METHODS.projectsReadFile]: { scope: AuthOrchestrationReadScope, door: "work" },
  [WS_METHODS.projectsSearchContents]: { scope: AuthOrchestrationReadScope, door: "work" },
  [WS_METHODS.projectsSearchEntries]: { scope: AuthOrchestrationReadScope, door: "work" },
  [WS_METHODS.projectsWriteFile]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.subscribeDesigns]: { scope: AuthOrchestrationReadScope, door: "work" },
  [WS_METHODS.subscribeDesignList]: { scope: AuthOrchestrationReadScope, door: "work" },
  [WS_METHODS.subscribeDesign]: { scope: AuthOrchestrationReadScope, door: "work" },
  [WS_METHODS.subscribeDesignWriting]: { scope: AuthOrchestrationReadScope, door: "work" },
  [WS_METHODS.designsWrite]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.designsPutAsset]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.designsPutPhotoFile]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.designsFindFonts]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.designsTakeFont]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.designsCopy]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.designsVectorise]: { scope: AuthOrchestrationReadScope, door: "work" },
  [WS_METHODS.designsBringPage]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.designsTakePicture]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.designsReadPage]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.subscribeDesignMaking]: { scope: AuthOrchestrationReadScope, door: "work" },
  [WS_METHODS.designsMadeOffer]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.designsMake]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.designsMadeRead]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.designsMadePlaced]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.designsMove]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.designsMerge]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.designsAddToDraft]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.designsBringIn]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.designsPageFraming]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.designsBringBack]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.designsHistory]: { scope: AuthOrchestrationReadScope, door: "work" },
  [WS_METHODS.designsPast]: { scope: AuthOrchestrationReadScope, door: "work" },
  [WS_METHODS.shellOpenInEditor]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.assetsCreateUrl]: { scope: AuthOrchestrationReadScope, door: "read" },
  [WS_METHODS.attachmentsCreateUploadUrl]: {
    scope: AuthOrchestrationOperateScope,
    door: "operate",
  },
  [WS_METHODS.attachmentsDelete]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.providerUploadFeedback]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.mcpServersList]: { scope: AuthOrchestrationReadScope, door: "read" },
  [WS_METHODS.mcpServersAdd]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.mcpServersRemove]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.mcpServersSetEnabled]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.mcpServersReconnect]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.mcpServersSignIn]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.mcpServersFinishSignIn]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  // Hears how a sign-in already started ended, and reads the list.
  [WS_METHODS.mcpServersAwaitSignIn]: { scope: AuthOrchestrationReadScope, door: "read" },
  [WS_METHODS.mcpServersSignOut]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.mcpServersUpdate]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.subscribeVcsStatus]: { scope: AuthOrchestrationReadScope, door: "read" },
  // `git ls-remote` against the checkout's own remote: a read of what is
  // already there, with no ref written and nothing fetched (guide 4.5).
  [WS_METHODS.zeropsGitProbeRemote]: { scope: AuthOrchestrationReadScope, door: "work" },
  // One GET of the Mate's own app page the pane is about to frame: a read of its headers.
  [WS_METHODS.zeropsFrameCheck]: { scope: AuthOrchestrationReadScope, door: "read" },
  [WS_METHODS.zeropsMatePeers]: { scope: AuthOrchestrationReadScope, door: "read" },
  // What this thread's agent wrote, from its own record: the same read as the
  // thread itself. Nothing is read from disk.
  [WS_METHODS.threadsFileWrites]: { scope: AuthOrchestrationReadScope, door: "read" },
  [WS_METHODS.threadsWrittenFile]: { scope: AuthOrchestrationReadScope, door: "read" },
  // What a command printed may be a workspace file's text: the door those files have.
  [WS_METHODS.threadsCallOutput]: { scope: AuthOrchestrationReadScope, door: "work" },
  [WS_METHODS.subscribeResourceTelemetry]: { scope: AuthOrchestrationReadScope, door: "read" },
  // Every Zerops feed method is a READ. Mutating the project stays the
  // agent's job through MCP, never a client RPC.
  [WS_METHODS.zeropsStandUpRetry]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.subscribeZeropsLifecycle]: { scope: AuthOrchestrationReadScope, door: "read" },
  [WS_METHODS.subscribeZeropsMateCopies]: { scope: AuthOrchestrationReadScope, door: "read" },
  [WS_METHODS.subscribeZeropsAgentAuth]: { scope: AuthOrchestrationReadScope, door: "read" },
  [WS_METHODS.subscribeZeropsStandUpVerdict]: { scope: AuthOrchestrationReadScope, door: "read" },
  // A login session runs a real command in a real terminal on the user's
  // behalf — the same authority as `terminal.write`/`terminal.open`, not a
  // read.
  [WS_METHODS.zeropsAgentAuthCheck]: { scope: AuthTerminalOperateScope, door: "operate" },
  [WS_METHODS.zeropsAgentLoginStart]: { scope: AuthTerminalOperateScope, door: "operate" },
  [WS_METHODS.zeropsAgentLoginCancel]: { scope: AuthTerminalOperateScope, door: "operate" },
  [WS_METHODS.zeropsAgentLoginSubmitCode]: { scope: AuthTerminalOperateScope, door: "operate" },
  // Signs an agent out everywhere this Mate can reach — the same authority
  // as starting or cancelling a login, not a read.
  [WS_METHODS.zeropsAgentLoginSignOut]: { scope: AuthTerminalOperateScope, door: "operate" },
  // Adding a login makes another place a sign-in can run, removing one signs
  // it out — the same authority as the login RPCs above.
  [WS_METHODS.zeropsLoginAdd]: { scope: AuthTerminalOperateScope, door: "operate" },
  [WS_METHODS.zeropsLoginRemove]: { scope: AuthTerminalOperateScope, door: "operate" },
  // Viewing the container's browser is a read, like every other Zerops feed;
  // clicking/typing into it is a real action on the user's behalf — the same
  // authority as any other environment-mutating RPC.
  [WS_METHODS.subscribeZeropsBrowserStream]: { scope: AuthOrchestrationReadScope, door: "work" },
  // The Mac's live view: its stream holds the read scope, a click or typing operate. Its door is
  // the operator's: the Mac is the operator's own machine.
  [WS_METHODS.subscribeZeropsComputers]: { scope: AuthOrchestrationReadScope, door: "operate" },
  [WS_METHODS.zeropsComputerAct]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.zeropsComputerPicture]: { scope: AuthOrchestrationReadScope, door: "operate" },
  // What a call with the Mate is to be: its persona and what the page knows of it. Only the
  // operator calls.
  [WS_METHODS.voiceCallSession]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  // Updating the Mate operates its container.
  [WS_METHODS.zeropsMateUpdate]: { scope: AuthExecOperateScope, door: "administer" },
  // A check reads the manifest; it does not operate.
  [WS_METHODS.zeropsMateCheckUpdate]: { scope: AuthOrchestrationReadScope, door: "read" },
  // Every connected person keeps their own connection open with a fresh ticket.
  [WS_METHODS.zeropsExtendGrant]: { scope: AuthOrchestrationReadScope, door: "read" },
  // Every Data Console request in this slice is a read (no write token ever
  // passed to the console); slice 2 splits mutating request kinds onto
  // AuthOrchestrationOperateScope.
  [WS_METHODS.zeropsDataConsoleCall]: { scope: AuthOrchestrationReadScope, door: "work" },
  [WS_METHODS.subscribeZeropsDataConsole]: { scope: AuthOrchestrationReadScope, door: "work" },
  // Crew mode (ARCHITECTURE §6): reading the feed and the crew home is a read;
  // saving the home or pressing anything on a crew surface starts crew work on
  // the person's behalf, the same authority as sending in a conversation (`engineSend`).
  [WS_METHODS.subscribeZeropsCrew]: { scope: AuthOrchestrationReadScope, door: "read" },
  [WS_METHODS.zeropsCrewFilesGet]: { scope: AuthOrchestrationReadScope, door: "read" },
  [WS_METHODS.zeropsCrewFilesPut]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.zeropsCrewCommand]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.zeropsCrewTaskPage]: { scope: AuthOrchestrationReadScope, door: "read" },
  // The Mate engine's conversation: reading it is the same read as any feed
  // (AuthOrchestrationReadScope); sending, stopping, continuing, answering, dismissing,
  // steering and the other engine writes operate the Mate's conversation on the person's
  // behalf (AuthOrchestrationOperateScope).
  [WS_METHODS.subscribeEngineConversation]: { scope: AuthOrchestrationReadScope, door: "read" },
  [WS_METHODS.subscribeEngineRows]: { scope: AuthOrchestrationReadScope, door: "read" },
  [WS_METHODS.engineReadEarlier]: { scope: AuthOrchestrationReadScope, door: "read" },
  [WS_METHODS.engineGetArchivedShellSnapshot]: { scope: AuthOrchestrationReadScope, door: "read" },
  [WS_METHODS.engineReadRun]: { scope: AuthOrchestrationReadScope, door: "read" },
  [WS_METHODS.engineReadDetail]: { scope: AuthOrchestrationReadScope, door: "read" },
  // A height the person's own view laid a page out at: the read scope. Its door is operate:
  // it writes to the Mate's conversation store.
  [WS_METHODS.engineRecordPageHeight]: { scope: AuthOrchestrationReadScope, door: "operate" },
  [WS_METHODS.engineReceipt]: { scope: AuthOrchestrationReadScope, door: "read" },
  [WS_METHODS.engineSettle]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.engineSend]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.engineStop]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.engineContinue]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.engineAnswer]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.engineDismiss]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.engineSteer]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.engineSwitchModel]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.engineSetArchived]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.engineSetRuntimeMode]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.engineAssignAgent]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.enginePrepareSession]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.vcsRefreshStatus]: { scope: AuthOrchestrationReadScope, door: "work" },
  [WS_METHODS.vcsPull]: { scope: AuthOrchestrationOperateScope, door: "operate" },
  [WS_METHODS.vcsListRefs]: { scope: AuthOrchestrationReadScope, door: "work" },
  // The review reads the project's Git: its working tree, refs and history.
  [WS_METHODS.reviewGetDiffPreview]: { scope: AuthReviewWriteScope, door: "work" },
  [WS_METHODS.reviewGetDiffFileContents]: { scope: AuthReviewWriteScope, door: "work" },
  [WS_METHODS.terminalOpen]: { scope: AuthTerminalOperateScope, door: "operate" },
  [WS_METHODS.terminalAttach]: { scope: AuthTerminalOperateScope, door: "operate" },
  [WS_METHODS.terminalWrite]: { scope: AuthTerminalOperateScope, door: "operate" },
  [WS_METHODS.terminalResize]: { scope: AuthTerminalOperateScope, door: "operate" },
  [WS_METHODS.terminalClear]: { scope: AuthTerminalOperateScope, door: "operate" },
  [WS_METHODS.terminalRestart]: { scope: AuthTerminalOperateScope, door: "operate" },
  [WS_METHODS.terminalClose]: { scope: AuthTerminalOperateScope, door: "operate" },
  [WS_METHODS.subscribeTerminalEvents]: { scope: AuthTerminalOperateScope, door: "operate" },
  [WS_METHODS.subscribeTerminalMetadata]: { scope: AuthTerminalOperateScope, door: "operate" },
  [WS_METHODS.subscribeServerConfig]: { scope: AuthOrchestrationReadScope, door: "read" },
  [WS_METHODS.subscribeServerLifecycle]: { scope: AuthOrchestrationReadScope, door: "read" },
} as const satisfies Readonly<Record<WsRpcMethod, RpcCallers>>;

/** Who may call one RPC: the scope a session needs and the door a Zerops connection must reach. */
export type RpcCallers = { readonly scope: AuthEnvironmentScope; readonly door: MateDoor };

/** The declared callers of `method`; a name the group does not hold has none and throws. */
export function rpcAccessOf(method: string): RpcCallers {
  if (!Object.hasOwn(RPC_ACCESS, method)) {
    throw new Error(`RPC method ${method} has no declared callers.`);
  }
  return RPC_ACCESS[method as WsRpcMethod];
}

const rpcAuthorizationError = (requiredScope: AuthEnvironmentScope) =>
  new EnvironmentAuthorizationError({
    message: `The authenticated token is missing required scope: ${requiredScope}.`,
    requiredScope,
  });

/**
 * The client scope a Zerops connection's session carries for each door its reach opens: what its
 * HTTP requests and its session state show. A Zerops connection carries no other scope.
 */
const ZEROPS_SCOPE_DOORS = {
  [AuthOrchestrationReadScope]: "read",
  [AuthReviewWriteScope]: "work",
  [AuthTerminalOperateScope]: "operate",
  [AuthExecOperateScope]: "work",
  [AuthOrchestrationOperateScope]: "operate",
} as const satisfies Readonly<Record<(typeof AuthZeropsClientScopes)[number], MateDoor>>;

/**
 * The door a session outside Zerops reaches by each scope it holds: as a Zerops connection's, except
 * two. The review scope opens only the read door: it admits the review RPCs by scope alone, and
 * never stands for the container's files. The terminal's scope stands for them, as the commands'
 * does, not for operating a conversation.
 */
const SESSION_SCOPE_DOORS = {
  ...ZEROPS_SCOPE_DOORS,
  [AuthReviewWriteScope]: "read",
  [AuthTerminalOperateScope]: "work",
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

/** Why a door stays shut for a project role. */
const ROLE_DOOR_MESSAGES: Record<Exclude<MateDoor, "operate">, string> = {
  read: "Your role on this Mate's project does not let you see it.",
  work: "This takes Basic user or above on this Mate's project; your role there is Read only.",
  administer:
    "Zerops deploys with Basic user or above on this Mate's project; your role there is Read only.",
};

const KEY_UNSAFE_MESSAGES: Record<KeyUnsafe, string> = {
  key_without_project:
    "Nobody can act in this Mate because its key has no access to its project. Give its key access to this project in Zerops again and the Mate reconnects on its own. If the key is gone, hand the Mate over: it gets a new one.",
  key_too_wide:
    "Nobody can act in this Mate: its Zerops key isn't accepted, because it reaches more than this Mate's project. Replace it with a key for this project only.",
  key_not_sensitive:
    "Nobody can act in this Mate: its Zerops key isn't accepted, because it is not stored as a sensitive variable. Store the key as a sensitive variable again.",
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
  /** Fires whenever `acting` may have moved (`mateActingChanges`). */
  actingChanges: Stream.Stream<void> = Stream.never,
  checkBrowser?: Effect.Effect<boolean>,
) =>
  Layer.succeed(RpcScopeAuthorization)((effect, { rpc, payload }) => {
    const { scope: requiredScope, door } = rpcAccessOf(rpc._tag);
    const works = door !== "read" && door !== "work" && !pageSends(rpc._tag, payload);
    const checked =
      checkBrowser === undefined || !works || takesAway(rpc._tag, payload)
        ? Effect.void
        : Effect.flatMap(checkBrowser, (ok) =>
            ok
              ? Effect.void
              : Effect.fail(
                  new EnvironmentAuthorizationError({
                    message: "Mate can't check this browser just now. Try again.",
                    requiredScope,
                  }),
                ),
          );
    const now = Effect.isEffect(access) ? access : Effect.succeed(access);
    return Effect.flatMap(Effect.andThen(checked, now), (current) => {
      if ("scopes" in current)
        return current.scopes.includes(requiredScope)
          ? effect
          : Effect.fail(rpcAuthorizationError(requiredScope));
      const { connection } = current;
      // A Zerops connection never carries a scope beyond a Mate client's (access).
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
        const lost = Effect.andThen(
          connection.admissionLost(opens),
          Effect.fail(rpcDoorError(door, requiredScope, "reads-along")),
        );
        // An operating stream also ends once its person no longer acts in the Mate: HQ names
        // another owner, or refuses the key, while the ticket still stands.
        return Effect.raceFirst(
          effect,
          door === "operate" && admission.entry === "operates"
            ? Effect.raceFirst(lost, actingLeft(acting, actingChanges, door, requiredScope))
            : lost,
        );
      });
    });
  });

/** Answers with how the person stands at the first change after which they no longer act. */
const actingEnded = (
  acting: Effect.Effect<MateActing>,
  changes: Stream.Stream<void>,
): Effect.Effect<MateActing> =>
  changes.pipe(
    Stream.mapEffect(() => acting),
    Stream.filter((actingNow) => actingNow !== "acts"),
    Stream.runHead,
    Effect.flatMap(Option.match({ onNone: () => Effect.never, onSome: Effect.succeed })),
  );

/** Ends with the operate door's refusal at the first change after which the person no longer acts. */
const actingLeft = (
  acting: Effect.Effect<MateActing>,
  changes: Stream.Stream<void>,
  door: MateDoor,
  requiredScope: AuthEnvironmentScope,
) =>
  Effect.flatMap(actingEnded(acting, changes), (actingNow) =>
    Effect.fail(rpcDoorError(door, requiredScope, actingNow)),
  );

/**
 * Returns once the socket's caller does not operate the Mate, at once where they never did or the
 * connection closed: a later ticket no longer lets them (`ConnectionIdentity.admissionLost`), or
 * `acting` says they no longer act (HQ names another owner, or refuses the key). Never for a
 * session, whose scopes do not change.
 */
export const rpcCallerOperateLost = (
  access: RpcAccess | Effect.Effect<RpcAccess>,
  acting: Effect.Effect<MateActing>,
  /** Fires whenever `acting` may have moved (`mateActingChanges`). */
  actingChanges: Stream.Stream<void>,
): Effect.Effect<void> =>
  Effect.flatMap(Effect.isEffect(access) ? access : Effect.succeed(access), (current) => {
    if ("scopes" in current) return Effect.never;
    const { connection } = current;
    if (connection === undefined) return Effect.void;
    return Effect.raceFirst(
      connection.admissionLost((next) => next.entry === "operates"),
      // The first word is how they stand now: a change before this read is not missed.
      Effect.asVoid(actingEnded(acting, Stream.merge(Stream.succeed(undefined), actingChanges))),
    );
  });

/**
 * The doors one socket's caller reaches now, for a handler whose answer a door narrows: a
 * session by the doors its scopes stand for, a Zerops connection by its admission and who acts
 * in the Mate (as `rpcScopeAuthorizationLayer` decides), a closed one by none.
 */
export const rpcCallerReach = (
  access: RpcAccess | Effect.Effect<RpcAccess>,
  acting: Effect.Effect<MateActing>,
): Effect.Effect<MateReach> =>
  Effect.flatMap(Effect.isEffect(access) ? access : Effect.succeed(access), (current) => {
    if ("scopes" in current) {
      const opens = (door: MateDoor) =>
        current.scopes.some(
          (scope) =>
            Object.hasOwn(SESSION_SCOPE_DOORS, scope) &&
            SESSION_SCOPE_DOORS[scope as keyof typeof SESSION_SCOPE_DOORS] === door,
        );
      return Effect.succeed({
        read: opens("read"),
        work: opens("work"),
        administer: opens("work"),
        operate: opens("operate"),
      });
    }
    const { connection } = current;
    if (connection === undefined)
      return Effect.succeed({ read: false, work: false, administer: false, operate: false });
    const { admission } = connection;
    return Effect.map(
      admission.entry === "operates" ? acting : Effect.succeed<MateActing>("acts"),
      (actingNow) =>
        mateReach({
          conversation:
            admission.entry === "operates" && actingNow === "acts" ? "operates" : "reads",
          role: admission.role,
        }),
    );
  });
