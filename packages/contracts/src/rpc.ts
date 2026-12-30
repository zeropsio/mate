import * as Schema from "effect/Schema";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as RpcMiddleware from "effect/rpc/RpcMiddleware";
import { TrimmedNonEmptyString } from "./baseSchemas.ts";
import { ExecutionEnvironmentUpdate } from "./environment.ts";
import { ProviderSetupError } from "./providerSetup.ts";

import { ExternalLauncherError, LaunchEditorInput } from "./editor.ts";
import {
  EngineAnswerInput,
  EngineDismissInput,
  EngineCallResult,
  EngineConversationFrame,
  EngineDetail,
  EnginePage,
  EngineReadDetailInput,
  EngineRecordPageHeightInput,
  EngineRecordPageHeightResult,
  EngineReadEarlierInput,
  EngineReadRunInput,
  EngineReceiptInput,
  EngineReceiptResult,
  EngineSettleInput,
  EngineSettleResult,
  EngineRowsFrame,
  EngineSendInput,
  EngineSteerInput,
  EngineSwitchModelInput,
  EngineSetArchivedInput,
  EngineSetRuntimeModeInput,
  EngineAssignAgentInput,
  EnginePrepareSessionInput,
  EngineStopInput,
  EngineContinueInput,
  EngineSubscribeInput,
  EngineSubscribeRowsInput,
  EngineWireError,
} from "./engineWire.ts";
import { EnvironmentAuthorizationError } from "./auth.ts";
import { VoiceCallSession, VoiceCallSessionInput } from "./voice.ts";
import { ClientActivityReportInput } from "./background.ts";
import {
  AssetAccessError,
  AssetCreateUrlInput,
  AssetCreateUrlResult,
  AttachmentCreateUploadUrlInput,
  AttachmentCreateUploadUrlResult,
  AttachmentDeleteInput,
  AttachmentUploadSigningKeyError,
} from "./assets.ts";
import {
  GitCommandError,
  VcsListRefsInput,
  VcsListRefsResult,
  GitStatusError,
  VcsPullInput,
  VcsPullResult,
  VcsStatusInput,
  VcsStatusSubscriptionInput,
  VcsStatusResult,
  VcsStatusStreamEvent,
} from "./git.ts";
import {
  ReviewDiffFileContentsInput,
  ReviewDiffFileContentsResult,
  ReviewDiffPreviewError,
  ReviewDiffPreviewInput,
  ReviewDiffPreviewResult,
} from "./review.ts";
import { KeybindingsConfigError } from "./keybindings.ts";
import {
  ORCHESTRATION_WS_METHODS,
  OrchestrationDispatchCommandError,
  OrchestrationGetSnapshotError,
  OrchestrationRpcSchemas,
  OrchestrationGetWorkflowScriptError,
  OrchestrationShellSnapshot,
} from "./orchestration.ts";
import {
  ProviderUploadFeedbackError,
  ProviderUploadFeedbackInput,
  ProviderUploadFeedbackResult,
} from "./provider.ts";
import { ProviderInstanceId } from "./providerInstance.ts";
import {
  ProjectListEntriesError,
  ProjectListEntriesInput,
  ProjectListEntriesResult,
  ProjectReadFileError,
  ProjectReadFileInput,
  ProjectReadFileResult,
  ProjectSearchContentsError,
  ProjectSearchContentsInput,
  ProjectSearchContentsResult,
  ProjectSearchEntriesError,
  ProjectSearchEntriesInput,
  ProjectSearchEntriesResult,
  ProjectWriteFileError,
  ProjectWriteFileInput,
  ProjectWriteFileResult,
} from "./project.ts";
import {
  TerminalAttachInput,
  TerminalAttachStreamEvent,
  TerminalClearInput,
  TerminalCloseInput,
  TerminalError,
  TerminalEvent,
  TerminalMetadataStreamEvent,
  TerminalOpenInput,
  TerminalResizeInput,
  TerminalRestartInput,
  TerminalSessionSnapshot,
  TerminalWriteInput,
} from "./terminal.ts";
import {
  ServerConfigWireEvent,
  ServerProviderUpdateError,
  ServerProviderUpdateInput,
  ServerLifecycleStreamEvent,
  ServerRemoveKeybindingInput,
  ServerRemoveKeybindingResult,
  ServerProviderUpdatedPayload,
  ServerTraceDiagnosticsResult,
  ServerProcessDiagnosticsResult,
  ServerProcessResourceHistoryInput,
  ServerProcessResourceHistoryResult,
  ServerSignalProcessInput,
  ServerSignalProcessResult,
  ServerUpsertKeybindingInput,
  ServerUpsertKeybindingResult,
} from "./server.ts";
import {
  ResourceTelemetryHistory,
  ResourceTelemetryHistoryInput,
  ResourceTelemetryHistoryReadFailed,
  ResourceTelemetryRetryResult,
  ResourceTelemetrySnapshot,
} from "./resourceTelemetry.ts";
import {
  ZeropsAgentAuthSnapshot,
  ZeropsAgentLoginCancelInput,
  ZeropsAgentLoginError,
  ZeropsAgentLoginStartInput,
  ZeropsAgentLoginStartResult,
  ZeropsAgentLoginSubmitCodeInput,
  ZeropsAgentSignOutInput,
  ZeropsLoginAddInput,
  ZeropsLoginAddResult,
  ZeropsLoginRemoveInput,
  ZeropsBrowserStreamEvent,
  ZeropsComputerActed,
  ZeropsComputerActInput,
  ZeropsComputerEvent,
  ZeropsComputerPicture,
  ZeropsComputerPictureInput,
  ZeropsDataConsoleError,
  ZeropsDataConsoleRequest,
  ZeropsDataConsoleResponse,
  ZeropsDataConsoleSessionEvent,
  ZeropsGitRemoteProbeError,
  ZeropsGitRemoteProbeInput,
  ZeropsGitRemoteProbeResult,
  ZeropsFrameCheckInput,
  ZeropsFrameCheckResult,
  ZeropsMatePeersResult,
  ZeropsLifecycle,
  ZeropsMateCopies,
  ZeropsLifecycleSubscribeInput,
  StandUpVerdictReading,
  ZeropsMateUpdateError,
  ZeropsGrantExtension,
  ZeropsGrantExtensionError,
  ZeropsGrantExtensionUnansweredError,
  ZeropsMateUpdateAnswer,
  ZeropsMateUpdateInput,
} from "./zerops.ts";
import {
  CrewCommandInput,
  CrewCommandError,
  CrewCommandResult,
  CrewFeedFrame,
  CrewFiles,
  CrewFilesPut,
  CrewFilesPutAnswer,
  CrewTaskPage,
  CrewTaskPageInput,
} from "./zeropsCrew.ts";
import { CrewId } from "./zeropsCrewStates.ts";
import {
  UsageLimitSourceError,
  ProviderConsumeResetCreditInput,
  ProviderConsumeResetCreditResult,
} from "./providerUsageLimits.ts";
import {
  McpServerAddInput,
  McpServerFinishSignInInput,
  McpServerSetEnabledInput,
  McpServerAwaitSignInInput,
  McpServerSignIn,
  McpServerSignInInput,
  McpServerSignOutInput,
  McpServerUpdateInput,
  McpServersError,
  McpServersList,
  McpServersListInput,
  McpServerTargetInput,
} from "./mcpServers.ts";
import {
  ProjectScriptEdit,
  ProviderInstanceEdit,
  ServerPersonaPatch,
  ServerSettings,
  ServerSettingsEditRefused,
  ServerSettingsError,
  ServerSettingsPatch,
} from "./settings.ts";
import {
  DesignBringBackInput,
  DesignCarried,
  DesignCarryInput,
  DesignError,
  DesignEvent,
  DesignHistory,
  DesignList,
  DesignListEvent,
  DesignMoveInput,
  DesignPath,
  DesignAssetPut,
  DesignFindFontsInput,
  DesignFontsFound,
  DesignFontTaken,
  DesignPutAssetInput,
  DesignPutPhotoFileInput,
  DesignPhotoFilePut,
  DesignTakeFontInput,
  DesignCopyInput,
  DesignVectoriseInput,
  DesignCopied,
  DesignPast,
  DesignPastInput,
  DesignBringPageInput,
  DesignBrought,
  DesignTakePictureInput,
  DesignPictured,
  DesignMadeInput,
  DesignMadeOfferInput,
  DesignMakeAccepted,
  DesignMakeInput,
  DesignMaking,
  MadeOffer,
  DesignReadPageInput,
  DesignPageRead,
  DesignSubscribeInput,
  DesignWriting,
  DesignWriteInput,
  DesignWriteResult,
} from "./design.ts";
import {
  ThreadCallOutputInput,
  ThreadCallOutputResult,
  ThreadFileWritesError,
  ThreadFileWritesInput,
  ThreadFileWritesResult,
  ThreadWrittenFileInput,
  ThreadWrittenFileResult,
} from "./threadFileWrites.ts";

export const WS_METHODS = {
  // Project registry methods
  projectsListEntries: "projects.listEntries",
  projectsReadFile: "projects.readFile",
  projectsSearchContents: "projects.searchContents",
  projectsSearchEntries: "projects.searchEntries",
  projectsWriteFile: "projects.writeFile",

  // Designs: folders of screens in the Mate's code
  subscribeDesigns: "subscribeDesigns",
  subscribeDesignList: "subscribeDesignList",
  subscribeDesign: "subscribeDesign",
  subscribeDesignWriting: "subscribeDesignWriting",
  designsWrite: "designs.write",
  designsPutAsset: "designs.putAsset",
  designsPutPhotoFile: "designs.putPhotoFile",
  designsFindFonts: "designs.findFonts",
  designsTakeFont: "designs.takeFont",
  designsCopy: "designs.copy",
  designsVectorise: "designs.vectorise",
  designsMove: "designs.move",
  designsMerge: "designs.merge",
  designsAddToDraft: "designs.addToDraft",
  designsBringIn: "designs.bringIn",
  designsPageFraming: "designs.pageFraming",
  designsHistory: "designs.history",
  designsPast: "designs.past",
  designsBringBack: "designs.bringBack",
  designsBringPage: "designs.bringPage",
  designsTakePicture: "designs.takePicture",
  designsReadPage: "designs.readPage",
  subscribeDesignMaking: "subscribeDesignMaking",
  designsMadeOffer: "designs.madeOffer",
  designsMake: "designs.make",
  designsMadeRead: "designs.madeRead",
  designsMadePlaced: "designs.madePlaced",

  // Shell methods
  shellOpenInEditor: "shell.openInEditor",

  // Filesystem methods
  assetsCreateUrl: "assets.createUrl",
  attachmentsCreateUploadUrl: "attachments.createUploadUrl",
  attachmentsDelete: "attachments.delete",

  // MCP servers (the MCP tab)
  mcpServersList: "mcp.servers.list",
  mcpServersAdd: "mcp.servers.add",
  mcpServersRemove: "mcp.servers.remove",
  mcpServersSetEnabled: "mcp.servers.setEnabled",
  mcpServersReconnect: "mcp.servers.reconnect",
  mcpServersSignIn: "mcp.servers.signIn",
  mcpServersFinishSignIn: "mcp.servers.finishSignIn",
  mcpServersAwaitSignIn: "mcp.servers.awaitSignIn",
  mcpServersSignOut: "mcp.servers.signOut",
  mcpServersUpdate: "mcp.servers.update",

  // Provider methods
  providerUploadFeedback: "provider.uploadFeedback",
  providerConsumeResetCredit: "provider.consumeResetCredit",

  // VCS methods
  vcsPull: "vcs.pull",
  vcsRefreshStatus: "vcs.refreshStatus",
  vcsListRefs: "vcs.listRefs",

  // Review methods
  reviewGetDiffPreview: "review.getDiffPreview",
  reviewGetDiffFileContents: "review.getDiffFileContents",

  // Terminal methods
  terminalOpen: "terminal.open",
  terminalAttach: "terminal.attach",
  terminalWrite: "terminal.write",
  terminalResize: "terminal.resize",
  terminalClear: "terminal.clear",
  terminalRestart: "terminal.restart",
  terminalClose: "terminal.close",

  // Server meta
  serverProbe: "server.probe",
  serverRefreshProviders: "server.refreshProviders",
  serverUpdateProvider: "server.updateProvider",
  serverUpsertKeybinding: "server.upsertKeybinding",
  serverRemoveKeybinding: "server.removeKeybinding",
  serverUpdateSettings: "server.updateSettings",
  serverGetTraceDiagnostics: "server.getTraceDiagnostics",
  serverGetProcessDiagnostics: "server.getProcessDiagnostics",
  serverGetProcessResourceHistory: "server.getProcessResourceHistory",
  serverGetResourceTelemetryHistory: "server.getResourceTelemetryHistory",
  serverRetryResourceTelemetry: "server.retryResourceTelemetry",
  serverSignalProcess: "server.signalProcess",
  serverReportClientActivity: "server.reportClientActivity",

  // Zerops feeds
  zeropsStandUpRetry: "zerops.standUp.retry",
  zeropsAgentLoginStart: "zerops.agentLogin.start",
  zeropsAgentAuthCheck: "zerops.agentAuth.check",
  zeropsAgentLoginCancel: "zerops.agentLogin.cancel",
  zeropsAgentLoginSubmitCode: "zerops.agentLogin.submitCode",
  zeropsAgentLoginSignOut: "zerops.agentLogin.signOut",
  zeropsLoginAdd: "zerops.login.add",
  zeropsLoginRemove: "zerops.login.remove",
  zeropsComputerAct: "zerops.computer.act",
  zeropsComputerPicture: "zerops.computer.picture",
  voiceCallSession: "voice.call.session",
  zeropsMateUpdate: "zerops.mate.update",
  zeropsMateCheckUpdate: "zerops.mate.checkUpdate",
  zeropsExtendGrant: "zerops.grant.extend",
  zeropsDataConsoleCall: "zerops.dataConsole.call",
  zeropsGitProbeRemote: "zerops.git.probeRemote",
  zeropsFrameCheck: "zerops.frame.check",
  zeropsMatePeers: "zerops.mate.peers",
  zeropsCrewFilesGet: "zerops.crew.files.get",
  zeropsCrewFilesPut: "zerops.crew.files.put",
  zeropsCrewCommand: "zerops.crew.command",
  zeropsCrewTaskPage: "zerops.crew.taskPage",
  threadsFileWrites: "threads.fileWrites",
  threadsWrittenFile: "threads.writtenFile",
  threadsCallOutput: "threads.callOutput",
  engineGetArchivedShellSnapshot: "engine.getArchivedShellSnapshot",
  engineReadEarlier: "engine.readEarlier",
  engineReadRun: "engine.readRun",
  engineReadDetail: "engine.readDetail",
  engineReceipt: "engine.receipt",
  engineSettle: "engine.settle",
  engineRecordPageHeight: "engine.recordPageHeight",
  engineSend: "engine.send",
  engineStop: "engine.stop",
  engineContinue: "engine.continue",
  engineAnswer: "engine.answer",
  engineDismiss: "engine.dismiss",
  engineSteer: "engine.steer",
  engineSwitchModel: "engine.switchModel",
  engineSetArchived: "engine.setArchived",
  engineSetRuntimeMode: "engine.setRuntimeMode",
  engineAssignAgent: "engine.assignAgent",
  enginePrepareSession: "engine.prepareSession",

  // Streaming subscriptions
  subscribeVcsStatus: "subscribeVcsStatus",
  subscribeTerminalEvents: "subscribeTerminalEvents",
  subscribeTerminalMetadata: "subscribeTerminalMetadata",
  subscribeServerConfig: "subscribeServerConfig",
  subscribeServerLifecycle: "subscribeServerLifecycle",
  subscribeResourceTelemetry: "subscribeResourceTelemetry",
  subscribeZeropsLifecycle: "subscribeZeropsLifecycle",
  subscribeZeropsMateCopies: "subscribeZeropsMateCopies",
  subscribeZeropsAgentAuth: "subscribeZeropsAgentAuth",
  subscribeZeropsStandUpVerdict: "subscribeZeropsStandUpVerdict",
  subscribeZeropsBrowserStream: "subscribeZeropsBrowserStream",
  subscribeZeropsComputers: "subscribeZeropsComputers",
  subscribeZeropsDataConsole: "subscribeZeropsDataConsole",
  subscribeZeropsCrew: "subscribeZeropsCrew",
  subscribeEngineConversation: "subscribeEngineConversation",
  subscribeEngineRows: "subscribeEngineRows",
} as const;

const WsServerUpsertKeybindingRpc = Rpc.make(WS_METHODS.serverUpsertKeybinding, {
  payload: ServerUpsertKeybindingInput,
  success: ServerUpsertKeybindingResult,
  error: Schema.Union([KeybindingsConfigError, EnvironmentAuthorizationError]),
});

const WsServerRemoveKeybindingRpc = Rpc.make(WS_METHODS.serverRemoveKeybinding, {
  payload: ServerRemoveKeybindingInput,
  success: ServerRemoveKeybindingResult,
  error: Schema.Union([KeybindingsConfigError, EnvironmentAuthorizationError]),
});

const WsServerProbeRpc = Rpc.make(WS_METHODS.serverProbe, {
  payload: Schema.Struct({}),
  success: Schema.Struct({}),
  error: EnvironmentAuthorizationError,
});

const WsServerRefreshProvidersRpc = Rpc.make(WS_METHODS.serverRefreshProviders, {
  payload: Schema.Struct({
    /**
     * When supplied, only refresh this specific provider instance. When
     * omitted, refresh all configured instances — the legacy `refresh()`
     * behaviour retained for transports that still dispatch untargeted
     * refreshes.
     */
    instanceId: Schema.optional(ProviderInstanceId),
    cwd: Schema.optional(TrimmedNonEmptyString),
    /** With `instanceId` and `cwd`: rescan the workspace's skills and slash
     * commands even when a snapshot for that cwd already exists. */
    fresh: Schema.optional(Schema.Boolean),
    /** Explicit user request: bypass T3-owned caches and rediscover models.
     * Background status refreshes must not open agent sessions. */
    refreshModels: Schema.optional(Schema.Boolean),
    /** The caller reads the change on its config feed, which carries it to every client: the
     * answer is sent with no providers instead of a 35 KB entry the feed sends again. */
    providersOnFeed: Schema.optional(Schema.Boolean),
  }),
  success: ServerProviderUpdatedPayload,
  error: Schema.Union([EnvironmentAuthorizationError, ProviderSetupError]),
});

const WsServerUpdateProviderRpc = Rpc.make(WS_METHODS.serverUpdateProvider, {
  payload: ServerProviderUpdateInput,
  success: ServerProviderUpdatedPayload,
  error: Schema.Union([ServerProviderUpdateError, EnvironmentAuthorizationError]),
});

const WsProviderConsumeResetCreditRpc = Rpc.make(WS_METHODS.providerConsumeResetCredit, {
  payload: ProviderConsumeResetCreditInput,
  success: ProviderConsumeResetCreditResult,
  error: Schema.Union([ProviderSetupError, UsageLimitSourceError, EnvironmentAuthorizationError]),
});

/**
 * The keybinding changes a settings write makes with it (a project action's shortcut): the Mate
 * writes them after the settings, in the same request, so a tab closed between the two never
 * leaves the action saved with its old shortcut.
 */
const settingsKeybindingWrites = Schema.Struct({
  remove: Schema.Array(ServerRemoveKeybindingInput),
  upsert: Schema.optionalKey(ServerUpsertKeybindingInput),
});

/**
 * A page older than the edits below sends every coding agent, or every action of a project, as it
 * last read them. Matched before `patch`, which would drop the key and answer a success.
 */
const retiredSettingsPatches = [
  Schema.Struct({
    patch: Schema.Struct({ providerInstances: Schema.Unknown }),
    personaPatch: Schema.optionalKey(Schema.Never),
  }),
  Schema.Struct({
    patch: Schema.Struct({ projectScriptOverrides: Schema.Unknown }),
    personaPatch: Schema.optionalKey(Schema.Never),
  }),
] as const;

const WsServerUpdateSettingsRpc = Rpc.make(WS_METHODS.serverUpdateSettings, {
  // The written persona travels only in `personaPatch`: a Mate older than it requires `patch`, so
  // it refuses the whole request instead of switching the persona and dropping the text.
  // The edits of one coding agent or one action leave `patch` out for the same reason.
  payload: Schema.Union([
    ...retiredSettingsPatches,
    Schema.Struct({
      patch: ServerSettingsPatch,
      personaPatch: Schema.optionalKey(Schema.Never),
      keybindings: Schema.optionalKey(settingsKeybindingWrites),
    }),
    Schema.Struct({
      personaPatch: ServerPersonaPatch,
      patch: Schema.optionalKey(Schema.Never),
    }),
    Schema.Struct({
      providerInstance: ProviderInstanceEdit,
      patch: Schema.optionalKey(Schema.Never),
      personaPatch: Schema.optionalKey(Schema.Never),
    }),
    Schema.Struct({
      projectScript: ProjectScriptEdit,
      patch: Schema.optionalKey(Schema.Never),
      personaPatch: Schema.optionalKey(Schema.Never),
      keybindings: Schema.optionalKey(settingsKeybindingWrites),
    }),
  ]),
  success: ServerSettings,
  error: Schema.Union([
    ServerSettingsError,
    ServerSettingsEditRefused,
    KeybindingsConfigError,
    EnvironmentAuthorizationError,
  ]),
});

const WsServerGetTraceDiagnosticsRpc = Rpc.make(WS_METHODS.serverGetTraceDiagnostics, {
  payload: Schema.Struct({}),
  success: ServerTraceDiagnosticsResult,
  error: EnvironmentAuthorizationError,
});

const WsServerGetProcessDiagnosticsRpc = Rpc.make(WS_METHODS.serverGetProcessDiagnostics, {
  payload: Schema.Struct({}),
  success: ServerProcessDiagnosticsResult,
  error: EnvironmentAuthorizationError,
});

const WsServerGetProcessResourceHistoryRpc = Rpc.make(WS_METHODS.serverGetProcessResourceHistory, {
  payload: ServerProcessResourceHistoryInput,
  success: ServerProcessResourceHistoryResult,
  error: Schema.Union([EnvironmentAuthorizationError, ResourceTelemetryHistoryReadFailed]),
});

const WsServerGetResourceTelemetryHistoryRpc = Rpc.make(
  WS_METHODS.serverGetResourceTelemetryHistory,
  {
    payload: ResourceTelemetryHistoryInput,
    success: ResourceTelemetryHistory,
    error: Schema.Union([EnvironmentAuthorizationError, ResourceTelemetryHistoryReadFailed]),
  },
);

const WsServerRetryResourceTelemetryRpc = Rpc.make(WS_METHODS.serverRetryResourceTelemetry, {
  payload: Schema.Struct({}),
  success: ResourceTelemetryRetryResult,
  error: EnvironmentAuthorizationError,
});

const WsServerSignalProcessRpc = Rpc.make(WS_METHODS.serverSignalProcess, {
  payload: ServerSignalProcessInput,
  success: ServerSignalProcessResult,
  error: EnvironmentAuthorizationError,
});

const WsServerReportClientActivityRpc = Rpc.make(WS_METHODS.serverReportClientActivity, {
  payload: ClientActivityReportInput,
  error: EnvironmentAuthorizationError,
});

const WsProjectsSearchEntriesRpc = Rpc.make(WS_METHODS.projectsSearchEntries, {
  payload: ProjectSearchEntriesInput,
  success: ProjectSearchEntriesResult,
  error: Schema.Union([ProjectSearchEntriesError, EnvironmentAuthorizationError]),
});

const WsProjectsSearchContentsRpc = Rpc.make(WS_METHODS.projectsSearchContents, {
  payload: ProjectSearchContentsInput,
  success: ProjectSearchContentsResult,
  error: Schema.Union([ProjectSearchContentsError, EnvironmentAuthorizationError]),
});

const WsProjectsListEntriesRpc = Rpc.make(WS_METHODS.projectsListEntries, {
  payload: ProjectListEntriesInput,
  success: ProjectListEntriesResult,
  error: Schema.Union([ProjectListEntriesError, EnvironmentAuthorizationError]),
});

const WsProjectsReadFileRpc = Rpc.make(WS_METHODS.projectsReadFile, {
  payload: ProjectReadFileInput,
  success: ProjectReadFileResult,
  error: Schema.Union([ProjectReadFileError, EnvironmentAuthorizationError]),
});

const WsProjectsWriteFileRpc = Rpc.make(WS_METHODS.projectsWriteFile, {
  payload: ProjectWriteFileInput,
  success: ProjectWriteFileResult,
  error: Schema.Union([ProjectWriteFileError, EnvironmentAuthorizationError]),
});

const WsShellOpenInEditorRpc = Rpc.make(WS_METHODS.shellOpenInEditor, {
  payload: LaunchEditorInput,
  error: Schema.Union([ExternalLauncherError, EnvironmentAuthorizationError]),
});

const WsAssetsCreateUrlRpc = Rpc.make(WS_METHODS.assetsCreateUrl, {
  payload: AssetCreateUrlInput,
  success: AssetCreateUrlResult,
  error: Schema.Union([AssetAccessError, EnvironmentAuthorizationError]),
});

const WsAttachmentsCreateUploadUrlRpc = Rpc.make(WS_METHODS.attachmentsCreateUploadUrl, {
  payload: AttachmentCreateUploadUrlInput,
  success: AttachmentCreateUploadUrlResult,
  error: Schema.Union([AttachmentUploadSigningKeyError, EnvironmentAuthorizationError]),
});

const WsAttachmentsDeleteRpc = Rpc.make(WS_METHODS.attachmentsDelete, {
  payload: AttachmentDeleteInput,
  error: EnvironmentAuthorizationError,
});

const McpServersRpcError = Schema.Union([McpServersError, EnvironmentAuthorizationError]);

const WsMcpServersListRpc = Rpc.make(WS_METHODS.mcpServersList, {
  payload: McpServersListInput,
  success: McpServersList,
  error: McpServersRpcError,
});

const WsMcpServersAddRpc = Rpc.make(WS_METHODS.mcpServersAdd, {
  payload: McpServerAddInput,
  success: McpServersList,
  error: McpServersRpcError,
});

const WsMcpServersRemoveRpc = Rpc.make(WS_METHODS.mcpServersRemove, {
  payload: McpServerTargetInput,
  success: McpServersList,
  error: McpServersRpcError,
});

const WsMcpServersSetEnabledRpc = Rpc.make(WS_METHODS.mcpServersSetEnabled, {
  payload: McpServerSetEnabledInput,
  success: McpServersList,
  error: McpServersRpcError,
});

const WsMcpServersReconnectRpc = Rpc.make(WS_METHODS.mcpServersReconnect, {
  payload: McpServerTargetInput,
  success: McpServersList,
  error: McpServersRpcError,
});

const WsMcpServersSignInRpc = Rpc.make(WS_METHODS.mcpServersSignIn, {
  payload: McpServerSignInInput,
  success: McpServerSignIn,
  error: McpServersRpcError,
});

const WsMcpServersFinishSignInRpc = Rpc.make(WS_METHODS.mcpServersFinishSignIn, {
  payload: McpServerFinishSignInInput,
  success: McpServersList,
  error: McpServersRpcError,
});

const WsMcpServersAwaitSignInRpc = Rpc.make(WS_METHODS.mcpServersAwaitSignIn, {
  payload: McpServerAwaitSignInInput,
  success: McpServersList,
  error: McpServersRpcError,
});

const WsMcpServersUpdateRpc = Rpc.make(WS_METHODS.mcpServersUpdate, {
  payload: McpServerUpdateInput,
  success: McpServersList,
  error: McpServersRpcError,
});

const WsMcpServersSignOutRpc = Rpc.make(WS_METHODS.mcpServersSignOut, {
  payload: McpServerSignOutInput,
  success: McpServersList,
  error: McpServersRpcError,
});

const WsProviderUploadFeedbackRpc = Rpc.make(WS_METHODS.providerUploadFeedback, {
  payload: ProviderUploadFeedbackInput,
  success: ProviderUploadFeedbackResult,
  error: Schema.Union([ProviderUploadFeedbackError, EnvironmentAuthorizationError]),
});

const WsSubscribeVcsStatusRpc = Rpc.make(WS_METHODS.subscribeVcsStatus, {
  payload: VcsStatusSubscriptionInput,
  success: VcsStatusStreamEvent,
  error: Schema.Union([GitStatusError, EnvironmentAuthorizationError]),
  stream: true,
});

const WsVcsPullRpc = Rpc.make(WS_METHODS.vcsPull, {
  payload: VcsPullInput,
  success: VcsPullResult,
  error: Schema.Union([GitCommandError, EnvironmentAuthorizationError]),
});

const WsVcsRefreshStatusRpc = Rpc.make(WS_METHODS.vcsRefreshStatus, {
  payload: VcsStatusInput,
  success: VcsStatusResult,
  error: Schema.Union([GitStatusError, EnvironmentAuthorizationError]),
});

const WsVcsListRefsRpc = Rpc.make(WS_METHODS.vcsListRefs, {
  payload: VcsListRefsInput,
  success: VcsListRefsResult,
  error: Schema.Union([GitCommandError, EnvironmentAuthorizationError]),
});

/**
 * Ephemeral live diff preview for compact/mobile surfaces.
 * Not the persisted T3 Review model. Future review sessions should use
 * review.open* + review.getSnapshot.
 */
const WsReviewGetDiffPreviewRpc = Rpc.make(WS_METHODS.reviewGetDiffPreview, {
  payload: ReviewDiffPreviewInput,
  success: ReviewDiffPreviewResult,
  error: Schema.Union([ReviewDiffPreviewError, EnvironmentAuthorizationError]),
});

const WsReviewGetDiffFileContentsRpc = Rpc.make(WS_METHODS.reviewGetDiffFileContents, {
  payload: ReviewDiffFileContentsInput,
  success: ReviewDiffFileContentsResult,
  error: Schema.Union([ReviewDiffPreviewError, EnvironmentAuthorizationError]),
});

const WsTerminalOpenRpc = Rpc.make(WS_METHODS.terminalOpen, {
  payload: TerminalOpenInput,
  success: TerminalSessionSnapshot,
  error: Schema.Union([TerminalError, EnvironmentAuthorizationError]),
});

const WsTerminalAttachRpc = Rpc.make(WS_METHODS.terminalAttach, {
  payload: TerminalAttachInput,
  success: TerminalAttachStreamEvent,
  error: Schema.Union([TerminalError, EnvironmentAuthorizationError]),
  stream: true,
});

const WsTerminalWriteRpc = Rpc.make(WS_METHODS.terminalWrite, {
  payload: TerminalWriteInput,
  error: Schema.Union([TerminalError, EnvironmentAuthorizationError]),
});

const WsTerminalResizeRpc = Rpc.make(WS_METHODS.terminalResize, {
  payload: TerminalResizeInput,
  error: Schema.Union([TerminalError, EnvironmentAuthorizationError]),
});

const WsTerminalClearRpc = Rpc.make(WS_METHODS.terminalClear, {
  payload: TerminalClearInput,
  error: Schema.Union([TerminalError, EnvironmentAuthorizationError]),
});

const WsTerminalRestartRpc = Rpc.make(WS_METHODS.terminalRestart, {
  payload: TerminalRestartInput,
  success: TerminalSessionSnapshot,
  error: Schema.Union([TerminalError, EnvironmentAuthorizationError]),
});

const WsTerminalCloseRpc = Rpc.make(WS_METHODS.terminalClose, {
  payload: TerminalCloseInput,
  error: Schema.Union([TerminalError, EnvironmentAuthorizationError]),
});

const WsOrchestrationGetWorkflowScriptRpc = Rpc.make(ORCHESTRATION_WS_METHODS.getWorkflowScript, {
  payload: OrchestrationRpcSchemas.getWorkflowScript.input,
  success: OrchestrationRpcSchemas.getWorkflowScript.output,
  error: Schema.Union([OrchestrationGetWorkflowScriptError, EnvironmentAuthorizationError]),
});

const WsEngineGetArchivedShellSnapshotRpc = Rpc.make(WS_METHODS.engineGetArchivedShellSnapshot, {
  payload: Schema.Struct({ protocol: Schema.Int }),
  success: OrchestrationShellSnapshot,
  error: Schema.Union([OrchestrationGetSnapshotError, EnvironmentAuthorizationError]),
});

const WsOrchestrationSubscribeShellRpc = Rpc.make(ORCHESTRATION_WS_METHODS.subscribeShell, {
  payload: OrchestrationRpcSchemas.subscribeShell.input,
  success: OrchestrationRpcSchemas.subscribeShell.output,
  error: Schema.Union([OrchestrationGetSnapshotError, EnvironmentAuthorizationError]),
  stream: true,
});

const WsSubscribeTerminalEventsRpc = Rpc.make(WS_METHODS.subscribeTerminalEvents, {
  payload: Schema.Struct({}),
  success: TerminalEvent,
  error: EnvironmentAuthorizationError,
  stream: true,
});

const WsSubscribeTerminalMetadataRpc = Rpc.make(WS_METHODS.subscribeTerminalMetadata, {
  payload: Schema.Struct({}),
  success: TerminalMetadataStreamEvent,
  error: EnvironmentAuthorizationError,
  stream: true,
});

export const WsSubscribeServerConfigRpc = Rpc.make(WS_METHODS.subscribeServerConfig, {
  payload: Schema.Struct({
    /** Whether this client understands `usageLimitSourcesUpdated` events. */
    usageLimitSources: Schema.optional(Schema.Boolean),
    /**
     * Whether this client answers `/usage-limits` itself. The server injects
     * that command into provider catalogs only for such clients; an older
     * client would send it to the provider as an ordinary prompt.
     */
    usageLimitsCommand: Schema.optional(Schema.Boolean),
    /** Opt-in prevents an older client receiving a new event it cannot decode. */
    mateUpdate: Schema.optional(Schema.Boolean),
    /** Whether this client understands `hqKey` events; the snapshot's `hqKey` goes to every client. */
    hqKey: Schema.optional(Schema.Boolean),
    /**
     * Whether this client applies `providersChanged` events. Such a client is
     * sent only the providers that changed; any other gets the whole list as
     * `providerStatuses`.
     */
    providerChanges: Schema.optional(Schema.Boolean),
    /**
     * Whether this client takes the catalogs (each provider's slash commands and skills, and the
     * keybindings) after the snapshot, as a `catalogs` event: the snapshot it is sent is marked
     * `later` and carries none. They are half of a 60-100 KB snapshot that went out ahead of the
     * conversation a page opens, and nothing on its first paint reads them.
     */
    catalogsLater: Schema.optional(Schema.Boolean),
    /**
     * With `catalogsLater`: each provider's workspace snapshots (a scanned folder's slash commands
     * and skills, 14 KB a folder on a Mate) come in the `catalogs` event too, not the snapshot.
     * Only the slash menu reads them.
     */
    workspacesLater: Schema.optional(Schema.Boolean),
    /**
     * Whether this client keeps a provider's models, slash commands and skills when a
     * `providersChanged` event lists it in `catalogsKept`: a refresh that changed only its status
     * then carries none of them.
     */
    catalogsKept: Schema.optional(Schema.Boolean),
    /**
     * The `revision` of the snapshot this client holds from an earlier socket. Still current, it
     * is answered by `snapshotHeld` instead of the snapshot; an older server drops the field and
     * sends the snapshot.
     */
    heldRevision: Schema.optional(Schema.String),
  }),
  success: ServerConfigWireEvent,
  error: Schema.Union([KeybindingsConfigError, ServerSettingsError, EnvironmentAuthorizationError]),
  stream: true,
});

const WsSubscribeServerLifecycleRpc = Rpc.make(WS_METHODS.subscribeServerLifecycle, {
  payload: Schema.Struct({}),
  success: ServerLifecycleStreamEvent,
  error: EnvironmentAuthorizationError,
  stream: true,
});

const WsSubscribeResourceTelemetryRpc = Rpc.make(WS_METHODS.subscribeResourceTelemetry, {
  payload: Schema.Struct({}),
  success: ResourceTelemetrySnapshot,
  error: EnvironmentAuthorizationError,
  stream: true,
});

/**
 * One explicit retry of a failed stand-up: where zcp's verdict says `failed`, one agent turn
 * carrying that verdict, started for the caller; else a failed stand-up send tried again by its
 * asker. True once an attempt went (it starts, or ends failed again), false where there is nothing
 * of the caller's to try again, and `OrchestrationDispatchCommandError` where the Mate could not
 * read or write its record.
 */
const WsZeropsStandUpRetryRpc = Rpc.make(WS_METHODS.zeropsStandUpRetry, {
  payload: Schema.Struct({}),
  success: Schema.Boolean,
  error: Schema.Union([OrchestrationDispatchCommandError, EnvironmentAuthorizationError]),
});

const WsSubscribeZeropsLifecycleRpc = Rpc.make(WS_METHODS.subscribeZeropsLifecycle, {
  payload: ZeropsLifecycleSubscribeInput,
  success: ZeropsLifecycle,
  error: EnvironmentAuthorizationError,
  stream: true,
});

const WsSubscribeZeropsMateCopiesRpc = Rpc.make(WS_METHODS.subscribeZeropsMateCopies, {
  payload: Schema.Struct({}),
  success: ZeropsMateCopies,
  error: EnvironmentAuthorizationError,
  stream: true,
});

const WsSubscribeZeropsAgentAuthRpc = Rpc.make(WS_METHODS.subscribeZeropsAgentAuth, {
  payload: Schema.Struct({}),
  success: ZeropsAgentAuthSnapshot,
  error: EnvironmentAuthorizationError,
  stream: true,
});

/** zcp's stand-up verdict as the Mate reads it now, then at each change of zcp's status file. */
const WsSubscribeZeropsStandUpVerdictRpc = Rpc.make(WS_METHODS.subscribeZeropsStandUpVerdict, {
  payload: Schema.Struct({}),
  success: StandUpVerdictReading,
  error: EnvironmentAuthorizationError,
  stream: true,
});

/**
 * Starts (or, for an agent that already has one running, re-attaches to) a
 * server-driven login session for `agentId` in `threadId`'s dedicated
 * terminal — S7 follow-up F8. Non-streaming: the resulting `login` state
 * rides the existing `subscribeZeropsAgentAuth` feed, not a reply here.
 */
const WsZeropsAgentLoginStartRpc = Rpc.make(WS_METHODS.zeropsAgentLoginStart, {
  payload: ZeropsAgentLoginStartInput,
  success: ZeropsAgentLoginStartResult,
  error: Schema.Union([TerminalError, ZeropsAgentLoginError, EnvironmentAuthorizationError]),
});

/** One operator-requested verification and, if needed, platform registration. */
const WsZeropsAgentAuthCheckRpc = Rpc.make(WS_METHODS.zeropsAgentAuthCheck, {
  payload: ZeropsAgentLoginCancelInput,
  error: Schema.Union([ZeropsAgentLoginError, EnvironmentAuthorizationError]),
});

/** Cancels `agentId`'s active login session, if any: sends Ctrl-C and closes its terminal. */
const WsZeropsAgentLoginCancelRpc = Rpc.make(WS_METHODS.zeropsAgentLoginCancel, {
  payload: ZeropsAgentLoginCancelInput,
  error: Schema.Union([TerminalError, ZeropsAgentLoginError, EnvironmentAuthorizationError]),
});

/**
 * Types an authorization code into `agentId`'s login terminal, the way a
 * person pasting it there would. Accepted only while that login waits for one.
 */
const WsZeropsAgentLoginSubmitCodeRpc = Rpc.make(WS_METHODS.zeropsAgentLoginSubmitCode, {
  payload: ZeropsAgentLoginSubmitCodeInput,
  error: Schema.Union([TerminalError, ZeropsAgentLoginError, EnvironmentAuthorizationError]),
});

/**
 * Signs `agentId` out everywhere this Mate can reach: cancels a running
 * login session, stops its live provider sessions, runs the CLI's own
 * logout, and clears the Zerops platform flag. Refuses a token-authorized
 * agent (`ZeropsAgentLoginError` with `reason: "token-authorized"`) — a
 * project API key is not a person's login to end.
 */
const WsZeropsAgentLoginSignOutRpc = Rpc.make(WS_METHODS.zeropsAgentLoginSignOut, {
  payload: ZeropsAgentSignOutInput,
  error: Schema.Union([ZeropsAgentLoginError, EnvironmentAuthorizationError]),
});

/**
 * *Add another login* (crew mode, PRD §2.3): a further instance of the agent
 * with its own home, signed in afterwards through `zerops.agentLogin.start`
 * with the returned id — or, for Claude, an API key stored for it alone.
 */
const WsZeropsLoginAddRpc = Rpc.make(WS_METHODS.zeropsLoginAdd, {
  payload: ZeropsLoginAddInput,
  success: ZeropsLoginAddResult,
  error: Schema.Union([ZeropsAgentLoginError, EnvironmentAuthorizationError]),
});

/** Signs a non-default login out and forgets it; refuses a default one (`default-login`). */
const WsZeropsLoginRemoveRpc = Rpc.make(WS_METHODS.zeropsLoginRemove, {
  payload: ZeropsLoginRemoveInput,
  error: Schema.Union([ZeropsAgentLoginError, EnvironmentAuthorizationError]),
});

/**
 * The live view of the container's agent-browser daemon (S8b, spec-mate.md
 * §5 Browser surface): frames and connection state, Ack-flow-controlled like
 * every other feed (§5.5). Connects to the daemon on first subscriber,
 * disconnects on last unsubscribe — never persistent.
 */
const WsSubscribeZeropsBrowserStreamRpc = Rpc.make(WS_METHODS.subscribeZeropsBrowserStream, {
  payload: Schema.Struct({ callFrames: Schema.optional(Schema.Boolean) }),
  success: ZeropsBrowserStreamEvent,
  error: EnvironmentAuthorizationError,
  stream: true,
});

/**
 * The person's computers connected to this Mate (the Your computers tab): whether each is here, what runs
 * on it, what was made there, and the open app's window. Looks on the first subscriber and lets go on
 * the last, like the browser view.
 */
const WsSubscribeZeropsComputersRpc = Rpc.make(WS_METHODS.subscribeZeropsComputers, {
  // `wordsOnly`: what each computer says of itself, and neither its window nor what was made there.
  payload: Schema.Struct({ wordsOnly: Schema.optionalKey(Schema.Boolean) }),
  success: ZeropsComputerEvent,
  error: EnvironmentAuthorizationError,
  stream: true,
});

/** What a call with this Mate is told to be, for the caller's page to open it with at HQ. */
const WsVoiceCallSessionRpc = Rpc.make(WS_METHODS.voiceCallSession, {
  payload: VoiceCallSessionInput,
  success: VoiceCallSession,
  error: EnvironmentAuthorizationError,
});

/** What the person presses in the Your computers tab: their own go-ahead, so it does not wait for the computer to be free. */
const WsZeropsComputerActRpc = Rpc.make(WS_METHODS.zeropsComputerAct, {
  payload: ZeropsComputerActInput,
  success: ZeropsComputerActed,
  error: EnvironmentAuthorizationError,
});

/** One picture made on the computer, large enough to look at. */
const WsZeropsComputerPictureRpc = Rpc.make(WS_METHODS.zeropsComputerPicture, {
  payload: ZeropsComputerPictureInput,
  success: ZeropsComputerPicture,
  error: EnvironmentAuthorizationError,
});

/**
 * Runs `zcp mate update --json` (spec-mate.md §2.9 MU-2): offered only
 * inside a Zerops project with `zcp` on PATH, gated by `exec:operate`. A
 * failing update (zcp ran and reported its own failure) is still a success
 * here — its JSON carries the failure. {@link ZeropsMateUpdateError} covers
 * `zcp` itself not running or not answering; {@link EnvironmentAuthorizationError}
 * covers the RPC not being offered here or the caller lacking the scope —
 * the same pairing upstream's own self-update RPC uses.
 */
const WsZeropsMateUpdateRpc = Rpc.make(WS_METHODS.zeropsMateUpdate, {
  payload: ZeropsMateUpdateInput,
  success: ZeropsMateUpdateAnswer,
  error: Schema.Union([ZeropsMateUpdateError, EnvironmentAuthorizationError]),
});

/**
 * Re-reads the release manifest now (spec-mate.md §2.9 step 2, "on demand")
 * through `zcp mate status`, which reads the release source on every call. The
 * descriptor's `update` field, delivered on request — MU-1 still holds: the
 * client never compares versions, it only reads what this returns. `null`
 * means the check ran and found nothing to report (MU-3), never fabricated.
 */
const WsZeropsMateCheckUpdateRpc = Rpc.make(WS_METHODS.zeropsMateCheckUpdate, {
  payload: Schema.Struct({}),
  success: Schema.NullOr(ExecutionEnvironmentUpdate),
  error: Schema.Union([ZeropsMateUpdateError, EnvironmentAuthorizationError]),
});

/**
 * Presents a fresh HQ ticket on the open connection it arrives on: answered with how long that
 * connection may now stay open. Only a ticket for the connection's own person and HQ session,
 * under a still-live admission, extends it; a ticket HQ refuses or one of another person or session
 * is {@link ZeropsGrantExtensionError}, one HQ left unanswered {@link ZeropsGrantExtensionUnansweredError}.
 * {@link EnvironmentAuthorizationError}: no connection registry here (outside a Zerops project).
 */
const WsZeropsExtendGrantRpc = Rpc.make(WS_METHODS.zeropsExtendGrant, {
  payload: Schema.Struct({ ticket: Schema.String }),
  success: ZeropsGrantExtension,
  error: Schema.Union([
    ZeropsGrantExtensionError,
    ZeropsGrantExtensionUnansweredError,
    EnvironmentAuthorizationError,
  ]),
});

/**
 * One allowlisted Data Console request/response, brokered by the mate server
 * to the container-local `zcp studio console serve` process — spawned on
 * first use, never talked to directly by the client (spec-dataconsole.md
 * §4.3). Read-only in this slice: every request `kind` maps to a
 * non-mutating console route.
 */
const WsZeropsDataConsoleCallRpc = Rpc.make(WS_METHODS.zeropsDataConsoleCall, {
  payload: ZeropsDataConsoleRequest,
  success: ZeropsDataConsoleResponse,
  error: Schema.Union([EnvironmentAuthorizationError, ZeropsDataConsoleError]),
});

/**
 * `git ls-remote` against one checkout's remote, run now (guide 4.5).
 *
 * A read, and the only party that can answer it: the checkout lives in the dev
 * container and its credential helper lives beside it, so neither the browser
 * nor the remote's host can say whether this Mate can actually reach it. The Git
 * tab asks it rather than inferring health from a remote being configured.
 */
const WsZeropsGitProbeRemoteRpc = Rpc.make(WS_METHODS.zeropsGitProbeRemote, {
  payload: ZeropsGitRemoteProbeInput,
  success: ZeropsGitRemoteProbeResult,
  error: Schema.Union([ZeropsGitRemoteProbeError, EnvironmentAuthorizationError]),
});

/**
 * The Mates this Mate may name with `@` beyond its person's own, as HQ answers it under this
 * Mate's key (Karel 12-21 22:13): colleagues' Mates it asks straight, and those it cannot, each
 * with HQ's words. A read; the browser cannot ask it, since only the Mate holds its key.
 */
const WsZeropsMatePeersRpc = Rpc.make(WS_METHODS.zeropsMatePeers, {
  payload: Schema.Struct({}),
  success: ZeropsMatePeersResult,
  error: EnvironmentAuthorizationError,
});

/**
 * Whether the page at one of this Mate's own addresses lets Mate's pane frame it, read now from
 * the page's own answer (Karel 12-17 #904). A read; an address that is not the Mate's own is not
 * fetched at all.
 */
const WsZeropsFrameCheckRpc = Rpc.make(WS_METHODS.zeropsFrameCheck, {
  payload: ZeropsFrameCheckInput,
  success: ZeropsFrameCheckResult,
  error: EnvironmentAuthorizationError,
});

/** The designs in the Mate's working copies, now and at each change (`design.ts`). */
const WsSubscribeDesignsRpc = Rpc.make(WS_METHODS.subscribeDesigns, {
  payload: Schema.Struct({}),
  success: DesignList,
  error: EnvironmentAuthorizationError,
  stream: true,
});

/**
 * The designs in the Mate's working copies: the whole list once, then only what changed
 * (`DesignListEvent`). Replaces `subscribeDesigns`, which an older web still calls.
 */
const WsSubscribeDesignListRpc = Rpc.make(WS_METHODS.subscribeDesignList, {
  payload: Schema.Struct({}),
  success: DesignListEvent,
  error: EnvironmentAuthorizationError,
  stream: true,
});

/** One design's files, then each file as it changes on disk, whoever wrote it. */
const WsSubscribeDesignRpc = Rpc.make(WS_METHODS.subscribeDesign, {
  payload: DesignSubscribeInput,
  success: DesignEvent,
  error: Schema.Union([DesignError, EnvironmentAuthorizationError]),
  stream: true,
});

const WsSubscribeDesignWritingRpc = Rpc.make(WS_METHODS.subscribeDesignWriting, {
  payload: DesignSubscribeInput,
  success: DesignWriting,
  error: Schema.Union([DesignError, EnvironmentAuthorizationError]),
  stream: true,
});

const WsDesignsWriteRpc = Rpc.make(WS_METHODS.designsWrite, {
  payload: DesignWriteInput,
  success: DesignWriteResult,
  error: Schema.Union([DesignError, EnvironmentAuthorizationError]),
});

/** Puts a picture or font in a design; answers the file's name there, and a font's own name. */
const WsDesignsPutAssetRpc = Rpc.make(WS_METHODS.designsPutAsset, {
  payload: DesignPutAssetInput,
  success: DesignAssetPut,
  error: Schema.Union([DesignError, EnvironmentAuthorizationError]),
});

/** Puts one file of a photo's folder in a design under the exact name its editor gives. */
const WsDesignsPutPhotoFileRpc = Rpc.make(WS_METHODS.designsPutPhotoFile, {
  payload: DesignPutPhotoFileInput,
  success: DesignPhotoFilePut,
  error: Schema.Union([DesignError, EnvironmentAuthorizationError]),
});

/** The open fonts a person means by what they typed of a name; the Mate looks, not the page. */
const WsDesignsFindFontsRpc = Rpc.make(WS_METHODS.designsFindFonts, {
  payload: DesignFindFontsInput,
  success: DesignFontsFound,
  error: Schema.Union([DesignError, EnvironmentAuthorizationError]),
});

/** Takes an open font into a design: the Mate fetches its files and its licence into `assets/`. */
const WsDesignsTakeFontRpc = Rpc.make(WS_METHODS.designsTakeFont, {
  payload: DesignTakeFontInput,
  success: DesignFontTaken,
  error: Schema.Union([DesignError, EnvironmentAuthorizationError]),
});

/** Copies files of one design into another of this Mate's; answers where each landed. */
const WsDesignsCopyRpc = Rpc.make(WS_METHODS.designsCopy, {
  payload: DesignCopyInput,
  success: DesignCopied,
  error: Schema.Union([DesignError, EnvironmentAuthorizationError]),
});

/** Traces one of a design's pictures to SVG; writes nothing: the canvas puts it in. */
const WsDesignsVectoriseRpc = Rpc.make(WS_METHODS.designsVectorise, {
  payload: DesignVectoriseInput,
  success: Schema.Struct({ svg: Schema.String }),
  error: Schema.Union([DesignError, EnvironmentAuthorizationError]),
});

/** Takes a saved design into the project's main, as a change HQ merges. */
const WsDesignsMergeRpc = Rpc.make(WS_METHODS.designsMerge, {
  payload: DesignCarryInput,
  success: DesignCarried,
  error: Schema.Union([DesignError, EnvironmentAuthorizationError]),
});

/** Brings a page of the web into a design as a new screen, read by the Mate's own browser. */
const WsDesignsBringPageRpc = Rpc.make(WS_METHODS.designsBringPage, {
  payload: DesignBringPageInput,
  success: DesignBrought,
  error: Schema.Union([DesignError, EnvironmentAuthorizationError]),
});

/** Takes a picture of a page of the web into a design's assets, with its elements' boxes. */
const WsDesignsTakePictureRpc = Rpc.make(WS_METHODS.designsTakePicture, {
  payload: DesignTakePictureInput,
  success: DesignPictured,
  error: Schema.Union([DesignError, EnvironmentAuthorizationError]),
});

/** What the Mate makes into a design's boxes now, the whole list at each change. */
const WsSubscribeDesignMakingRpc = Rpc.make(WS_METHODS.subscribeDesignMaking, {
  payload: DesignSubscribeInput,
  success: Schema.Array(DesignMaking),
  error: Schema.Union([DesignError, EnvironmentAuthorizationError]),
  stream: true,
});

/** HQ's offer of a kind to the signed-in person, as the Mate asks it under its own key. */
const WsDesignsMadeOfferRpc = Rpc.make(WS_METHODS.designsMadeOffer, {
  payload: DesignMadeOfferInput,
  success: MadeOffer,
  error: Schema.Union([DesignError, EnvironmentAuthorizationError]),
});

/** Makes a picture or video into a box on a key, the signed-in person as who asked. */
const WsDesignsMakeRpc = Rpc.make(WS_METHODS.designsMake, {
  payload: DesignMakeInput,
  success: DesignMakeAccepted,
  error: Schema.Union([DesignError, EnvironmentAuthorizationError]),
});

/** A failed make read: it leaves the design's list. */
const WsDesignsMadeReadRpc = Rpc.make(WS_METHODS.designsMadeRead, {
  payload: DesignMadeInput,
  success: Schema.Struct({}),
  error: Schema.Union([DesignError, EnvironmentAuthorizationError]),
});

/** The asker's canvas put a made file in its box as their own change: the Mate leaves it. */
const WsDesignsMadePlacedRpc = Rpc.make(WS_METHODS.designsMadePlaced, {
  payload: DesignMadeInput,
  success: Schema.Struct({}),
  error: Schema.Union([DesignError, EnvironmentAuthorizationError]),
});

/** A design's makes on HQ's media key: the list, the offer, a make, a failure read, a file put in. */
const DesignMakeRpcs = RpcGroup.make(
  WsSubscribeDesignMakingRpc,
  WsDesignsMadeOfferRpc,
  WsDesignsMakeRpc,
  WsDesignsMadeReadRpc,
  WsDesignsMadePlacedRpc,
);

/** Reads a page of the web with the Mate's own browser: where it ended and its elements; writes nothing. */
const WsDesignsReadPageRpc = Rpc.make(WS_METHODS.designsReadPage, {
  payload: DesignReadPageInput,
  success: DesignPageRead,
  error: EnvironmentAuthorizationError,
});

/** Puts a design's newest save in its Draft though that was handed over: it is reviewed again. */
const WsDesignsAddToDraftRpc = Rpc.make(WS_METHODS.designsAddToDraft, {
  payload: DesignCarryInput,
  success: DesignCarried,
  error: Schema.Union([DesignError, EnvironmentAuthorizationError]),
});

/** Brings what the project's main holds newer of a design into it, with what was drawn here. */
const WsDesignsBringInRpc = Rpc.make(WS_METHODS.designsBringIn, {
  payload: DesignCarryInput,
  success: DesignCarried,
  error: Schema.Union([DesignError, EnvironmentAuthorizationError]),
});

/**
 * Whether a page of another site that a design's canvas shows lets the canvas frame it, read from
 * the page's own answer by the Mate. Fetches only what a design may read (another site's http or
 * https page, never the container's loopback), so it is the design's operate door.
 */
const WsDesignsPageFramingRpc = Rpc.make(WS_METHODS.designsPageFraming, {
  payload: ZeropsFrameCheckInput,
  success: ZeropsFrameCheckResult,
  error: EnvironmentAuthorizationError,
});

const WsDesignsHistoryRpc = Rpc.make(WS_METHODS.designsHistory, {
  payload: DesignCarryInput,
  success: DesignHistory,
  error: Schema.Union([DesignError, EnvironmentAuthorizationError]),
});

const WsDesignsPastRpc = Rpc.make(WS_METHODS.designsPast, {
  payload: DesignPastInput,
  success: DesignPast,
  error: Schema.Union([DesignError, EnvironmentAuthorizationError]),
});

/** Makes a design again what it was; what stood before stays in its history. */
const WsDesignsBringBackRpc = Rpc.make(WS_METHODS.designsBringBack, {
  payload: DesignBringBackInput,
  success: Schema.Struct({}),
  error: Schema.Union([DesignError, EnvironmentAuthorizationError]),
});

/** Moves a design found outside the project into it: saved there first, then gone from its old place. */
const WsDesignsMoveRpc = Rpc.make(WS_METHODS.designsMove, {
  payload: DesignMoveInput,
  success: Schema.Struct({ path: DesignPath }),
  error: Schema.Union([DesignError, EnvironmentAuthorizationError]),
});

/** What a thread's write or edit calls wrote, from their stored payloads (`threadFileWrites.ts`). */
const WsThreadsFileWritesRpc = Rpc.make(WS_METHODS.threadsFileWrites, {
  payload: ThreadFileWritesInput,
  success: ThreadFileWritesResult,
  error: Schema.Union([ThreadFileWritesError, EnvironmentAuthorizationError]),
});

/** What this thread's agent wrote in a file outside the workspace, from its record (`threadFileWrites.ts`). */
const WsThreadsWrittenFileRpc = Rpc.make(WS_METHODS.threadsWrittenFile, {
  payload: ThreadWrittenFileInput,
  success: ThreadWrittenFileResult,
  error: Schema.Union([ThreadFileWritesError, EnvironmentAuthorizationError]),
});

/** What a thread's calls printed, from the thread's record (`threadFileWrites.ts`). */
const WsThreadsCallOutputRpc = Rpc.make(WS_METHODS.threadsCallOutput, {
  payload: ThreadCallOutputInput,
  success: ThreadCallOutputResult,
  error: Schema.Union([ThreadFileWritesError, EnvironmentAuthorizationError]),
});

/** The console child process's own lifecycle — idle/starting/ready/unavailable — so the panel can show a spawn/degrade state without polling. */
const WsSubscribeZeropsDataConsoleRpc = Rpc.make(WS_METHODS.subscribeZeropsDataConsole, {
  payload: Schema.Struct({}),
  success: ZeropsDataConsoleSessionEvent,
  error: EnvironmentAuthorizationError,
  stream: true,
});

/**
 * The crew feed (ARCHITECTURE §6): one whole {@link CrewSnapshot} per change,
 * coalesced to at most four a second, read from the crew tables only — it
 * never opens ssh. `status: "off"` where crew mode is not on.
 */
const WsSubscribeZeropsCrewRpc = Rpc.make(WS_METHODS.subscribeZeropsCrew, {
  /** The crew it reads; absent: the Mate's first. */
  payload: Schema.Struct({ crewId: Schema.optionalKey(CrewId) }),
  // Never fails to decode: a chunk that did would take the whole socket down.
  success: CrewFeedFrame,
  error: EnvironmentAuthorizationError,
  stream: true,
});

/** The crew home's files, for the editors (PRD §4.7). */
const WsZeropsCrewFilesGetRpc = Rpc.make(WS_METHODS.zeropsCrewFilesGet, {
  payload: Schema.Struct({ crewId: CrewId }),
  success: CrewFiles,
  error: Schema.Union([CrewCommandError, EnvironmentAuthorizationError]),
});

/**
 * Saves editor or *Describe it* output into a crew's home, or makes a new crew the Mate names;
 * nothing applies until a command does.
 */
const WsZeropsCrewFilesPutRpc = Rpc.make(WS_METHODS.zeropsCrewFilesPut, {
  payload: CrewFilesPut,
  success: CrewFilesPutAnswer,
  error: Schema.Union([CrewCommandError, EnvironmentAuthorizationError]),
});

/** One press on a crew surface; the state it changes arrives on the crew feed. */
const WsZeropsCrewCommandRpc = Rpc.make(WS_METHODS.zeropsCrewCommand, {
  payload: CrewCommandInput,
  success: CrewCommandResult,
  error: Schema.Union([CrewCommandError, EnvironmentAuthorizationError]),
});

/**
 * A crewmate's finished work past the board, a page at a time (the engine's crew bounds its
 * board); a V1 server's board holds every task and pages nothing.
 */
const WsZeropsCrewTaskPageRpc = Rpc.make(WS_METHODS.zeropsCrewTaskPage, {
  payload: CrewTaskPageInput,
  success: CrewTaskPage,
  error: Schema.Union([CrewCommandError, EnvironmentAuthorizationError]),
});

// ── the Mate engine's conversation wire (engineWire.ts) ──────────────────────────────────────
// Served in mate mode; a V1 Mate, or a protocol the server does not speak, answers `unserved`.

/** A conversation: a window snapshot or a resume from a cursor, `synchronized`, then live. */
const WsSubscribeEngineConversationRpc = Rpc.make(WS_METHODS.subscribeEngineConversation, {
  payload: EngineSubscribeInput,
  // Never fails to decode: unknown frames and records decode to their `unknown` members.
  success: EngineConversationFrame,
  error: Schema.Union([EngineWireError, EnvironmentAuthorizationError]),
  stream: true,
});

/** The Mate's conversation rows (the menu): a snapshot, then each row as it changes. */
const WsSubscribeEngineRowsRpc = Rpc.make(WS_METHODS.subscribeEngineRows, {
  payload: EngineSubscribeRowsInput,
  success: EngineRowsFrame,
  error: Schema.Union([EngineWireError, EnvironmentAuthorizationError]),
  stream: true,
});

const WsEngineReadEarlierRpc = Rpc.make(WS_METHODS.engineReadEarlier, {
  payload: EngineReadEarlierInput,
  success: EnginePage,
  error: Schema.Union([EngineWireError, EnvironmentAuthorizationError]),
});

const WsEngineReadRunRpc = Rpc.make(WS_METHODS.engineReadRun, {
  payload: EngineReadRunInput,
  success: EnginePage,
  error: Schema.Union([EngineWireError, EnvironmentAuthorizationError]),
});

const WsEngineReadDetailRpc = Rpc.make(WS_METHODS.engineReadDetail, {
  payload: EngineReadDetailInput,
  success: EngineDetail,
  error: Schema.Union([EngineWireError, EnvironmentAuthorizationError]),
});

/** The height a client laid a published page out at: kept so a later view paints at it. */
const WsEngineRecordPageHeightRpc = Rpc.make(WS_METHODS.engineRecordPageHeight, {
  payload: EngineRecordPageHeightInput,
  success: EngineRecordPageHeightResult,
  error: Schema.Union([EngineWireError, EnvironmentAuthorizationError]),
});

/** A call's stored receipt, by its command id: how a lost answer is resolved. */
const WsEngineReceiptRpc = Rpc.make(WS_METHODS.engineReceipt, {
  payload: EngineReceiptInput,
  success: EngineReceiptResult,
  error: Schema.Union([EngineWireError, EnvironmentAuthorizationError]),
});

const WsEngineSettleRpc = Rpc.make(WS_METHODS.engineSettle, {
  payload: EngineSettleInput,
  success: EngineSettleResult,
  error: Schema.Union([EngineWireError, EnvironmentAuthorizationError]),
});

const WsEngineSendRpc = Rpc.make(WS_METHODS.engineSend, {
  payload: EngineSendInput,
  success: EngineCallResult,
  error: Schema.Union([EngineWireError, EnvironmentAuthorizationError]),
});

const WsEngineStopRpc = Rpc.make(WS_METHODS.engineStop, {
  payload: EngineStopInput,
  success: EngineCallResult,
  error: Schema.Union([EngineWireError, EnvironmentAuthorizationError]),
});

const WsEngineContinueRpc = Rpc.make(WS_METHODS.engineContinue, {
  payload: EngineContinueInput,
  success: EngineCallResult,
  error: Schema.Union([EngineWireError, EnvironmentAuthorizationError]),
});

const WsEngineAnswerRpc = Rpc.make(WS_METHODS.engineAnswer, {
  payload: EngineAnswerInput,
  success: EngineCallResult,
  error: Schema.Union([EngineWireError, EnvironmentAuthorizationError]),
});

/** Close a dismissible request unanswered; the engine refuses one its agent waits on. */
const WsEngineDismissRpc = Rpc.make(WS_METHODS.engineDismiss, {
  payload: EngineDismissInput,
  success: EngineCallResult,
  error: Schema.Union([EngineWireError, EnvironmentAuthorizationError]),
});

const WsEngineSteerRpc = Rpc.make(WS_METHODS.engineSteer, {
  payload: EngineSteerInput,
  success: EngineCallResult,
  error: Schema.Union([EngineWireError, EnvironmentAuthorizationError]),
});

const WsEngineSwitchModelRpc = Rpc.make(WS_METHODS.engineSwitchModel, {
  payload: EngineSwitchModelInput,
  success: EngineCallResult,
  error: Schema.Union([EngineWireError, EnvironmentAuthorizationError]),
});

const WsEngineSetArchivedRpc = Rpc.make(WS_METHODS.engineSetArchived, {
  payload: EngineSetArchivedInput,
  success: EngineCallResult,
  error: Schema.Union([EngineWireError, EnvironmentAuthorizationError]),
});
const WsEngineSetRuntimeModeRpc = Rpc.make(WS_METHODS.engineSetRuntimeMode, {
  payload: EngineSetRuntimeModeInput,
  success: EngineCallResult,
  error: Schema.Union([EngineWireError, EnvironmentAuthorizationError]),
});

const WsEnginePrepareSessionRpc = Rpc.make(WS_METHODS.enginePrepareSession, {
  payload: EnginePrepareSessionInput,
  success: EngineCallResult,
  error: Schema.Union([EngineWireError, EnvironmentAuthorizationError]),
});
const WsEngineAssignAgentRpc = Rpc.make(WS_METHODS.engineAssignAgent, {
  payload: EngineAssignAgentInput,
  success: EngineCallResult,
  error: Schema.Union([EngineWireError, EnvironmentAuthorizationError]),
});

/**
 * Checks the connection's scopes against the scope each RPC declares, before
 * the handler runs. Every RPC in `WsRpcGroup` carries it, so a handler cannot
 * be added without authorization.
 */
export class RpcScopeAuthorization extends RpcMiddleware.Service<RpcScopeAuthorization>()(
  "t3/contracts/RpcScopeAuthorization",
  { error: EnvironmentAuthorizationError },
) {}

/**
 * Records each RPC's span and request metrics on the server. Added after
 * `RpcScopeAuthorization`, so it wraps authorization and also records rejected
 * calls. Clients ignore it.
 */
export class RpcInstrumentation extends RpcMiddleware.Service<RpcInstrumentation>()(
  "t3/contracts/RpcInstrumentation",
) {}

export const WsRpcGroup = RpcGroup.make(
  WsServerProbeRpc,
  WsServerRefreshProvidersRpc,
  WsServerUpdateProviderRpc,
  WsProviderConsumeResetCreditRpc,
  WsServerUpsertKeybindingRpc,
  WsServerRemoveKeybindingRpc,
  WsServerUpdateSettingsRpc,
  WsServerGetTraceDiagnosticsRpc,
  WsServerGetProcessDiagnosticsRpc,
  WsServerGetProcessResourceHistoryRpc,
  WsServerGetResourceTelemetryHistoryRpc,
  WsServerRetryResourceTelemetryRpc,
  WsServerSignalProcessRpc,
  WsServerReportClientActivityRpc,
  WsProjectsListEntriesRpc,
  WsProjectsReadFileRpc,
  WsProjectsSearchContentsRpc,
  WsProjectsSearchEntriesRpc,
  WsProjectsWriteFileRpc,
  WsSubscribeDesignsRpc,
  WsSubscribeDesignListRpc,
  WsSubscribeDesignRpc,
  WsSubscribeDesignWritingRpc,
  WsDesignsWriteRpc,
  WsDesignsPutAssetRpc,
  WsDesignsPutPhotoFileRpc,
  WsDesignsFindFontsRpc,
  WsDesignsTakeFontRpc,
  WsDesignsCopyRpc,
  WsDesignsVectoriseRpc,
  WsDesignsBringPageRpc,
  WsDesignsTakePictureRpc,
  WsDesignsReadPageRpc,
  WsDesignsMoveRpc,
  WsDesignsMergeRpc,
  WsDesignsAddToDraftRpc,
  WsDesignsBringInRpc,
  WsDesignsPageFramingRpc,
  WsDesignsHistoryRpc,
  WsDesignsPastRpc,
  WsDesignsBringBackRpc,
  WsShellOpenInEditorRpc,
  WsAssetsCreateUrlRpc,
  WsAttachmentsCreateUploadUrlRpc,
  WsAttachmentsDeleteRpc,
  WsProviderUploadFeedbackRpc,
  WsMcpServersListRpc,
  WsMcpServersAddRpc,
  WsMcpServersRemoveRpc,
  WsMcpServersSetEnabledRpc,
  WsMcpServersReconnectRpc,
  WsMcpServersSignInRpc,
  WsMcpServersFinishSignInRpc,
  WsMcpServersAwaitSignInRpc,
  WsMcpServersSignOutRpc,
  WsMcpServersUpdateRpc,
  WsSubscribeVcsStatusRpc,
  WsVcsPullRpc,
  WsVcsRefreshStatusRpc,
  WsVcsListRefsRpc,
  WsReviewGetDiffPreviewRpc,
  WsReviewGetDiffFileContentsRpc,
  WsTerminalOpenRpc,
  WsTerminalAttachRpc,
  WsTerminalWriteRpc,
  WsTerminalResizeRpc,
  WsTerminalClearRpc,
  WsTerminalRestartRpc,
  WsTerminalCloseRpc,
  WsSubscribeTerminalEventsRpc,
  WsSubscribeTerminalMetadataRpc,
  WsSubscribeServerConfigRpc,
  WsSubscribeServerLifecycleRpc,
  WsSubscribeResourceTelemetryRpc,
  WsZeropsStandUpRetryRpc,
  WsSubscribeZeropsLifecycleRpc,
  WsSubscribeZeropsMateCopiesRpc,
  WsSubscribeZeropsAgentAuthRpc,
  WsSubscribeZeropsStandUpVerdictRpc,
  WsZeropsAgentLoginStartRpc,
  WsZeropsAgentAuthCheckRpc,
  WsZeropsAgentLoginCancelRpc,
  WsZeropsAgentLoginSubmitCodeRpc,
  WsZeropsAgentLoginSignOutRpc,
  WsZeropsLoginAddRpc,
  WsZeropsLoginRemoveRpc,
  WsSubscribeZeropsBrowserStreamRpc,
  WsSubscribeZeropsComputersRpc,
  WsZeropsComputerActRpc,
  WsZeropsComputerPictureRpc,
  WsVoiceCallSessionRpc,
  WsZeropsMateUpdateRpc,
  WsZeropsMateCheckUpdateRpc,
  WsZeropsExtendGrantRpc,
  WsZeropsDataConsoleCallRpc,
  WsZeropsGitProbeRemoteRpc,
  WsZeropsFrameCheckRpc,
  WsZeropsMatePeersRpc,
  WsThreadsFileWritesRpc,
  WsThreadsWrittenFileRpc,
  WsThreadsCallOutputRpc,
  WsSubscribeZeropsDataConsoleRpc,
  WsSubscribeZeropsCrewRpc,
  WsZeropsCrewFilesGetRpc,
  WsZeropsCrewFilesPutRpc,
  WsZeropsCrewCommandRpc,
  WsZeropsCrewTaskPageRpc,
  WsSubscribeEngineConversationRpc,
  WsSubscribeEngineRowsRpc,
  WsEngineReadEarlierRpc,
  WsEngineReadRunRpc,
  WsEngineReadDetailRpc,
  WsEngineRecordPageHeightRpc,
  WsEngineReceiptRpc,
  WsEngineSettleRpc,
  WsEngineSendRpc,
  WsEngineStopRpc,
  WsEngineContinueRpc,
  WsEngineAnswerRpc,
  WsEngineDismissRpc,
  WsEngineSteerRpc,
  WsEngineSwitchModelRpc,
  WsEngineSetArchivedRpc,
  WsEngineSetRuntimeModeRpc,
  WsEngineAssignAgentRpc,
  WsEnginePrepareSessionRpc,
  WsOrchestrationGetWorkflowScriptRpc,
  WsEngineGetArchivedShellSnapshotRpc,
  WsOrchestrationSubscribeShellRpc,
)
  .merge(DesignMakeRpcs)
  .middleware(RpcScopeAuthorization)
  // Middleware added later wraps middleware added earlier.
  .middleware(RpcInstrumentation);
