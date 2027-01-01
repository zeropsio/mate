import { useMateReach } from "../zerops/useMateReadOnly";
import { useConversationAccess } from "./chat/useConversationAccess";
import { FocusAhead, useShownThreadShell } from "~/zerops/aheadConversation";
import { NO_MATE_ROW } from "~/zerops/mateRowFallback";
import {
  engineRefusalCode,
  isUsageLimitError,
  mateEngineHostAtom,
} from "@t3tools/client-runtime/data";
import { zeropsCommands } from "../state/zeropsCommands";
import {
  agentAdmission,
  engineRunRefusal,
  type AgentRefusalSource,
} from "@t3tools/client-runtime/data";
import { useAgentAdmissionPlacement } from "../zerops/AgentAdmissionComposition";
import { AgentAdmissionExplanation } from "./chat/AgentAdmissionExplanation";
import { conversationStillRead, heldByQuestion, queuedSentBy } from "./chat/conversationSend.logic";
import { RUN_END_PRESSES } from "./chat/runCard.logic";
import {
  resolveZeropsProviderAvailability,
  isZeropsInstanceRunnable,
} from "@t3tools/client-runtime/data";
import { mateDiagnostics } from "@t3tools/client-runtime/zerops/diagnostics";
import { useMateRepositories } from "../zerops/useMateRepositories";
import { useThreadLeases } from "../zerops/useThreadLeases";
import { terminalStartCwd } from "@t3tools/client-runtime/zerops/terminalCwd";
import { useRecordedPerson, zeropsMateOwnerOf } from "../zerops/useZeropsMateOwners";
import { useEngineRunCards } from "./chat/useEngineCardPaging";
import { carryTypedAnswerToDraft } from "./chat/carryTypedAnswer";
import { askedKey } from "./chat/questionDraft.logic";
import { useQuestionAttachments } from "./chat/useQuestionAttachments";
import { usePendingUserInputDraft } from "./chat/usePendingUserInputDraft";
import { agentContext } from "@t3tools/client-runtime/data";
import { Loading } from "./ui/loading";
import { crewCardOf, engineWorkRunsOn, timelineEntryTurnId } from "./chat/conversation.logic";
import { useStandupsDone } from "../zerops/activity/useStandupReading";
import { mateLimitAtom } from "@t3tools/client-runtime/data";
import { useThreadModelSelection } from "../zerops/useThreadModelSelection";
import type { UsageLimitSourceSnapshots } from "@t3tools/contracts";
import { keptAgentPanelModel } from "./chat/keptAgentPanelModel";
import { helperGroupsOf } from "./chat/helperGroups.logic";
import { ServiceBrowserScope } from "./ServiceBrowserLink";
import { useDraftAddresses } from "../zerops/useDraftAddresses";
import { feedbackNotice } from "./chat/FeedbackNotice";
import { ComposerPlaceLine, composerPlaceNotice } from "./chat/ComposerPlace";
import {
  checkingSendNotice,
  crewNextConversationNotice,
  noticesHome,
  personNoticeArrived,
  setupFailedNotice,
  wordsBackNotice,
} from "./chat/conversationNotices";
import { NoticesOverComposer } from "./chat/NoticesOverComposer";
import type { ConversationNotice } from "./chat/ConversationRows";
import { derivePendingRequests } from "@t3tools/client-runtime/pending-requests";
import {
  type ApprovalRequestId,
  type EnvironmentId,
  type MessageId,
  type ModelSelection,
  type ProjectScript,
  type ProviderApprovalDecision,
  ProviderInstanceId,
  type ServerProvider,
  type ScopedThreadRef,
  type ThreadId,
  type MateInterruption,
  OrchestrationThreadActivity,
  RuntimeMode,
  TerminalOpenInput,
} from "@t3tools/contracts";
import type { CodexFeedbackSubmission } from "@t3tools/client-runtime/state/threads";
import {
  parseScopedThreadKey,
  scopedThreadKey,
  scopeProjectRef,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import { CHAT_LIST_ANCHOR_OFFSET } from "@t3tools/shared/chatList";
import { projectScriptRuntimeEnv, resolveProjectScripts } from "@t3tools/shared/projectScripts";
import {
  getTerminalLabel,
  nextTerminalId,
  resolveTerminalSessionLabel,
} from "@t3tools/shared/terminalLabels";
import { Debouncer } from "@tanstack/react-pacer";
import { useAtomValue } from "@effect/atom-react";
import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
  type Dispatch,
  type SetStateAction,
} from "react";
import { flushSync } from "react-dom";
import { useNavigate } from "@tanstack/react-router";
import { useShallow } from "zustand/react/shallow";
import {
  isAtomCommandInterrupted,
  mapAtomCommandResult,
  squashAtomCommandFailure,
  type AtomCommandResult,
} from "@t3tools/client-runtime/state/runtime";
import { AsyncResult, Atom } from "effect/reactivity";
import { isElectron } from "../env";
import { useDiffPanelStore } from "../diffPanelStore";
import { collapseExpandedComposerCursor } from "../composer-logic";
import { takeBacks } from "../composerTakeBack";
import { putWordsBack, sentIn, takenBackIn, takeWordsOut } from "../composerWordsBack";
import {
  followWordsInBox,
  keepWordsUntilStored,
  letWordsGo,
  resumeWordsInBox,
  type WordsTaken,
} from "../composerWordsKept";
import { checkingSendWords, checksSend, useSavedSendRecovery } from "./chat/savedSendRecovery";
import {
  createMessageAttachmentPreviewProjector,
  derivePhase,
  deriveTimelineEntriesWithState,
  deriveActiveWorkStartedAt,
  deriveActivePlanState,
  selectHandoffImageResources,
  type TimelineEntriesProjection,
  type TimelineFlowEvent,
} from "../session-logic";
import {
  keepTimelineProjection,
  projectKeptTimeline,
  keptTurnPlans,
  keptWorkLogEntries,
  keptZeropsThreadModel,
} from "./chat/conversationDerivations";
import { isLatestTurnSettled } from "@t3tools/shared/orchestrationTiming";
import type { LegendListRef } from "@legendapp/list/react";
import {
  getAnchoredTurnMetrics,
  readTimelinePosition,
  readDraftTimelineAnchor,
  rememberDraftTimelineAnchor,
  type TimelineScrollMode,
} from "./chat/timelineScrollAnchoring";
import {
  setPendingUserInputCustomAnswer,
  togglePendingUserInputOptionSelection,
} from "../pendingUserInput";
import { useUiStateStore } from "../uiStateStore";
import {
  DEFAULT_RUNTIME_MODE,
  DEFAULT_THREAD_TERMINAL_ID,
  MAX_TERMINALS_PER_GROUP,
  type ChatMessage,
  isImageAttachment,
  isStoredAttachment,
} from "../types";
import { useTheme } from "../hooks/useTheme";
import { isCommandPaletteOpen } from "../commandPaletteBus";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY } from "../rightPanelLayout";
import { resolveRightPanelAvailability, type RightPanelLauncherKind } from "../rightPanelKinds";
import {
  maximizedPanelPreference,
  selectThreadRightPanelState,
  type RightPanelSurface,
  useRightPanelStore,
} from "../rightPanelStore";
import { useConversationToolsStore } from "../conversationToolsStore";
import {
  conversationPanel,
  panelAvailability,
  panelDraws,
  terminalRuns,
} from "./zerops/panelDoors.logic";
import { TerminalOfItsOwner } from "./zerops/TerminalOfItsOwner";
import { ConversationReachContext } from "./chat/conversationWatch";
import { DesignBesideContext } from "./zerops/designs/app/designBeside";
import { soleAppService } from "./zerops/designs/app/livePage.logic";
import { TurnAppServiceContext } from "./zerops/designs/app/turnThread";
import { makeWorkspaceFileDropHandlers } from "./chat/workspaceFileDrop";
import { PICTURE_NOT_READY } from "../lib/composerFiles";
import { RightPanelBoundary } from "./RightPanelBoundary";
import { useDesignFitsBeside } from "./RightPanelShell";
import { RightPanelTabs, surfaceActions } from "./RightPanelTabs";
import { conversationPanelWidth } from "./chat/conversationPanelStandIn.logic";
import { PanelBrowser } from "./zerops/mateBrowser/PanelBrowser";
import { MateTaskWatch } from "./zerops/MateTaskCard";
import { useConversationAddresses } from "./zerops/useConversationAddresses";
import { useCrewValue } from "../zerops/crew/useCrew";
import { useCrewAccess } from "../zerops/crew/useCrewAccess";
import { useOpenZeropsChange } from "../zerops/useOpenZeropsChange";
import { useEditPictureInExpress, useOpenExpressDesign } from "./express/useOpenExpressDesign";
import { ExpressHistoryContext, useExpressHistoryScope } from "./express/useExpressHistory";
import { CrewAskSignInContext } from "./ask/CrewAsk";
import { PictureAskContext, usePictureAsks } from "./ask/PictureAsk";
import { ScheduleAskContext, useScheduleAsksSetAside } from "./ask/ScheduleAsk";
import { useExpressOn } from "./express/useExpressOn";
import { designInSightNow, designSeen } from "./zerops/designs/panel/designInSight";
import { useDesignTabs } from "./zerops/designs/panel/useDesignTabs";
import { whenShown } from "../zerops/browserSignals";
import { useThreadOnScreen } from "../zerops/threadOnScreen";
import { startAskPlaces, startAskPlacesKey } from "./ask/startAsk.logic";
import { useZeropsMateStanding } from "~/components/zerops/SidebarProjectReview.logic";
import { arrivalOffer } from "../zerops/mateArrival";
import { zeropsMateAt } from "../zerops/mateIdentities";
import {
  automatedMateEntries,
  conversationTask,
  conversationTasks,
} from "../zerops/automatedMate.logic";
import { mateVoiceSpeaks } from "@t3tools/client-runtime/zerops/environments";
import { useMateVoice } from "../zerops/mateVoiceContext";
import { useOfferedAgents, useRememberConversationModel } from "../zerops/modelMemory";
import { useZeropsMate, useZeropsMateDirectory } from "../zerops/useZeropsMates";
import { mateMentionNotes, useMentionableMates } from "../zerops/mateMentions";
import { mirrorAskPlaces, mirrorAskPlacesKey } from "./zerops/mirror/mirrorAsk.logic";
import { boardAskPlaces, boardAskPlacesKey } from "./zerops/board/boardAsk.logic";
import { useComposerBoardTask } from "~/zerops/useComposerTask";
import { MirrorAskWatch } from "./zerops/mirror/MirrorAskWatch";
import { originAskPlaces, originAskPlacesKey } from "./zerops/origin/originAsk.logic";
import { MateFaceAsMark } from "./zerops/primitives";
import { mateAsker } from "./zerops/SidebarMateRow.logic";
import { ComposerRoomHeld } from "./chat/ComposerStandIn";
import {
  nextReadAlongRoom,
  releaseReadAlongRoom,
  type ReadAlongRoom,
} from "./chat/ComposerRoom.logic";
import { ZeropsReadOnlyConversationFooter } from "./zerops/ZeropsReadOnlyConversationFooter";
import { CrewLeadPlan } from "./zerops/crew/CrewLeadPlan";
import type { CrewTimeline } from "./zerops/crew/CrewTaskCard";
import { crewCardOrigin } from "./zerops/crew/CrewTaskCard.logic";
import { crewRunsOn, crewRunsOnMarks } from "@t3tools/client-runtime/zerops/crew/crewRunsOn";
import { crewChatNotices } from "./zerops/crew/crewChatNotices";
import { crewChatEntries } from "./zerops/crew/crewChatSeams";
import { crewComposerMentions } from "./zerops/crew/crewComposerSend";
import { crewMessagePlaceholder } from "@t3tools/client-runtime/zerops/crew/phrases";
import { crewCommands } from "../zerops/crew/crewCommands";
import { crewOfThread, openCrewView } from "../zerops/crew/crewTab";
import { useCrewContinueOn, useCrewOpenLogins } from "./zerops/crew/useCrewLimit";
import { crewLimitWays } from "./zerops/crew/crewLimit.logic";
import { useCrewJobLine } from "../zerops/crew/useCrewJobLine";
import { resolveZeropsChatChrome } from "../zerops/chatChrome";
import { resolveComposerPlaceholders } from "../composerPlaceholder";
import { useZeropsAgentAuth, useZeropsLifecycle } from "../zerops/useZeropsFeeds";
import { useDeployBuilds, useRunningBuildDemand } from "../zerops/activity/useDeployBuilds";
import {
  useZeropsChangeLandedEvents,
  useZeropsMateAppDetailHold,
  useZeropsConversationChangeNotices,
  useZeropsConversationReleases,
  useZeropsProductionLive,
  useZeropsReleaseEnded,
} from "../zerops/useZeropsChangeLandedEvents";
import { useVaultTurnNotes } from "../zerops/vaultTurnNotes";
import { useAddressTurnNotes } from "../zerops/addressTurnNotes";
import {
  conversationCodeFolder,
  agentLastHeardAt,
  agentTurnNotes,
  productionTurnNotes,
} from "@t3tools/client-runtime/zerops";
import { MATE_READ_ACCESS_LINE } from "@t3tools/client-runtime/zerops/mateAccess";
import {
  nextTimelineFollow,
  type TimelineScrollDirection,
} from "@t3tools/client-runtime/zerops/timelineFollow";
import { useZeropsTopology } from "../zerops/useZeropsFeeds";
import {
  deriveAgentPanelModel,
  foldSubagentActivities,
} from "@t3tools/client-runtime/state/subagentRuntime";
import { resolveShortcutCommand, shortcutLabelForCommand } from "../keybindings";
import { isEditableFocused } from "../lib/editableFocus";
import { undoLatestThreadAction } from "../hooks/showUndoToast";
import {
  PersistentThreadTerminalDrawer,
  PersistentThreadTerminalPanel,
  type TerminalLaunchContext,
} from "./PersistentThreadTerminals";
import { XIcon } from "lucide-react";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { cn, randomUUID } from "~/lib/utils";
import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";
import { projectScriptIdFromCommand } from "~/projectScripts";
import { getProviderModelCapabilities } from "../providerModels";
import {
  applyProviderInstanceSettings,
  deriveProviderInstanceEntries,
  NO_PROVIDER_MODEL_SELECTION,
  sortProviderInstanceEntries,
} from "../providerInstances";
import { continueOnAgent } from "./chat/agentUsageLimit";
import {
  useClientSettings,
  useClientSettingsHydrated,
  useEnvironmentSettings,
} from "../hooks/useSettings";
import { useNowMinute } from "../hooks/useNowMinute";
import { useNewThreadHandler } from "../hooks/useHandleNewThread";
import { useThreadActions } from "../hooks/useThreadActions";
import { confirmTerminalClose, isTerminalCloseConfirmPending } from "../lib/terminalCloseConfirm";
import { getTerminalFocusOwner } from "../lib/terminalFocus";
import {
  preventRepeatedTerminalCloseShortcut,
  preventTerminalCloseShortcut,
} from "../lib/terminalCloseShortcut";
import {
  deriveLogicalProjectKeyFromSettings,
  selectProjectGroupingSettings,
} from "../logicalProject";
import { buildThreadRouteParams } from "../threadRoutes";
import {
  composerDraftHasUserContent,
  type ComposerImageAttachment,
  useComposerDraftStore,
} from "../composerDraftStore";
import type { DraftId } from "../composerDraftId";
import { createConversationSendFlights } from "../lib/conversationSendFlights";
import {
  INLINE_TERMINAL_CONTEXT_PLACEHOLDER,
  type TerminalContextDraft,
  type TerminalContextSelection,
} from "../lib/terminalContext";
import {
  isQueuedMessageDue,
  type QueuedComposerMessage,
  useQueuedMessages,
  useQueuedMessageStore,
} from "../queuedMessageStore";
import { useStopConversation, useStopPress, useStopPressStore } from "../zerops/conversationStop";
import { conversationStop, MISSED_WORDS, STOPPED_WORDS } from "../zerops/conversationStop.logic";
import { environmentCatalog } from "../connection/catalog";
import { selectThreadTerminalUiState, useTerminalUiStateStore } from "../terminalUiStateStore";
import {
  useKnownTerminalSessions,
  useTerminalsListed,
  useThreadRunningTerminalIds,
} from "../state/terminalSessions";
import { conversationTerminalReads } from "./chat/terminalReads.logic";
import { useEnvironmentQuery } from "../state/query";
import { primaryServerAvailableEditorsAtom, primaryServerKeybindingsAtom } from "../state/server";
import { terminalEnvironment } from "../state/terminal";
import { threadEnvironment, useEnvironmentThread } from "../state/threads";
import {
  requestOlderThreadTurns,
  threadHasOlderTurns,
} from "@t3tools/client-runtime/state/threads";
import { resolveProviderSkillsForCwd } from "@t3tools/client-runtime/providerSkills";
import { useEnvironments, usePrimaryEnvironment } from "../state/environments";
import {
  useEnvironmentProjectRefs,
  useProject,
  useProjects,
  useThread,
  useThreadRefs,
  useThreadShell,
} from "../state/entities";
import { environmentShell } from "../state/shell";
import { ChatComposer, type ChatComposerHandle } from "./chat/ChatComposer";
import { takeHeldSend } from "../composerHeldSends";
import { DraftHeroHeadline } from "./chat/DraftHeroHeadline";
import { TourHint } from "./chat/TourHint";
import { mateSignInNeeded } from "@t3tools/client-runtime/zerops/mateSignIn";
import { useMateSignIn } from "~/zerops/useMateSignIn";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useFirstMateUnasked } from "~/zerops/firstRun";
import {
  engineCompacting,
  engineSendWaiting,
  engineWordsBack,
  type EngineWordsBack,
  matesWaitingForSignIn,
  mateRow,
} from "@t3tools/client-runtime/data/projections/mate";
import { useMateStandUp } from "~/zerops/useMateStandUp";
import { useZeropsAgentSignInDialog } from "~/components/zerops/useZeropsAgentSignInDialog";
import { pictureActsOf } from "~/components/zerops/designs/pictures/pictures.logic";
import { ExpandedImageDialog } from "./chat/ExpandedImageDialog";
import type { TimelinePersonInput } from "./chat/useTimelinePersonInput";
import { ConversationTranscript } from "./chat/ConversationTranscript";
import { OpenMateProvider } from "./zerops/MateMessageRow";
import { OpenDraftHolderProvider } from "./chat/draftHolder";
import { useStableHandlers } from "../hooks/useStableHandlers";
import { CallPanelContext, useCallPanel } from "./chat/call/callPanel";
import {
  ConversationOpeningArrival,
  ConversationOpeningWaits,
} from "./chat/ConversationOpeningStage";
import { useChangesLeft } from "./chat/timelineContext";
import { useDraftsLeftByTurn } from "./chat/useCrewRunEnds";
import { shouldTypeToFocusComposer } from "./chat/typeToFocus";
import { rememberTimelineInset, rememberedTimelineInset } from "./chat/timelineInsets";
import { resolveTimelineIsAtEnd } from "./chat/timelineRows/reading.logic";
import type { MateAway } from "./chat/timelineRows/row";
import { ChatHeader, headerLead } from "./chat/ChatHeader";
import { useAlsoWorkingHint } from "./chat/alsoWorking";
import { answerOnce, releaseAnswered } from "./chat/answerOnce";
import { PanelLayoutControls, RightPanelMaximizeControl } from "./chat/PanelLayoutControls";
import type { ExpandedImagePreview } from "./chat/ExpandedImagePreview";
import { useOptimisticMessages } from "./chat/useOptimisticMessages";
import { NoActiveThreadState } from "./NoActiveThreadState";
import { WorkspacePageHeader } from "./WorkspacePageHeader";
import { RightPanelPage } from "./RightPanelPage";
import {
  dismissThreadError,
  threadErrorDismissed,
  threadErrorNotice,
} from "./chat/threadErrorNotice.logic";
import { ComposerBannerStack, type ComposerBannerStackItem } from "./chat/ComposerBannerStack";
import { deriveDock, foldBackgroundTasks } from "./chat/conversationDock.logic";
import { liveJobsOf } from "~/zerops/runSteps/liveJobs";
import { useLiveJobs } from "./chat/useLiveJobs";
import { environmentRetryFailureToast } from "./chat/EnvironmentConnectionBanner";
import { useResumeCompactionHint } from "./chat/ContextWindowMeter";
import { hasAvailableCompactionProvider } from "./chat/ContextWindowMeter.logic";
import { deriveLatestContextWindowSnapshot } from "../lib/contextWindow";
import { ThreadSyncStatusPill } from "./chat/ThreadSyncStatusPill";
import { runMobileComposerTransition } from "./chat/draftHeroTransition";
import { useDraftHeroLayoutTransition } from "./useDraftHeroLayoutTransition";
import { ScrollToEndButton } from "./chat/ScrollToEndButton";
import {
  ConversationWaitingPointer,
  WAITING_POINTER_ROOM,
} from "./chat/ConversationWaitingPointer";
import { useWaitingCards } from "./chat/conversationCards";
import { WorkspaceFileDropOverlay } from "./chat/WorkspaceFileDropOverlay";
import { ConversationTitlebarControls } from "./chat/ConversationTitlebarControls";
import { releaseChatTimelineAnchor } from "./chat/conversationScroll";
import {
  MAX_HIDDEN_MOUNTED_TERMINAL_THREADS,
  buildLocalDraftThread,
  buildLoadingThreadFromShell,
  buildRunningThreadTurnInterruptInput,
  collectUserMessageBlobPreviewUrls,
  hasEnvironmentReconnectWarningGraceElapsed,
  compactionAnswered,
  scheduleEnvironmentReconnectWarning,
  shouldDockDraftHeroForSubmission,
  shouldReleaseTimelineAnchorForToolActivity,
  LAST_INVOKED_SCRIPT_BY_PROJECT_KEY,
  LastInvokedScriptByProjectSchema,
  deriveThreadDriver,
  reconcileMountedTerminalThreadIds,
  resolveComposerProviderSelection,
  resolveDraftHeroState,
  helpersSessionLive,
  conversationReadOnly,
  composerOpenFocus,
  conversationContentPending,
  localThreadErrorStanding,
  queuedSendAwaitsServer,
  newestPersonTurn,
  threadErrorEntryUnchanged,
  peekRememberedThreadTimeline,
  rememberReadyThreadTimeline,
  resolveThreadSwitchTimeline,
  timelineHasEphemeralPreviewUrls,
  resolveThreadMetadataUpdateForNextTurn,
  revokeUserMessagePreviewUrls,
  shouldWriteThreadErrorToCurrentServerThread,
  startNewThreadForProject,
  shouldRefocusComposerOnWindowFocus,
  takenUpSince,
  commonAim,
  wordsBackHere,
  sendAgainBy,
  wordsBackOffer,
} from "./ChatView.logic";
import { useConversationSend } from "./chat/useConversationSend";
import { conversationIsIn } from "./chat/workspaceSnapshotRefresh.logic";
import { useLocalDispatchState } from "./useLocalDispatchState";
import { useUsageLimitsPanel } from "./useUsageLimitsPanel";
import {
  type EnvironmentUnavailableState,
  useSystemComposerBannerItems,
} from "./useSystemComposerBannerItems";
import { usePendingFileSurfaces } from "./usePendingFileSurfaces";
import { useRightPanelSurfaceOpeners } from "./useRightPanelSurfaceOpeners";
import { useRightPanelSurfaceClosers } from "./useRightPanelSurfaceClosers";
import { useProviderModelSelect } from "./useProviderModelSelect";
import { useProjectScriptEditing } from "./useProjectScriptEditing";
import { useActivePendingUserInputProgress } from "./useActivePendingUserInputProgress";
import { LocalPreviewRelease, useAttachmentPreviewHandoff } from "./useAttachmentPreviewHandoff";
import { roomOverEnd, useComposerOverlayInsets } from "./useComposerOverlayInsets";
import type { ThreadSyncPhase } from "../threadSync";
import { useDelayedStatus } from "../hooks/useDelayedStatus";
import { storedValue } from "~/lib/storedState";
import { useComposerHandleContext } from "../composerHandleContext";
import { sanitizeThreadErrorMessage } from "~/rpc/transportError";
import { RightPanelSheet } from "./RightPanelSheet";
import { useAtomCommand } from "../state/use-atom-command";
import { useMateCommand } from "~/zerops/accountEnvironments";
import { Button } from "./ui/button";
import { useAssetUrls } from "../assets/assetUrls";
import {
  AgentsPanel,
  LazyComputerPanel,
  LazyCodeChanges,
  ZeropsDataPanel,
  CrewPanel,
  ZeropsProjectsPage,
  McpPanel,
  ExpressPanel,
  LazyDesignPanel,
  LazyReviewCanvas,
  MatePersonaPanel,
  VaultPanelContainer,
  MateServicesTab,
  FilePreviewPanel,
} from "./ConversationLazyPanels";
import { DesignHold } from "../zerops/designs/DesignHold";
import { ChangeCanvasHost } from "./zerops/designs/review/ChangeOnCanvas";
import { failureWords } from "@t3tools/shared/failureWords";
import { noticeDoor } from "~/lib/notices";

/** Turned away before the engine saw the ask: no word of what became of the message. */
const NOT_ASKED: ReadonlyArray<string | null> = [null, "authorization", "update", "not-on-engine"];
/** What the Mate's answer to a take says of the words (`WordsTaken`). */
const wordsTaken = (result: AtomCommandResult<unknown, unknown>): WordsTaken =>
  result._tag === "Success"
    ? "taken"
    : NOT_ASKED.includes(engineRefusalCode(squashAtomCommandFailure(result)))
      ? "unanswered"
      : "refused";
const NO_IDS: ReadonlyArray<string> = [];
const NO_WORDS_BACK = Atom.make<ReturnType<typeof engineWordsBack.derive>>([]);
const NOTHING_WAITS = Atom.make<ReturnType<typeof engineSendWaiting.derive>>({
  plain: false,
  withFiles: false,
  queued: false,
});
const NOT_COMPACTING = Atom.make<number | null>(null);
const NO_MATES_SIGNING_IN = Atom.make<ReturnType<typeof matesWaitingForSignIn.derive>>({});
const EMPTY_ACTIVITIES: OrchestrationThreadActivity[] = [];
const NO_PROVIDER_MODELS: ReadonlyArray<never> = [];
/** An agent that makes pictures by its driver, where its instance has no name of its own. */
const DRAWER_NAMES: Readonly<Record<string, string>> = {
  codex: "Codex",
  antigravity: "Antigravity",
};
const EMPTY_PROVIDERS: ServerProvider[] = [];
const EMPTY_USAGE_LIMIT_SOURCES: UsageLimitSourceSnapshots = [];
const EMPTY_PROVIDER_SKILLS: ServerProvider["skills"] = [];
const EMPTY_CONVERSATION_NOTICES: ReadonlyArray<ConversationNotice> = [];
/**
 * A Stop pressed here ended everything: the conversation's last row says so, calmly, unless the
 * stopped run's card already does.
 */
const STOPPED_NOTICE = { words: STOPPED_WORDS, calm: true, stop: true } as const;
const MISSED_NOTICE = { words: MISSED_WORDS, calm: true, stop: true } as const;
/** The ask for a database, written into the composer for the person to send or change. */
const DATABASE_ASK = "Add a database to the app.";
const SCRIPT_TERMINAL_COLS = 120;
const SCRIPT_TERMINAL_ROWS = 30;
const lastInvokedScriptPreference = storedValue(
  LAST_INVOKED_SCRIPT_BY_PROJECT_KEY,
  LastInvokedScriptByProjectSchema,
  {},
);

function isCompactCommandMessage(message: ChatMessage): boolean {
  // The role first: the Mate's words run long, and are never a command.
  return (
    message.role === "user" &&
    !message.attachments?.length &&
    message.text.trim().toLowerCase() === "/compact"
  );
}

type ChatViewProps =
  | {
      environmentId: EnvironmentId;
      threadId: ThreadId;
      reserveTitleBarControlInset?: boolean;
      forceExpandedMobileComposer?: boolean;
      threadSyncPhase?: ThreadSyncPhase | null;
      routeKind: "server";
      draftId?: never;
    }
  | {
      environmentId: EnvironmentId;
      threadId: ThreadId;
      reserveTitleBarControlInset?: boolean;
      forceExpandedMobileComposer?: boolean;
      threadSyncPhase?: never;
      routeKind: "draft";
      draftId: DraftId;
      optimisticMessages: ChatMessage[];
      setOptimisticMessages: Dispatch<SetStateAction<ChatMessage[]>>;
    };

// Errors surface through two maps (draft-keyed and thread-keyed) whose entries
// can race around promotion, so each write carries its time to let the latest
// one win when they collide.
type LocalThreadErrorEntry = {
  readonly message: string | null;
  readonly at: number;
  /** When the person's newest turn was made as it was written (`localThreadErrorStanding`). */
  readonly after?: string | null | undefined;
  readonly refusalSource?: AgentRefusalSource | undefined;
};

interface ConversationOverlays {
  threadKey: string;
  draftId: DraftId | null;
  expandedImage: ExpandedImagePreview | null;
  workspaceFileDragActive: boolean;
}

function closedConversationOverlays(
  threadKey: string,
  draftId: DraftId | null,
): ConversationOverlays {
  return {
    threadKey,
    draftId,
    expandedImage: null,
    workspaceFileDragActive: false,
  };
}

function chatActionErrorMessage(error: unknown): string {
  return failureWords(error, "An error occurred.");
}

// The app's layout makes a send whose chat was left: it comes with this file, not one of its own.
export { default as LeftSend, LeftQueuedSend } from "./chat/LeftSend";

export default function ChatView(props: ChatViewProps) {
  // A Chief's conversation draws its Mate as the product's own mark (`chief.ts`).
  const mate = useZeropsMate(props.environmentId);
  return (
    <MateFaceAsMark.Provider value={mate.kind === "mate" && mate.mate.chief === true}>
      <ConversationView {...props} />
    </MateFaceAsMark.Provider>
  );
}

function ConversationView(props: ChatViewProps) {
  const {
    environmentId,
    threadId,
    routeKind,
    reserveTitleBarControlInset = true,
    forceExpandedMobileComposer = false,
  } = props;
  const zeropsMates = useZeropsMateDirectory();
  const admissionMate = zeropsMateAt(zeropsMates, environmentId);
  const {
    access,
    person: admissionPeople,
    watching,
    readOnly: mateReadOnly,
  } = useConversationAccess(environmentId, admissionMate);
  const { conversation: conversationOffers, viewerSubject: zeropsViewerSubject } = access;
  const admissionSignersOrgId = useAccountOrgId();
  const reach = useMateReach(environmentId);
  // The connection too: until its own admission says so, the Mate refuses the terminal.
  const panelReach = useMemo(
    () => (watching ? { ...reach, operate: false } : reach),
    [reach, watching],
  );
  const terminalOpens = terminalRuns(panelReach);
  const draftId = routeKind === "draft" ? props.draftId : null;
  const threadSyncPhase = routeKind === "server" ? (props.threadSyncPhase ?? null) : null;
  const threadDetailLoading = threadSyncPhase === "loading";
  const handleNewThread = useNewThreadHandler();
  const { archiveThread, unarchiveThread } = useThreadActions();
  const routeThreadRef = useMemo(
    () => scopeThreadRef(environmentId, threadId),
    [environmentId, threadId],
  );
  const routeThreadKey = useMemo(() => scopedThreadKey(routeThreadRef), [routeThreadRef]);
  // Sends may settle after navigation. Their store writes still belong to the sending
  // conversation, while editor and timeline refs belong to the currently mounted one.
  const visibleThreadKeyRef = useRef<string | null>(null);
  useLayoutEffect(() => {
    visibleThreadKeyRef.current = routeThreadKey;
    return () => {
      visibleThreadKeyRef.current = null;
    };
  }, [routeThreadKey]);
  const isShowingThisConversation = useCallback(
    () => visibleThreadKeyRef.current === routeThreadKey,
    [routeThreadKey],
  );
  // The conversation its own draft just became (the draft's record stands until the promotion
  // is finalized): read as it opens, so it keeps what the draft's frame showed.
  const fromItsDraft = () =>
    routeKind === "server" &&
    useComposerDraftStore.getState().getDraftThreadByRef(routeThreadRef) !== null;
  const [draftArrival, setDraftArrival] = useState(() => ({
    key: routeThreadKey,
    fromItsDraft: fromItsDraft(),
  }));
  if (draftArrival.key !== routeThreadKey)
    setDraftArrival({ key: routeThreadKey, fromItsDraft: fromItsDraft() });
  const openTerminal = useAtomCommand(terminalEnvironment.open, "terminal open");
  const writeTerminal = useAtomCommand(terminalEnvironment.write, "terminal write");
  const closeTerminalMutation = useAtomCommand(terminalEnvironment.close, "terminal close");
  const updateThreadMetadata = useMateCommand(threadEnvironment.updateMetadata, {
    reportFailure: false,
  });
  const setThreadRuntimeMode = useMateCommand(threadEnvironment.setRuntimeMode, {
    reportFailure: false,
  });
  const readCrewTaskPage = useAtomCommand(crewCommands.taskPage, { reportFailure: false });
  const saveCrewJobLine = useCrewJobLine(environmentId);
  const withdrawMessage = useMateCommand(threadEnvironment.withdrawMessage, {
    reportFailure: false,
  });
  const continueAfterLimit = useMateCommand(threadEnvironment.continueAfterLimit, {
    reportFailure: false,
  });
  const respondToThreadApproval = useMateCommand(threadEnvironment.respondToApproval, {
    reportFailure: false,
  });
  const respondToThreadUserInput = useMateCommand(threadEnvironment.respondToUserInput, {
    reportFailure: false,
  });
  const dismissThreadUserInput = useMateCommand(threadEnvironment.dismissUserInput, {
    reportFailure: false,
  });
  const { environments } = useEnvironments();
  const primaryEnvironment = usePrimaryEnvironment();
  const retryEnvironment = useAtomCommand(environmentCatalog.retryNow);
  const environmentById = useMemo(
    () => new Map(environments.map((environment) => [environment.environmentId, environment])),
    [environments],
  );
  const composerDraftTarget: ScopedThreadRef | DraftId =
    routeKind === "server" ? routeThreadRef : props.draftId;
  const draftThread = useComposerDraftStore((store) =>
    routeKind === "server"
      ? store.getDraftSessionByRef(routeThreadRef)
      : draftId
        ? store.getDraftSession(draftId)
        : null,
  );
  const savedSends = useComposerDraftStore(
    (store) => store.getComposerDraft(composerDraftTarget)?.pendingSends,
  );
  const pendingSend = savedSends?.findLast(
    ({ phase }) => phase === "sending" || phase === "recovering",
  );
  const threadShell = useShownThreadShell(routeKind === "server" ? routeThreadRef : null);
  const serverThread = useThread(routeThreadRef, { waitForShell: draftThread !== null });
  const { newestTaken: newestRecovered, back: recoveredBack } = useSavedSendRecovery(
    routeThreadRef,
    savedSends,
    serverThread?.messages,
  );
  const loadingServerThread = useMemo(
    () => (threadDetailLoading && threadShell ? buildLoadingThreadFromShell(threadShell) : null),
    [threadShell, threadDetailLoading],
  );
  const activeServerThread = serverThread ?? loadingServerThread;
  // One model selection per thread: the composer shows and sends the thread's,
  // and a pick goes to the thread at once.
  const writeThreadModelSelection = useCallback(
    async (modelSelection: ModelSelection) => {
      const result = await updateThreadMetadata({
        environmentId,
        input: { threadId: routeThreadRef.threadId, modelSelection },
      });
      if (result._tag === "Success") return true;
      if (!isAtomCommandInterrupted(result))
        noticeDoor.add(
          noticeDoor.stacked({
            type: "error",
            title: "Couldn't change the model",
            description: failureWords(
              squashAtomCommandFailure(result),
              "The conversation stays on the one it had.",
            ),
          }),
        );
      return false;
    },
    [environmentId, routeThreadRef, updateThreadMetadata],
  );
  // Pagination window state for the routed server thread: drives the
  // "load earlier turns" header when the loaded window has older history.
  const routeThreadState = useEnvironmentThread(
    routeKind === "server" ? environmentId : null,
    routeKind === "server" ? threadId : null,
  );
  const loadEarlierTurns = useMemo(() => {
    if (routeKind !== "server" || !threadHasOlderTurns(routeThreadState)) {
      return null;
    }
    const page = routeThreadState.page._tag === "Some" ? routeThreadState.page.value : null;
    return {
      loading: page?.loadingOlder === true,
      // Where the loaded turns begin: rows drawn before it were kept from earlier on their own.
      ...(page?.windowFrom === undefined ? {} : { from: page.windowFrom }),
      onLoadEarlier: () => {
        requestOlderThreadTurns(routeThreadRef.environmentId, routeThreadRef.threadId);
      },
    };
  }, [routeKind, routeThreadRef, routeThreadState]);
  const markThreadVisited = useUiStateStore((store) => store.markThreadVisited);
  const settings = useEnvironmentSettings(environmentId);
  const setStickyComposerModelSelection = useComposerDraftStore(
    (store) => store.setStickyModelSelection,
  );
  const timestampFormat = settings.timestampFormat;
  const navigate = useNavigate();
  const { resolvedTheme } = useTheme();
  // Granular store selectors — avoid subscribing to prompt changes.
  const composerRuntimeMode = useComposerDraftStore(
    (store) => store.getComposerDraft(composerDraftTarget)?.runtimeMode ?? null,
  );
  const composerActiveProvider = useComposerDraftStore(
    (store) => store.getComposerDraft(composerDraftTarget)?.activeProvider ?? null,
  );
  // Anything beyond the prompt text: attachments, terminal contexts, annotations.
  const composerHasNonPromptContent = useComposerDraftStore((store) => {
    const draft = store.getComposerDraft(composerDraftTarget);
    return draft ? composerDraftHasUserContent({ ...draft, prompt: "" }) : false;
  });
  const composerHasPrompt = useComposerDraftStore(
    (store) => (store.getComposerDraft(composerDraftTarget)?.prompt.trim() ?? "") !== "",
  );
  // The store's own reader, for a step that reads it once (zustand's getState is stable).
  const composerDrafts = useComposerDraftStore.getState;
  const { setModelSelection: setComposerDraftModelSelection } = composerDrafts();
  const setComposerDraftRuntimeMode = useComposerDraftStore((store) => store.setRuntimeMode);
  const setDraftThreadContext = useComposerDraftStore((store) => store.setDraftThreadContext);
  const setLogicalProjectDraftThreadId = useComposerDraftStore(
    (store) => store.setLogicalProjectDraftThreadId,
  );
  const promptRef = useRef("");
  const composerImagesRef = useRef<ComposerImageAttachment[]>([]);
  const composerTerminalContextsRef = useRef<TerminalContextDraft[]>([]);
  const localComposerRef = useRef<ChatComposerHandle | null>(null);
  const composerRef = useComposerHandleContext() ?? localComposerRef;
  const [callLane, setCallLane] = useState<HTMLDivElement | null>(null);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const [conversationOverlays, setConversationOverlays] = useState(() =>
    closedConversationOverlays(routeThreadKey, draftId),
  );
  if (
    conversationOverlays.threadKey !== routeThreadKey ||
    conversationOverlays.draftId !== draftId
  ) {
    setConversationOverlays(closedConversationOverlays(routeThreadKey, draftId));
  }
  const { expandedImage, workspaceFileDragActive: isWorkspaceFileDragActive } =
    conversationOverlays;
  const updateConversationOverlays = useCallback(
    (update: (current: ConversationOverlays) => ConversationOverlays) => {
      setConversationOverlays((current) =>
        current.threadKey === routeThreadKey && current.draftId === draftId
          ? update(current)
          : current,
      );
    },
    [draftId, routeThreadKey],
  );
  const setIsWorkspaceFileDragActive = useCallback(
    (active: boolean) => {
      updateConversationOverlays((current) =>
        current.workspaceFileDragActive === active
          ? current
          : { ...current, workspaceFileDragActive: active },
      );
    },
    [updateConversationOverlays],
  );
  // The draft route keeps these rows until its destination has their exact message IDs.
  const [serverOptimisticMessages, setServerOptimisticMessages] = useOptimisticMessages(
    routeKind === "server" ? routeThreadKey : null,
  );
  const optimisticUserMessages =
    props.routeKind === "draft" ? props.optimisticMessages : serverOptimisticMessages;
  const setOptimisticUserMessages =
    props.routeKind === "draft" ? props.setOptimisticMessages : setServerOptimisticMessages;
  const [feedbackSubmissionsByThreadKey, setFeedbackSubmissionsByThreadKey] = useState<
    Record<string, ReadonlyArray<CodexFeedbackSubmission>>
  >({});
  const feedbackSubmissions = useMemo(
    () => feedbackSubmissionsByThreadKey[routeThreadKey] ?? [],
    [feedbackSubmissionsByThreadKey, routeThreadKey],
  );
  const feedbackUploading = feedbackSubmissions.some(
    (submission) => submission.status === "uploading",
  );
  const [localDraftErrorsByDraftId, setLocalDraftErrorsByDraftId] = useState<
    Record<string, LocalThreadErrorEntry>
  >({});
  const [localServerErrorsByThreadKey, setLocalServerErrorsByThreadKey] = useState<
    Record<string, LocalThreadErrorEntry>
  >({});
  const [maximizedRightPanelThreadKey, setMaximizedRightPanelThreadKey] =
    maximizedPanelPreference.useValue();
  // What this page answered, held from the press (`answerOnce`); the state mirrors it for rendering.
  const heldRequestIdsRef = useRef<Set<ApprovalRequestId>>(new Set());
  const [respondingRequestIds, setRespondingRequestIds] = useState<
    ReadonlyArray<ApprovalRequestId>
  >([]);

  useEffect(() => {
    if (!isWorkspaceFileDragActive) return;
    const clearWorkspaceFileDrag = () => setIsWorkspaceFileDragActive(false);
    window.addEventListener("dragend", clearWorkspaceFileDrag);
    return () => window.removeEventListener("dragend", clearWorkspaceFileDrag);
  }, [isWorkspaceFileDragActive, setIsWorkspaceFileDragActive]);
  const shouldUseRightPanelSheet = useMediaQuery(RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY);
  const isMobileViewport = useMediaQuery("max-sm");
  const [terminalFocusRequestId, setTerminalFocusRequestId] = useState(0);
  const [terminalUiLaunchContext, setTerminalUiLaunchContext] =
    useState<TerminalLaunchContext | null>(null);
  const [attachmentPreviewHandoffByMessageId, setAttachmentPreviewHandoffByMessageId] = useState<
    Record<string, string[]>
  >({});
  const [lastInvokedScriptByProjectId, setLastInvokedScriptByProjectId] =
    lastInvokedScriptPreference.useValue();
  const legendListRef = useRef<LegendListRef | null>(null);
  const [composerOverlayElement, setComposerOverlayElement] = useState<HTMLDivElement | null>(null);
  const [composerElementHeight, setComposerElementHeight] = useState(0);
  // The whole overlay while the agent asks (a question or an approval over the composer), 0 else.
  const [composerAskingHeight, setComposerAskingHeight] = useState(0);
  const [composerAsks, setComposerAsks] = useState(false);
  // What the composer covers of the list, as each conversation last had it
  // (`timelineInsets.ts`): a list shown in the press frame took the
  // conversation left's inset for that frame, and moved.
  const [composerOverlaySettledFor, setComposerOverlaySettledFor] = useState(routeThreadKey);
  const composerOverlayHeight = composerElementHeight;
  const [readAlongRoomState, setReadAlongRoom] = useState<ReadAlongRoom | null>(null);
  // Its own is measured by the next frame.
  useLayoutEffect(() => {
    if (composerOverlaySettledFor === routeThreadKey) return;
    const frame = requestAnimationFrame(() => setComposerOverlaySettledFor(routeThreadKey));
    return () => cancelAnimationFrame(frame);
  }, [composerOverlaySettledFor, routeThreadKey]);
  useLayoutEffect(() => {
    if (composerOverlaySettledFor !== routeThreadKey) return;
    rememberTimelineInset(routeThreadKey, composerOverlayHeight);
  }, [composerOverlayHeight, composerOverlaySettledFor, routeThreadKey]);
  const isAtEndRef = useRef(true);
  const attachmentPreviewHandoffByMessageIdRef = useRef<Record<string, string[]>>({});
  const [sendFlights] = useState(createConversationSendFlights);
  const sendInFlight = useSyncExternalStore(sendFlights.subscribe, () =>
    sendFlights.has(routeThreadKey),
  );
  const terminalUiOpenByThreadRef = useRef<Record<string, boolean>>({});

  useComposerOverlayInsets({
    composerOverlayElement,
    setComposerAskingHeight,
    setComposerAsks,
    setComposerElementHeight,
  });

  const terminalUiState = useTerminalUiStateStore((state) =>
    selectThreadTerminalUiState(state.terminalUiStateByThreadKey, routeThreadRef),
  );
  const openTerminalThreadKeys = useTerminalUiStateStore(
    useShallow((state) =>
      Object.entries(state.terminalUiStateByThreadKey).flatMap(
        ([nextThreadKey, nextTerminalUiState]) =>
          nextTerminalUiState.terminalOpen ? [nextThreadKey] : [],
      ),
    ),
  );
  const storeSetTerminalOpen = useTerminalUiStateStore((s) => s.setTerminalOpen);
  const storeEnsureTerminal = useTerminalUiStateStore((state) => state.ensureTerminal);
  const storeSplitTerminal = useTerminalUiStateStore((s) => s.splitTerminal);
  const storeSplitTerminalVertical = useTerminalUiStateStore((s) => s.splitTerminalVertical);
  const storeNewTerminal = useTerminalUiStateStore((s) => s.newTerminal);
  const storeSetActiveTerminal = useTerminalUiStateStore((s) => s.setActiveTerminal);
  const storeCloseTerminal = useTerminalUiStateStore((s) => s.closeTerminal);
  const serverThreadRefs = useThreadRefs();
  const serverThreadKeys = useMemo(() => serverThreadRefs.map(scopedThreadKey), [serverThreadRefs]);
  const draftThreadsByThreadKey = useComposerDraftStore((store) => store.draftThreadsByThreadKey);
  const draftThreadKeys = useMemo(
    () =>
      Object.values(draftThreadsByThreadKey).map((draftThread) =>
        scopedThreadKey(scopeThreadRef(draftThread.environmentId, draftThread.threadId)),
      ),
    [draftThreadsByThreadKey],
  );
  const [mountedTerminalThreadKeys, setMountedTerminalThreadKeys] = useState<string[]>([]);
  const mountedTerminalThreadRefs = useMemo(
    () =>
      mountedTerminalThreadKeys.flatMap((mountedThreadKey) => {
        const mountedThreadRef = parseScopedThreadKey(mountedThreadKey);
        return mountedThreadRef ? [{ key: mountedThreadKey, threadRef: mountedThreadRef }] : [];
      }),
    [mountedTerminalThreadKeys],
  );

  const fallbackDraftProjectRef = draftThread
    ? scopeProjectRef(draftThread.environmentId, draftThread.projectId)
    : null;
  const fallbackDraftProject = useProject(fallbackDraftProjectRef);
  const localDraftError = activeServerThread
    ? null
    : ((draftId ? localDraftErrorsByDraftId[draftId]?.message : null) ?? null);
  const activeServerNewestTurn = newestPersonTurn(activeServerThread?.messages);
  // The newest turn as it stands now, for an error written after an await (`setThreadError`).
  const activeServerNewestTurnRef = useRef(activeServerNewestTurn);
  useLayoutEffect(() => {
    activeServerNewestTurnRef.current = activeServerNewestTurn;
  }, [activeServerNewestTurn]);
  const localServerError = localThreadErrorStanding(
    localServerErrorsByThreadKey[routeThreadKey],
    activeServerNewestTurn,
    activeServerThread?.latestTurn?.completedAt,
  );
  // Draft errors are keyed by draftId while server errors are keyed by thread
  // key, so a pending draft entry must migrate when the server thread loads or
  // a failed send would silently disappear on promotion. When both keys hold
  // an entry, the most recent write wins.
  useEffect(() => {
    if (!activeServerThread || !draftId) {
      return;
    }
    const pendingDraftEntry = localDraftErrorsByDraftId[draftId];
    if (pendingDraftEntry === undefined) {
      return;
    }
    setLocalDraftErrorsByDraftId((existing) => {
      if (existing[draftId] === undefined) {
        return existing;
      }
      const next = { ...existing };
      delete next[draftId];
      return next;
    });
    setLocalServerErrorsByThreadKey((existing) => {
      const currentEntry = existing[routeThreadKey];
      if (
        currentEntry !== undefined &&
        (currentEntry.at > pendingDraftEntry.at ||
          threadErrorEntryUnchanged(currentEntry, pendingDraftEntry))
      ) {
        return existing;
      }
      return {
        ...existing,
        // A draft's error knows no turn: from here, the conversation's own newest stands.
        [routeThreadKey]: {
          ...pendingDraftEntry,
          after: pendingDraftEntry.after ?? activeServerNewestTurn,
        },
      };
    });
  }, [
    activeServerThread,
    activeServerNewestTurn,
    draftId,
    localDraftErrorsByDraftId,
    routeThreadKey,
  ]);
  const localDraftThread = useMemo(
    () =>
      draftThread
        ? buildLocalDraftThread(
            threadId,
            draftThread,
            fallbackDraftProject?.defaultModelSelection ??
              settings.defaultModelSelection ??
              NO_PROVIDER_MODEL_SELECTION,
          )
        : undefined,
    [
      draftThread,
      fallbackDraftProject?.defaultModelSelection,
      settings.defaultModelSelection,
      threadId,
    ],
  );
  // Promotion is data-driven: the draft route keeps rendering while the
  // server thread (same pre-allocated ref) starts, so live state must not
  // depend on which route is mounted.
  const isServerThread = activeServerThread !== null;
  const activeThread = activeServerThread ?? localDraftThread;
  const localError = isServerThread ? localServerError : localDraftError;
  const errorSession = activeServerThread?.session;
  const threadError = localError ?? errorSession?.lastError ?? null;
  const runtimeMode = composerRuntimeMode ?? activeThread?.runtimeMode ?? DEFAULT_RUNTIME_MODE;
  // A mode picked here is the conversation's own once it has it: one chosen elsewhere later holds.
  const conversationMode = serverThread?.runtimeMode;
  useEffect(() => {
    if (conversationMode !== undefined && composerRuntimeMode === conversationMode)
      composerDrafts().settleRuntimeMode(composerDraftTarget, conversationMode);
  }, [composerDraftTarget, composerDrafts, composerRuntimeMode, conversationMode]);
  const isLocalDraftThread = !isServerThread && localDraftThread !== undefined;
  const activeThreadId = activeThread?.id ?? null;
  const activeThreadEnvironmentId = activeThread?.environmentId ?? null;
  const activeThreadRef = useMemo(
    () =>
      activeThreadEnvironmentId && activeThreadId
        ? scopeThreadRef(activeThreadEnvironmentId, activeThreadId)
        : null,
    [activeThreadEnvironmentId, activeThreadId],
  );
  const activeThreadKey = activeThreadRef ? scopedThreadKey(activeThreadRef) : null;
  const storedRightPanel = useRightPanelStore((state) =>
    selectThreadRightPanelState(state.byThreadKey, activeThreadRef),
  );
  // The Mate's terminals are read while one is drawn or asked for, and the code checkouts a new
  // one starts in once one is asked for (`conversationTerminalReads`): an open that draws no
  // terminal reads neither.
  const [terminalAsked, setTerminalAsked] = useState(false);
  const terminalThreadEnvironmentId = activeThread?.environmentId ?? null;
  const panelHoldsTerminal = storedRightPanel.surfaces.some(
    (surface) => surface.kind === "terminal",
  );
  const terminalReads = conversationTerminalReads({
    asked: terminalAsked,
    drawerOpen: terminalUiState.terminalOpen,
    drawerTerminals: terminalUiState.terminalIds.length,
    panelTerminals: panelHoldsTerminal,
  });
  const terminalsEnvironmentId =
    terminalReads.list && terminalOpens ? terminalThreadEnvironmentId : null;
  const terminalsListed = useTerminalsListed(terminalsEnvironmentId);
  const runningTerminalIds = useThreadRunningTerminalIds({
    environmentId: terminalsEnvironmentId,
    threadId: activeThreadId,
  });
  const activeThreadKnownSessionsRaw = useKnownTerminalSessions({
    environmentId: terminalsEnvironmentId,
    threadId: activeThreadId,
  });
  const activeThreadKnownSessions = useMemo(() => {
    if (activeThreadId === null) {
      return [];
    }
    return activeThreadKnownSessionsRaw.filter(
      (session) => session.target.threadId === activeThreadId,
    );
  }, [activeThreadId, activeThreadKnownSessionsRaw]);
  const activeServerOrderedTerminalIds = useMemo(
    () => activeThreadKnownSessions.map((session) => session.target.terminalId),
    [activeThreadKnownSessions],
  );
  const activeKnownTerminalIds = useMemo(
    () => [...new Set([...activeServerOrderedTerminalIds, ...terminalUiState.terminalIds])],
    [activeServerOrderedTerminalIds, terminalUiState.terminalIds],
  );
  const activeTerminalLabelsById = useMemo(() => {
    const labels = new Map<string, string>();
    for (const session of activeThreadKnownSessions) {
      labels.set(
        session.target.terminalId,
        resolveTerminalSessionLabel(session.target.terminalId, session.state.summary),
      );
    }
    return labels;
  }, [activeThreadKnownSessions]);
  const openingMate = zeropsMateAt(zeropsMates, environmentId);
  const chiefConversation = openingMate.kind === "mate" && openingMate.mate.chief === true;
  const firstMateUnasked = useFirstMateUnasked(
    environmentId,
    openingMate.kind === "mate" ? openingMate.mate.projectId : undefined,
  );
  const toolsRequest = useConversationToolsStore((state) =>
    state.request?.threadKey === activeThreadKey ? state.request : null,
  );
  const openConversationTools = useCallback(() => {
    if (!activeThreadRef || !panelDraws({ kind: "mcp" }, reach)) return;
    useConversationToolsStore.getState().open(activeThreadRef);
  }, [activeThreadRef, reach]);
  // The tool Tools opened on belongs to the conversation: leaving it lets that go.
  useEffect(() => {
    if (activeThreadKey === null) return;
    return () => useConversationToolsStore.getState().close(activeThreadKey);
  }, [activeThreadKey]);
  const [timelineAnchor, setTimelineAnchor] = useState<{
    readonly threadKey: string | null;
    readonly messageId: MessageId | null;
  }>(() => ({ threadKey: activeThreadKey, messageId: readDraftTimelineAnchor(activeThreadKey) }));
  if (timelineAnchor.threadKey !== activeThreadKey) {
    setTimelineAnchor({ threadKey: activeThreadKey, messageId: null });
  }
  const timelineAnchorMessageId = timelineAnchor.messageId;
  const drawnRightPanel = useMemo(
    () => conversationPanel(storedRightPanel, panelReach),
    [storedRightPanel, panelReach],
  );
  const rightPanelState = drawnRightPanel.panel;
  const rightPanelOpen = rightPanelState.isOpen;
  const activeRightPanelSurface = rightPanelOpen
    ? (rightPanelState.surfaces.find((surface) => surface.id === rightPanelState.activeSurfaceId) ??
      null)
    : null;
  const codeOpen = activeRightPanelSurface?.kind === "git";
  // Every opening of Code shows what is not on main yet, whatever it showed before.
  useLayoutEffect(() => {
    if (activeThreadRef && codeOpen) useDiffPanelStore.getState().clearSelection(activeThreadRef);
  }, [activeThreadRef, codeOpen]);
  const activeFileSurface =
    activeRightPanelSurface?.kind === "file" ? activeRightPanelSurface : null;
  const panelTerminalIds = useMemo(
    () =>
      new Set(
        rightPanelState.surfaces.flatMap((surface) =>
          surface.kind === "terminal" ? surface.terminalIds : [],
        ),
      ),
    [rightPanelState.surfaces],
  );
  const allocatableActiveTerminalIds = useMemo(
    () => [...new Set([...activeKnownTerminalIds, ...panelTerminalIds])],
    [activeKnownTerminalIds, panelTerminalIds],
  );
  const canMaximizeRightPanel = rightPanelOpen && !shouldUseRightPanelSheet;
  const panelMaximizedByPerson =
    canMaximizeRightPanel && maximizedRightPanelThreadKey === routeThreadKey;
  // A design is drawn with the Mate: it opens wide, the conversation at its own width beside it,
  // where both get their minimum. Where not, the design takes the whole row, and its restore press
  // gives the row to the conversation, the design stepping aside (`chatOverDesign`); neither loses
  // what it shows. Any opening of a design, and an ask the canvas writes, settle which of the two
  // has it.
  const designBeside = useDesignFitsBeside();
  const designShown = activeRightPanelSurface?.kind === "design";
  // Over the conversation the sheet covers it, so the conversation gives it nothing to stand
  // beside: a phone's sheet and a design take the whole window; elsewhere (a tablet, a zoomed
  // window) the panel's own maximise press does.
  const sheetWide =
    rightPanelOpen &&
    shouldUseRightPanelSheet &&
    (isMobileViewport || designShown || maximizedRightPanelThreadKey === routeThreadKey);
  const designAlone = designShown && canMaximizeRightPanel && !designBeside.fits;
  const chatOverDesign = useRightPanelStore(
    (state) => activeThreadKey !== null && state.chatOverDesign[activeThreadKey] === true,
  );
  const panelAside = designAlone && chatOverDesign;
  // The design whose canvas stands beside the conversation, both in view (`DesignBesideContext`).
  const designBesidePath =
    activeRightPanelSurface?.kind === "design" &&
    "path" in activeRightPanelSurface &&
    !shouldUseRightPanelSheet &&
    !designAlone
      ? activeRightPanelSurface.path
      : null;
  const rightPanelMaximized = designAlone ? !chatOverDesign : panelMaximizedByPerson;
  const inlineRightPanelOwnsTitleBar = rightPanelOpen && !shouldUseRightPanelSheet;

  const existingOpenTerminalThreadKeys = useMemo(() => {
    const existingThreadKeys = new Set<string>([...serverThreadKeys, ...draftThreadKeys]);
    return openTerminalThreadKeys.filter((nextThreadKey) => existingThreadKeys.has(nextThreadKey));
  }, [draftThreadKeys, openTerminalThreadKeys, serverThreadKeys]);
  const activeThreadShell = useThreadShell(isServerThread ? activeThreadRef : null);
  // By the address, never the Mate's shell: HQ knows the limit at the press, and a card that came
  // with the shell pushed the words already shown.
  const limit = useAtomValue(mateLimitAtom((isServerThread ? activeThreadKey : null) ?? ""));
  const usageRefused = limit.kind !== "none";
  const activeLatestTurn = activeThread?.latestTurn ?? null;
  const activeRunningTurnId = usageRefused
    ? null
    : ((activeThread?.session?.status === "running" ? activeThread.session.activeTurnId : null) ??
      (activeLatestTurn?.state === "running" ? activeLatestTurn.turnId : null));
  const serverThreadKey = serverThread?.id
    ? scopedThreadKey(scopeThreadRef(serverThread.environmentId, serverThread.id))
    : null;
  const completedAt = serverThread?.latestTurn?.completedAt;
  // A result landing in the conversation on screen is seen at once, before its visit below.
  useThreadOnScreen(serverThreadKey);
  // Reading a finished thread clears the sidebar's Done badge. The visit is
  // stamped at the turn's completion time — not now/updatedAt — so it clears
  // exactly the completion the user is looking at: a wake or completion that
  // lands later still gets its signal (markThreadVisited never moves the
  // timestamp backwards). A hidden tab reads nothing: the visit waits until
  // it is shown, or the result would be seen on every device by nobody.
  useEffect(() => {
    if (serverThreadKey === null || !completedAt) return;
    return whenShown(() => markThreadVisited(serverThreadKey, completedAt));
  }, [completedAt, markThreadVisited, serverThreadKey]);
  // Which threads keep their terminals mounted, reconciled in the render that changes them: set in
  // an effect, it asked the whole view to render again after every switch, for the same list.
  const reconciledTerminalThreadKeys = reconcileMountedTerminalThreadIds({
    currentThreadIds: mountedTerminalThreadKeys,
    openThreadIds: existingOpenTerminalThreadKeys,
    activeThreadId: activeThreadKey,
    activeThreadTerminalOpen: Boolean(activeThreadKey && terminalUiState.terminalOpen),
    maxHiddenThreadCount: MAX_HIDDEN_MOUNTED_TERMINAL_THREADS,
  });
  if (
    reconciledTerminalThreadKeys.length !== mountedTerminalThreadKeys.length ||
    reconciledTerminalThreadKeys.some((key, index) => key !== mountedTerminalThreadKeys[index])
  )
    setMountedTerminalThreadKeys(reconciledTerminalThreadKeys);
  const latestTurnSettled = isLatestTurnSettled(activeLatestTurn, activeThread?.session ?? null);
  const activeProjectRef = useMemo(
    () =>
      activeThread ? scopeProjectRef(activeThread.environmentId, activeThread.projectId) : null,
    [activeThread?.environmentId, activeThread?.projectId],
  );
  const activeProject = useProject(activeProjectRef);
  // A local draft whose project the environment no longer lists — a store
  // migration once rewrote the id to the workspace path (`questions.md`
  // Q-16) — re-attaches to the environment's only project: on Zerops one
  // environment is one project, so there is nothing to choose. The repaired
  // ref is written back, so the send path and the next reload agree with
  // the header.
  const activeEnvironmentProjectRefs = useEnvironmentProjectRefs(
    isLocalDraftThread && activeProject === null ? activeThreadEnvironmentId : null,
  );
  useEffect(() => {
    if (!isLocalDraftThread || activeProject !== null || draftId === null || !draftThread) return;
    const [sole, second] = activeEnvironmentProjectRefs;
    if (sole === undefined || second !== undefined || sole.projectId === draftThread.projectId) {
      return;
    }
    setLogicalProjectDraftThreadId(draftThread.logicalProjectKey, sole, draftId, {
      threadId: draftThread.threadId,
      createdAt: draftThread.createdAt,
      runtimeMode: draftThread.runtimeMode,
    });
  }, [
    activeEnvironmentProjectRefs,
    activeProject,
    draftId,
    draftThread,
    isLocalDraftThread,
    setLogicalProjectDraftThreadId,
  ]);
  const activeProjectScripts = useMemo(
    () => (activeProject ? resolveProjectScripts(settings, activeProject) : []),
    [activeProject, settings],
  );
  const activeProjectDefaultModelSelection =
    activeProject?.defaultModelSelection ?? settings.defaultModelSelection;
  const handleNewThreadInActiveProject = useCallback(() => {
    startNewThreadForProject(activeProjectRef, handleNewThread);
  }, [activeProjectRef, handleNewThread]);
  const projectGroupingSettings = useClientSettings(selectProjectGroupingSettings);
  const activeDraftLogicalProjectKey =
    !isServerThread && activeProject
      ? deriveLogicalProjectKeyFromSettings(activeProject, projectGroupingSettings)
      : undefined;
  const handleOpenDraftProjectSettings = useCallback(() => {
    if (!activeDraftLogicalProjectKey) return;
    void navigate({
      to: "/projects/$projectKey",
      params: { projectKey: activeDraftLogicalProjectKey },
    });
  }, [activeDraftLogicalProjectKey, navigate]);
  const activeEnvironmentShell = useEnvironmentQuery(
    activeThread ? environmentShell.stateAtom(activeThread.environmentId) : null,
  );
  const activeEnvironmentBootstrapComplete = activeEnvironmentShell.data?.snapshot._tag === "Some";
  const conversationReading = conversationStillRead({
    messagesLoading: threadDetailLoading,
    projectKnown: activeProject !== null,
    projectsRead: activeEnvironmentBootstrapComplete,
  });
  const activeProjectKey = activeProject
    ? `${activeProject.environmentId}:${activeProject.workspaceRoot}`
    : null;
  const { pendingFileSurfaceIds, handleFilePendingChange } = usePendingFileSurfaces({
    activeProjectKey,
  });
  useEffect(() => {
    if (!activeThreadRef || !activeEnvironmentBootstrapComplete) return;
    useRightPanelStore.getState().reconcileFileSurfaces(activeThreadRef, activeProject !== null);
  }, [activeEnvironmentBootstrapComplete, activeProject, activeThreadRef]);

  const allProjects = useProjects();
  const activeEnvironment =
    activeThread == null ? null : (environmentById.get(activeThread.environmentId) ?? null);
  const activeEnvironmentConnectionPhase = activeEnvironment?.connection.phase ?? "available";
  const activeEnvironmentUnavailable =
    activeEnvironment !== null && activeEnvironmentConnectionPhase !== "connected";
  // Opening a running thread resyncs for a few frames. Show the sync pill only when the sync
  // lasts, counted from the link being up: until then the link has its own words, and a sync that
  // began before it showed its last 0.2 s alone. Logic that depends on the real phase keeps
  // reading `threadSyncPhase`.
  const shownThreadSyncPhase = useDelayedStatus(
    `${environmentId}:${threadId}`,
    activeEnvironmentUnavailable ? null : threadSyncPhase,
  );
  const activeReconnectingEnvironmentId =
    activeEnvironmentConnectionPhase === "connecting" ||
    activeEnvironmentConnectionPhase === "reconnecting"
      ? (activeEnvironment?.environmentId ?? null)
      : null;
  const [reconnectWarningGraceElapsedEnvironmentId, setReconnectWarningGraceElapsedEnvironmentId] =
    useState<EnvironmentId | null>(null);
  const reconnectWarningGraceElapsed = hasEnvironmentReconnectWarningGraceElapsed(
    activeReconnectingEnvironmentId,
    reconnectWarningGraceElapsedEnvironmentId,
  );
  useEffect(() => {
    setReconnectWarningGraceElapsedEnvironmentId(null);
    if (activeReconnectingEnvironmentId === null) return;
    return scheduleEnvironmentReconnectWarning(() =>
      setReconnectWarningGraceElapsedEnvironmentId(activeReconnectingEnvironmentId),
    );
  }, [activeReconnectingEnvironmentId]);
  const activeEnvironmentUnavailableState = useMemo<EnvironmentUnavailableState | null>(() => {
    if (!activeEnvironmentUnavailable || !activeEnvironment) return null;
    return {
      environmentId: activeEnvironment.environmentId,
      connection: activeEnvironment.connection,
    };
  }, [activeEnvironment, activeEnvironmentUnavailable]);
  const handleReconnectActiveEnvironment = useCallback(
    async (environmentId: EnvironmentId) => {
      const toast = environmentRetryFailureToast(await retryEnvironment(environmentId));
      if (toast !== null) noticeDoor.add(noticeDoor.stacked({ type: "error", ...toast }));
    },
    [retryEnvironment],
  );
  // Once a thread selects an environment, never substitute the primary
  // environment's config while the selected environment is still loading.
  const serverConfig = activeThread
    ? (activeEnvironment?.serverConfig ?? null)
    : (primaryEnvironment?.serverConfig ?? null);
  // Until the Mate answers, the models it last offered this browser stand for the picker alone.
  const offered = useOfferedAgents(activeThread?.environmentId ?? null, serverConfig, settings);
  const providerStatuses = offered.providers;
  useRememberConversationModel(environmentId, serverThread?.id, serverThread?.modelSelection);
  const threadModelCapabilitiesFor = useCallback(
    (selection: ModelSelection) => {
      const provider = providerStatuses.find(
        (candidate) => candidate.instanceId === selection.instanceId,
      );
      return provider
        ? getProviderModelCapabilities(provider.models, selection.model, provider.driver)
        : null;
    },
    [providerStatuses],
  );
  useThreadModelSelection({
    threadRef: routeKind === "server" ? routeThreadRef : null,
    threadSelection: serverThread?.modelSelection ?? null,
    open: !threadDetailLoading,
    write: writeThreadModelSelection,
    capabilitiesFor: threadModelCapabilitiesFor,
  });
  const selectedProviderByThreadId = composerActiveProvider ?? null;
  const threadProvider =
    activeThread?.modelSelection.instanceId ??
    activeProjectDefaultModelSelection?.instanceId ??
    null;
  const threadDriver = deriveThreadDriver({
    thread: activeThread,
    selectedProvider: selectedProviderByThreadId,
    threadProvider,
    providers: providerStatuses,
  });
  // Who lives here as the directory reads it: the composer says nothing until it is known.
  const whoLivesHereKind = useZeropsMate(environmentId).kind;
  // A Mate's own start-over, its owner's as its server rules: a colleague reading along or a
  // crewmate's conversation archives nothing. It stands under Compact in the context meter.
  const startsFresh =
    !watching &&
    whoLivesHereKind === "mate" &&
    (activeThreadShell?.crew ?? null) === null &&
    !mateReadOnly;
  const mateLinkVoice = useMateVoice();
  // Out of reach while its link is down and its notice speaks: a live card holds where the Mate
  // was last heard and says what the notice says (Milo's stress run 6: "Thinking", its clock
  // ticking, through a planned restart).
  const mateAwayWords =
    activeEnvironmentUnavailable && mateLinkVoice.surface !== "none"
      ? (mateLinkVoice.headline ?? mateLinkVoice.text ?? null)
      : null;
  const [mateAwaySince, setMateAwaySince] = useState<string | null>(null);
  // When it went out of reach, kept while it stays there: set as the state changes, never later.
  if ((mateAwayWords !== null) !== (mateAwaySince !== null))
    setMateAwaySince(mateAwayWords === null ? null : new Date().toISOString());
  const mateAway = useMemo<MateAway | null>(
    () =>
      mateAwayWords === null || mateAwaySince === null
        ? null
        : { since: mateAwaySince, words: mateAwayWords },
    [mateAwayWords, mateAwaySince],
  );
  const { items: systemComposerBannerItems, mateAway: mateAwayLine } = useSystemComposerBannerItems(
    {
      zeropsMates,
      environmentId,
      mateLinkVoice,
      activeEnvironmentUnavailableState,
      reconnectWarningGraceElapsed,
      handleReconnectActiveEnvironment,
    },
  );
  const activeThreadMessages: ReadonlyArray<ChatMessage> | undefined = activeThread?.messages;
  // Adobe Express is a Labs preview: while the person's switch is off, nothing of it shows.
  const expressOn = useExpressOn();
  // What the conversation holds of Express: the panel's history and a design card's picture.
  const expressHistory = useExpressHistoryScope(
    activeThreadEnvironmentId,
    activeThreadMessages,
    expressOn,
  );
  // Every task it carried: each live one's bar stands while its card is out of sight.
  const activeThreadTasks = useMemo(
    () => conversationTasks(activeThreadMessages ?? []),
    [activeThreadMessages],
  );
  // An automated Mate runs on the organization's key: no agent a person signs in is offered.
  const activeMate =
    activeThreadEnvironmentId === null
      ? undefined
      : zeropsMateAt(zeropsMates, activeThreadEnvironmentId);
  const activeMateKey =
    admissionSignersOrgId === null ||
    activeMate?.kind !== "mate" ||
    activeMate.mate.projectId === undefined
      ? null
      : { orgId: admissionSignersOrgId, projectId: activeMate.mate.projectId };
  const activeMateRow = useProjection(mateRow, activeMateKey, NO_MATE_ROW);
  const automatedHere = activeMateRow.automated;
  // The task an automated Mate's turn works, which heads its conversation and its composer; a
  // person's Mate is one long conversation that takes task after task, headed as any chat.
  const activeThreadTask = useMemo(
    () => (automatedHere ? conversationTask(activeThreadMessages ?? []) : null),
    [activeThreadMessages, automatedHere],
  );
  const providerInstanceEntries = useMemo(
    () =>
      automatedMateEntries(
        sortProviderInstanceEntries(
          applyProviderInstanceSettings(
            deriveProviderInstanceEntries(providerStatuses),
            offered.settings,
          ),
        ),
        automatedHere,
      ),
    [automatedHere, offered.settings, providerStatuses],
  );
  // The composer and picker read the same scoped authentication facts.
  const zeropsAgentAuthRead = useZeropsAgentAuth(activeThreadEnvironmentId);
  const checkAgentAuth = useAtomCommand(zeropsCommands.agentAuthCheck, "zerops agent auth check");
  // The environment, not the thread: a draft has one before it has the other,
  // and the header names the project either way. It draws topology contents,
  // independently of the listing's transport freshness.
  const zeropsTopology = useZeropsTopology(activeThreadEnvironmentId);
  // The one sign-in dialog, shared with the model picker's per-agent panels
  // and the Crew tab — see `useZeropsAgentSignInDialog`.
  const zeropsSignInDialog = useZeropsAgentSignInDialog(activeThreadEnvironmentId);
  const zeropsAgentAvailabilityByInstanceId = useMemo(
    () =>
      resolveZeropsProviderAvailability({
        entries: providerInstanceEntries,
        agentAuth: zeropsAgentAuthRead,
        viewerSubject: zeropsViewerSubject,
      }),
    [providerInstanceEntries, zeropsAgentAuthRead, zeropsViewerSubject],
  );
  const zeropsIsAgentRunnable = useCallback(
    (instanceId: ProviderInstanceId) =>
      isZeropsInstanceRunnable(zeropsAgentAvailabilityByInstanceId, instanceId),
    [zeropsAgentAvailabilityByInstanceId],
  );
  const { selectedProviderEntry, requestedDriverKind } = useMemo(
    () =>
      resolveComposerProviderSelection({
        entries: providerInstanceEntries,
        candidateInstanceIds: [
          selectedProviderByThreadId,
          activeThread?.session?.providerInstanceId,
          activeThread?.modelSelection.instanceId,
          activeProjectDefaultModelSelection?.instanceId,
        ],
        threadDriver,
        zerops:
          zeropsAgentAvailabilityByInstanceId !== undefined
            ? { available: true, isAgentRunnable: zeropsIsAgentRunnable }
            : undefined,
      }),
    [
      activeProjectDefaultModelSelection?.instanceId,
      activeThread?.modelSelection.instanceId,
      activeThread?.session?.providerInstanceId,
      threadDriver,
      providerInstanceEntries,
      selectedProviderByThreadId,
      zeropsAgentAvailabilityByInstanceId,
      zeropsIsAgentRunnable,
    ],
  );
  const selectedProvider = selectedProviderEntry?.driverKind ?? requestedDriverKind;
  const activeProviderInstanceId = selectedProviderEntry?.instanceId ?? null;
  const activeProviderStatus = selectedProviderEntry?.snapshot ?? null;
  const conversationProviderStatus =
    providerStatuses.find(
      (status) => status.instanceId === activeThread?.session?.providerInstanceId,
    ) ?? activeProviderStatus;
  const phase = derivePhase(activeThread?.session ?? null);
  const threadActivities = activeThread?.activities ?? EMPTY_ACTIVITIES;
  // The origins the engine asked of the person, by run card: a key, so streaming draws nothing.
  const originAskKey = useMemo(() => originAskPlacesKey(threadActivities), [threadActivities]);
  const originAsks = useMemo(() => originAskPlaces(originAskKey), [originAskKey]);
  const mirrorAskKey = useMemo(() => mirrorAskPlacesKey(threadActivities), [threadActivities]);
  const mirrorAsks = useMemo(() => mirrorAskPlaces(mirrorAskKey), [mirrorAskKey]);
  const startAskKey = useMemo(() => startAskPlacesKey(threadActivities), [threadActivities]);
  const startAsks = useMemo(() => startAskPlaces(startAskKey), [startAskKey]);
  const boardAskKey = useMemo(() => boardAskPlacesKey(threadActivities), [threadActivities]);
  const boardAsks = useMemo(() => boardAskPlaces(boardAskKey), [boardAskKey]);
  const activeContextWindow = useMemo(
    () => deriveLatestContextWindowSnapshot(threadActivities),
    [threadActivities],
  );
  const activeZeropsLifecycle = useZeropsLifecycle(activeThreadEnvironmentId, activeThreadId);
  const zeropsBuilds = useDeployBuilds(activeZeropsLifecycle);
  // Kept with the conversation's activities (`conversationDerivations.ts`): a return to a
  // conversation reads what it read before it was left, where nothing it reads from changed.
  const zeropsThreadModel = useMemo(
    () =>
      keptZeropsThreadModel(
        threadActivities,
        activeThreadKey,
        activeZeropsLifecycle,
        activeRunningTurnId,
        zeropsBuilds.builds,
        zeropsBuilds.restarts,
      ),
    [
      threadActivities,
      activeThreadKey,
      activeZeropsLifecycle,
      activeRunningTurnId,
      zeropsBuilds.builds,
      zeropsBuilds.restarts,
    ],
  );
  useRunningBuildDemand(zeropsBuilds.projectId, zeropsThreadModel.followed);
  const changesLeft = useChangesLeft(zeropsThreadModel.entries);
  const turnsLeft = useDraftsLeftByTurn(zeropsThreadModel.entries);
  // The conversation's MCP proposals: its Tools sheet lists the ones still waiting on the person.
  const mcpProposals = useMemo(
    () =>
      zeropsThreadModel.entries.flatMap((entry) =>
        entry.kind === "operation" && entry.operation.proposal?.kind === "mcp.add"
          ? [entry.operation.proposal]
          : [],
      ),
    [zeropsThreadModel.entries],
  );
  const workLogEntries = useMemo(
    () =>
      keptWorkLogEntries(threadActivities, activeThreadKey, zeropsThreadModel.zeropsActivityIds),
    [threadActivities, activeThreadKey, zeropsThreadModel.zeropsActivityIds],
  );
  const turnPlans = useMemo(
    () => keptTurnPlans(threadActivities, activeThreadKey),
    [threadActivities, activeThreadKey],
  );
  const backgroundTasks = useMemo(() => foldBackgroundTasks(threadActivities), [threadActivities]);
  const { approvals: pendingApprovals, userInputs: pendingUserInputs } = useMemo(
    () => derivePendingRequests(threadActivities),
    [threadActivities],
  );
  useEffect(() => {
    releaseAnswered(
      heldRequestIdsRef.current,
      new Set([...pendingApprovals, ...pendingUserInputs].map(({ requestId }) => requestId)),
      setRespondingRequestIds,
    );
  }, [pendingApprovals, pendingUserInputs]);
  // Native subagent fold: memoized by activity-list identity, shared by the
  // Agents surface, live strip, and workflow cards. v2Projection is null
  // until orchestration-v2 lands (source precedence lives in the derive).
  // sessionLive derives interruption for agents orphaned by session death.
  const agentSessionLive = helpersSessionLive({
    phase,
    backgroundLiveness: activeThreadShell?.backgroundLiveness,
    hasPendingRequest: pendingApprovals.length > 0 || pendingUserInputs.length > 0,
    away: mateAway !== null,
  });
  const agentPanelModel = useMemo(
    () =>
      keptAgentPanelModel(
        activeThreadKey,
        deriveAgentPanelModel({
          agents: foldSubagentActivities(threadActivities, { sessionLive: agentSessionLive }),
        }),
      ),
    [activeThreadKey, agentSessionLive, threadActivities],
  );
  const helperGroups = useMemo(
    () => helperGroupsOf(agentPanelModel, workLogEntries),
    [agentPanelModel, workLogEntries],
  );
  const activePendingUserInput = pendingUserInputs[0] ?? null;
  const questionStopsWork = pendingUserInputs.some(({ dismissible }) => !dismissible);
  const {
    pendingUserInputAnswersByRequestId,
    setPendingUserInputAnswersByRequestId,
    pendingUserInputQuestionIndexByRequestId,
    setPendingUserInputQuestionIndexByRequestId,
    forget: forgetPendingUserInputDraft,
    typedAnswer: typedPendingAnswer,
  } = usePendingUserInputDraft({ environmentId, threadId, activePendingUserInput });
  // A file's failure is said in the conversation it was attached in: preparing a picture takes a
  // while, and the person may have opened another conversation by then.
  const { threadErrorIn } = useStableHandlers({
    threadErrorIn: (threadId: ThreadId, message: string) => {
      setThreadError(threadId, message);
    },
  });
  const questionAttachmentError = useCallback(
    (message: string) => {
      if (activeThreadId) threadErrorIn(activeThreadId, message);
    },
    [activeThreadId, threadErrorIn],
  );
  const questionAttachments = useQuestionAttachments({
    environmentId,
    threadId,
    asked: activePendingUserInput ? askedKey(activePendingUserInput) : null,
    questionId:
      activePendingUserInput?.questions[
        pendingUserInputQuestionIndexByRequestId[activePendingUserInput.requestId] ?? 0
      ]?.id ?? null,
    onError: questionAttachmentError,
  });
  const {
    activePendingDraftAnswers,
    activePendingQuestionIndex,
    activePendingProgress,
    activePendingResolvedAnswers,
    activePendingIsResponding,
  } = useActivePendingUserInputProgress({
    activePendingUserInput,
    pendingUserInputAnswersByRequestId,
    pendingUserInputQuestionIndexByRequestId,
    respondingRequestIds,
    questionAttachments,
  });
  const activePlan = useMemo(
    () => deriveActivePlanState(threadActivities, activeLatestTurn?.turnId ?? undefined),
    [activeLatestTurn?.turnId, threadActivities],
  );
  // Current step for the in-chat working row: only for the running turn's own
  // plan (deriveActivePlanState falls back to older turns' plans, which must
  // not label fresh work). Falls back to the first pending step so an
  // all-pending freshly written plan labels the row, matching the chip and
  // the server's planProgress.
  const workingStepLabel = useMemo(() => {
    if (!activePlan || activePlan.turnId !== (activeLatestTurn?.turnId ?? null)) {
      return null;
    }
    return (
      activePlan.steps.find((step) => step.status === "inProgress")?.step ??
      activePlan.steps.find((step) => step.status === "pending")?.step ??
      null
    );
  }, [activeLatestTurn?.turnId, activePlan]);
  const activePendingApproval = pendingApprovals[0] ?? null;
  // Null while the provider list or the thread itself is unavailable, such as
  // during a reconnect; the panel then stays hidden rather than being dropped.
  // A pending approval or question is part of the key: once it is answered,
  // from this client or any other, the agent resumes and spends quota.
  const usageLimitsKey =
    activeProviderInstanceId === null || (isServerThread && activeThread === undefined)
      ? null
      : [
          routeThreadKey,
          activeProviderInstanceId,
          activeThread?.latestTurn?.turnId ?? "",
          activePendingApproval?.requestId ?? activePendingUserInput?.requestId ?? "",
        ].join(":");
  const usageLimitSources = serverConfig?.usageLimitSources ?? EMPTY_USAGE_LIMIT_SOURCES;
  const { usageLimitsAnswer, usageLimitsOffered, openUsageLimits, clearUsageLimitsFor } =
    useUsageLimitsPanel({
      usageLimitsKey,
      routeThreadKey,
      environmentId,
      activeProviderInstanceId,
      activeProviderStatus,
      providerStatuses,
      usageLimitSources,
    });
  const {
    beginLocalDispatch,
    resetLocalDispatch,
    localDispatchStartedAt,
    latestUserMessageAt,
    isSendBusy,
    backgroundSubmissionPending,
  } = useLocalDispatchState({
    threadKey: routeThreadKey,
    activeThread,
    activeLatestTurn,
    phase,
    activePendingApproval: activePendingApproval?.requestId ?? null,
    activePendingUserInput: activePendingUserInput?.requestId ?? null,
    threadError,
  });
  const optimisticCompactionMessage = optimisticUserMessages.at(-1);
  const pendingCompactionMessage =
    isSendBusy &&
    optimisticCompactionMessage !== undefined &&
    isCompactCommandMessage(optimisticCompactionMessage)
      ? optimisticCompactionMessage
      : activeThread?.messages.findLast(isCompactCommandMessage);
  const compactRequestIsActive =
    pendingCompactionMessage !== undefined &&
    (pendingCompactionMessage.createdAt >
      (activeLatestTurn?.requestedAt ?? pendingCompactionMessage.createdAt) ||
      (activeLatestTurn?.state === "running" &&
        pendingCompactionMessage.createdAt === activeLatestTurn.requestedAt));
  const compactionSettled =
    pendingCompactionMessage !== undefined &&
    compactionAnswered(activeThread, pendingCompactionMessage);
  const isCompacting =
    (isSendBusy || phase === "connecting" || phase === "running") &&
    compactRequestIsActive &&
    !compactionSettled;
  // Whether a message sent now waits, behind the run at work or in a queue a usage limit holds: it
  // is queued from its first frame, and its send starts no work.
  const sendWaiting = useProjection(
    engineSendWaiting,
    activeThreadRef === null
      ? null
      : { environmentId: activeThreadRef.environmentId, conversationId: activeThreadRef.threadId },
    NOTHING_WAITS,
  );
  const isWorking =
    (phase === "running" && !usageRefused) ||
    phase === "connecting" ||
    (isSendBusy && !sendWaiting.plain) ||
    isCompacting;
  const activeWorkStartedAt = deriveActiveWorkStartedAt(
    activeLatestTurn,
    activeThread?.session ?? null,
    localDispatchStartedAt,
    latestUserMessageAt,
  );
  const { handoffAttachmentPreviews, releaseLocalPreview } = useAttachmentPreviewHandoff({
    setAttachmentPreviewHandoffByMessageId,
    attachmentPreviewHandoffByMessageIdRef,
  });
  const serverMessages = activeThread?.messages;

  const [projectServerMessagePreviews] = useState(createMessageAttachmentPreviewProjector);
  const [projectHandoffMessagePreviews] = useState(() =>
    createMessageAttachmentPreviewProjector("localPreviewUrl"),
  );
  const serverAttachmentResources = useMemo(
    () => selectHandoffImageResources(serverMessages, attachmentPreviewHandoffByMessageId),
    [serverMessages, attachmentPreviewHandoffByMessageId],
  );
  const serverAttachmentUrls = useAssetUrls(environmentId, serverAttachmentResources);
  const serverAttachmentUrlById = useMemo(
    () =>
      new Map(
        serverAttachmentResources.flatMap((resource, index) => {
          const url = serverAttachmentUrls[index];
          return url ? [[resource.attachmentId, url] as const] : [];
        }),
      ),
    [serverAttachmentResources, serverAttachmentUrls],
  );
  const displayServerMessages = useMemo<ReadonlyArray<ChatMessage>>(() => {
    if (!serverMessages) return [];
    return serverMessages.map((message) =>
      projectServerMessagePreviews(message, (attachment) =>
        serverAttachmentUrlById.get(attachment.id),
      ),
    );
  }, [projectServerMessagePreviews, serverAttachmentUrlById, serverMessages]);
  // A held local preview is drawn under the Mate's copy, and the picture that draws the copy
  // releases it once fully shown (`LocalPreviewRelease`); the rendered lazy images own the fetch.
  const timelineMessages = useMemo(() => {
    const messages = displayServerMessages;
    const serverMessagesWithPreviewHandoff =
      Object.keys(attachmentPreviewHandoffByMessageId).length === 0
        ? messages
        : messages.map((message) => {
            if (
              message.role !== "user" ||
              !message.attachments ||
              message.attachments.length === 0
            ) {
              return message;
            }
            const handoffPreviewUrls = attachmentPreviewHandoffByMessageId[message.id];
            if (!handoffPreviewUrls || handoffPreviewUrls.length === 0) {
              return message;
            }

            let imageIndex = 0;
            return projectHandoffMessagePreviews(message, (attachment) => {
              if (!isImageAttachment(attachment)) {
                return undefined;
              }
              const handoffPreviewUrl = handoffPreviewUrls[imageIndex];
              imageIndex += 1;
              return handoffPreviewUrl;
            });
          });

    const localMessages = optimisticUserMessages;
    if (localMessages.length === 0) {
      return serverMessagesWithPreviewHandoff;
    }
    const serverIds = new Set(serverMessagesWithPreviewHandoff.map((message) => message.id));
    const pendingMessages = localMessages.filter((message) => !serverIds.has(message.id));
    if (pendingMessages.length === 0) {
      return serverMessagesWithPreviewHandoff;
    }
    return [...serverMessagesWithPreviewHandoff, ...pendingMessages];
  }, [
    attachmentPreviewHandoffByMessageId,
    displayServerMessages,
    optimisticUserMessages,
    projectHandoffMessagePreviews,
  ]);
  // A change of this Mate's landing is a fact about the forge, not about the
  // agent, so it does not come from the activity stream.
  useZeropsMateAppDetailHold(activeThreadEnvironmentId);
  const changeLandedEvents = useZeropsChangeLandedEvents(activeThreadEnvironmentId);
  // Production running a release is news to the Mate too: where the app answers now.
  const productionLive = useZeropsProductionLive(activeThreadEnvironmentId);
  // How its application's releases ended: a release that did not go live is news to the Mate too.
  const releasesEnded = useZeropsReleaseEnded(activeThreadEnvironmentId);
  // Read from HQ apart from the conversation: its list waits a moment for it, out of sight.
  // When the agent last heard — the line between what it knows and what has
  // happened since. Without one nothing is said rather than everything.
  const agentHeardAt = useMemo(() => agentLastHeardAt(timelineMessages), [timelineMessages]);
  // What the Mate hears of its vault: the person's changes since it last heard, as chips and a note.
  const vaultTurn = useVaultTurnNotes(activeThreadEnvironmentId, activeThreadKey, timelineMessages);
  // Where its production and stage answer, once those addresses change.
  const addressTurn = useAddressTurnNotes(activeThreadEnvironmentId, activeThreadKey);
  // The person's other Mates, named with `@`: the Mate hears which Mate is meant and how to ask it.
  // A crewmate's chat is written to the crewmate, and names none.
  const ownMate = useZeropsMate(environmentId);
  // Put on board, from Send's menu or `/board`: a person's own Mate's chat (`null`: never in a
  // crewmate's, nor an automated Mate's), in an application whose Board the rule lets them put on.
  const ownMateRow = useProjection(
    mateRow,
    admissionSignersOrgId === null ||
      ownMate.kind !== "mate" ||
      ownMate.mate.projectId === undefined
      ? null
      : { orgId: admissionSignersOrgId, projectId: ownMate.mate.projectId },
    NO_MATE_ROW,
  );
  const ownMateAutomated = ownMateRow.automated;
  // A Mate named with `@` that works on this application is told as this Mate's colleague on it.
  const ownAppId = ownMateRow.application?.id;
  const boardMateProjectId =
    ownMateAutomated || (activeThreadShell?.crew ?? null) !== null
      ? null
      : ownMate.kind === "mate"
        ? ownMate.mate.projectId
        : undefined;
  // The composer's task entry: where the rule lets the person put from this Mate (never a
  // Reader), with who may take the task.
  const boardTask = useComposerBoardTask(boardMateProjectId);
  const mentionableMates = useMentionableMates(
    ownMate.kind === "mate" ? ownMate.mate.projectId : undefined,
    (activeThreadShell?.crew ?? null) === null,
    environmentId,
  );
  // The design in sight in this conversation's panel: every message says it to the Mate.
  const designInView = useMemo(
    () => designSeen(activeRightPanelSurface, panelAside),
    [activeRightPanelSurface, panelAside],
  );
  // Fitted to the bound a send takes: the design in sight and the Mates the words name first, then
  // a vault change a line, the rest counted and told later.
  const turnContextFor = useCallback(
    (text: string, forBoard: boolean) => {
      const seen =
        activeThreadRef === null || designInView === null
          ? null
          : designInSightNow(activeThreadRef, designInView);
      const context = agentContext(
        [
          ...agentTurnNotes(changeLandedEvents, agentHeardAt),
          ...productionTurnNotes(productionLive, agentHeardAt, releasesEnded),
          ...addressTurn.lines,
        ],
        vaultTurn.changes,
        [...(seen ?? []), ...mateMentionNotes(text, mentionableMates, ownAppId)],
        { text, board: forBoard },
      );
      return { notes: context.lines, vaultChanges: context.told };
    },
    [
      activeThreadRef,
      addressTurn.lines,
      agentHeardAt,
      changeLandedEvents,
      designInView,
      mentionableMates,
      ownAppId,
      productionLive,
      releasesEnded,
      vaultTurn.changes,
    ],
  );
  const conversationChangeNotices = useZeropsConversationChangeNotices(
    activeThreadEnvironmentId,
    timelineMessages,
    zeropsThreadModel.entries,
  );
  // A release made after the Mate asked to release here is that ask's card's to say.
  const productionAsks = useMemo(
    () =>
      zeropsThreadModel.entries.flatMap((entry) =>
        entry.kind === "operation" && entry.operation.proposal?.kind === "release.offer"
          ? [entry.operation.anchorAt]
          : [],
      ),
    [zeropsThreadModel.entries],
  );
  const conversationReleaseEvents = useZeropsConversationReleases(
    activeThreadEnvironmentId,
    releasesEnded,
    timelineMessages,
    productionAsks,
  );
  // What the forge and production say into the conversation, in the order it happened.
  const conversationFlowEvents = useMemo<ReadonlyArray<TimelineFlowEvent>>(
    () =>
      conversationReleaseEvents.length === 0
        ? conversationChangeNotices
        : [...conversationChangeNotices, ...conversationReleaseEvents].toSorted((left, right) =>
            ("outcome" in left ? left.endedAt : left.at).localeCompare(
              "outcome" in right ? right.endedAt : right.at,
            ),
          ),
    [conversationChangeNotices, conversationReleaseEvents],
  );
  const timelineProjectionRef = useRef<{
    threadKey: string | null;
    projection: TimelineEntriesProjection;
  } | null>(null);
  const timelineEntries = useMemo(() => {
    const started = mateDiagnostics.enabled ? performance.now() : 0;
    const previous = timelineProjectionRef.current;
    const project = (before: TimelineEntriesProjection | null) =>
      deriveTimelineEntriesWithState(
        timelineMessages,
        workLogEntries,
        before,
        turnPlans,
        zeropsThreadModel.entries,
        conversationFlowEvents,
      );
    // Its own last projection while it stays open; a conversation returned to reads the entries
    // kept with its activities (`projectKeptTimeline`), so its list keeps its rows.
    const projection =
      previous?.threadKey === activeThreadKey
        ? project(previous.projection)
        : projectKeptTimeline(threadActivities, activeThreadKey, project);
    timelineProjectionRef.current = { threadKey: activeThreadKey, projection };
    if (previous?.threadKey === activeThreadKey)
      keepTimelineProjection(threadActivities, activeThreadKey, projection);
    mateDiagnostics.record({
      kind: "history-stage",
      environmentId,
      threadId,
      stage: "projection",
      durationMs: performance.now() - started,
    });
    return projection.entries;
  }, [
    timelineProjectionRef,
    activeThreadKey,
    threadActivities,
    timelineMessages,
    turnPlans,
    workLogEntries,
    zeropsThreadModel.entries,
    conversationFlowEvents,
  ]);
  // While the thread detail reloads, repaint this thread's own last timeline
  // instead of an empty pane.
  const displayedTimeline = resolveThreadSwitchTimeline({
    loading: timelineEntries.length === 0 && threadSyncPhase !== null,
    activeThreadKey,
    nextEntries: timelineEntries,
    rememberedForActive: peekRememberedThreadTimeline<typeof timelineEntries>(activeThreadKey),
  });
  useLayoutEffect(() => {
    if (
      threadDetailLoading ||
      timelineEntries.length === 0 ||
      timelineHasEphemeralPreviewUrls(timelineEntries)
    ) {
      return;
    }
    rememberReadyThreadTimeline({ threadKey: activeThreadKey, entries: timelineEntries });
  }, [activeThreadKey, threadDetailLoading, timelineEntries]);
  const [dockedDraftHeroThreadKey, setDockedDraftHeroThreadKey] = useState<string | null>(null);
  const draftHeroDockRequested =
    activeThreadKey !== null && dockedDraftHeroThreadKey === activeThreadKey;
  const signInStanding = useMateSignIn(
    openingMate.kind === "mate" ? openingMate.mate.projectId : undefined,
  );
  // The Mates whose sign-in waits on the reader: theirs has no effort or access to choose yet.
  const matesSigningIn = useProjection(
    matesWaitingForSignIn,
    admissionSignersOrgId === null || zeropsViewerSubject === undefined
      ? null
      : { orgId: admissionSignersOrgId, viewer: zeropsViewerSubject },
    NO_MATES_SIGNING_IN,
  );
  const mateSignIn = timelineEntries.length === 0 && mateSignInNeeded(signInStanding);
  const queuedMessages = useQueuedMessages(activeThreadKey ?? "");
  const isDraftHeroState =
    !mateSignIn &&
    resolveDraftHeroState({
      isLocalDraftThread,
      hasTimelineEntries: timelineEntries.length > 0,
      hasQueuedMessages: queuedMessages.length > 0,
      isWorking,
      draftHeroDockRequested,
      backgroundSubmissionPending,
    });
  const [
    attachDraftHeroTransitionGroupRef,
    attachDraftHeroComposerAnchorRef,
    captureDraftHeroComposerRect,
  ] = useDraftHeroLayoutTransition(isDraftHeroState, !mateSignIn);

  const gitCwd = activeProject
    ? conversationCodeFolder({
        workspaceRoot: activeProject.workspaceRoot,
        leases: activeThread?.leases,
        worktreePath: activeThread?.worktreePath ?? null,
      })
    : null;
  // A Mate's new terminal starts in its code checkout, never its bare workspace (`terminalStartCwd`).
  // A new terminal waits for the checkouts and the terminals' list (`withTerminalCwd`), as long as
  // `useMateRepositories` and `useTerminalsListed` let it.
  const mateLeases = useThreadLeases(activeProject ? environmentId : null, activeThread?.leases);
  const mateRepositories = useMateRepositories(
    activeProject && terminalReads.checkouts ? environmentId : null,
    mateLeases,
  );
  const terminalOpenCwd = activeProject
    ? terminalStartCwd({
        launchCwd: null,
        workspaceRoot: activeProject.workspaceRoot,
        leases: activeThread?.leases,
        worktreePath: activeThread?.worktreePath ?? null,
        repositories: terminalReads.checkouts ? mateRepositories : null,
      })
    : null;
  // A waiting open, for the conversation it was asked in.
  const pendingTerminalOpen = useRef<{
    readonly threadKey: string | null;
    readonly open: (cwd: string) => void;
  } | null>(null);
  // A waiting open names its terminal from the list as it stands when it runs.
  const allocatableTerminalIdsRef = useRef(allocatableActiveTerminalIds);
  useLayoutEffect(() => {
    allocatableTerminalIdsRef.current = allocatableActiveTerminalIds;
  }, [allocatableActiveTerminalIds]);
  const withTerminalCwd = useCallback(
    (open: (cwd: string) => void) => {
      if (terminalOpenCwd !== null && terminalsListed) {
        open(terminalOpenCwd);
        return;
      }
      pendingTerminalOpen.current = { threadKey: activeThreadKey, open };
      setTerminalAsked(true);
    },
    [activeThreadKey, terminalOpenCwd, terminalsListed],
  );
  useEffect(() => {
    const pending = pendingTerminalOpen.current;
    if (pending === null || terminalOpenCwd === null || !terminalsListed) return;
    pendingTerminalOpen.current = null;
    // An open asked for in another conversation is not this one's.
    if (pending.threadKey === activeThreadKey) pending.open(terminalOpenCwd);
  }, [activeThreadKey, terminalOpenCwd, terminalsListed]);
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const availableEditors = useAtomValue(primaryServerAvailableEditorsAtom);
  const manualCompactionProviderAvailable = useMemo(
    () =>
      hasAvailableCompactionProvider({
        providers: providerInstanceEntries,
        driverKind: selectedProvider,
        instanceId: activeProviderInstanceId,
        lockedInstanceId: threadDriver
          ? (activeThread?.session?.providerInstanceId ??
            activeThread?.modelSelection.instanceId ??
            null)
          : null,
      }),
    [
      activeProviderInstanceId,
      activeThread?.modelSelection.instanceId,
      activeThread?.session?.providerInstanceId,
      threadDriver,
      providerInstanceEntries,
      selectedProvider,
    ],
  );
  const engineCards = useEngineRunCards(activeThreadRef);
  const engineRuns = useMemo(
    () => Object.values(engineCards).flatMap((card) => card.runs),
    [engineCards],
  );
  const mateStandUp = useMateStandUp({
    environmentId: activeThreadEnvironmentId,
    threadRef: isServerThread ? activeThreadRef : null,
    messageCount: activeThread?.messages.length ?? 0,
    runs: engineRuns,
    // Held while it is read again (a reload): a conversation with messages gives the composer back
    // at once, and its room with it, rather than when the read settles and the end moves.
    live: threadSyncPhase === null,
  });
  // Whose Mate it is, as HQ records it: a colleague's is read along, never written to.
  const mateStanding = useZeropsMateStanding(
    admissionMate.kind === "mate" ? admissionMate.mate : undefined,
  );
  const pageMateName = admissionMate.kind === "mate" ? admissionMate.mate.name : undefined;
  const admissionOwner =
    zeropsViewerSubject === undefined
      ? undefined
      : zeropsMateOwnerOf(admissionPeople?.owner, zeropsViewerSubject);
  // The watcher's foot line and the empty stage read one answer.
  const { write: offeredWrite, ownerName: foreignOwnerName } = arrivalOffer(
    conversationOffers,
    admissionOwner,
  );
  const stageOffer = useMemo(
    () => ({ write: offeredWrite, ownerName: foreignOwnerName }),
    [offeredWrite, foreignOwnerName],
  );
  const wordsBack = useProjection(
    engineWordsBack,
    activeThreadRef === null
      ? null
      : { environmentId: activeThreadRef.environmentId, conversationId: activeThreadRef.threadId },
    NO_WORDS_BACK,
  );
  // Since when the engine summarises the earlier conversation on its own: the timeline says so.
  const compactingSince = useProjection(
    engineCompacting,
    activeThreadRef === null
      ? null
      : { environmentId: activeThreadRef.environmentId, conversationId: activeThreadRef.threadId },
    NOT_COMPACTING,
  );
  // The engine answers a send before admission does: a message sent from here that admission
  // then refused goes back into the composer once nothing else is there. A message taken back from
  // here (Take it back, or the Stop that takes back the words still waiting) goes back after
  // whatever is there, oldest first, into its conversation's draft with what it carried
  // (`putWordsBack`).
  // Read again once a send is marked: its refusal can be here before its answer is.
  const [newestTaken, setNewestTaken] = useState<string | null>(null);
  // Messages a Stop left unread that the person sends again: their words, once back, are sent.
  const sendAgainRef = useRef(new Set<string>());
  const conversationKey =
    activeThreadRef === null
      ? null
      : `${activeThreadRef.environmentId}:${activeThreadRef.threadId}`;
  // A refused message's words leave the composer once a Try again says them, or they would be sent
  // twice; its mark goes back, so a try refused too brings them again.
  const keepsWordsBack =
    activeEnvironment?.serverConfig?.environment.capabilities.wordsBack === true;
  /** Asks the Mate for returned words: it gives them to one composer. */
  const takeWords = useCallback(
    ({ runId, itemId }: EngineWordsBack): Promise<WordsTaken> | void => {
      if (!keepsWordsBack || runId === undefined || itemId === undefined) return;
      if (activeThreadRef === null) return;
      return withdrawMessage({
        environmentId: activeThreadRef.environmentId,
        input: { threadId: activeThreadRef.threadId, runId, itemId },
      }).then(wordsTaken);
    },
    [activeThreadRef, keepsWordsBack, withdrawMessage],
  );
  // A take whose answer never came, before a reload or a lost connection: the Mate says what became
  // of it, once it is there to ask and whenever the conversation's returned words move.
  const mateHeard = activeEnvironment?.serverConfig != null && mateAwayWords === null;
  useEffect(() => {
    if (!mateHeard || activeThreadRef === null || conversationKey === null) return;
    const { environmentId, threadId } = activeThreadRef;
    takeBacks.settle(
      conversationKey,
      ({ runId, itemId, commandId }) =>
        withdrawMessage({
          environmentId,
          input: { threadId, runId, itemId, commandId },
        }).then(wordsTaken),
      setNewestTaken,
    );
  }, [activeThreadRef, conversationKey, mateHeard, withdrawMessage, wordsBack]);
  const wordsBackSeen = useRef({ conversationKey, wordsBack });
  /** Words another composer has left this one's draft again. */
  const wordsLeftBox = useCallback(
    (prompt: string) => {
      if (wordsBackSeen.current.conversationKey !== conversationKey) return;
      composerRef.current?.resetCursorState({
        cursor: collapseExpandedComposerCursor(prompt, prompt.length),
        prompt,
        detectTrigger: false,
      });
    },
    [composerRef, conversationKey],
  );
  useLayoutEffect(() => {
    const before = wordsBackSeen.current;
    wordsBackSeen.current = { conversationKey, wordsBack };
    if (conversationKey === null || before.conversationKey !== conversationKey) return;
    const taken = takenUpSince(before.wordsBack, wordsBack);
    if (taken.length === 0) return;
    letWordsGo(conversationKey, taken);
    if (!takeWordsOut(composerDraftTarget, taken)) return;
    for (const { messageId, sentId } of taken) sentIn(conversationKey).add(sentId ?? messageId);
    const prompt =
      useComposerDraftStore.getState().getComposerDraft(composerDraftTarget)?.prompt ?? "";
    composerRef.current?.resetCursorState({
      cursor: collapseExpandedComposerCursor(prompt, prompt.length),
      prompt,
      detectTrigger: false,
    });
  }, [composerDraftTarget, composerRef, conversationKey, wordsBack]);
  /** Puts words after what the box holds; it has them once storage does (`composerWordsKept`). */
  const putInBox = useCallback(
    (
      items: ReadonlyArray<EngineWordsBack>,
      aim?: EngineWordsBack["about"] | null,
      sendAgain = false,
    ) => {
      if (activeThreadRef === null || conversationKey === null) return "";
      const prompt = putWordsBack({
        target: composerDraftTarget,
        environmentId: activeThreadRef.environmentId,
        messages: items,
        ...(aim === undefined ? {} : { aim }),
      });
      composerRef.current?.resetCursorState({
        cursor: collapseExpandedComposerCursor(prompt, prompt.length),
        prompt,
        detectTrigger: true,
      });
      keepWordsUntilStored(
        items.map((back) => ({
          target: composerDraftTarget,
          conversationKey,
          back,
          take: () => takeWords(back),
          onGone: wordsLeftBox,
          ...(sendAgain ? { sendAgain: { threadRef: activeThreadRef, prompt } } : {}),
        })),
      );
      return prompt;
    },
    [activeThreadRef, composerDraftTarget, composerRef, conversationKey, takeWords, wordsLeftBox],
  );
  // Before paint: the bubble that leaves and the words that arrive in the composer are one frame.
  useLayoutEffect(() => {
    if (activeThreadRef === null || conversationKey === null) return;
    resumeWordsInBox({
      target: composerDraftTarget,
      environmentId: activeThreadRef.environmentId,
      conversationKey,
      back: wordsBack,
      take: takeWords,
      onGone: wordsLeftBox,
      offers: keepsWordsBack,
    });
    followWordsInBox(conversationKey, wordsBack);
    const composerHeld =
      composerHasPrompt || composerHasNonPromptContent || promptRef.current.length > 0;
    const here = wordsBackHere({
      composerHolds: composerHeld,
      composerAimed: composerDrafts().getComposerAim(composerDraftTarget) !== undefined,
      back: wordsBack,
      takenBackHere: takenBackIn(conversationKey),
      sentHere: sentIn(conversationKey),
      offers: keepsWordsBack,
    });
    if (here === null) return;
    // The send it began is over: its message is gone, so nothing will acknowledge it.
    if (here.withdrawn) resetLocalDispatch();
    const prompt = putInBox(here.items, here.aim);
    // Send again: the composer sends them as its own (it waits while their pictures are read);
    // with other words already there it leaves them all for the person to send.
    const again = here.items.filter((item) => sendAgainRef.current.delete(item.messageId));
    if (again.length > 0 && !composerHeld && again.length === here.items.length)
      composerDrafts().requestSend(activeThreadRef, prompt);
  }, [
    activeThreadRef,
    composerDraftTarget,
    composerHasNonPromptContent,
    composerHasPrompt,
    conversationKey,
    keepsWordsBack,
    newestRecovered,
    newestTaken,
    putInBox,
    takeWords,
    wordsBack,
    wordsLeftBox,
    resetLocalDispatch,
  ]);
  const admission = agentAdmission({
    ...access,
    instanceId: activeProviderInstanceId ?? activeThread?.modelSelection.instanceId,
    read: zeropsAgentAuthRead,
    standUpHolds: mateStandUp.holdsComposer,
    // Words still read are no empty conversation.
    empty: isServerThread && !threadDetailLoading && (activeThread?.messages.length ?? 0) === 0,
    refusalSource:
      localServerError !== null
        ? localServerErrorsByThreadKey[routeThreadKey]?.refusalSource
        : localDraftError !== null
          ? localDraftErrorsByDraftId[draftId ?? ""]?.refusalSource
          : engineRunRefusal(engineRuns),
    providers: serverConfig?.providers ?? EMPTY_PROVIDERS,
    // It runs on the organization's key: no sign-in, and with no agent to run, it says so.
    automated: automatedHere,
    mateSignIn: signInStanding,
  });
  const colleagueReadOnly = conversationReadOnly({
    mateName: admissionMate.kind === "mate" ? admissionMate.mate.name : "This Mate",
    owner: admissionOwner,
    readOnly: admission.readOnly,
    reason: admission.sendBlockReason,
  });
  const readAlong = watching || colleagueReadOnly !== null;
  // The vault values that wait on the reader here: the pointer over the composer names them, and
  // the conversation's end keeps its room while one waits (`WAITING_POINTER_ROOM`).
  const waitingCards = useWaitingCards({
    threadKey: routeThreadKey,
    activities: threadActivities,
    answers: !readAlong,
  });
  const waitingPointerRoom =
    admissionMate.kind === "mate" && !isDraftHeroState && waitingCards.length > 0
      ? WAITING_POINTER_ROOM
      : 0;
  // Who a waiting helper waits on, for every helpers line, record and card: a watcher reads
  // the owner, or "a person" on an automated Mate.
  const helpersWaitOn = readAlong
    ? automatedHere
      ? "a person"
      : (foreignOwnerName ?? "a person")
    : null;
  const readAlongRoom = nextReadAlongRoom(readAlongRoomState, {
    threadKey: routeThreadKey,
    turnId: activeLatestTurn?.turnId ?? null,
    pendingHeight:
      admission.footer === "held" && (activeThread?.messages.length ?? 0) > 0
        ? composerOverlayHeight
        : 0,
    readAlong,
  });
  // Kept as it is derived, in the render that derived it: kept after the commit, every switch drew
  // the conversation a second time in its first frame to store a room nobody had asked for.
  if (readAlongRoom !== readAlongRoomState) setReadAlongRoom(readAlongRoom);
  const rememberedInset = rememberedTimelineInset(routeThreadKey);
  const timelineInsetMeasured = composerOverlaySettledFor === routeThreadKey;
  const timelineInsetEnd =
    composerOverlaySettledFor === routeThreadKey
      ? Math.max(composerOverlayHeight, readAlongRoom.heldHeight)
      : (rememberedInset ?? Math.max(composerOverlayHeight, readAlongRoom.heldHeight));

  const activeThreadWorktreePath = activeThread?.worktreePath ?? null;
  const activeTerminalLaunchContext =
    terminalUiLaunchContext?.threadId === activeThreadId ? terminalUiLaunchContext : null;
  const terminalShortcutLabelOptions = useMemo(
    () => ({
      context: {
        terminalFocus: true,
        terminalOpen: Boolean(terminalUiState.terminalOpen),
      },
    }),
    [terminalUiState.terminalOpen],
  );
  const splitTerminalShortcutLabel = useMemo(
    () => shortcutLabelForCommand(keybindings, "terminal.split", terminalShortcutLabelOptions),
    [keybindings, terminalShortcutLabelOptions],
  );
  const splitTerminalVerticalShortcutLabel = useMemo(
    () =>
      shortcutLabelForCommand(keybindings, "terminal.splitVertical", terminalShortcutLabelOptions),
    [keybindings, terminalShortcutLabelOptions],
  );
  const newTerminalShortcutLabel = useMemo(
    () => shortcutLabelForCommand(keybindings, "terminal.new", terminalShortcutLabelOptions),
    [keybindings, terminalShortcutLabelOptions],
  );
  const closeTerminalShortcutLabel = useMemo(
    () => shortcutLabelForCommand(keybindings, "terminal.close", terminalShortcutLabelOptions),
    [keybindings, terminalShortcutLabelOptions],
  );
  // The diff shortcut opens Code, and closes it from there.
  const onToggleDiff = useCallback(() => {
    // A Chief's panel offers no Code (`rightPanelKinds.ts`): its shortcut opens none either.
    if (!isServerThread || chiefConversation || !activeThreadRef) {
      return;
    }
    if (codeOpen) {
      useRightPanelStore.getState().toggle(activeThreadRef, "git");
      return;
    }
    useRightPanelStore.getState().open(activeThreadRef, "git");
  }, [activeThreadRef, chiefConversation, codeOpen, isServerThread]);

  const activeTerminalGroup =
    terminalUiState.terminalGroups.find(
      (group) => group.id === terminalUiState.activeTerminalGroupId,
    ) ??
    terminalUiState.terminalGroups.find((group) =>
      group.terminalIds.includes(terminalUiState.activeTerminalId),
    ) ??
    null;
  const hasReachedSplitLimit =
    (activeTerminalGroup?.terminalIds.length ?? 0) >= MAX_TERMINALS_PER_GROUP;
  const setThreadError = useCallback(
    (targetThreadId: ThreadId | null, error: string | null, refusalSource?: AgentRefusalSource) => {
      if (!targetThreadId) return;
      const nextError = sanitizeThreadErrorMessage(error);
      const nextEntry: LocalThreadErrorEntry = {
        message: nextError,
        at: Date.now(),
        after: activeServerNewestTurnRef.current,
        refusalSource,
      };
      if (
        shouldWriteThreadErrorToCurrentServerThread({
          activeServerThread,
          routeThreadRef,
          targetThreadId,
        })
      ) {
        setLocalServerErrorsByThreadKey((existing) => {
          if (threadErrorEntryUnchanged(existing[routeThreadKey], nextEntry)) {
            return existing;
          }
          return {
            ...existing,
            [routeThreadKey]: nextEntry,
          };
        });
        return;
      }
      const localDraftErrorKey = draftId ?? targetThreadId;
      setLocalDraftErrorsByDraftId((existing) => {
        if (threadErrorEntryUnchanged(existing[localDraftErrorKey], nextEntry)) {
          return existing;
        }
        return {
          ...existing,
          [localDraftErrorKey]: nextEntry,
        };
      });
    },
    [activeServerThread, draftId, routeThreadKey, routeThreadRef],
  );
  // Words a reload put back into the composer: their Mate said why they did not go.
  const sayRecoveredBack = useEffectEvent((why: string) => {
    setThreadError(routeThreadRef.threadId, why);
  });
  useEffect(() => {
    if (recoveredBack !== null) sayRecoveredBack(recoveredBack.why);
  }, [recoveredBack]);

  // `afterTurn`: work its turn left runs on (set below, once the view knows it): a Stop then
  // needs no running turn.
  // `away`: the Mate is out of reach, so no Stop would reach it, by button or by key.
  const away = mateAwayWords !== null;
  const interruptContextRef = useRef({
    activeThread,
    phase,
    setThreadError,
    afterTurn: false,
    away,
  });
  interruptContextRef.current = { activeThread, phase, setThreadError, afterTurn: false, away };
  // The one Stop (`useStopConversation`): the turn and everything it started — its helpers, its
  // shells, the work it left running after it — whichever control or key pressed it.
  const stopConversation = useStopConversation();
  const keepsBackRef = useRef(keepsWordsBack);
  keepsBackRef.current = keepsWordsBack;
  const onInterrupt = useCallback(async () => {
    const { activeThread, phase, setThreadError, afterTurn, away } = interruptContextRef.current;
    if (!activeThread || away) return false;
    if (!afterTurn && buildRunningThreadTurnInterruptInput(activeThread, phase) === null)
      return false;
    // The engine's Stop takes back the person's words still waiting behind the turn: they come
    // back here as the engine says so.
    const takenBack = takenBackIn(`${activeThread.environmentId}:${activeThread.id}`);
    const waiting: Array<string> = [];
    const asked: Array<string> = [];
    for (const message of activeThread.messages) {
      const { heldRunId, queued } = message as {
        readonly heldRunId?: string;
        readonly queued?: true;
      };
      // One whose session still opens is the turn the Stop ends, not words behind it: a Mate that
      // keeps words gives it back all the same.
      if (heldRunId === undefined || (queued !== true && !keepsBackRef.current)) continue;
      takenBack.add(message.id);
      asked.push(message.id);
      if (queued === true) waiting.push(heldRunId);
    }
    const answer = await stopConversation({
      environmentId: activeThread.environmentId,
      threadId: activeThread.id,
      turnId: activeThread.latestTurn?.turnId ?? null,
      turnOver: afterTurn,
      waiting,
    });
    if (answer.kind === "refused") {
      for (const messageId of asked) takenBack.delete(messageId);
      setThreadError(activeThread.id, answer.reason);
    }
    return answer.kind === "taken";
  }, [stopConversation]);
  /**
   * Take it back: the message no agent has yet ends unsent and its words come back to the composer
   * (`engineWordsBack`). Once an agent has it the engine refuses, and nothing is stopped: the
   * message is its turn's now, and the refusal says so.
   */
  const onWithdrawHeldMessage = async (messageId: string, runId: string) => {
    if (!activeThread) return;
    const takenBack = takenBackIn(`${activeThread.environmentId}:${activeThread.id}`);
    takenBack.add(messageId);
    const result = await withdrawMessage({
      environmentId: activeThread.environmentId,
      input: { threadId: activeThread.id, runId },
    });
    if (result._tag === "Failure") {
      takenBack.delete(messageId);
      if (!isAtomCommandInterrupted(result))
        setThreadError(
          activeThread.id,
          failureWords(squashAtomCommandFailure(result), "Taking it back failed."),
        );
    }
  };
  /**
   * A message the person's Stop left unread: Take it back gives its words back to the composer
   * (`engineWordsBack`); Send again does too, and then sends them as the composer's own send,
   * when the composer held nothing else. Either way it goes from where it stood.
   */
  const onTakeBackStopped = async (
    messageId: string,
    runId: string,
    itemId: string,
    again: boolean,
  ) => {
    if (!activeThread) return;
    const { environmentId, id: threadId } = activeThread;
    const said = await takeBacks.press(
      `${environmentId}:${threadId}`,
      { messageId, runId, itemId },
      async ({ commandId }) => {
        const result = await withdrawMessage({
          environmentId,
          input: { threadId, runId, itemId, commandId },
        });
        if (result._tag === "Failure")
          setThreadError(threadId, again ? "Sending it again failed." : "Taking it back failed.");
        return wordsTaken(result);
      },
    );
    if (said !== "taken") return;
    // With no answer heard they come where the Mate says so, and are never sent unasked.
    if (again) sendAgainRef.current.add(messageId);
    setNewestTaken(messageId);
  };
  /**
   * Sends again a message its agent did not get, or may not have: a new message with its words,
   * pictures and aim, sent as the composer's own. With other words in the box it only joins them,
   * and the person sends them all. The one it repeats stays where it is, with what is known of it.
   * Words their Mate keeps go the offer's way, and are sent once it gave them to this box
   * (`sendAgainBy`, as the button reads it).
   */
  const onSendMessageAgain = (message: ChatMessage) => {
    if (activeThreadRef === null) return;
    const { by, back } = sendAgainBy(message, sendAgainFrom);
    if (by === "none" || by === "waits") return;
    const inBox = promptRef.current;
    if (by === "box" || (message.text.length > 0 && inBox.includes(message.text)))
      return focusComposer();
    const composerHeld = composerHasPrompt || composerHasNonPromptContent || inBox.length > 0;
    if (back !== undefined) {
      putOfferInBox([back], !composerHeld);
      if (composerHeld) focusComposer();
      return;
    }
    const prompt = putWordsBack({
      target: composerDraftTarget,
      environmentId: activeThreadRef.environmentId,
      messages: [
        {
          text: message.text,
          attachments: (message.attachments ?? []).filter(isStoredAttachment),
          ...(message.forBoard === true ? { forBoard: true as const } : {}),
        },
      ],
      ...(composerHeld ? {} : { aim: message.about ?? null }),
    });
    composerRef.current?.resetCursorState({
      cursor: collapseExpandedComposerCursor(prompt, prompt.length),
      prompt,
      detectTrigger: true,
    });
    if (composerHeld) focusComposer();
    else composerDrafts().requestSend(activeThreadRef, prompt);
  };
  const canInterruptRunningThread =
    buildRunningThreadTurnInterruptInput(activeThread, phase) !== null;

  // Behind a panel at full width the conversation is not seen: the keys stay with the panel, where
  // a design's letters are its tools. What wants the composer there gives the panel up first.
  const focusComposer = useCallback(() => {
    if (!rightPanelMaximized) composerRef.current?.focusAtEnd();
  }, [composerRef, rightPanelMaximized]);
  const scheduleComposerFocus = useCallback(() => {
    window.requestAnimationFrame(() => {
      focusComposer();
    });
  }, [focusComposer]);
  const addTerminalContextToDraft = useCallback(
    (selection: TerminalContextSelection) => {
      composerRef.current?.addTerminalContext(selection);
    },
    [composerRef],
  );
  const setTerminalOpen = useCallback(
    (open: boolean) => {
      if (!activeThreadRef) return;
      storeSetTerminalOpen(activeThreadRef, open);
    },
    [activeThreadRef, storeSetTerminalOpen],
  );
  const toggleTerminalVisibility = useCallback(() => {
    if (!activeThreadRef) return;
    const nextOpen = !terminalUiState.terminalOpen;
    if (nextOpen && terminalUiState.terminalIds.length === 0) {
      if (!activeThreadId || !activeProject) {
        return;
      }
      withTerminalCwd((cwdForOpen) => {
        if (!cwdForOpen) {
          return;
        }
        const terminalId = nextTerminalId(allocatableTerminalIdsRef.current);
        storeEnsureTerminal(activeThreadRef, terminalId, { open: true });
        void openTerminal({
          environmentId,
          input: {
            threadId: activeThreadId,
            terminalId,
            cwd: cwdForOpen,
            ...(activeThreadWorktreePath != null ? { worktreePath: activeThreadWorktreePath } : {}),
            env: projectScriptRuntimeEnv({
              project: { cwd: activeProject.workspaceRoot },
              worktreePath: activeThreadWorktreePath,
            }),
          },
        });
      });
      return;
    }
    setTerminalOpen(nextOpen);
  }, [
    activeProject,
    activeThreadId,
    activeThreadRef,
    activeThreadWorktreePath,
    allocatableActiveTerminalIds,
    environmentId,
    withTerminalCwd,
    openTerminal,
    setTerminalOpen,
    storeEnsureTerminal,
    terminalUiState.terminalIds.length,
    terminalUiState.terminalOpen,
  ]);
  const splitTerminal = useCallback(
    (direction: "horizontal" | "vertical" = "horizontal") => {
      if (!activeThreadRef || hasReachedSplitLimit || !activeThreadId || !activeProject) {
        return;
      }
      withTerminalCwd((cwdForOpen) => {
        if (!cwdForOpen) {
          return;
        }
        const terminalId = nextTerminalId(allocatableTerminalIdsRef.current);
        if (direction === "vertical") {
          storeSplitTerminalVertical(activeThreadRef, terminalId);
        } else {
          storeSplitTerminal(activeThreadRef, terminalId);
        }
        setTerminalFocusRequestId((value) => value + 1);
        void openTerminal({
          environmentId,
          input: {
            threadId: activeThreadId,
            terminalId,
            cwd: cwdForOpen,
            ...(activeThreadWorktreePath != null ? { worktreePath: activeThreadWorktreePath } : {}),
            env: projectScriptRuntimeEnv({
              project: { cwd: activeProject.workspaceRoot },
              worktreePath: activeThreadWorktreePath,
            }),
          },
        });
      });
    },
    [
      activeProject,
      activeThreadId,
      allocatableActiveTerminalIds,
      activeThreadRef,
      openTerminal,
      activeThreadWorktreePath,
      environmentId,
      withTerminalCwd,
      hasReachedSplitLimit,
      storeSplitTerminal,
      storeSplitTerminalVertical,
    ],
  );
  const createNewTerminal = useCallback(() => {
    if (!activeThreadRef || !activeThreadId || !activeProject) {
      return;
    }
    withTerminalCwd((cwdForOpen) => {
      if (!cwdForOpen) {
        return;
      }
      const terminalId = nextTerminalId(allocatableTerminalIdsRef.current);
      storeNewTerminal(activeThreadRef, terminalId);
      setTerminalFocusRequestId((value) => value + 1);
      void openTerminal({
        environmentId,
        input: {
          threadId: activeThreadId,
          terminalId,
          cwd: cwdForOpen,
          ...(activeThreadWorktreePath != null ? { worktreePath: activeThreadWorktreePath } : {}),
          env: projectScriptRuntimeEnv({
            project: { cwd: activeProject.workspaceRoot },
            worktreePath: activeThreadWorktreePath,
          }),
        },
      });
    });
  }, [
    activeProject,
    activeThreadId,
    allocatableActiveTerminalIds,
    activeThreadRef,
    openTerminal,
    activeThreadWorktreePath,
    environmentId,
    withTerminalCwd,
    storeNewTerminal,
  ]);
  const closeTerminal = useCallback(
    (terminalId: string) => {
      if (!activeThreadId || !activeThreadRef) return;
      const fallbackExitWrite = () =>
        writeTerminal({
          environmentId,
          input: { threadId: activeThreadId, terminalId, data: "exit\n" },
        });
      void (async () => {
        const closeResult = await closeTerminalMutation({
          environmentId,
          input: {
            threadId: activeThreadId,
            terminalId,
            deleteHistory: true,
          },
        });
        if (closeResult._tag === "Failure" && !isAtomCommandInterrupted(closeResult)) {
          await fallbackExitWrite();
        }
      })();
      storeCloseTerminal(activeThreadRef, terminalId);
      setTerminalFocusRequestId((value) => value + 1);
    },
    [
      activeThreadId,
      activeThreadRef,
      closeTerminalMutation,
      environmentId,
      storeCloseTerminal,
      writeTerminal,
    ],
  );
  const runProjectScript = useCallback(
    async (
      script: ProjectScript,
      options?: {
        cwd?: string;
        env?: Record<string, string>;
        worktreePath?: string | null;
        preferNewTerminal?: boolean;
        rememberAsLastInvoked?: boolean;
      },
    ) => {
      if (!activeThreadId || !activeProject || !activeThread) return;
      if (options?.rememberAsLastInvoked !== false) {
        setLastInvokedScriptByProjectId((current) => {
          if (current[activeProject.id] === script.id) return current;
          return { ...current, [activeProject.id]: script.id };
        });
      }
      const targetCwd = options?.cwd ?? gitCwd ?? activeProject.workspaceRoot;
      const baseTerminalId =
        terminalUiState.activeTerminalId || activeKnownTerminalIds[0] || DEFAULT_THREAD_TERMINAL_ID;
      const isBaseTerminalBusy = runningTerminalIds.includes(baseTerminalId);
      const wantsNewTerminal = Boolean(options?.preferNewTerminal) || isBaseTerminalBusy;
      const shouldCreateNewTerminal = wantsNewTerminal;
      const targetWorktreePath = options?.worktreePath ?? activeThread.worktreePath ?? null;

      setTerminalUiLaunchContext({
        threadId: activeThreadId,
        cwd: targetCwd,
        worktreePath: targetWorktreePath,
      });
      setTerminalOpen(true);
      if (!activeThreadRef) {
        return;
      }
      setTerminalFocusRequestId((value) => value + 1);

      const runtimeEnv = projectScriptRuntimeEnv({
        project: {
          cwd: activeProject.workspaceRoot,
        },
        worktreePath: targetWorktreePath,
        ...(options?.env ? { extraEnv: options.env } : {}),
      });
      const targetTerminalId = shouldCreateNewTerminal
        ? nextTerminalId(allocatableActiveTerminalIds)
        : baseTerminalId;
      const openTerminalInput: TerminalOpenInput = shouldCreateNewTerminal
        ? {
            threadId: activeThreadId,
            terminalId: targetTerminalId,
            cwd: targetCwd,
            ...(targetWorktreePath !== null ? { worktreePath: targetWorktreePath } : {}),
            env: runtimeEnv,
            cols: SCRIPT_TERMINAL_COLS,
            rows: SCRIPT_TERMINAL_ROWS,
          }
        : {
            threadId: activeThreadId,
            terminalId: targetTerminalId,
            cwd: targetCwd,
            ...(targetWorktreePath !== null ? { worktreePath: targetWorktreePath } : {}),
            env: runtimeEnv,
          };

      if (shouldCreateNewTerminal) {
        storeNewTerminal(activeThreadRef, targetTerminalId);
      } else {
        storeSetActiveTerminal(activeThreadRef, targetTerminalId);
      }

      const openResult = await openTerminal({ environmentId, input: openTerminalInput });
      if (openResult._tag === "Failure") {
        if (!isAtomCommandInterrupted(openResult)) {
          const error = squashAtomCommandFailure(openResult);
          setThreadError(
            activeThreadId,
            failureWords(error, `Failed to run script "${script.name}".`),
          );
        }
        return;
      }

      const writeResult = await writeTerminal({
        environmentId,
        input: {
          threadId: activeThreadId,
          terminalId: targetTerminalId,
          data: `${script.command}\r`,
        },
      });
      if (writeResult._tag === "Failure" && !isAtomCommandInterrupted(writeResult)) {
        const error = squashAtomCommandFailure(writeResult);
        setThreadError(
          activeThreadId,
          failureWords(error, `Failed to run script "${script.name}".`),
        );
      }
    },
    [
      activeProject,
      activeThread,
      activeThreadId,
      activeThreadRef,
      gitCwd,
      setTerminalOpen,
      setThreadError,
      storeNewTerminal,
      storeSetActiveTerminal,
      setLastInvokedScriptByProjectId,
      environmentId,
      openTerminal,
      activeKnownTerminalIds,
      allocatableActiveTerminalIds,
      runningTerminalIds,
      terminalUiState.activeTerminalId,
      writeTerminal,
    ],
  );

  const runProjectScriptRef = useRef(runProjectScript);
  useLayoutEffect(() => {
    runProjectScriptRef.current = runProjectScript;
  }, [runProjectScript]);
  const runShellCommand = useCallback((command: string) => {
    void runProjectScriptRef.current(
      {
        id: "chat-code-block",
        name: "Chat code block",
        command,
        icon: "play",
      },
      { rememberAsLastInvoked: false },
    );
  }, []);

  const { saveProjectScript, updateProjectScript, deleteProjectScript } = useProjectScriptEditing({
    environmentId,
    environmentById,
    allProjects,
    settings,
    activeProject,
    activeProjectScripts,
  });

  const handleRuntimeModeChange = useCallback(
    (mode: RuntimeMode) => {
      if (mode === runtimeMode) return;
      setComposerDraftRuntimeMode(composerDraftTarget, mode);
      if (isLocalDraftThread) {
        setDraftThreadContext(composerDraftTarget, { runtimeMode: mode });
      }
      scheduleComposerFocus();
    },
    [
      isLocalDraftThread,
      runtimeMode,
      scheduleComposerFocus,
      composerDraftTarget,
      setComposerDraftRuntimeMode,
      setDraftThreadContext,
    ],
  );

  const openProviderSetup = useCallback(
    (instanceId: ProviderInstanceId) => {
      void navigate({
        to: "/settings/providers",
        search: { environmentId, instanceId },
      });
    },
    [environmentId, navigate],
  );
  const {
    addFilesSurface,
    addAgentsSurface,
    addDataSurface,
    addGitSurface,
    addCrewSurface,
    addVaultSurface,
    addServicesSurface,
    addPersonaSurface,
    addExpressSurface,
    addDesignSurface,
  } = useRightPanelSurfaceOpeners({ activeThreadRef, activeProject });
  // Turning Express off closes its tab; read only once the switch is known, so a reload keeps it.
  const clientSettingsHydrated = useClientSettingsHydrated();
  const expressTabOpen = rightPanelState.surfaces.some((surface) => surface.kind === "express");
  useEffect(() => {
    if (expressOn || !clientSettingsHydrated || !expressTabOpen || !activeThreadRef) return;
    useRightPanelStore.getState().closeSurface(activeThreadRef, "express");
  }, [activeThreadRef, clientSettingsHydrated, expressOn, expressTabOpen]);
  useDesignTabs(activeThreadRef);
  /**
   * A change's address at HQ a Mate wrote into its conversation opens on the
   * change's own page here. Anything this account's HQ does not own is left
   * exactly as it was.
   */
  const resolveChangeLink = useOpenZeropsChange(activeThreadRef);
  const expressDrawn = expressOn && drawnRightPanel.draws({ kind: "express" });
  // An Adobe Express design a Mate made opens in the Express tab, to continue it there.
  const resolveExpressDesign = useOpenExpressDesign(activeThreadRef, expressDrawn);
  const resolveAppLink = useCallback(
    (href: string) => resolveChangeLink(href) ?? resolveExpressDesign(href),
    [resolveChangeLink, resolveExpressDesign],
  );
  const editPictureInExpress = useEditPictureInExpress(activeThreadRef, expressDrawn);
  // A picture ask's answer: its pictures into the composer, sent with the words that say what
  // they are, after whatever the person had typed.
  const answerPictureAsk = useCallback(
    (files: File[], words: string) => {
      if (!activeThreadRef) return;
      const threadRef = activeThreadRef;
      void (async () => {
        await composerRef.current?.addDroppedFiles(files, { keepOriginal: true });
        const drafts = composerDrafts();
        const typed = drafts.getComposerDraft(threadRef)?.prompt.trim() ?? "";
        drafts.requestSend(threadRef, typed === "" ? words : `${typed}\n\n${words}`);
      })();
    },
    [activeThreadRef],
  );
  const pictureAsks = usePictureAsks(activeThreadMessages);
  const scheduleAsksSetAside = useScheduleAsksSetAside(activeThreadMessages);
  const pictureAskScope = useMemo(
    () => ({
      answers: pictureAsks.answers,
      passed: pictureAsks.passed,
      answer: activeThreadRef ? answerPictureAsk : null,
      mate: pageMateName,
    }),
    [activeThreadRef, answerPictureAsk, pageMateName, pictureAsks],
  );
  const addOverviewSurface = useCallback(() => {
    if (!activeThreadRef) return;
    useRightPanelStore.getState().open(activeThreadRef, "overview");
  }, [activeThreadRef]);
  const openDataSurface = useCallback(
    (service: string) => {
      if (!activeThreadRef) return;
      useRightPanelStore.getState().openData(activeThreadRef, service);
    },
    [activeThreadRef],
  );
  const {
    addresses: appAddresses,
    browserAddresses,
    read: appAddressesRead,
    from: appAddressesFrom,
    changes: appChanges,
    workCopies,
  } = useConversationAddresses(activeThreadRef);
  const designAppService = useMemo(
    () => soleAppService(appAddresses, appAddressesFrom),
    [appAddresses, appAddressesFrom],
  );
  // Browser opens on the address it last showed, or on the conversation's first.
  const addBrowserSurface = useCallback(() => {
    if (!activeThreadRef) return;
    useRightPanelStore.getState().open(activeThreadRef, "browser");
  }, [activeThreadRef]);
  const addComputerSurface = useCallback(() => {
    if (!activeThreadRef) return;
    useRightPanelStore.getState().open(activeThreadRef, "computer");
  }, [activeThreadRef]);
  const chromeMate =
    activeThreadEnvironmentId === null
      ? undefined
      : zeropsMateAt(zeropsMates, activeThreadEnvironmentId);
  const viewGroupId = chromeMate?.kind === "mate" ? chromeMate.mate.groupId : undefined;
  const resolveDraftAddress = useDraftAddresses(
    activeThreadRef,
    viewGroupId,
    drawnRightPanel.draws,
    appAddresses,
    zeropsThreadModel.calls,
  );
  const zeropsChrome = resolveZeropsChatChrome(activeThreadRef, {
    topology: zeropsTopology,
    mateName: activeMateKey === null ? undefined : activeMateRow.name,
  });
  // The Mate's crew: the board's tab exists only while its status says a crew
  // is, or could be, set up; its view gives the strip its crew group and a
  // crew thread its crewmate.
  // The crew, not how fresh it is: nothing here shows or acts on its freshness. A crewmate's
  // conversation reads the crew it is of: read against another of the Mate's crews, its current
  // conversation would stand as an earlier one, with no composer and no plan to accept.
  const crew = useCrewValue(activeThreadEnvironmentId, crewOfThread(activeThreadId ?? "") ?? "");
  // What this viewer may change on the crew: the answer the server's door reaches (D6).
  const crewDoor = useCrewAccess(activeThreadEnvironmentId, crew.snapshot);
  // What a crewmate held by its agent's usage limit can go on with.
  const limitOpenLogins = useCrewOpenLogins(activeThreadEnvironmentId);
  const continueCrewmateOn = useCrewContinueOn(activeThreadEnvironmentId);
  const openAgentAuthDialog = useCallback(() => {
    const item = admission.attention;
    if (item?.action === "manage-api-key" || item?.action === "settings") {
      openProviderSetup(item.instanceId as ProviderInstanceId);
    } else if (item?.agentId !== undefined) {
      if (item.action === "check-again" || item.action === "register-again") {
        if (activeThreadRef !== null)
          void checkAgentAuth({
            environmentId: activeThreadRef.environmentId,
            input: {
              agentId: item.agentId,
              ...(item.loginKey === item.agentId ? {} : { loginId: item.loginKey }),
            },
          });
      } else
        zeropsSignInDialog.openFor(
          item.agentId,
          item.loginKey === item.agentId ? undefined : item.loginKey,
        );
    } else if (activeProviderStatus !== null) openProviderSetup(activeProviderStatus.instanceId);
  }, [
    admission.attention,
    activeProviderStatus,
    activeThreadRef,
    checkAgentAuth,
    openProviderSetup,
    zeropsSignInDialog,
  ]);
  const zeropsFooter = watching ? "read-only" : admission.footer;
  // Who writes here is mostly HQ's word, in hand before the messages. Where only the Mate's agents
  // can say it, the conversation's placing waits a moment for them (`footReading`), so the composer
  // comes in with the conversation. No box stands ahead of it:
  // an empty one stood for as long as a slow Mate took to open, and went before the composer came.
  const admissionPlacement = useAgentAdmissionPlacement(admission.attention);
  const zeropsHeldDraft = useComposerDraftStore((store) =>
    zeropsFooter === "held" ? (store.getComposerDraft(composerDraftTarget)?.prompt ?? "") : "",
  );
  // A started conversation keeps its login; its admission item explains why Send waits.
  const zeropsSendBlockReason = admission.sendBlockReason;
  const zeropsArrivalHoldsComposer = admission.holdsComposer || mateSignIn;
  const activeProjectDisplayName = zeropsChrome.projectName ?? activeProject?.title;
  const composerAimed = useComposerDraftStore(
    (store) => store.getComposerAim(composerDraftTarget) !== undefined,
  );
  const mateHereName = admissionMate.kind === "mate" ? admissionMate.mate.name : null;
  const composerPlaceholders = resolveComposerPlaceholders({
    whoLivesHere: whoLivesHereKind,
    mate: mateHereName,
    zeropsAvailable: zeropsChrome.projectAvailability === "available",
    chief: chiefConversation,
    first: firstMateUnasked,
    phone: isMobileViewport,
    ...(composerAimed ? { aimed: { mate: mateHereName } } : {}),
    ...(activeThreadTask === null ? {} : { task: { mate: mateHereName } }),
  });
  const openFileSurface = useCallback(
    (relativePath: string, line?: number) => {
      if (!activeThreadRef || !activeProject) return;
      useRightPanelStore.getState().openFile(activeThreadRef, relativePath, line);
    },
    [activeProject, activeThreadRef],
  );
  // Showing a file rendered dismisses the line it was opened at, in place: the tab stays the
  // tab it is, and its reveal is gone for good, so a remount shows it rendered too.
  const activeFilePath = activeFileSurface?.relativePath ?? null;
  const settleFileReveal = useCallback(
    (revealRequestId: number) => {
      if (!activeThreadRef || activeFilePath === null) return;
      useRightPanelStore
        .getState()
        .settleFileReveal(activeThreadRef, activeFilePath, revealRequestId);
    },
    [activeFilePath, activeThreadRef],
  );
  // A path clicked in the active thread's terminal opens in its Files tab.
  const terminalFiles = useMemo(
    () => (activeProject && gitCwd ? { folder: gitCwd, open: openFileSurface } : null),
    [activeProject, gitCwd, openFileSurface],
  );
  const closePreviewPanel = useCallback(() => {
    if (activeThreadRef) {
      setMaximizedRightPanelThreadKey(null);
      useRightPanelStore.getState().close(activeThreadRef);
    }
  }, [activeThreadRef]);
  const focusHelperAsk = useCallback(() => {
    if (shouldUseRightPanelSheet) flushSync(closePreviewPanel);
    else if (rightPanelMaximized) flushSync(() => setMaximizedRightPanelThreadKey(null));
    composerRef.current?.focusAsk();
  }, [closePreviewPanel, composerRef, rightPanelMaximized, shouldUseRightPanelSheet]);
  // Written, never sent: the person reads it in the composer and sends it, the panel cleared off it
  // first as for a helper's ask.
  const askForDatabase = useCallback(() => {
    if (shouldUseRightPanelSheet) flushSync(closePreviewPanel);
    else if (rightPanelMaximized) flushSync(() => setMaximizedRightPanelThreadKey(null));
    if (composerRef.current?.insertTextAtEnd(DATABASE_ASK, { ensureLeadingBoundary: true }))
      composerRef.current.focusAtEnd();
  }, [closePreviewPanel, composerRef, rightPanelMaximized, shouldUseRightPanelSheet]);
  const addTerminalSurface = useCallback(() => {
    if (!activeThreadRef || !activeThreadId || !activeProject) return;
    if (!terminalOpens) {
      const panel = useRightPanelStore.getState();
      const standing = rightPanelState.surfaces.find((surface) => surface.kind === "terminal");
      if (standing) panel.activateSurface(activeThreadRef, standing.id);
      else panel.openTerminal(activeThreadRef, nextTerminalId(allocatableTerminalIdsRef.current));
      return;
    }
    withTerminalCwd((cwd) => {
      const terminalId = nextTerminalId(allocatableTerminalIdsRef.current);
      useRightPanelStore.getState().openTerminal(activeThreadRef, terminalId);
      setTerminalFocusRequestId((value) => value + 1);
      void openTerminal({
        environmentId: activeThreadRef.environmentId,
        input: {
          threadId: activeThreadId,
          terminalId,
          cwd,
          ...(activeThreadWorktreePath != null ? { worktreePath: activeThreadWorktreePath } : {}),
          env: projectScriptRuntimeEnv({
            project: { cwd: activeProject.workspaceRoot },
            worktreePath: activeThreadWorktreePath,
          }),
        },
      });
    });
  }, [
    activeProject,
    activeThreadId,
    activeThreadRef,
    activeThreadWorktreePath,
    allocatableActiveTerminalIds,
    rightPanelState.surfaces,
    terminalOpens,
    withTerminalCwd,
    openTerminal,
  ]);
  const splitPanelTerminal = useCallback(
    (direction: "horizontal" | "vertical" = "horizontal") => {
      if (
        !activeThreadRef ||
        !activeThreadId ||
        !activeProject ||
        activeRightPanelSurface?.kind !== "terminal" ||
        activeRightPanelSurface.terminalIds.length >= MAX_TERMINALS_PER_GROUP
      ) {
        return;
      }
      withTerminalCwd((cwd) => {
        const terminalId = nextTerminalId(allocatableTerminalIdsRef.current);
        useRightPanelStore
          .getState()
          .splitTerminal(activeThreadRef, activeRightPanelSurface.id, terminalId, direction);
        setTerminalFocusRequestId((value) => value + 1);
        void openTerminal({
          environmentId: activeThreadRef.environmentId,
          input: {
            threadId: activeThreadId,
            terminalId,
            cwd,
            ...(activeThreadWorktreePath != null ? { worktreePath: activeThreadWorktreePath } : {}),
            env: projectScriptRuntimeEnv({
              project: { cwd: activeProject.workspaceRoot },
              worktreePath: activeThreadWorktreePath,
            }),
          },
        });
      });
    },
    [
      activeProject,
      activeRightPanelSurface,
      activeThreadId,
      activeThreadRef,
      activeThreadWorktreePath,
      allocatableActiveTerminalIds,
      withTerminalCwd,
      openTerminal,
    ],
  );
  const splitPanelTerminalVertical = useCallback(() => {
    splitPanelTerminal("vertical");
  }, [splitPanelTerminal]);
  const activatePanelTerminal = useCallback(
    (terminalId: string) => {
      if (!activeThreadRef || activeRightPanelSurface?.kind !== "terminal") return;
      useRightPanelStore
        .getState()
        .activateTerminal(activeThreadRef, activeRightPanelSurface.id, terminalId);
      setTerminalFocusRequestId((value) => value + 1);
    },
    [activeRightPanelSurface, activeThreadRef],
  );
  const closePanelTerminal = useCallback(
    (terminalId: string) => {
      if (!activeThreadRef || activeRightPanelSurface?.kind !== "terminal") return;
      void closeTerminalMutation({
        environmentId: activeThreadRef.environmentId,
        input: { threadId: activeThreadRef.threadId, terminalId, deleteHistory: true },
      });
      storeCloseTerminal(activeThreadRef, terminalId);
      useRightPanelStore
        .getState()
        .closeTerminal(activeThreadRef, activeRightPanelSurface.id, terminalId);
      setTerminalFocusRequestId((value) => value + 1);
    },
    [activeRightPanelSurface, activeThreadRef, closeTerminalMutation, storeCloseTerminal],
  );
  const requestCloseTerminal = useCallback(
    (terminalId: string) => {
      const label = activeTerminalLabelsById.get(terminalId) ?? getTerminalLabel(terminalId);
      void confirmTerminalClose([label]).then((confirmed) => {
        if (confirmed) closeTerminal(terminalId);
      });
    },
    [activeTerminalLabelsById, closeTerminal],
  );
  const requestClosePanelTerminal = useCallback(
    (terminalId: string) => {
      const label = activeTerminalLabelsById.get(terminalId) ?? getTerminalLabel(terminalId);
      void confirmTerminalClose([label]).then((confirmed) => {
        if (confirmed) closePanelTerminal(terminalId);
      });
    },
    [activeTerminalLabelsById, closePanelTerminal],
  );
  const activateRightPanelSurface = useCallback(
    (surface: RightPanelSurface) => {
      if (!activeThreadRef) return;
      useRightPanelStore.getState().activateSurface(activeThreadRef, surface.id);
      if (surface.kind === "terminal") {
        setTerminalFocusRequestId((value) => value + 1);
      }
    },
    [activeThreadRef],
  );
  const toggleRightPanel = useCallback(() => {
    if (!activeThreadRef) return;
    if (panelAside) {
      useRightPanelStore.getState().setChatOverDesign(activeThreadRef, false);
      return;
    }
    if (rightPanelOpen) {
      closePreviewPanel();
      return;
    }
    useRightPanelStore.getState().toggleVisibility(activeThreadRef);
  }, [activeThreadRef, closePreviewPanel, panelAside, rightPanelOpen]);
  const toggleSheetWide = useCallback(() => {
    setMaximizedRightPanelThreadKey((threadKey) =>
      threadKey === routeThreadKey ? null : routeThreadKey,
    );
  }, [routeThreadKey]);
  const toggleRightPanelMaximized = useCallback(() => {
    if (!canMaximizeRightPanel) return;
    if (designAlone && activeThreadRef) {
      useRightPanelStore.getState().setChatOverDesign(activeThreadRef, !chatOverDesign);
      return;
    }
    setMaximizedRightPanelThreadKey((threadKey) =>
      threadKey === routeThreadKey ? null : routeThreadKey,
    );
  }, [activeThreadRef, canMaximizeRightPanel, chatOverDesign, designAlone, routeThreadKey]);
  // Adobe's editor is a desktop tool: the panel takes the room while it is open and gives back only
  // the room it took.
  const roomTaken = useRef(false);
  const takeRoomWhile = useCallback(
    (editing: boolean) => {
      if (editing) {
        if (!rightPanelOpen || maximizedRightPanelThreadKey === routeThreadKey) return;
        roomTaken.current = true;
        setMaximizedRightPanelThreadKey(routeThreadKey);
      } else if (roomTaken.current) {
        roomTaken.current = false;
        setMaximizedRightPanelThreadKey(null);
      }
    },
    [maximizedRightPanelThreadKey, rightPanelOpen, routeThreadKey],
  );
  // An ask the canvas writes is seen landing: while its design has the whole row, the conversation
  // comes back, or takes it, before the message box is focused.
  const revealConversation = useCallback(() => {
    // The sheet covers the conversation whole: it steps off, as for a helper's ask, and the
    // panel's toggle brings the design back as it was.
    if (shouldUseRightPanelSheet) flushSync(closePreviewPanel);
    else if (!designAlone) flushSync(() => setMaximizedRightPanelThreadKey(null));
    else if (activeThreadRef)
      flushSync(() => useRightPanelStore.getState().setChatOverDesign(activeThreadRef, true));
  }, [activeThreadRef, closePreviewPanel, designAlone, shouldUseRightPanelSheet]);
  // Another page in the panel ends the conversation's hold on the row: a design shown again has it.
  useEffect(() => {
    if (!designShown && chatOverDesign && activeThreadRef)
      useRightPanelStore.getState().setChatOverDesign(activeThreadRef, false);
  }, [activeThreadRef, chatOverDesign, designShown]);
  const {
    closeRightPanelSurface,
    closeOtherRightPanelSurfaces,
    closeRightPanelSurfacesToRight,
    closeAllRightPanelSurfaces,
  } = useRightPanelSurfaceClosers({
    activeThreadRef,
    rightPanelState,
    storedSurfaces: storedRightPanel.surfaces,
    terminalOpens,
    storeCloseTerminal,
    closeTerminalMutation,
    activeTerminalLabelsById,
  });
  const copyRightPanelFilePath = useCallback((relativePath: string) => {
    void writeTextToClipboard(relativePath, "path").then(
      () => {
        noticeDoor.add({
          type: "success",
          title: "Path copied",
          description: relativePath,
        });
      },
      (error) => {
        noticeDoor.add(
          noticeDoor.stacked({
            type: "error",
            title: "Failed to copy path",
            description: failureWords(error, "An error occurred."),
          }),
        );
      },
    );
  }, []);
  // Every conversation is the engine's once the account's engine is up, its record come or not.
  const engineHost = useAtomValue(mateEngineHostAtom);
  const engineConversation = engineHost !== null;
  const onWriting = useCallback(() => {
    if (activeThreadId === null) return;
    engineHost?.writing({ environmentId, conversationId: activeThreadId });
  }, [activeThreadId, engineHost, environmentId]);
  const persistThreadSettingsForNextTurn = useCallback(
    async (input: {
      threadId: ThreadId;
      createdAt: string;
      modelSelection?: ModelSelection;
      branch?: string;
      runtimeMode: RuntimeMode;
    }) => {
      if (!serverThread) {
        return AsyncResult.success(undefined);
      }

      let result: AtomCommandResult<void, unknown> = AsyncResult.success(undefined);
      // A crewmate's model is its own, set in its job (`crewRunsOn`): its chat never changes it.
      const crewmateChat = activeThreadShell?.crew != null;
      // The Mate sets the agent, model and mode in the message's own step: never set here,
      // without the message. What goes is what the person
      // changed against the conversation as shown now, so a send that waits never takes what it
      // shows for a change (`engineStartTurn`).
      const carried = engineConversation && !crewmateChat;
      const update = resolveThreadMetadataUpdateForNextTurn({
        currentModelSelection: serverThread.modelSelection,
        ...(input.modelSelection && !crewmateChat
          ? { nextModelSelection: input.modelSelection }
          : {}),
        currentBranch: serverThread.branch,
        ...(input.branch ? { nextBranch: input.branch } : {}),
      });
      const { modelSelection: carriedModel, ...branchUpdate } = carried ? (update ?? {}) : {};
      const changed = {
        ...(carriedModel === undefined ? {} : { modelSelection: carriedModel }),
        ...(carried && input.runtimeMode !== serverThread.runtimeMode
          ? { runtimeMode: input.runtimeMode }
          : {}),
      };
      // The branch is set here still: the engine refuses it.
      const metadataUpdate = !carried
        ? update
        : Object.keys(branchUpdate).length === 0
          ? null
          : branchUpdate;
      if (metadataUpdate) {
        result = mapAtomCommandResult(
          await updateThreadMetadata({
            environmentId,
            input: {
              threadId: input.threadId,
              ...metadataUpdate,
            },
          }),
          () => undefined,
        );
        if (result._tag === "Failure") {
          return mapAtomCommandResult(result, () => undefined);
        }
      }

      if (!carried && input.runtimeMode !== serverThread.runtimeMode) {
        result = mapAtomCommandResult(
          await setThreadRuntimeMode({
            environmentId,
            input: {
              threadId: input.threadId,
              runtimeMode: input.runtimeMode,
              createdAt: input.createdAt,
            },
          }),
          () => undefined,
        );
      }
      return mapAtomCommandResult(result, () =>
        Object.keys(changed).length === 0 ? undefined : changed,
      );
    },
    [
      activeThreadShell?.crew,
      engineConversation,
      environmentId,
      serverThread,
      setThreadRuntimeMode,
      updateThreadMetadata,
    ],
  );

  // Debounce *showing* the scroll-to-bottom pill so it doesn't flash during
  // thread switches. LegendList fires scroll events with isAtEnd=false while
  // initialScrollAtEnd is settling; hiding is always immediate.
  const showScrollDebouncer = useRef(
    new Debouncer(() => setShowScrollToBottom(true), { wait: 150 }),
  );
  const timelineScrollModeRef = useRef<TimelineScrollMode>(
    timelineAnchorMessageId === null ? "following-end" : "anchoring-new-turn",
  );
  // State mirror of the follow mode refs. LegendList's maintainScrollAtEnd
  // re-pins on its own (independent of the refs), so the timeline needs a
  // render-visible flag to switch it off once the user scrolls away.
  const [timelineLiveFollowEnabled, setTimelineLiveFollowEnabled] = useState(true);
  const pendingTimelineAnchorRef = useRef<MessageId | null>(null);
  const positionedTimelineAnchorRef = useRef<MessageId | null>(null);
  const settledTimelineAnchorRef = useRef<MessageId | null>(null);
  const activeTimelineAnchorIndexRef = useRef<number | null>(null);
  const anchorUserScrollGenerationRef = useRef(0);
  const cancelPositionRestoreRef = useRef<(() => void) | null>(null);
  const liveFollowUserScrollGenerationRef = useRef<number | null>(0);
  // A conversation opened follows its end, or stands where it was left, from the render that opens
  // it: set by the effect below after that commit, both states drew the whole view a second time
  // in every switch.
  const followOpenedFor = `${activeThread?.id ?? ""}\n${routeThreadKey}`;
  const [followOpened, setFollowOpened] = useState<string | null>(null);
  if (followOpened !== followOpenedFor) {
    setFollowOpened(followOpenedFor);
    const followEnd = nextTimelineFollow(true, {
      type: "opened",
      atEnd: readTimelinePosition(routeThreadKey)?.atEnd !== false,
    });
    setTimelineLiveFollowEnabled(followEnd);
    setShowScrollToBottom(!followEnd);
  }
  // Manual navigation stops live-follow without removing anchored end space.
  // Collapsing that space during a gesture clamps the viewport back to the end.
  const cancelTimelineLiveFollowForUserNavigation = useCallback(() => {
    cancelPositionRestoreRef.current?.();
    anchorUserScrollGenerationRef.current += 1;
    timelineScrollModeRef.current = "free-scrolling";
    liveFollowUserScrollGenerationRef.current = null;
    setTimelineLiveFollowEnabled(false);
    pendingTimelineAnchorRef.current = null;
    positionedTimelineAnchorRef.current = null;
    settledTimelineAnchorRef.current = null;
    activeTimelineAnchorIndexRef.current = null;
  }, []);
  const cancelTimelineLiveFollowForUserNavigationRef = useRef(
    cancelTimelineLiveFollowForUserNavigation,
  );
  useEffect(() => {
    cancelTimelineLiveFollowForUserNavigationRef.current =
      cancelTimelineLiveFollowForUserNavigation;
  }, [cancelTimelineLiveFollowForUserNavigation]);
  const getActiveTimelineTurnMetrics = useCallback(
    (list?: LegendListRef | null) => {
      const resolvedList = list ?? legendListRef.current;
      const anchorIndex = activeTimelineAnchorIndexRef.current;
      const state = resolvedList?.getState();
      if (!resolvedList || !state || anchorIndex === null) {
        return null;
      }

      return getAnchoredTurnMetrics({
        state,
        anchorIndex,
        composerOverlayHeight,
        anchorOffset: CHAT_LIST_ANCHOR_OFFSET,
      });
    },
    [composerOverlayHeight],
  );
  const timelineRealContentOverflowsViewport = useCallback(
    (list?: LegendListRef | null) => {
      const resolvedList = list ?? legendListRef.current;
      const state = resolvedList?.getState();
      if (!resolvedList || !state || state.data.length === 0) {
        return false;
      }

      const lastRowIndex = state.data.length - 1;
      const lastRowTop = state.positionAtIndex(lastRowIndex);
      const lastRowHeight = state.sizeAtIndex(lastRowIndex);
      if (
        typeof lastRowTop !== "number" ||
        typeof lastRowHeight !== "number" ||
        !Number.isFinite(lastRowTop) ||
        !Number.isFinite(lastRowHeight)
      ) {
        return false;
      }

      const realContentBottom = lastRowTop + Math.max(1, lastRowHeight);
      const visibleScrollLength = Math.max(
        0,
        (state.scrollLength ?? 0) - composerOverlayHeight - CHAT_LIST_ANCHOR_OFFSET,
      );
      return realContentBottom > visibleScrollLength;
    },
    [composerOverlayHeight],
  );
  // Live-follow stays active after send/thread-open until an actual list scroll
  // gesture opts out.
  /**
   * `sent`: the person's own message — already at the end, the view follows what it brings by the
   * list's glide (`createEndFollow`), never a cut: a queued steer moved the conversation 105 px in
   * one frame (Milo's third stress run).
   */
  const scrollToEnd = useCallback((animated = false, sent = false) => {
    cancelPositionRestoreRef.current?.();
    const following =
      sent && isAtEndRef.current && timelineScrollModeRef.current === "following-end";
    isAtEndRef.current = true;
    timelineScrollModeRef.current = "following-end";
    liveFollowUserScrollGenerationRef.current = anchorUserScrollGenerationRef.current;
    setTimelineLiveFollowEnabled(true);
    pendingTimelineAnchorRef.current = null;
    positionedTimelineAnchorRef.current = null;
    settledTimelineAnchorRef.current = null;
    activeTimelineAnchorIndexRef.current = null;
    showScrollDebouncer.current.cancel();
    setShowScrollToBottom(false);
    setTimelineAnchor(releaseChatTimelineAnchor);
    if (following) return;
    requestAnimationFrame(() => {
      // Under reduced motion the way there is a cut.
      void legendListRef.current?.scrollToEnd?.({ animated: animated && !prefersReducedMotion() });
    });
  }, []);
  /** The scroll-to-end press's way down. */
  const jumpToLatest = useCallback(() => {
    if (nextTimelineFollow(false, { type: "jump-to-latest" })) scrollToEnd(true);
  }, [scrollToEnd]);
  useLayoutEffect(() => {
    if (timelineScrollModeRef.current !== "anchoring-new-turn") {
      return;
    }

    if (
      shouldReleaseTimelineAnchorForToolActivity({
        anchorMessageId: timelineAnchorMessageId,
        liveFollowEnabled: timelineLiveFollowEnabled,
        runningTurnId: activeRunningTurnId,
        timelineEntries,
      })
    ) {
      scrollToEnd();
    }
  }, [
    activeRunningTurnId,
    scrollToEnd,
    timelineAnchorMessageId,
    timelineEntries,
    timelineLiveFollowEnabled,
  ]);
  // Off at once, not on the next render: LegendList pins the end on every
  // row that lands or grows while follow is on, and a stream lands rows every
  // few frames — a deferred off lost the person's scroll to the next one, and
  // the list jumped back to the end under them.
  const leaveTimelineFollow = useCallback(() => {
    if (
      nextTimelineFollow(
        liveFollowUserScrollGenerationRef.current === anchorUserScrollGenerationRef.current,
        { type: "left-end" },
      )
    )
      return;
    if (liveFollowUserScrollGenerationRef.current === anchorUserScrollGenerationRef.current) {
      flushSync(() => cancelTimelineLiveFollowForUserNavigationRef.current());
    } else {
      cancelTimelineLiveFollowForUserNavigationRef.current();
    }
  }, []);
  // The person came back to the end: follow again, where the list stands.
  const resumeTimelineFollow = useCallback(() => {
    isAtEndRef.current = true;
    timelineScrollModeRef.current = "following-end";
    liveFollowUserScrollGenerationRef.current = anchorUserScrollGenerationRef.current;
    setTimelineLiveFollowEnabled(true);
    // Reachable only once manual navigation has already broken follow, so
    // the anchored turn framing is over: the user scrolled back to the live
    // edge and expects the stream to stick to it again, exactly like the
    // scroll-to-bottom pill.
    setTimelineAnchor(releaseChatTimelineAnchor);
    showScrollDebouncer.current.cancel();
    setShowScrollToBottom(false);
  }, []);
  // A person's input on the list leaves the end only when it can move the
  // viewport away from it. Follow gates LegendList's maintainScrollAtEnd, so a
  // spurious leave while pinned at the end strands follow off with nothing
  // to bring it back; content that underflows the viewport can't scroll at all.
  const onTimelinePersonInput = useCallback(
    (input: TimelinePersonInput) => {
      if (input.kind !== "content-pointer") setReadAlongRoom(releaseReadAlongRoom);
      const contentScrollsUp = () => timelineRealContentOverflowsViewport();
      // The re-arm band, not the strict flag: streaming growth makes isAtEnd
      // flicker false for a frame before the follow scroll catches up.
      const viewportIsAwayFromEnd = () =>
        resolveTimelineIsAtEnd(legendListRef.current?.getState()) === false;
      switch (input.kind) {
        // Up is a leave; down far above the end comes back only through the
        // scroll it makes.
        case "wheel":
        case "key": {
          if (input.direction === "up") {
            if (contentScrollsUp()) leaveTimelineFollow();
            return;
          }
          // Down in the end band is coming back, even where the stream's
          // growth covers the move or the list stands at its hard bottom.
          const following =
            liveFollowUserScrollGenerationRef.current === anchorUserScrollGenerationRef.current;
          if (
            !following &&
            nextTimelineFollow(following, {
              type: "toward-end-input",
              inEndBand: resolveTimelineIsAtEnd(legendListRef.current?.getState()) === true,
            })
          )
            resumeTimelineFollow();
          return;
        }
        case "scrollbar":
          if (contentScrollsUp()) leaveTimelineFollow();
          return;
        // A finger's direction is not observable here, nor is a click a
        // scroll: they leave only once the list stands away from the end
        // (reading or selecting up there holds the place); the glide after a
        // short flick is told by the scroll it makes.
        case "touch-move":
        case "content-pointer":
          if (viewportIsAwayFromEnd()) leaveTimelineFollow();
          return;
      }
    },
    [leaveTimelineFollow, resumeTimelineFollow, timelineRealContentOverflowsViewport],
  );

  const onTimelineAnchorReady = useCallback((messageId: MessageId, anchorIndex: number) => {
    // Anchored-end space can be remeasured when the turn completes. Once the
    // user has scrolled away (or returned to ordinary end-following), that
    // remeasurement must not restart the send-time anchor positioning.
    if (timelineScrollModeRef.current !== "anchoring-new-turn") {
      return;
    }
    if (pendingTimelineAnchorRef.current === messageId) {
      pendingTimelineAnchorRef.current = null;
    }
    activeTimelineAnchorIndexRef.current = anchorIndex;
    if (positionedTimelineAnchorRef.current === messageId) {
      return;
    }
    positionedTimelineAnchorRef.current = messageId;
    settledTimelineAnchorRef.current = null;
    const positionAnchor = (remainingAttempts: number) => {
      requestAnimationFrame(() => {
        if (positionedTimelineAnchorRef.current !== messageId) {
          return;
        }
        const list = legendListRef.current;
        if (!list) {
          if (remainingAttempts > 0) {
            positionAnchor(remainingAttempts - 1);
          }
          return;
        }
        void list
          .scrollToIndex({
            index: anchorIndex,
            animated: !prefersReducedMotion(),
            viewPosition: 0,
            viewOffset: CHAT_LIST_ANCHOR_OFFSET,
          })
          .then(() => {
            if (positionedTimelineAnchorRef.current !== messageId) {
              return;
            }
            settledTimelineAnchorRef.current = messageId;
          });
      });
    };
    requestAnimationFrame(() => positionAnchor(12));
  }, []);

  const onIsAtEndChange = useCallback(
    (
      isAtEnd: boolean,
      scroll: {
        readonly byPerson: boolean;
        readonly direction: TimelineScrollDirection | null;
        readonly jumped?: boolean;
      },
    ) => {
      const following =
        liveFollowUserScrollGenerationRef.current === anchorUserScrollGenerationRef.current;
      const followsNext = nextTimelineFollow(following, {
        type: "position",
        atEnd: isAtEnd,
        ...scroll,
      });
      if (following && !followsNext) {
        // The person's scroll carried the list off the end with no input seen
        // first: a flick's glide, a scrollbar dragged from outside the list.
        leaveTimelineFollow();
        isAtEndRef.current = false;
        showScrollDebouncer.current.maybeExecute();
        return;
      }
      if (following) {
        showScrollDebouncer.current.cancel();
        setShowScrollToBottom(false);
        return;
      }
      const wasAtEnd = isAtEndRef.current;
      isAtEndRef.current = isAtEnd;
      if (followsNext) {
        resumeTimelineFollow();
        return;
      }
      // Still reading: the list landed at its end under the person (a card
      // below settled shorter) or moved off it as rows came; only the
      // jump-to-latest control follows what they are or are not at.
      if (wasAtEnd === isAtEnd) return;
      if (isAtEnd) {
        showScrollDebouncer.current.cancel();
        setShowScrollToBottom(false);
      } else {
        timelineScrollModeRef.current = "free-scrolling";
        liveFollowUserScrollGenerationRef.current = null;
        showScrollDebouncer.current.maybeExecute();
      }
    },
    [leaveTimelineFollow, resumeTimelineFollow],
  );

  // Anchored end space intentionally disables LegendList's normal end-follow so
  // the sent message can stay near the top. T3 only owns streaming adjustments
  // during that mode; LegendList owns ordinary end-follow everywhere else.
  useEffect(() => {
    if (!activeThread?.id) {
      return;
    }
    if (liveFollowUserScrollGenerationRef.current !== anchorUserScrollGenerationRef.current) {
      return;
    }
    if (timelineScrollModeRef.current !== "anchoring-new-turn") {
      return;
    }

    let secondFrame: number | null = null;
    const frame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => {
        if (liveFollowUserScrollGenerationRef.current !== anchorUserScrollGenerationRef.current) {
          return;
        }
        if (pendingTimelineAnchorRef.current !== null) {
          return;
        }
        if (
          positionedTimelineAnchorRef.current !== null &&
          settledTimelineAnchorRef.current !== positionedTimelineAnchorRef.current
        ) {
          return;
        }
        const list = legendListRef.current;
        if (!list) {
          return;
        }

        const metrics = getActiveTimelineTurnMetrics(list);
        if (!metrics || metrics.scrollDeltaToRevealEnd <= 1) {
          return;
        }

        const nextOffset = list.getState().scroll + metrics.scrollDeltaToRevealEnd;
        void list.scrollToOffset({ offset: nextOffset, animated: false });
      });
    });

    return () => {
      cancelAnimationFrame(frame);
      if (secondFrame !== null) {
        cancelAnimationFrame(secondFrame);
      }
    };
  }, [activeThread?.id, timelineEntries, getActiveTimelineTurnMetrics]);

  useEffect(() => {
    // A thread left mid-read reopens where the reader was; any other opens at its end: as the
    // render that opened it said (`followOpened`).
    const followEnd = timelineLiveFollowEnabled;
    isAtEndRef.current = followEnd;
    timelineScrollModeRef.current = followEnd
      ? readDraftTimelineAnchor(routeThreadKey) !== null
        ? "anchoring-new-turn"
        : "following-end"
      : "free-scrolling";
    liveFollowUserScrollGenerationRef.current = followEnd
      ? anchorUserScrollGenerationRef.current
      : null;
    pendingTimelineAnchorRef.current = null;
    positionedTimelineAnchorRef.current = null;
    settledTimelineAnchorRef.current = null;
    activeTimelineAnchorIndexRef.current = null;
    showScrollDebouncer.current.cancel();
    // activeThreadRef resets transitively with the active thread.
  }, [activeThread?.id, routeThreadKey]);

  useEffect(() => {
    if (activeThreadKey !== null) {
      rememberDraftTimelineAnchor(
        activeThreadKey,
        routeKind === "draft" ? timelineAnchorMessageId : null,
      );
    }
  }, [activeThreadKey, routeKind, timelineAnchorMessageId]);

  // The conversation whose open found no composer (its room held, or a strip): its focus waits.
  const openFocusOwedRef = useRef<string | null>(null);
  const composerShown = zeropsFooter === "composer";
  useEffect(() => {
    if (!activeThread?.id || terminalUiState.terminalOpen) return;
    if (!composerShown) {
      openFocusOwedRef.current = routeThreadKey;
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      const late = openFocusOwedRef.current === routeThreadKey;
      openFocusOwedRef.current = null;
      const active = document.activeElement;
      const focusElsewhere = active !== null && active !== document.body;
      if (!composerOpenFocus({ composerShown, late, focusElsewhere })) return;
      focusComposer();
    });
    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, [
    activeThread?.id,
    composerShown,
    focusComposer,
    routeThreadKey,
    terminalUiState.terminalOpen,
  ]);

  // Tabbing back into the app lands focus wherever it last was, often the right panel or the
  // body. Put it in the composer unless something that takes typing already holds it. The
  // drawer terminal owns keyboard input while it is open, so it opts out here; a right panel
  // terminal is a surface and is recognized by the predicate instead. Mobile is left alone so
  // returning to the app does not raise the keyboard.
  useEffect(() => {
    if (!activeThread?.id || terminalUiState.terminalOpen || isMobileViewport) return;
    let frame: number | null = null;
    // What held focus when the window was left: switching back restores it, while tabbing in
    // from the browser's toolbar lands on a new control.
    let focusedOnLeave = document.activeElement;
    const onWindowBlur = () => {
      focusedOnLeave = document.activeElement;
    };
    const onWindowFocus = () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      // The element that held focus receives it again after the window's own event, and the
      // composer ignores that same frame so a restored focus does not lift a scroll-collapsed
      // composer. Wait one more frame so this focus counts as a request to expand it.
      frame = window.requestAnimationFrame(() => {
        frame = window.requestAnimationFrame(() => {
          frame = null;
          if (
            shouldRefocusComposerOnWindowFocus(
              document.activeElement,
              document.getSelection(),
              focusedOnLeave,
            )
          ) {
            focusComposer();
          }
        });
      });
    };
    window.addEventListener("blur", onWindowBlur);
    window.addEventListener("focus", onWindowFocus);
    return () => {
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("focus", onWindowFocus);
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, [activeThread?.id, focusComposer, isMobileViewport, terminalUiState.terminalOpen]);

  useEffect(() => {
    if (!activeThread?.id) return;
    if (activeThread.messages.length === 0) {
      return;
    }
    const serverIds = new Set(activeThread.messages.map((message) => message.id));
    const removedMessages = optimisticUserMessages.filter((message) => serverIds.has(message.id));
    if (removedMessages.length === 0) {
      return;
    }
    for (const removedMessage of removedMessages) {
      const previewUrls = collectUserMessageBlobPreviewUrls(removedMessage);
      if (previewUrls.length > 0) {
        handoffAttachmentPreviews(removedMessage.id, previewUrls);
        continue;
      }
      revokeUserMessagePreviewUrls(removedMessage);
    }
    setOptimisticUserMessages((existing) =>
      existing.filter((message) => !serverIds.has(message.id)),
    );
  }, [
    activeThread?.id,
    activeThread?.messages,
    handoffAttachmentPreviews,
    optimisticUserMessages,
    setOptimisticUserMessages,
  ]);

  const closeExpandedImage = useCallback(() => {
    updateConversationOverlays((current) => ({ ...current, expandedImage: null }));
  }, [updateConversationOverlays]);

  const activeThreadBranch = activeThread?.branch ?? null;
  const activeComposerTasksProgress =
    activeLatestTurn !== null && !latestTurnSettled
      ? (activeThreadShell?.planProgress ?? null)
      : null;
  const activeComposerTaskSteps =
    activeComposerTasksProgress && activePlan && activePlan.turnId === activeLatestTurn?.turnId
      ? activePlan.steps
      : null;
  const nowMinute = useNowMinute();
  // Background work (subagent fleets, workflow runs, watch loops) can outlive
  // the turn; once it settles, the composer's Stop stops it, the only Stop.
  // It routes through the stop-everything interrupt: it kills every live
  // background task before interrupting, and works by session, so no active
  // turn is needed.
  const activeBackgroundLiveness =
    !isWorking && activeThread ? (activeThreadShell?.backgroundLiveness ?? null) : null;
  // Which background jobs the server holds live: one it does not, unreported,
  // never will report — one judgement for the band and the run cards.
  const shellTaskIds = activeThreadShell?.backgroundTaskIds;
  const shellLiveness = activeThreadShell?.backgroundLiveness ?? null;
  const shellTaskKey = shellTaskIds === undefined ? null : shellTaskIds.join("\n");
  const liveJobsNow = useMemo(
    () =>
      liveJobsOf({
        backgroundTaskIds:
          shellTaskKey === null ? undefined : shellTaskKey.split("\n").filter(Boolean),
        backgroundLiveness: shellLiveness,
        isWorking,
        engine: engineConversation,
      }),
    [shellTaskKey, shellLiveness, isWorking, engineConversation],
  );
  const liveJobs = useLiveJobs(liveJobsNow);
  // An engine conversation's cards say it from the change that ended the run; the row's word
  // comes a moment later (recheck on 0.15.41: the job's strip left at the turn's end, then came
  // back with the row's word 0.4 s later).
  const afterTurnLiveness =
    activeBackgroundLiveness ?? (!isWorking && engineWorkRunsOn(engineCards) ? "working" : null);
  const backgroundRunsOn = afterTurnLiveness !== null;
  interruptContextRef.current.afterTurn = backgroundRunsOn;
  // One Stop for every control (`conversationStop`): the composer's, the menu row's, the
  // keybinding's. "Stopping…" from the press, on every device once the Mate's row says a Stop is
  // in force; "Stopped — nothing more will change." once nothing runs; given back, with why, when
  // the Mate refused it.
  const stopKey =
    activeThread === undefined
      ? null
      : scopedThreadKey(scopeThreadRef(activeThread.environmentId, activeThread.id));
  const stopPress = useStopPress(stopKey);
  const stopNow = conversationStop({
    press: stopPress,
    stopping: activeThreadShell?.stopping === true,
    working: isWorking || backgroundRunsOn,
    turnId: activeLatestTurn?.turnId ?? null,
    turnStopped: activeLatestTurn?.state === "interrupted",
  });
  const isStopping = stopNow.kind === "stopping";
  // A send starts the next turn: the Stop pressed under the last one says nothing of it, even while
  // the conversation's latest turn still names the stopped one.
  const beginSend = useCallback(
    (...args: Parameters<typeof beginLocalDispatch>) => {
      if (stopKey !== null) useStopPressStore.getState().clear(stopKey);
      beginLocalDispatch(...args);
    },
    [beginLocalDispatch, stopKey],
  );
  const stopBackgroundWork = useCallback(() => {
    void onInterrupt();
  }, [onInterrupt]);
  const composerBackgroundWork = useMemo(
    () =>
      backgroundRunsOn
        ? {
            stopping: isStopping,
            turnHeld: limit.kind === "limited",
            onStop: stopBackgroundWork,
          }
        : null,
    [backgroundRunsOn, isStopping, limit.kind, stopBackgroundWork],
  );
  // An archived conversation reads as one and offers its way back: reopened from the chats menu it
  // drew a live composer that sent nothing, and Restore was gone with the archive's toast (engine
  // final run, G10).
  const activeThreadArchived = activeServerThread?.archivedAt != null;
  const [restoringThreadKey, setRestoringThreadKey] = useState<string | null>(null);
  const resumeCompaction = useResumeCompactionHint({
    mateName: pageMateName ?? "This Mate",
    threadId: activeThread?.id,
    usage: activeContextWindow,
    provider: threadDriver,
    now: `${nowMinute}:00.000Z`,
    detailLoading: threadDetailLoading,
    readAlong,
    pendingUserInputs: pendingUserInputs.length,
    phase,
    sending: isSendBusy,
  });
  const activeThreadHasCompactableConversation =
    activeThread?.messages.some(
      (message) => message.role === "user" && !isCompactCommandMessage(message),
    ) ?? false;
  // A crewmate's conversation is the crew engine's to compact and rotate;
  // `/compact` from here would start a turn around it.
  const compactDisabled =
    !activeThread ||
    !activeThreadHasCompactableConversation ||
    !activeProject ||
    !isServerThread ||
    activeThreadShell?.crew != null ||
    !manualCompactionProviderAvailable ||
    isWorking ||
    threadDetailLoading ||
    activeEnvironmentUnavailable ||
    feedbackUploading ||
    pendingApprovals.length > 0 ||
    pendingUserInputs.length > 0;
  const compactDisabledReason = compactDisabled
    ? !activeProject
      ? "Choose a project before compacting"
      : activeThreadShell?.crew != null
        ? "A crewmate's chat compacts on its own"
        : !manualCompactionProviderAvailable
          ? "This coding agent can't compact"
          : "Compacting is unavailable right now"
    : null;
  const pendingStart = activeThreadShell?.pendingAsk === "start";
  const startUnavailable =
    watching || admissionOwner?.isViewer !== true
      ? "Waiting for the Mate’s owner"
      : admission.readOnly
        ? (admission.sendBlockReason ?? MATE_READ_ACCESS_LINE)
        : activeEnvironmentConnectionPhase !== "connected" || threadDetailLoading
          ? "The Mate is offline"
          : undefined;
  const startReading = useMemo(
    () => ({
      changes: mateStanding.hqLive ? mateStanding.changes : undefined,
      author: mateStanding.person,
      unavailable: startUnavailable,
    }),
    [mateStanding.hqLive, mateStanding.changes, mateStanding.person, startUnavailable],
  );
  // Typing here while the Mate works in another of its chats, Send's hover says so
  // (`alsoWorking.ts`). A crewmate works on its own copy of the code, so another chat's
  // work is no warning there.
  const alsoWorkingWhileTyping = useAlsoWorkingHint({
    environmentId,
    currentThreadId: isServerThread ? threadId : null,
    typing: activeThreadShell?.crew == null,
  });
  const alsoWorkingHint = useComposerDraftStore((store) =>
    alsoWorkingWhileTyping !== null &&
    composerDraftHasUserContent(store.getComposerDraft(composerDraftTarget))
      ? alsoWorkingWhileTyping
      : null,
  );
  const activeCrewOrigin = activeThreadShell?.crew ?? null;
  // An empty crewmate chat opens on its own empty state: a save's seam from
  // before its first message is not drawn (`crewChatSeams.ts`).
  const inCrewChat = activeCrewOrigin !== null;
  const conversationEntries = useMemo(
    () =>
      inCrewChat
        ? crewChatEntries(displayedTimeline.entries, loadEarlierTurns === null)
        : displayedTimeline.entries,
    [displayedTimeline.entries, inCrewChat, loadEarlierTurns],
  );
  // A failure no run shows — a send refused here, a Mate that cannot say its run state — is the
  // conversation's last row, never an alert over it (S6).
  const endNoticeMateName = admissionMate.kind === "mate" ? admissionMate.mate.name : undefined;
  const latestTurnIdForNotice = activeThread?.latestTurn?.turnId;
  const notice = useMemo(
    () =>
      admission.explainsRefusal
        ? null
        : threadErrorNotice({
            threadKey: routeThreadKey,
            session: errorSession,
            localError,
            cards: engineCards,
            mateName: endNoticeMateName,
            usageLimitShown:
              threadError !== null &&
              conversationEntries.some(
                (entry) =>
                  isUsageLimitError(entry) && timelineEntryTurnId(entry) === latestTurnIdForNotice,
              ),
          }),
    [
      admission.explainsRefusal,
      conversationEntries,
      endNoticeMateName,
      engineCards,
      errorSession,
      latestTurnIdForNotice,
      localError,
      routeThreadKey,
      threadError,
    ],
  );
  const [, setEndNoticeDismissals] = useState(0);
  const errorNotice = notice !== null && threadErrorDismissed(notice) ? null : notice;
  // A Stop pressed here that ended everything says so plainly, as the conversation's last row,
  // until the next turn or its ×.
  const stoppedShown =
    errorNotice === null && (stopNow.kind === "stopped" || stopNow.kind === "missed");
  const endNotice = !stoppedShown
    ? errorNotice
    : stopNow.kind === "missed"
      ? MISSED_NOTICE
      : STOPPED_NOTICE;
  const activeThreadIdForNotice = activeThread?.id ?? null;
  const dismissEndNotice = useCallback(() => {
    if (stoppedShown) {
      if (stopKey !== null) useStopPressStore.getState().clear(stopKey);
      return;
    }
    if (errorNotice === null) return;
    dismissThreadError(errorNotice);
    setThreadError(activeThreadIdForNotice, null);
    setEndNoticeDismissals((count) => count + 1);
  }, [activeThreadIdForNotice, errorNotice, setThreadError, stopKey, stoppedShown]);
  // A crewmate's *Change its job*, and its composer's *Runs on*: that crewmate in the Crew tab.
  const editCrewmateJob = (handle: string) => {
    if (activeThreadRef === null) return;
    const crew = crewOfThread(activeThreadRef.threadId);
    openCrewView(activeThreadRef, {
      kind: "crewmate",
      handle,
      ...(crew === undefined ? {} : { crew }),
    });
  };
  const activeCrewmate =
    activeCrewOrigin === null
      ? null
      : (crew.view?.crewmates.find((row) => row.crewmate.handle === activeCrewOrigin.crewmate) ??
        null);
  // A crewmate's model, effort and permissions are its own (*Runs on*, the
  // crew gate): the composer says them, and opens its editor to change them.
  const crewmateRunsOn =
    activeCrewmate === null
      ? null
      : {
          ...crewRunsOn(activeCrewmate.crewmate, providerStatuses),
          mark: crewRunsOnMarks([activeCrewmate.crewmate], providerStatuses)[
            activeCrewmate.crewmate.handle
          ],
        };
  // The lead's chat names crewmates on `@`; no other chat does (PRD §5.3).
  const crewMentions = useMemo(
    () =>
      crewComposerMentions(activeCrewmate, crew.snapshot === null ? null : crew.snapshot.crewmates),
    [activeCrewmate, crew.snapshot],
  );
  // A crewmate's chat is written to the crewmate (PRD §4.5).
  const crewComposerPlaceholder =
    activeCrewOrigin === null
      ? null
      : crewMessagePlaceholder(activeCrewmate?.crewmate.displayName ?? activeCrewOrigin.crewmate);
  // A crewmate's chat: an earlier conversation points at the one it talks in
  // now and sends nothing, as its send would land there; the current one says
  // what the person's next message brings in, where they wrote before.
  const personWroteHere = activeServerNewestTurn != null;
  const crewNotices = useMemo(
    () =>
      activeCrewmate === null ? null : crewChatNotices(activeCrewmate, threadId, personWroteHere),
    [activeCrewmate, threadId, personWroteHere],
  );
  // What stops the person writing takes the composer's own place, with its one way out (S6): the
  // conversation archived, a crewmate's earlier conversation.
  const restoreConversation = useCallback(() => {
    if (activeThreadRef === null) return;
    setRestoringThreadKey(activeThreadKey);
    // The action leaves its failure to its caller (Settings and the Undo toast say it in
    // their own words); this place says it here.
    void unarchiveThread(activeThreadRef)
      .then((result) => {
        if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
          noticeDoor.add(
            noticeDoor.stacked({
              type: "error",
              title: "Couldn't restore the conversation",
              description: chatActionErrorMessage(squashAtomCommandFailure(result)),
            }),
          );
        }
      })
      .finally(() => setRestoringThreadKey(null));
  }, [activeThreadKey, activeThreadRef, unarchiveThread]);
  const composerPlace = useMemo(
    () =>
      composerPlaceNotice(
        {
          archived:
            activeThreadArchived && activeThreadRef !== null
              ? { restoring: restoringThreadKey === activeThreadKey }
              : null,
          crewRetired: crewNotices?.retired ?? null,
        },
        {
          restore: restoreConversation,
          openCurrent: () => {
            const current = crewNotices?.retired?.currentThreadId ?? null;
            if (current === null) return;
            void navigate({
              to: "/$environmentId/$threadId",
              params: buildThreadRouteParams(scopeThreadRef(environmentId, current)),
            });
          },
        },
      ),
    [
      activeThreadArchived,
      activeThreadKey,
      activeThreadRef,
      crewNotices,
      environmentId,
      navigate,
      restoreConversation,
      restoringThreadKey,
    ],
  );
  // Where the person may not write here, no composer stands to end a send that waits: it is theirs
  // again, its words kept, and never goes by itself once they may.
  const writingStops =
    zeropsFooter !== "held" && (colleagueReadOnly !== null || composerPlace !== null);
  useEffect(() => {
    if (writingStops) takeHeldSend(composerDraftTarget);
  }, [composerDraftTarget, writingStops]);
  // What a crew thread's task cards need beyond their text: the board, and
  // for the stint's first card — while the conversation is loaded from its
  // start — why this conversation began and the one before it, unless the
  // engine's own stint seam says so already.
  const crewTimeline = useMemo<CrewTimeline | null>(() => {
    if (activeCrewOrigin === null) return null;
    const mateAt = zeropsMateAt(zeropsMates, environmentId);
    const firstCard =
      loadEarlierTurns === null
        ? displayedTimeline.entries.find(
            (entry) =>
              entry.kind === "message" &&
              entry.message.role === "user" &&
              crewCardOf(entry.message) !== null,
          )
        : undefined;
    return {
      crewId: activeCrewOrigin.crew,
      firstCardId: firstCard?.id ?? null,
      origin: crewCardOrigin({
        stints: activeCrewmate?.crewmate.stints ?? [],
        threadId,
        seamed: displayedTimeline.entries.some(
          (entry) => entry.kind === "work" && entry.entry.crewSeam?.seam === "stint",
        ),
      }),
      tasks: crew.snapshot?.board.tasks ?? [],
      crewmate: {
        handle: activeCrewOrigin.crewmate,
        profile: activeCrewmate?.crewmate ?? null,
      },
      lead: crew.snapshot?.crewmates.find((row) => row.kind === "lead") ?? null,
      crewmates: crew.snapshot === null ? null : crew.snapshot.crewmates,
      mateName: mateAt.kind === "mate" ? mateAt.mate.name : "the Mate",
      mateTint: mateAt.kind === "mate" ? mateAt.mate.tint : null,
      onOpenThread: (target) =>
        void navigate({
          to: "/$environmentId/$threadId",
          params: buildThreadRouteParams(scopeThreadRef(environmentId, target)),
        }),
      // Its job written in place on its empty conversation: offered once whose
      // logins they are is read, and only where the crew's door would take the save.
      onSaveJob:
        !crewDoor.reading && crewDoor.crewmate(activeCrewOrigin.crewmate) === null
          ? (line) => saveCrewJobLine(activeCrewOrigin.crew, activeCrewOrigin.crewmate, line)
          : null,
      // The engine crew's board is bounded: older finished work is read a page at a time.
      readTaskPage: (input) =>
        readCrewTaskPage({
          environmentId,
          input: { ...input, crewId: activeCrewOrigin.crew },
        }).then((result) =>
          result._tag === "Success"
            ? result.value
            : Promise.reject(new Error("The crew's finished work could not be read.")),
        ),
    };
  }, [
    activeCrewOrigin,
    activeCrewmate,
    crew.snapshot,
    crewDoor,
    displayedTimeline.entries,
    environmentId,
    loadEarlierTurns,
    navigate,
    readCrewTaskPage,
    saveCrewJobLine,
    threadId,
    zeropsMates,
  ]);

  const feedbackNotices = useMemo(
    () =>
      feedbackSubmissions.flatMap((submission) => {
        const item = feedbackNotice(submission, () => {
          setFeedbackSubmissionsByThreadKey((current) => ({
            ...current,
            [routeThreadKey]: (current[routeThreadKey] ?? []).filter(
              (entry) => entry.id !== submission.id,
            ),
          }));
        });
        return item ? [item] : [];
      }),
    [feedbackSubmissions, routeThreadKey],
  );
  // A stand-up's builds that ran on after its call returned leave the band
  // once the store reads them done.
  // Only while a turn runs: an operation of no turn never reads the project.
  const runningOperations = useMemo(
    () =>
      activeRunningTurnId === null
        ? []
        : displayedTimeline.entries.flatMap((entry) =>
            entry.kind === "operation" && entry.operation.turnId === activeRunningTurnId
              ? [entry.operation]
              : [],
          ),
    [displayedTimeline.entries, activeRunningTurnId],
  );
  const standupsDone = useStandupsDone(runningOperations, activeThreadEnvironmentId);
  const latestTurnStartedAt = activeLatestTurn?.startedAt ?? activeLatestTurn?.requestedAt ?? null;
  const dockTurnStartedAt = (isWorking ? activeWorkStartedAt : null) ?? latestTurnStartedAt;
  const helpersAwaySince = mateAway?.since ?? null;
  const afterTurnWork = activeThreadShell?.backgroundWork?.items;
  // What runs while the Mate works — deploys, helpers, the task list — shown
  // in the conversation's working component, under the live line it belongs to.
  const dockModel = useMemo(
    () =>
      deriveDock({
        timelineEntries: displayedTimeline.entries,
        isWorking,
        runningTurnId: activeRunningTurnId,
        turnStartedAt: dockTurnStartedAt,
        agentPanelModel,
        helpersWaitOn,
        awaySince: helpersAwaySince,
        plan: activePlan ?? null,
        backgroundTasks,
        backgroundLiveness: afterTurnLiveness,
        work: afterTurnWork,
        liveJobs,
        // The server's own pause when it keeps one; the thread's last words otherwise.
        pause: limit.kind === "limited" ? { resetsAt: limit.resetsAt } : null,
        standupsDone,
      }),
    [
      standupsDone,
      liveJobs,
      displayedTimeline.entries,
      isWorking,
      activeRunningTurnId,
      dockTurnStartedAt,
      agentPanelModel,
      helpersWaitOn,
      helpersAwaySince,
      activePlan,
      backgroundTasks,
      afterTurnLiveness,
      afterTurnWork,
      limit,
    ],
  );
  // The composer's card starts with what holds for the Mate now only: its link and the connection, its
  // services that never built and its health (S6 sends the rest to the conversation and to the
  // composer's place). A colleague reads the same: a stopped Mate's Start is theirs to press too.
  const composerBannerItems = useMemo<ComposerBannerStackItem[]>(() => {
    const isUrgentSystemItem = (item: ComposerBannerStackItem) =>
      item.urgent === true || item.variant === "error" || item.variant === "warning";
    const urgentSystemItems = systemComposerBannerItems.filter(isUrgentSystemItem);
    const calmSystemItems = systemComposerBannerItems.filter((item) => !isUrgentSystemItem(item));
    return [...urgentSystemItems, ...calmSystemItems];
  }, [systemComposerBannerItems]);
  // What happened that the person may still act on: quiet rows at the conversation's end, in the
  // order they come (S6). A colleague's conversation is read, not run, and says none of them.
  const crewNextNotice = useMemo(() => crewNextConversationNotice(crewNotices), [crewNotices]);
  // A Mate's setup that did not finish, in its main conversation, with its one way on.
  const setupFailure = mateStandUp.setupFailure;
  const setupFailedNoticeItem = useMemo(
    () =>
      setupFailure === null
        ? null
        : setupFailedNotice({
            name: pageMateName ?? "This Mate",
            key: setupFailure.key,
            failure: setupFailure.failure,
            answer: setupFailure.answer,
            working: isWorking,
            onHandOver: setupFailure.handOver,
          }),
    [isWorking, pageMateName, setupFailure],
  );
  const sendCheckWords = checksSend(savedSends)
    ? checkingSendWords(inCrewChat ? activeCrewmate?.crewmate.displayName : pageMateName)
    : null;
  // Counted from the words: an answer a beat after them never flashes a row.
  const shownSendCheck = useDelayedStatus(
    routeThreadKey,
    threadDetailLoading ? null : sendCheckWords,
  );
  const sendCheckNotice = useMemo(() => checkingSendNotice(shownSendCheck), [shownSendCheck]);
  // What came back to its author and no composer has: one line on every device of theirs.
  const inBoxIds = useComposerDraftStore(
    (store) => store.getComposerDraft(composerDraftTarget)?.wordsBack ?? NO_IDS,
  );
  // Who has the words of a message its agent did not get: the rows' Send again and its press read it.
  const keepsWords = activeEnvironment?.serverConfig == null ? undefined : keepsWordsBack;
  const sendAgainFrom = useMemo(
    () => ({
      back: wordsBack,
      keeps: keepsWords,
      inBox: composerPlace === null ? inBoxIds : null,
    }),
    [composerPlace, inBoxIds, keepsWords, wordsBack],
  );
  const wordsOffer = useMemo(
    () =>
      keepsWordsBack
        ? wordsBackOffer({
            back: wordsBack,
            viewer: zeropsViewerSubject,
            inBox: sendAgainFrom.inBox,
          })
        : null,
    [keepsWordsBack, sendAgainFrom, wordsBack, zeropsViewerSubject],
  );
  const wordsStopper = useRecordedPerson(wordsOffer?.stoppedBy ?? null);
  const composerHeld = composerHasPrompt || composerHasNonPromptContent;
  const putOfferInBox = useCallback(
    (items: ReadonlyArray<EngineWordsBack>, sendAgain = false) => {
      if (conversationKey === null) return;
      const aimed = composerDrafts().getComposerAim(composerDraftTarget) !== undefined;
      for (const back of items) {
        takenBackIn(conversationKey).delete(back.messageId);
        sentIn(conversationKey).delete(back.sentId ?? back.messageId);
      }
      // Sent again, it goes where it went: the composer's own aim is for other words.
      if (sendAgain) putInBox(items, commonAim(items) ?? null, true);
      else putInBox(items, composerHeld || aimed ? undefined : commonAim(items));
    },
    [composerDraftTarget, composerDrafts, composerHeld, conversationKey, putInBox],
  );
  const wordsBackLine = useMemo(
    () =>
      wordsOffer === null
        ? null
        : wordsBackNotice({
            count: wordsOffer.items.length,
            mate: (inCrewChat ? activeCrewmate?.crewmate.displayName : pageMateName) ?? "this Mate",
            stopper: wordsStopper,
            why: wordsOffer.why,
            onPut: () => putOfferInBox(wordsOffer.items),
          }),
    [activeCrewmate, inCrewChat, pageMateName, putOfferInBox, wordsOffer, wordsStopper],
  );
  const conversationNotices = useMemo<ReadonlyArray<ConversationNotice>>(() => {
    if (threadDetailLoading || readAlong) return EMPTY_CONVERSATION_NOTICES;
    const notices = [
      setupFailedNoticeItem,
      crewNextNotice,
      ...feedbackNotices,
      usageLimitsAnswer,
      sendCheckNotice,
      wordsBackLine,
    ].filter((notice): notice is ConversationNotice => notice !== null);
    return notices.length === 0 ? EMPTY_CONVERSATION_NOTICES : notices;
  }, [
    readAlong,
    crewNextNotice,
    feedbackNotices,
    sendCheckNotice,
    setupFailedNoticeItem,
    threadDetailLoading,
    usageLimitsAnswer,
    wordsBackLine,
  ]);
  // The launch context's effects below change it only where one stands: an updater that keeps it
  // as it is still asked the whole view to render again, three times in every switch.
  const launchContextStands = useEffectEvent(() => terminalUiLaunchContext !== null);
  useEffect(() => {
    if (!launchContextStands()) return;
    if (!activeThreadId) {
      setTerminalUiLaunchContext(null);
      return;
    }
    setTerminalUiLaunchContext((current) => {
      if (!current) return current;
      if (current.threadId === activeThreadId) return current;
      return null;
    });
  }, [activeThreadId]);

  useEffect(() => {
    if (!launchContextStands() || !activeThreadId || !gitCwd) {
      return;
    }
    setTerminalUiLaunchContext((current) => {
      if (!current || current.threadId !== activeThreadId) {
        return current;
      }
      if (gitCwd === current.cwd && activeThreadWorktreePath === current.worktreePath) {
        return null;
      }
      return current;
    });
  }, [gitCwd, activeThreadId, activeThreadWorktreePath]);

  useEffect(() => {
    if (!launchContextStands() || terminalUiState.terminalOpen) {
      return;
    }
    setTerminalUiLaunchContext((current) =>
      current?.threadId === activeThreadId ? null : current,
    );
  }, [activeThreadId, terminalUiState.terminalOpen]);

  useEffect(() => {
    if (!activeThreadKey) return;
    const previous = terminalUiOpenByThreadRef.current[activeThreadKey] ?? false;
    const current = Boolean(terminalUiState.terminalOpen);

    if (!previous && current) {
      terminalUiOpenByThreadRef.current[activeThreadKey] = current;
      setTerminalFocusRequestId((value) => value + 1);
      return;
    } else if (previous && !current) {
      terminalUiOpenByThreadRef.current[activeThreadKey] = current;
      const frame = window.requestAnimationFrame(() => {
        focusComposer();
      });
      return () => {
        window.cancelAnimationFrame(frame);
      };
    }

    terminalUiOpenByThreadRef.current[activeThreadKey] = current;
  }, [activeThreadKey, focusComposer, terminalUiState.terminalOpen]);

  const getShortcutContext = useCallback(
    (eventTarget: EventTarget | null = document.activeElement) => ({
      terminalFocus: getTerminalFocusOwner() !== null,
      terminalOpen: Boolean(terminalUiState.terminalOpen),
      editableFocus: isEditableFocused(eventTarget),
      modelPickerOpen: composerRef.current?.isModelPickerOpen() ?? false,
      isWeb: !isElectron,
      isDesktop: isElectron,
    }),
    [composerRef, terminalUiState.terminalOpen],
  );

  useEffect(() => {
    const handler = (event: globalThis.KeyboardEvent) => {
      if (preventRepeatedTerminalCloseShortcut(event, keybindings)) {
        event.stopPropagation();
        return;
      }
      // While a close confirmation is open, terminal focus has moved to the
      // dialog, so a deliberate second close shortcut would otherwise fall
      // through to the native window/tab close accelerator.
      if (isTerminalCloseConfirmPending() && preventTerminalCloseShortcut(event, keybindings)) {
        event.stopPropagation();
        return;
      }
      if (!activeThreadId || isCommandPaletteOpen()) {
        return;
      }
      const terminalFocusOwner = getTerminalFocusOwner();
      if (event.defaultPrevented && terminalFocusOwner === null) {
        return;
      }
      const shortcutContext = getShortcutContext(event.target);

      if (
        !shortcutContext.terminalFocus &&
        !shortcutContext.modelPickerOpen &&
        shouldTypeToFocusComposer(event)
      ) {
        if (composerRef.current?.insertTextAtEnd(event.key)) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
      }

      const command = resolveShortcutCommand(event, keybindings, {
        context: shortcutContext,
      });
      if (!command) return;
      if (command === "rightPanel.toggle") {
        event.preventDefault();
        event.stopPropagation();
        if (drawnRightPanel.toggle) toggleRightPanel();
        return;
      }

      if (command === "rightPanel.design") {
        event.preventDefault();
        event.stopPropagation();
        // The key goes back to the design open here; only the tabs' plus adds one beside it.
        if (activeThreadRef) useRightPanelStore.getState().open(activeThreadRef, "design");
        return;
      }
      if (command === "rightPanel.toggleMaximized") {
        event.preventDefault();
        event.stopPropagation();
        toggleRightPanelMaximized();
        return;
      }
      if (watching) return;

      if (command === "thread.undo") {
        // Only claim the chord when there is an Undo to run; otherwise the
        // page keeps its native behavior for the key.
        if (event.repeat) return;
        if (undoLatestThreadAction()) {
          event.preventDefault();
          event.stopPropagation();
        }
        return;
      }

      if (command === "terminal.toggle") {
        event.preventDefault();
        event.stopPropagation();
        toggleTerminalVisibility();
        return;
      }

      if (command === "terminal.split") {
        event.preventDefault();
        event.stopPropagation();
        if (terminalFocusOwner === "right-panel") {
          splitPanelTerminal();
          return;
        }
        if (!terminalUiState.terminalOpen) {
          setTerminalOpen(true);
        }
        splitTerminal();
        return;
      }

      if (command === "terminal.splitVertical") {
        event.preventDefault();
        event.stopPropagation();
        if (terminalFocusOwner === "right-panel") {
          splitPanelTerminal("vertical");
          return;
        }
        if (!terminalUiState.terminalOpen) {
          setTerminalOpen(true);
        }
        splitTerminal("vertical");
        return;
      }

      if (command === "terminal.close") {
        event.preventDefault();
        event.stopPropagation();
        if (terminalFocusOwner === "right-panel" && activeRightPanelSurface?.kind === "terminal") {
          requestClosePanelTerminal(activeRightPanelSurface.activeTerminalId);
          return;
        }
        if (!terminalUiState.terminalOpen) return;
        requestCloseTerminal(terminalUiState.activeTerminalId);
        return;
      }

      if (command === "terminal.new") {
        event.preventDefault();
        event.stopPropagation();
        if (terminalFocusOwner === "right-panel") {
          addTerminalSurface();
          return;
        }
        if (!terminalUiState.terminalOpen) {
          setTerminalOpen(true);
        }
        createNewTerminal();
        return;
      }

      if (command === "diff.toggle") {
        event.preventDefault();
        event.stopPropagation();
        onToggleDiff();
        return;
      }

      if (command === "modelPicker.toggle") {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) composerRef.current?.toggleModelPicker();
        return;
      }

      if (
        command === "composer.host" ||
        command === "composer.effort" ||
        command === "composer.mode" ||
        command === "composer.workspace"
      ) {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) composerRef.current?.openControl(command);
        return;
      }

      if (command === "thread.steerQueuedMessage") {
        const message = activeThreadKey
          ? useQueuedMessageStore.getState().queuesByThreadKey[activeThreadKey]?.[0]
          : undefined;
        if (!message) return;
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) queuedMessageActionsRef.current.steer(message.id);
        return;
      }

      if (command === "thread.stop") {
        // An unavailable command should not shadow contextual shortcuts such as Escape to close a dialog.
        // A read-only conversation has no stop, by button or by key.
        if (!canInterruptRunningThread && composerBackgroundWork === null) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.repeat) return;
        void onInterrupt();
        return;
      }

      const scriptId = projectScriptIdFromCommand(command);
      if (!scriptId || !activeProject) return;
      const script = activeProjectScripts.find((entry) => entry.id === scriptId);
      if (!script) return;
      event.preventDefault();
      event.stopPropagation();
      void runProjectScript(script);
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [
    activeProject,
    activeRightPanelSurface,
    activeProjectScripts,
    addTerminalSurface,
    activeThreadRef,
    canInterruptRunningThread,
    watching,
    drawnRightPanel,
    composerBackgroundWork,
    activeThreadKey,
    terminalUiState.terminalOpen,
    terminalUiState.activeTerminalId,
    activeThreadId,
    requestCloseTerminal,
    requestClosePanelTerminal,
    createNewTerminal,
    setTerminalOpen,
    runProjectScript,
    splitTerminal,
    splitPanelTerminal,
    keybindings,
    isServerThread,
    onInterrupt,
    onToggleDiff,
    getShortcutContext,
    toggleRightPanel,
    toggleRightPanelMaximized,
    toggleTerminalVisibility,
    composerRef,
  ]);

  // Where the notices stand: the conversation's last rows, or just above the composer while there
  // is no conversation to hold them (`noticesHome`).
  const noticesOverComposer =
    noticesHome({
      heroDraft: isDraftHeroState,
      entries: conversationEntries,
      isWorking,
      queued: queuedMessages.length,
    }) === "composer";
  // A notice the person's own action brought brings the conversation to its end, as a send does.
  const shownNoticeIdsRef = useRef<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const before = shownNoticeIdsRef.current;
    shownNoticeIdsRef.current = new Set(conversationNotices.map((notice) => notice.id));
    if (noticesOverComposer || !personNoticeArrived(before, conversationNotices)) return;
    if (
      nextTimelineFollow(
        liveFollowUserScrollGenerationRef.current === anchorUserScrollGenerationRef.current,
        { type: "sent", byPerson: true },
      )
    ) {
      scrollToEnd(false, true);
    }
  }, [conversationNotices, noticesOverComposer, scrollToEnd]);

  const { onSend, onCompactContext, setComposerSendable, restoreQueuedMessagesToComposer } =
    useConversationSend({
      environmentId,
      routeThreadRef,
      routeThreadKey,
      activeThread,
      activeThreadKey,
      activeProject,
      activeProjectDefaultModelSelection,
      crew: activeThreadShell?.crew,
      isServerThread,
      isLocalDraftThread,
      draftId,
      phase,
      followUps: settings.followUps,
      sendWaiting,
      wordsBack,
      runtimeMode,
      activeThreadBranch,
      admission,
      readOnlyNotice: colleagueReadOnly?.notice ?? null,
      pageMateName,
      pendingQuestion: activePendingProgress !== null,
      questionStopsWork,
      pendingSend: pendingSend !== undefined,
      conversationReading,
      activeEnvironmentUnavailable,
      linkNoticeSpeaks: mateLinkVoice.surface !== "header" && mateVoiceSpeaks(mateLinkVoice),
      compactDisabled,
      feedbackUploading,
      sendInFlight,
      sendFlights,
      composerRef,
      composerDraftTarget,
      composerHasNonPromptContent,
      promptRef,
      composerImagesRef,
      composerTerminalContextsRef,
      usageLimitsOffered: usageLimitsOffered && usageLimitsKey !== null,
      openUsageLimits,
      clearUsageLimitsFor,
      openConversationTools,
      onAdvanceActivePendingUserInput: () => onAdvanceActivePendingUserInput(),
      setThreadError,
      setOptimisticUserMessages,
      setFeedbackSubmissionsByThreadKey,
      localDispatch: { beginLocalDispatch: beginSend, resetLocalDispatch, isSendBusy },
      persistThreadSettingsForNextTurn,
      turnContextFor,
      onTurnContextTold: (notes, vaultChanges) => {
        vaultTurn.told(vaultChanges);
        addressTurn.told(notes);
      },
      onTurnAccepted: (messageId) => {
        if (!engineConversation || conversationKey === null) return;
        sentIn(conversationKey).add(messageId);
        setNewestTaken(messageId);
      },
      isShowingThisConversation,
      scrollToEnd,
      followSentMessage: (sentBy, anchor) => {
        if (!isShowingThisConversation()) return;
        if (
          anchor &&
          anchor.thread.latestTurn === null &&
          !timelineMessages.some((message) => message.role === "user")
        ) {
          isAtEndRef.current = true;
          timelineScrollModeRef.current = "anchoring-new-turn";
          liveFollowUserScrollGenerationRef.current = anchorUserScrollGenerationRef.current;
          setTimelineLiveFollowEnabled(true);
          pendingTimelineAnchorRef.current = anchor.messageId;
          activeTimelineAnchorIndexRef.current = null;
          showScrollDebouncer.current.cancel();
          setShowScrollToBottom(false);
          setTimelineAnchor({
            threadKey: scopedThreadKey(
              scopeThreadRef(anchor.thread.environmentId, anchor.thread.id),
            ),
            messageId: anchor.messageId,
          });
        } else if (
          nextTimelineFollow(
            liveFollowUserScrollGenerationRef.current === anchorUserScrollGenerationRef.current,
            { type: "sent", byPerson: sentBy === "person" },
          )
        ) {
          scrollToEnd(false, sentBy === "person");
        }
      },
      dockDraftHero: (submissionIntent) => {
        if (
          !isShowingThisConversation() ||
          !activeThreadKey ||
          !shouldDockDraftHeroForSubmission({ isDraftHeroState, activeThreadKey, submissionIntent })
        )
          return;
        return new Promise<void>((resolve) => {
          const transition = runMobileComposerTransition(() => {
            flushSync(() => {
              if (!isShowingThisConversation()) return;
              captureDraftHeroComposerRect();
              setDockedDraftHeroThreadKey(activeThreadKey);
            });
            resolve();
          });
          void transition.catch(() => resolve());
        });
      },
      undockDraftHero: () => {
        setDockedDraftHeroThreadKey((current) => (current === activeThreadKey ? null : current));
      },
      handleNewThread,
      openThread: (ref) => {
        void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(ref) });
      },
    });

  // Sends the oldest message that has not reached the Mate yet (its send was interrupted) as soon
  // as nothing gates it: mid-turn it goes as the Mate's next run (`sendRoute`), so nothing waits in
  // the tab for the turn's end. One at a time: the next waits until the server took this one.
  const sendQueuedMessage = useEffectEvent((message: QueuedComposerMessage) => {
    const sentBy = queuedSentBy(message, settings.followUps);
    void onSend(undefined, message.submissionIntent, message, undefined, sentBy);
  });
  const nextQueuedMessage = queuedMessages[0] ?? null;
  // Approvals and questions block the agent; a steer landing on top of them
  // would answer nothing and confuse the turn, so the queue holds until the
  // user resolves them.
  const queueBlockedByPendingRequest =
    activePendingApproval !== null || pendingUserInputs.length > 0 || pendingStart;
  // An order said on a call goes beside a question the work does not wait on.
  const blockedByRequest = (fromCall: boolean) =>
    activePendingApproval !== null ||
    pendingStart ||
    heldByQuestion(fromCall, pendingUserInputs.length > 0, questionStopsWork);
  const nextBlockedByRequest =
    nextQueuedMessage !== null && blockedByRequest(nextQueuedMessage.fromCall === true);
  // The Mate's engine goes on after a usage limit whatever stands open, as it does at the reset.
  const continueWaitsOnAnswer = queueBlockedByPendingRequest && !engineConversation && !inCrewChat;
  const releaseQueued = useQueuedMessageStore((state) => state.release);
  // A queued send in flight is waited for here: the next one never leaves on its boundary.
  const queuedSendInFlight = useQueuedMessageStore((state) =>
    activeThreadKey ? state.queuedSendByThreadKey[activeThreadKey] : undefined,
  );
  const queuedSendInFlightAwaitsServer = queuedSendAwaitsServer({
    send: queuedSendInFlight,
    thread: activeThread ?? null,
    phase,
    pendingRequest: nextBlockedByRequest,
  });
  // onSend bails early on transient gates (environment offline, checkpoint
  // rewinding, conversation still read, no provider yet, zerops D6 block) and
  // leaves the message queued. Re-run when any of them clear so a due
  // message does not wait for an unrelated phase change.
  const queueSendGate =
    sendInFlight ||
    queuedSendInFlightAwaitsServer ||
    activeEnvironmentUnavailable ||
    conversationReading ||
    activeProviderStatus === null ||
    serverConfig === null ||
    !admission.canSend;
  useEffect(() => {
    if (!nextQueuedMessage || isSendBusy || nextBlockedByRequest || queueSendGate) return;
    if (!isQueuedMessageDue(nextQueuedMessage)) return;
    sendQueuedMessage(nextQueuedMessage);
  }, [isSendBusy, nextQueuedMessage, nextBlockedByRequest, queueSendGate]);
  // One its Mate never answered goes again by itself, once that Mate is in reach.
  useEffect(() => {
    const { id, againAt } = nextQueuedMessage ?? {};
    if (id === undefined || againAt === undefined || !activeThreadKey) return;
    if (isSendBusy || nextBlockedByRequest || queueSendGate) return;
    const timer = setTimeout(() => releaseQueued(activeThreadKey, id), againAt - Date.now());
    return () => clearTimeout(timer);
  }, [
    activeThreadKey,
    isSendBusy,
    nextQueuedMessage,
    nextBlockedByRequest,
    queueSendGate,
    releaseQueued,
  ]);

  // The row handlers are read from refs at call-time so their identity stays
  // stable and does not bust the timeline's row context on every render.
  const queuedMessageActionsRef = useRef({
    steer: (_id: string) => {},
    remove: (_id: string) => {},
  });
  queuedMessageActionsRef.current = {
    steer: (id) => {
      const message = queuedMessages.find((entry) => entry.id === id);
      if (
        !message ||
        sendFlights.has(routeThreadKey) ||
        blockedByRequest(message.fromCall === true)
      )
        return;
      // Retry on a held send: its hold goes first, so a gate that turns it back
      // leaves it for the drain rather than held again with nothing to say.
      const released =
        message.holdUntilUserAction && activeThreadKey
          ? (releaseQueued(activeThreadKey, id) ?? message)
          : message;
      void onSend(undefined, released.submissionIntent, released);
    },
    remove: (id) => {
      if (!activeThreadKey) return;
      const message = useQueuedMessageStore.getState().remove(activeThreadKey, id);
      if (message) restoreQueuedMessagesToComposer([message]);
    },
  };
  const onSteerQueuedMessage = useCallback((id: string) => {
    queuedMessageActionsRef.current.steer(id);
  }, []);
  const onRemoveQueuedMessage = useCallback((id: string) => {
    queuedMessageActionsRef.current.remove(id);
  }, []);

  // Starting over in one of a Mate's chats: the chat is archived — it leaves
  // the strip and stays readable under Archived — and a fresh thread in the
  // same project takes its place (archived threads never rank as primary);
  // in place of the main chat it takes the pin at its first send. The Mate
  // refuses it while the agent works, as it refuses any archive then.
  const startFreshConversation = async () => {
    if (!activeThreadRef) return;
    const result = await archiveThread(activeThreadRef, {
      toast: { title: "Started fresh", description: "The last conversation is under Archived." },
    });
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      noticeDoor.add(
        noticeDoor.stacked({
          type: "warning",
          title: "Couldn't start fresh",
          description: failureWords(squashAtomCommandFailure(result), "An error occurred."),
        }),
      );
    }
  };

  const onRespondToApproval = useCallback(
    async (requestId: ApprovalRequestId, decision: ProviderApprovalDecision) => {
      if (!activeThreadId) return;

      const result = await answerOnce(
        heldRequestIdsRef.current,
        requestId,
        setRespondingRequestIds,
        () =>
          respondToThreadApproval({
            environmentId,
            input: { threadId: activeThreadId, requestId, decision },
          }),
      );
      if (result?._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        setThreadError(activeThreadId, failureWords(error, "Failed to submit approval decision."));
      }
      return result;
    },
    [activeThreadId, environmentId, respondToThreadApproval, setThreadError],
  );

  const onRespondToUserInput = useCallback(
    async (requestId: ApprovalRequestId, answers: Record<string, unknown>, fromCall = false) => {
      if (!activeThreadId) return;
      const attachmentsByQuestionId = questionAttachments.forResponse();
      if (attachmentsByQuestionId === null) return;
      const result = await answerOnce(
        heldRequestIdsRef.current,
        requestId,
        setRespondingRequestIds,
        () =>
          respondToThreadUserInput({
            environmentId,
            input: {
              threadId: activeThreadId,
              requestId,
              answers,
              attachmentsByQuestionId,
              ...(fromCall ? { fromCall: true as const } : {}),
            },
          }),
      );
      if (result?._tag === "Success") {
        questionAttachments.clear();
        forgetPendingUserInputDraft(requestId);
      }
      if (result?._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        setThreadError(activeThreadId, failureWords(error, "Failed to submit user input."));
      }
      return result;
    },
    [
      activeThreadId,
      environmentId,
      respondToThreadUserInput,
      setThreadError,
      questionAttachments,
      forgetPendingUserInputDraft,
    ],
  );

  // Said on a call, it answers as a press on the question does.
  const onAnswerFromCall = async (
    { id, questionId }: { readonly id: string; readonly questionId: string },
    value: string,
  ): Promise<boolean> => {
    const requestId = activePendingUserInput?.requestId;
    if (requestId === undefined || requestId !== id) return false;
    const result = await onRespondToUserInput(requestId, { [questionId]: value }, true);
    if (result?._tag !== "Success") return false;
    // Read now, with what was typed while the answer was on its way.
    carryTypedAnswerToDraft(composerDraftTarget, typedPendingAnswer(requestId, questionId));
    return true;
  };

  // Closes an async question without messaging the agent. The server records
  // the dismissal so every client releases the composer.
  const onDismissUserInput = useCallback(
    async (requestId: ApprovalRequestId) => {
      if (!activeThreadId) return;
      const result = await answerOnce(
        heldRequestIdsRef.current,
        requestId,
        setRespondingRequestIds,
        () =>
          dismissThreadUserInput({ environmentId, input: { threadId: activeThreadId, requestId } }),
      );
      if (result?._tag === "Success") {
        if (activePendingUserInput?.requestId === requestId) {
          carryTypedAnswerToDraft(
            composerDraftTarget,
            ...activePendingUserInput.questions.map(({ id }) => typedPendingAnswer(requestId, id)),
          );
        }
        questionAttachments.clear();
        forgetPendingUserInputDraft(requestId);
      }
      if (result?._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        setThreadError(activeThreadId, failureWords(error, "Failed to dismiss the question."));
      }
      return result;
    },
    [
      activePendingUserInput,
      activeThreadId,
      composerDraftTarget,
      dismissThreadUserInput,
      environmentId,
      setThreadError,
      questionAttachments,
      forgetPendingUserInputDraft,
      typedPendingAnswer,
    ],
  );

  const setActivePendingUserInputQuestionIndex = useCallback(
    (nextQuestionIndex: number) => {
      if (!activePendingUserInput) {
        return;
      }
      setPendingUserInputQuestionIndexByRequestId((existing) => ({
        ...existing,
        [activePendingUserInput.requestId]: nextQuestionIndex,
      }));
    },
    [activePendingUserInput],
  );

  const onSelectActivePendingUserInputOption = useCallback(
    (questionId: string, optionValue: string) => {
      if (!activePendingUserInput) {
        return;
      }
      // The option replaces the custom answer. Anything typed there is the
      // user's text, so it goes back to the thread draft instead of vanishing.
      carryTypedAnswerToDraft(
        composerDraftTarget,
        pendingUserInputAnswersByRequestId[activePendingUserInput.requestId]?.[questionId]
          ?.customAnswer,
      );
      setPendingUserInputAnswersByRequestId((existing) => {
        const question =
          (activePendingProgress?.activeQuestion?.id === questionId
            ? activePendingProgress.activeQuestion
            : undefined) ??
          activePendingUserInput.questions.find((entry) => entry.id === questionId);
        if (!question) {
          return existing;
        }

        return {
          ...existing,
          [activePendingUserInput.requestId]: {
            ...existing[activePendingUserInput.requestId],
            [questionId]: togglePendingUserInputOptionSelection(
              question,
              existing[activePendingUserInput.requestId]?.[questionId],
              optionValue,
            ),
          },
        };
      });
      promptRef.current = "";
      composerRef.current?.resetCursorState({ cursor: 0 });
    },
    [
      activePendingProgress?.activeQuestion,
      activePendingUserInput,
      composerDraftTarget,
      composerRef,
      pendingUserInputAnswersByRequestId,
    ],
  );

  const onChangeActivePendingUserInputCustomAnswer = useCallback(
    (
      questionId: string,
      value: string,
      // The composer places its own cursor. Focusing the editor from here, before it holds
      // `value`, made it say its old words again, over the new ones.
      _nextCursor: number,
      _expandedCursor: number,
      _cursorAdjacentToMention: boolean,
    ) => {
      if (!activePendingUserInput) {
        return;
      }
      const question = activePendingUserInput.questions.find((entry) => entry.id === questionId);
      if (!question || question.allowCustomAnswer === false) {
        return;
      }
      promptRef.current = value;
      setPendingUserInputAnswersByRequestId((existing) => ({
        ...existing,
        [activePendingUserInput.requestId]: {
          ...existing[activePendingUserInput.requestId],
          [questionId]: setPendingUserInputCustomAnswer(
            existing[activePendingUserInput.requestId]?.[questionId],
            value,
          ),
        },
      }));
    },
    [activePendingUserInput],
  );

  const onAdvanceActivePendingUserInput = useCallback(() => {
    if (!activePendingUserInput || !activePendingProgress) {
      return;
    }
    if (activePendingProgress.isLastQuestion) {
      if (activePendingResolvedAnswers) {
        void onRespondToUserInput(activePendingUserInput.requestId, activePendingResolvedAnswers);
      }
      return;
    }
    setActivePendingUserInputQuestionIndex(activePendingProgress.questionIndex + 1);
  }, [
    activePendingProgress,
    activePendingResolvedAnswers,
    activePendingUserInput,
    onRespondToUserInput,
    setActivePendingUserInputQuestionIndex,
  ]);

  const onPreviousActivePendingUserInputQuestion = useCallback(() => {
    if (!activePendingProgress) {
      return;
    }
    setActivePendingUserInputQuestionIndex(Math.max(activePendingProgress.questionIndex - 1, 0));
  }, [activePendingProgress, setActivePendingUserInputQuestionIndex]);

  const { getModelDisabledReason, onProviderModelSelect } = useProviderModelSelect({
    activeThread,
    providerStatuses,
    scheduleComposerFocus,
    settings: offered.settings,
    setComposerDraftModelSelection,
    setStickyComposerModelSelection,
  });
  // The design canvas's pictures: this Mate's other signed-in agents that make them, the person's own
  // to run. Each draws one ask: the composer shows the switch before it is sent, and takes the
  // person's own agent back after (offered only where both changes are allowed in this conversation).
  const pictureDrawers = useMemo(
    () =>
      providerStatuses.flatMap((status) => {
        const ready =
          status.enabled &&
          status.installed &&
          status.status === "ready" &&
          status.auth.status === "authenticated";
        if (status.instanceId === activeProviderInstanceId || !ready) return [];
        if (!zeropsIsAgentRunnable(status.instanceId)) return [];
        if (!pictureActsOf(status.driver).has("picture")) return [];
        const model = (status.models.find((each) => each.isDefault === true) ?? status.models[0])
          ?.slug;
        if (model === undefined) return [];
        return [
          {
            instanceId: status.instanceId,
            name: status.displayName ?? DRAWER_NAMES[status.driver] ?? status.driver,
            driver: status.driver,
            model,
            switchable: getModelDisabledReason(status.instanceId, model) === null,
          },
        ];
      }),
    [activeProviderInstanceId, getModelDisabledReason, providerStatuses, zeropsIsAgentRunnable],
  );
  // More than one agent of this Mate is signed in and the person's own to run.
  const severalAgents = useMemo(
    () =>
      providerStatuses.filter(
        (status) =>
          status.enabled &&
          status.installed &&
          status.status === "ready" &&
          status.auth.status === "authenticated" &&
          zeropsIsAgentRunnable(status.instanceId),
      ).length > 1,
    [providerStatuses, zeropsIsAgentRunnable],
  );
  // The person's own agent, kept while one ask goes to another, and taken back after its send.
  const oneAskReturn = useRef<{
    readonly instanceId: Parameters<typeof onProviderModelSelect>[0];
    readonly model: string;
  } | null>(null);
  const drawWithForOneAsk = useCallback(
    (drawer: { readonly instanceId: string; readonly model: string }) => {
      const status = providerStatuses.find((each) => each.instanceId === drawer.instanceId);
      if (status === undefined) return;
      const own = activeThread?.modelSelection;
      oneAskReturn.current ??=
        own === undefined ? null : { instanceId: own.instanceId, model: own.model };
      onProviderModelSelect(status.instanceId, drawer.model);
    },
    [activeThread?.modelSelection, onProviderModelSelect, providerStatuses],
  );
  const sendThenTakeBack: typeof onSend = async (...args) => {
    const sent = await onSend(...args);
    const back = oneAskReturn.current;
    if (back !== null) {
      oneAskReturn.current = null;
      onProviderModelSelect(back.instanceId, back.model);
    }
    return sent;
  };
  const onExpandTimelineImage = useCallback(
    (preview: ExpandedImagePreview) => {
      updateConversationOverlays((current) => ({ ...current, expandedImage: preview }));
    },
    [updateConversationOverlays],
  );

  // A press that sends the person's message for them (Continue, Try again): queued as theirs, held
  // until it goes, and sent now; one that goes on with a turn that broke off names it.
  const sendAsPerson = (
    threadKey: string,
    prompt: string,
    continues?: string,
    /** A design's chip it carries before its words. */
    chip?: TerminalContextSelection,
  ) => {
    const message = useQueuedMessageStore.getState().enqueue(threadKey, {
      prompt,
      ...(continues === undefined ? {} : { continues }),
      images: [],
      terminalContexts:
        chip === undefined || activeThread === undefined
          ? []
          : [
              {
                ...chip,
                id: randomUUID(),
                threadId: activeThread.id,
                createdAt: new Date().toISOString(),
              },
            ],
      reviewComments: [],
      submissionIntent: "foreground",
      createdAt: new Date().toISOString(),
      holdUntilUserAction: true,
    });
    void onSend(undefined, "foreground", message);
  };
  // A design's ask sent as the person's message, its chip before its words, as the composer sends one.
  const sendDesignAsk = (words: string, chip: TerminalContextSelection) => {
    if (activeThreadKey === null) return;
    sendAsPerson(
      activeThreadKey,
      `${INLINE_TERMINAL_CONTEXT_PLACEHOLDER} ${words}`,
      undefined,
      chip,
    );
  };
  const restartContinue = (interruption: MateInterruption) => {
    const pending = activeServerThread?.session?.interruption;
    if (
      activeThreadKey === null ||
      pending == null ||
      pending.turnId !== interruption.turnId ||
      pending.messageId !== interruption.messageId
    )
      return;
    sendAsPerson(
      activeThreadKey,
      "Continue the work that was interrupted by the restart.",
      pending.turnId ?? undefined,
    );
  };
  // The Mate goes on with the limited work itself, on the agent picked where one was: a refusal is
  // said in the conversation it was pressed in.
  const goOnAfterLimit = (on?: Parameters<typeof continueAfterLimit>[0]["input"]["on"]) => {
    if (activeThread === undefined) return;
    const { environmentId, id: threadId } = activeThread;
    void continueAfterLimit({
      environmentId,
      input: { threadId, ...(on === undefined ? {} : { on }) },
    }).then((result) => {
      if (result._tag === "Success" || isAtomCommandInterrupted(result)) return;
      setThreadError(
        threadId,
        failureWords(squashAtomCommandFailure(result), "The work did not go on."),
      );
    });
  };
  const usageContinue = () => {
    if (activeThreadKey === null || activeThread === undefined) return;
    // The engine tries the provider itself: the held message, else the
    // limited work's resume. V1 continues by a message.
    if (engineConversation) {
      goOnAfterLimit();
      return;
    }
    sendAsPerson(activeThreadKey, "Continue the work that was paused.");
  };
  // The pause's other way on: the conversation switches to another agent the reader can run whose
  // account has room, and the work the limit holds goes on with it, in one press.
  const continueOnTarget = continueOnAgent(
    providerInstanceEntries,
    activeThread?.modelSelection.instanceId ?? null,
    (entry) => zeropsIsAgentRunnable(entry.instanceId),
    Date.now(),
  );
  // A crewmate's agent is its crew's, and so is carrying its work on: at its usage limit the ways
  // on are its crew row's (`crewLimitWays`), never this conversation's own agent switch or the
  // engine's resume, which a crewmate's conversation never arms.
  const crewLimitRow =
    activeCrewOrigin === null
      ? undefined
      : crew.snapshot?.attention.find(
          (row) =>
            row.kind === "usage-limit" &&
            (row.limit?.handles ?? [row.handle]).includes(activeCrewOrigin.crewmate),
        );
  const crewLimitOf =
    crewLimitRow === undefined || crew.snapshot == null
      ? null
      : crewLimitWays(crewLimitRow, crew.snapshot, limitOpenLogins);
  // This crewmate's own ways on: its login again, or the login it would move to.
  const crewLimit =
    crewLimitOf === null || activeCrewOrigin === null
      ? null
      : {
          again: crewLimitOf.again ? crewLimitOf.login : null,
          other:
            crewLimitOf.moves.find((move) => move.mate.handle === activeCrewOrigin.crewmate)?.to ??
            null,
        };
  const crewContinueOn = (login: string) => {
    if (activeCrewOrigin === null) return;
    continueCrewmateOn(activeCrewOrigin.crew, activeCrewOrigin.crewmate, login);
  };
  const usageContinueOn = (target: NonNullable<typeof continueOnTarget>) => {
    if (activeThread === undefined) return;
    // The Mate picks the agent and goes on with it in one step.
    goOnAfterLimit({ instanceId: target.instanceId, model: target.model });
  };
  // The limit's other way on, by the agent it moves to: the crew row's for a crewmate, else this
  // conversation's own switch where the engine runs it.
  const continueOnAgentName =
    watching || isWorking || continueWaitsOnAnswer
      ? null
      : inCrewChat
        ? (crewLimit?.other?.label ?? null)
        : !engineConversation || continueOnTarget === null
          ? null
          : continueOnTarget.name;
  const continueOnNow = () => {
    if (inCrewChat) {
      if (crewLimit?.other != null) crewContinueOn(crewLimit.other.id);
    } else if (continueOnTarget !== null) usageContinueOn(continueOnTarget);
  };
  // A run that broke off, tried again: the person's message asking for it, sent as a press that
  // goes on with that run.
  const tryAgain = (run: string | undefined) => {
    if (activeThreadKey === null) return;
    sendAsPerson(activeThreadKey, RUN_END_PRESSES.tryAgain.message, run);
  };
  // A press that aims the person's next message: its words in the composer, focused, theirs to send.
  const aimMessage = (words: string) => {
    const composer = composerRef.current;
    if (composer === null) return;
    composer.insertTextAtEnd(words, { ensureLeadingBoundary: true });
    composer.focusAtEnd();
  };
  // The "+" and the app bar's side panel press offer only the pages the person's reach opens.
  const panelProjectOpen = activeProject !== null;
  const panelHasHelpers = agentPanelModel.hasAgents;
  const panelCrewmate = activeThreadShell?.crew != null;
  const rightPanelAvailability = useMemo(
    () =>
      panelAvailability(
        resolveRightPanelAvailability({
          projectOpen: panelProjectOpen,
          hasHelpers: panelHasHelpers,
          zeropsProject: zeropsChrome.projectAvailability,
          crewStatus: crew.status,
          chief: chiefConversation,
          express: expressOn,
          crewmate: panelCrewmate,
        }),
        panelReach,
      ),
    [
      chiefConversation,
      crew.status,
      expressOn,
      panelCrewmate,
      panelHasHelpers,
      panelProjectOpen,
      panelReach,
      zeropsChrome.projectAvailability,
    ],
  );
  const onAddRightPanelSurface = (kind: Exclude<RightPanelLauncherKind, "terminal">): void => {
    switch (kind) {
      case "files":
        addFilesSurface();
        return;
      case "agents":
        addAgentsSurface();
        return;
      case "browser":
        addBrowserSurface();
        return;
      case "computer":
        addComputerSurface();
        return;
      case "data":
        addDataSurface();
        return;
      case "git":
        addGitSurface();
        return;
      case "crew":
        addCrewSurface();
        return;
      case "mcp":
        openConversationTools();
        return;
      case "vault":
        addVaultSurface();
        return;
      case "services":
        addServicesSurface();
        return;
      case "persona":
        addPersonaSurface();
        return;
      case "express":
        addExpressSurface();
        return;
      case "design":
        addDesignSurface();
        return;
      case "overview":
        addOverviewSurface();
        return;
    }
    kind satisfies never;
  };
  // What the header, the composer and the conversation's rows are handed to call: the same
  // functions for this view's life (`useStableHandlers`), so those children render for what they
  // show and not for each of the many reads this view renders for.
  const handed = useStableHandlers({
    restartContinue,
    usageContinue,
    crewContinueOn,
    withdrawHeldMessage: onWithdrawHeldMessage,
    takeBackStopped: onTakeBackStopped,
    sendMessageAgain: onSendMessageAgain,
    restoreConversation,
    tryAgain,
    aimMessage,
    startFreshConversation: () => void startFreshConversation(),
    runProjectScript,
    compactContext: onCompactContext,
    send: sendThenTakeBack,
    advanceActivePendingUserInput: onAdvanceActivePendingUserInput,
    dismissUserInput: onDismissUserInput,
    addRightPanelSurface: onAddRightPanelSurface,
    newThreadInProject: handleNewThreadInActiveProject,
    addProjectScript: saveProjectScript,
    updateProjectScript,
    deleteProjectScript,
    answerFromCall: onAnswerFromCall,
    continueOnNow,
  });
  // The limit's other way on, one object while it names the same agent: the conversation's rows
  // render for it (`TimelineRowSharedState`), not for each of this view's renders.
  const continueOnPress = handed.continueOnNow;
  const continueOn = useMemo(
    () =>
      continueOnAgentName === null ? null : { agent: continueOnAgentName, press: continueOnPress },
    [continueOnAgentName, continueOnPress],
  );
  // The app bar's Mate menu lists the same pages as the tab strip's "+", checking those
  // standing open (`MateAppBar`). One object while they stay, so the header renders for what it
  // shows and not for each of this view's renders.
  const panelOpenKinds = rightPanelOpen
    ? rightPanelState.surfaces.map((surface) => surface.kind).join(" ")
    : "";
  const panelLiveAgents = agentPanelModel.liveCount;
  const addRightPanelSurface = handed.addRightPanelSurface;
  const sidePanel = useMemo(
    () => ({
      actions: surfaceActions({
        availability: rightPanelAvailability,
        onAdd: addRightPanelSurface,
        onAddTerminal: addTerminalSurface,
        liveAgentCount: panelLiveAgents,
      }),
      open: new Set<string>(panelOpenKinds === "" ? [] : panelOpenKinds.split(" ")),
    }),
    [
      addRightPanelSurface,
      addTerminalSurface,
      panelLiveAgents,
      panelOpenKinds,
      rightPanelAvailability,
    ],
  );
  const callPanel = useCallPanel({
    thread: activeThreadRef,
    pages: sidePanel.actions,
    addresses: browserAddresses,
    read: appAddressesRead,
    from: appAddressesFrom,
    copies: workCopies,
    changes: appChanges,
    working: isWorking,
    runningTurnId: activeRunningTurnId,
    steps: workLogEntries,
    entries: zeropsThreadModel.entries,
    appId: viewGroupId,
    mates: zeropsMates,
    covers: {
      panel: shouldUseRightPanelSheet || panelMaximizedByPerson,
      design: !designBeside.fits,
    },
    close: closePreviewPanel,
    surface: panelAside ? null : activeRightPanelSurface,
    design: designInView,
  });

  // Empty state: no active thread
  if (!activeThread) {
    return <NoActiveThreadState />;
  }

  const rightPanelCoversHeader = shouldUseRightPanelSheet && isMobileViewport;
  const panelToggleControls = (
    <PanelLayoutControls
      terminalAvailable={terminalOpens && activeProject !== null}
      terminalOpen={terminalUiState.terminalOpen}
      terminalShortcutLabel={shortcutLabelForCommand(keybindings, "terminal.toggle")}
      rightPanelAvailable={drawnRightPanel.toggle && activeProject !== null}
      rightPanelOpen={rightPanelOpen}
      rightPanelShortcutLabel={shortcutLabelForCommand(keybindings, "rightPanel.toggle")}
      // Suppressed while the Agents surface is visible: the roster itself is
      // on screen, so the toggle badge would be pointing at nothing.
      liveAgentCount={
        rightPanelOpen && activeRightPanelSurface?.kind === "agents" ? 0 : agentPanelModel.liveCount
      }
      onToggleTerminal={toggleTerminalVisibility}
      onToggleRightPanel={toggleRightPanel}
    />
  );
  const panelLayoutControls = (
    <ConversationTitlebarControls
      rightPanelOpen={rightPanelOpen}
      shouldUseRightPanelSheet={shouldUseRightPanelSheet}
      rightPanelMaximized={rightPanelMaximized}
      toggleRightPanelMaximized={toggleRightPanelMaximized}
      panelToggleControls={panelToggleControls}
    />
  );
  const conversationTools = isServerThread
    ? {
        threadId: activeThread.id,
        driver: threadDriver,
        proposals: mcpProposals,
      }
    : undefined;
  // A Mate's conversation is headed by its app bar, whose Mate menu opens the side panel's pages:
  // no corner toggles over it.
  const appBarHeads = headerLead(ownMate.kind, { chief: chiefConversation }) === "strip";
  function renderRightPanel(threadRef: ScopedThreadRef) {
    // A Chief's overview opens wide enough for two of its cards side by side, as its opening's
    // panel stood (`conversationPanelWidth`).
    const rightPanelDefaultWidth = conversationPanelWidth({
      chief: chiefConversation,
      surfaces: rightPanelState.surfaces,
    });
    // The browser is its site under its Mate bar, drawn by `PanelBrowser`: no page and no head over it.
    const rightPanelPageBody =
      activeRightPanelSurface && activeRightPanelSurface.kind !== "browser" ? (
        <Suspense fallback={<Loading label="The panel" shape="room" />}>
          {(() => {
            switch (activeRightPanelSurface.kind) {
              case "terminal":
                return !terminalOpens ? (
                  <TerminalOfItsOwner
                    owner={admissionOwner?.isViewer === false ? admissionOwner.called : undefined}
                    serviceId={
                      admissionMate.kind === "mate" ? admissionMate.mate.serviceId : undefined
                    }
                  />
                ) : (
                  <PersistentThreadTerminalPanel
                    visible={rightPanelOpen}
                    threadRef={threadRef}
                    surface={activeRightPanelSurface}
                    launchContext={activeTerminalLaunchContext ?? null}
                    focusRequestId={terminalFocusRequestId}
                    keybindings={keybindings}
                    onAddTerminalContext={addTerminalContextToDraft}
                    onSplitTerminal={splitPanelTerminal}
                    onSplitTerminalVertical={splitPanelTerminalVertical}
                    onNewTerminal={addTerminalSurface}
                    onActiveTerminalChange={activatePanelTerminal}
                    onCloseTerminal={closePanelTerminal}
                    splitShortcutLabel={splitTerminalShortcutLabel ?? undefined}
                    splitVerticalShortcutLabel={splitTerminalVerticalShortcutLabel ?? undefined}
                    newShortcutLabel={newTerminalShortcutLabel ?? undefined}
                    closeShortcutLabel={closeTerminalShortcutLabel ?? undefined}
                    files={terminalFiles}
                  />
                );
              case "agents":
                return (
                  <AgentsPanel
                    key={activeThreadKey}
                    model={agentPanelModel}
                    groups={helperGroups}
                    activities={threadActivities}
                    environmentId={threadRef.environmentId}
                    threadId={threadRef.threadId}
                    waitingOn={helpersWaitOn}
                    showsScript={drawnRightPanel.draws({ kind: "file" })}
                    onAnswer={
                      conversationOffers.write &&
                      helpersWaitOn === null &&
                      (activePendingApproval !== null || activePendingUserInput !== null)
                        ? focusHelperAsk
                        : undefined
                    }
                  />
                );
              case "computer":
                return (
                  <LazyComputerPanel mateName={pageMateName} threadRef={zeropsChrome.threadRef} />
                );
              case "data":
                // Every open Data tab stays mounted, the inactive ones hidden:
                // a switch between db and db2 keeps each tab's tree, selection,
                // sort and filters exactly where they were.
                return rightPanelState.surfaces
                  .filter((surface) => surface.kind === "data")
                  .map((surface) => {
                    const service = "service" in surface ? surface.service : undefined;
                    return (
                      <div
                        className="contents"
                        data-zerops-data-surface={surface.id}
                        hidden={surface.id !== activeRightPanelSurface.id}
                        key={`${zeropsChrome.threadRef?.environmentId}:${service ?? ""}`}
                      >
                        <ZeropsDataPanel
                          maximized={rightPanelMaximized}
                          mateName={pageMateName}
                          onAddContext={addTerminalContextToDraft}
                          onAskForDatabase={conversationOffers.write ? askForDatabase : undefined}
                          onOpenService={openDataSurface}
                          onToggleMaximized={
                            canMaximizeRightPanel ? toggleRightPanelMaximized : undefined
                          }
                          service={service}
                          threadRef={zeropsChrome.threadRef}
                        />
                      </div>
                    );
                  });
              case "git":
                return (
                  <LazyCodeChanges
                    composerDraftTarget={composerDraftTarget}
                    key={activeThreadKey}
                    mateName={pageMateName}
                  />
                );
              case "crew":
                // One Mate's crew: another Mate's draws afresh, its sheets and drafts closed. A crew
                // closed to this viewer offers the conversation's one way out, its one dialog.
                return (
                  <CrewPanel
                    arrivalOffer={stageOffer}
                    key={threadRef.environmentId}
                    onSignIn={zeropsSignInDialog.openFor}
                    threadRef={threadRef}
                  />
                );
              case "mcp":
                return (
                  <McpPanel
                    conversation={conversationTools}
                    environmentId={threadRef.environmentId}
                    focus={toolsRequest?.focus}
                    key={activeThreadKey}
                    mateName={pageMateName}
                    presentation={{ kind: "panel" }}
                    writable={conversationOffers.write}
                  />
                );
              case "vault":
                // One Mate's vault: another Mate's draws afresh, nothing open or half-typed carried over.
                return (
                  <VaultPanelContainer
                    environmentId={threadRef.environmentId}
                    key={threadRef.environmentId}
                  />
                );
              case "services":
                // One Mate's own project: another Mate's draws its own list.
                return (
                  <MateServicesTab
                    environmentId={threadRef.environmentId}
                    key={threadRef.environmentId}
                  />
                );
              case "persona":
                // One Mate's persona: another Mate's draws afresh, no editor or draft carried over.
                // Choosing and writing it are its operator's (`mateReach`): anyone else reads it.
                return (
                  <MatePersonaPanel
                    environmentId={threadRef.environmentId}
                    key={threadRef.environmentId}
                    mate={pageMateName ?? null}
                    presentation="panel"
                    writable={reach.operate}
                  />
                );
              case "express":
                // What the person saves lands in the composer like a pasted picture.
                return expressOn ? (
                  <ExpressPanel
                    environmentId={expressHistory.environmentId}
                    history={expressHistory.history}
                    mate={pageMateName}
                    onAnswer={answerPictureAsk}
                    onAttach={(files) =>
                      composerRef.current?.addDroppedFiles(files, { keepOriginal: true })
                    }
                    threadId={threadRef.threadId}
                    onEditingChange={takeRoomWhile}
                  />
                ) : null;
              case "design":
                // One design's canvas, or the way in to the Mate's designs.
                return (
                  <LazyDesignPanel
                    codeFolder={gitCwd ?? null}
                    composer={composerRef}
                    driver={selectedProvider}
                    driverModels={activeProviderStatus?.models ?? NO_PROVIDER_MODELS}
                    drawers={pictureDrawers}
                    severalAgents={severalAgents}
                    onDrawWith={drawWithForOneAsk}
                    onSendAsk={sendDesignAsk}
                    onSignInDrawer={(agent) => zeropsSignInDialog.openFor(agent)}
                    key={`${threadRef.environmentId}:${activeRightPanelSurface.id}`}
                    mate={pageMateName}
                    // Said on the tab only where the banner over the composer is out of sight.
                    mateAway={rightPanelMaximized || sheetWide ? mateAwayLine : null}
                    onAsks={revealConversation}
                    working={isWorking}
                    writable={reach.operate}
                    path={"path" in activeRightPanelSurface ? activeRightPanelSurface.path : null}
                    threadRef={threadRef}
                    app={{
                      addresses: browserAddresses,
                      from: appAddressesFrom,
                      groupId: viewGroupId,
                    }}
                  />
                );
              case "overview":
                // The organization's cards, the overview page itself, in the Chief's panel.
                return (
                  <div className="h-full min-h-0 overflow-y-auto">
                    {/* Its cards' Mates wear their own faces, not the Chief's mark. */}
                    <MateFaceAsMark.Provider value={false}>
                      <ZeropsProjectsPage inPanel />
                    </MateFaceAsMark.Provider>
                  </div>
                );
              case "files":
              case "file":
                if (!activeProject || !gitCwd) return null;
                return (
                  <Suspense fallback={<Loading label="The files" shape="room" />}>
                    <FilePreviewPanel
                      key={`${activeProject.environmentId}:${gitCwd}`}
                      environmentId={activeProject.environmentId}
                      cwd={gitCwd}
                      workspaceRoot={activeProject.workspaceRoot}
                      projectName={activeProjectDisplayName ?? activeProject.title}
                      threadRef={threadRef}
                      composerDraftTarget={composerDraftTarget}
                      keybindings={keybindings}
                      availableEditors={availableEditors}
                      relativePath={
                        activeRightPanelSurface.kind === "file"
                          ? activeRightPanelSurface.relativePath
                          : null
                      }
                      revealLine={activeFileSurface?.revealLine ?? null}
                      revealRequestId={activeFileSurface?.revealRequestId ?? 0}
                      onOpenFile={openFileSurface}
                      onSettleReveal={settleFileReveal}
                      onPendingChange={handleFilePendingChange}
                    />
                  </Suspense>
                );
            }
            const exhaustiveSurface: never = activeRightPanelSurface;
            return exhaustiveSurface;
          })()}
        </Suspense>
      ) : null;
    const rightPanelContent =
      rightPanelPageBody === null || activeRightPanelSurface === null ? null : (
        <RightPanelPage kind={activeRightPanelSurface.kind}>{rightPanelPageBody}</RightPanelPage>
      );

    const tabs = (
      <RightPanelTabs
        addresses={browserAddresses}
        groupId={viewGroupId}
        mode={shouldUseRightPanelSheet ? "sheet" : "inline"}
        {...(shouldUseRightPanelSheet
          ? {}
          : { widthStorageKey: `t3code:preview-panel-width:${activeThreadKey}` })}
        {...(shouldUseRightPanelSheet || rightPanelDefaultWidth === undefined
          ? {}
          : { defaultWidth: rightPanelDefaultWidth })}
        // Same effective inset as the closed-state titlebar controls
        // (pr-3 in the tab bar plus this pixel equals the absolute
        // right inset plus mr-px), so the cluster does not creep when
        // the sheet opens.
        {...(appBarHeads && !isMobileViewport ? { onClosePanel: closePreviewPanel } : {})}
        layoutControls={
          appBarHeads && !shouldUseRightPanelSheet ? (
            <RightPanelMaximizeControl
              maximized={rightPanelMaximized}
              onToggle={toggleRightPanelMaximized}
            />
          ) : shouldUseRightPanelSheet ? (
            <div className="mr-px flex items-center">
              {isMobileViewport ? (
                // A phone's sheet covers the conversation whole: its way back is a close, where
                // the toggle that opened it stood.
                <Button
                  aria-label="Close panel"
                  onClick={closePreviewPanel}
                  size="icon-md"
                  variant="ghost"
                >
                  <XIcon />
                </Button>
              ) : (
                <>
                  {/* A tablet's or a zoomed window's sheet grows to the whole window, as the
                      panel beside the conversation does. */}
                  {designShown ? null : (
                    <RightPanelMaximizeControl maximized={sheetWide} onToggle={toggleSheetWide} />
                  )}
                  {appBarHeads ? null : panelToggleControls}
                </>
              )}
            </div>
          ) : null
        }
        maximized={rightPanelMaximized}
        wide={designShown}
        aside={panelAside}
        onRevealConversation={revealConversation}
        surfaces={rightPanelState.surfaces}
        activeSurfaceId={activeRightPanelSurface?.id ?? null}
        pendingSurfaceIds={pendingFileSurfaceIds}
        terminalLabelsById={activeTerminalLabelsById}
        onActivate={activateRightPanelSurface}
        onCloseSurface={closeRightPanelSurface}
        onCloseOtherSurfaces={closeOtherRightPanelSurfaces}
        onCloseSurfacesToRight={closeRightPanelSurfacesToRight}
        onCloseAllSurfaces={closeAllRightPanelSurfaces}
        onCopyFilePath={copyRightPanelFilePath}
        availability={rightPanelAvailability}
        launcher={drawnRightPanel.launcher}
        onAdd={onAddRightPanelSurface}
        onAddTerminal={addTerminalSurface}
        liveAgentCount={agentPanelModel.liveCount}
      >
        {rightPanelContent}
        <PanelBrowser
          key={activeThreadKey}
          threadRef={threadRef}
          surfaces={rightPanelState.surfaces}
          activeSurfaceId={activeRightPanelSurface?.id ?? null}
          addresses={browserAddresses}
          read={appAddressesRead}
          from={appAddressesFrom}
          groupId={viewGroupId}
        />
      </RightPanelTabs>
    );
    return shouldUseRightPanelSheet ? (
      <RightPanelSheet open onClose={closePreviewPanel} wide={sheetWide}>
        {tabs}
      </RightPanelSheet>
    ) : (
      tabs
    );
  }

  const workspaceFileDropHandlers = makeWorkspaceFileDropHandlers({
    setDragActive: setIsWorkspaceFileDragActive,
    addFiles: (files) => composerRef.current?.addDroppedFiles(files),
    // Every environment here is remote, so a local folder path means nothing
    // to the agent; the drop is refused instead of uploading an empty file.
    addFolders: () => {
      noticeDoor.add({
        type: "error",
        title: "Folders can't be dropped into remote environments",
        description: "Drop the files themselves instead.",
      });
    },
    pictureNotReady: () => setThreadError(activeThreadId, PICTURE_NOT_READY),
  });
  const externalComposerDrawerAttached =
    composerBannerItems.length > 0 || shownThreadSyncPhase !== null;

  const page = (
    <ServiceBrowserScope
      ref={designBeside.row}
      threadRef={activeThreadRef}
      addresses={browserAddresses}
      resolveAppLink={resolveAppLink}
      resolveDraftAddress={resolveDraftAddress}
      className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden bg-background"
    >
      {rightPanelOpen && !shouldUseRightPanelSheet && !appBarHeads ? panelLayoutControls : null}
      {/* The design its panel shows is asked for with the conversation, before the panel's code. */}
      {activeThreadRef !== null &&
      activeRightPanelSurface?.kind === "design" &&
      "path" in activeRightPanelSurface ? (
        <DesignHold
          environmentId={activeThreadRef.environmentId}
          path={activeRightPanelSurface.path}
        />
      ) : null}
      <div
        className={cn(
          "flex min-h-0 min-w-0 flex-col overflow-x-hidden",
          rightPanelMaximized ? "w-0 flex-none" : "flex-1",
        )}
        data-chat-column-maximized-away={rightPanelMaximized ? "true" : "false"}
      >
        {/* Top bar */}
        <WorkspacePageHeader
          data-chat-header
          electron={isElectron}
          reserveNativeControls={reserveTitleBarControlInset && !inlineRightPanelOwnsTitleBar}
          className={cn(
            "relative bg-toolbar text-toolbar-foreground",
            // Across the app bar its end stands as far from the edge as its presses from the top.
            appBarHeads && "pr-(--workspace-bar-end) pl-(--workspace-bar-start)",
          )}
        >
          {/* A phone's sheet covers the whole header, so the header stays as it is under it: its
              toggle and its actions stand where they stood as the sheet comes and goes. */}
          {!appBarHeads && (!rightPanelOpen || rightPanelCoversHeader) ? panelLayoutControls : null}
          <ChatHeader
            watching={watching}
            activeThreadEnvironmentId={activeThread.environmentId}
            activeThreadId={activeThread.id}
            activeThreadTitle={activeThread.title}
            activeThreadTask={activeThreadTask ?? undefined}
            conversationLoading={threadDetailLoading}
            isServerThread={isServerThread}
            activeProjectName={activeProjectDisplayName}
            activeProjectCwd={activeProject?.workspaceRoot ?? null}
            activeProjectFaviconPath={activeProject?.faviconPath ?? null}
            openInCwd={gitCwd}
            activeProjectScripts={activeProjectScripts}
            preferredScriptId={
              activeProject ? (lastInvokedScriptByProjectId[activeProject.id] ?? null) : null
            }
            keybindings={keybindings}
            availableEditors={availableEditors}
            rightPanelOpen={rightPanelOpen && !rightPanelCoversHeader}
            terminalOpen={terminalUiState.terminalOpen}
            onToggleTerminal={
              terminalOpens && activeProject !== null ? toggleTerminalVisibility : undefined
            }
            onNewThreadInProject={handed.newThreadInProject}
            {...(activeDraftLogicalProjectKey
              ? { onOpenProjectSettings: handleOpenDraftProjectSettings }
              : {})}
            onRunProjectScript={handed.runProjectScript}
            onAddProjectScript={handed.addProjectScript}
            onUpdateProjectScript={handed.updateProjectScript}
            onDeleteProjectScript={handed.deleteProjectScript}
            sidePanel={sidePanel}
          />
        </WorkspacePageHeader>
        {watching ? null : zeropsSignInDialog.dialog}
        {/* A change's pages on the canvas, from its card's one press, over the conversation. */}
        <ChangeCanvasHost addresses={appAddresses} canvas={LazyReviewCanvas} />

        {/* Main content area with optional plan sidebar */}
        <div className="flex min-h-0 min-w-0 flex-1">
          {/* Chat column */}
          <div
            className="relative flex min-h-0 min-w-0 flex-1 flex-col"
            data-chat-workspace-drop-target="true"
            onDragEnter={watching ? undefined : workspaceFileDropHandlers.onDragEnter}
            onDragOver={watching ? undefined : workspaceFileDropHandlers.onDragOver}
            onDragLeave={watching ? undefined : workspaceFileDropHandlers.onDragLeave}
            onDrop={watching ? undefined : workspaceFileDropHandlers.onDrop}
          >
            <WorkspaceFileDropOverlay shown={!watching && isWorkspaceFileDragActive} />
            {/* Its open asks to connect a repository to GitHub, drawn or not. */}
            <MirrorAskWatch
              threadRef={!watching && routeKind === "server" ? routeThreadRef : null}
            />
            <OpenMateProvider>
              <OpenDraftHolderProvider>
                <DesignBesideContext value={designBesidePath}>
                  <ConversationTranscript
                    timeline={{
                      open: routeThreadKey,
                      insetMeasured: watching || timelineInsetMeasured,
                      insetRemembered: watching || rememberedInset !== undefined,
                      crewTimeline,
                      timeline: {
                        // A colleague's Mate is read along as a watched one: its asks wait on its owner.
                        watching: watching || admissionOwner?.isViewer === false,
                        arrivalOffer: stageOffer,
                        agentPanelModel,
                        helperGroups,
                        helpersWaitOn,
                        onOpenAgents: panelDraws({ kind: "agents" }, reach)
                          ? addAgentsSurface
                          : undefined,
                        working: dockModel,
                        endNotice,
                        onDismissEndNotice: watching ? undefined : dismissEndNotice,
                        liveJobs,
                        isWorking,
                        workingStepLabel,
                        isCompacting,
                        compactingSince,
                        originAsks,
                        mirrorAsks,
                        startAsks,
                        startAsk: startReading,
                        boardAsks,
                        isStopping,
                        activeTurnStartedAt: activeWorkStartedAt,
                        listRef: legendListRef,
                        timelineEntries: conversationEntries,
                        changesLeft,
                        turnsLeft,
                        releasesEnded,
                        latestTurn: activeLatestTurn,
                        runningTurnId: activeRunningTurnId,
                        activeThreadEnvironmentId: activeThread.environmentId,
                        routeThreadKey,
                        keepsDraftMessage:
                          draftArrival.fromItsDraft ||
                          (routeKind === "draft" &&
                            timelineMessages.some((message) => message.role === "user")),
                        provider:
                          activeThread.session?.providerName ??
                          conversationProviderStatus?.driver ??
                          null,
                        ...(!watching && activeProject
                          ? { onRunShellCommand: runShellCommand }
                          : {}),
                        onImageExpand: onExpandTimelineImage,
                        markdownCwd: gitCwd ?? undefined,
                        resolvedTheme,
                        timestampFormat,
                        workspaceRoot: gitCwd ?? undefined,
                        skills: activeProviderStatus
                          ? resolveProviderSkillsForCwd(activeProviderStatus, gitCwd)
                          : EMPTY_PROVIDER_SKILLS,
                        anchorMessageId: timelineAnchorMessageId,
                        onAnchorReady: onTimelineAnchorReady,
                        contentInsetEndAdjustment:
                          watching || zeropsArrivalHoldsComposer ? 0 : timelineInsetEnd,
                        askRoomEnd:
                          watching || zeropsArrivalHoldsComposer
                            ? 0
                            : roomOverEnd({
                                asking: composerAskingHeight,
                                inset: composerOverlayHeight,
                              }) + waitingPointerRoom,
                        askInComposer: composerAsks,
                        footReading: zeropsFooter === "held",
                        liveFollowEnabled: timelineLiveFollowEnabled,
                        onIsAtEndChange,
                        onPersonInput: onTimelinePersonInput,
                        onManualNavigation: cancelTimelineLiveFollowForUserNavigation,
                        cancelPositionRestoreRef,
                        hideEmptyPlaceholder:
                          isDraftHeroState ||
                          threadDetailLoading ||
                          conversationContentPending({
                            messageCount: activeThread?.messages.length ?? 0,
                            shell: activeThreadShell ?? null,
                          }),
                        loading: threadDetailLoading && !isDraftHeroState,
                        syncing: threadSyncPhase !== null || threadDetailLoading,
                        queuedMessages,
                        notices: noticesOverComposer
                          ? EMPTY_CONVERSATION_NOTICES
                          : conversationNotices,
                        usagePause: activeThreadShell?.usagePause ?? null,
                        limit,
                        away: mateAway,
                        interruption: activeServerThread?.session?.interruption ?? null,
                        onRestartContinue:
                          watching ||
                          isWorking ||
                          isSendBusy ||
                          queueBlockedByPendingRequest ||
                          !admission.canSend
                            ? null
                            : handed.restartContinue,
                        // A message sent while the limit holds waits, and takes neither press away.
                        onUsageContinue:
                          watching || isWorking || continueWaitsOnAnswer
                            ? null
                            : inCrewChat
                              ? crewLimit?.again == null
                                ? null
                                : () => handed.crewContinueOn(crewLimit.again!)
                              : handed.usageContinue,
                        continueOn,
                        usageContinueTries: engineConversation || inCrewChat,
                        onWithdrawHeldMessage:
                          !watching && engineConversation ? handed.withdrawHeldMessage : null,
                        onTakeBackStopped:
                          !watching && engineConversation ? handed.takeBackStopped : null,
                        onSendAgain:
                          !watching && admission.canSend && engineConversation
                            ? handed.sendMessageAgain
                            : null,
                        sendAgainFrom,
                        onRestore:
                          watching || restoringThreadKey === activeThreadKey
                            ? null
                            : handed.restoreConversation,
                        // The viewer's own Mate heads their messages You: absent, as the timeline reads it.
                        asker:
                          admissionOwner?.isViewer === true ? undefined : mateAsker(admissionOwner),
                        onTryAgain:
                          watching ||
                          isWorking ||
                          isSendBusy ||
                          queueBlockedByPendingRequest ||
                          !admission.canSend
                            ? null
                            : handed.tryAgain,
                        onAimMessage: watching || !admission.canSend ? null : handed.aimMessage,
                        onSummarise:
                          watching || isWorking || !admission.canSend
                            ? null
                            : handed.compactContext,
                        onSteerQueuedMessage: watching ? undefined : onSteerQueuedMessage,
                        queueBlockedByAnswer: queueBlockedByPendingRequest,
                        questionAskedBelow: !watching && pendingUserInputs.length > 0,
                        automatedTask: activeThreadTask,
                        steerQueuedMessageShortcutLabel: shortcutLabelForCommand(
                          keybindings,
                          "thread.steerQueuedMessage",
                          { context: { terminalFocus: false } },
                        ),
                        onRemoveQueuedMessage: watching ? undefined : onRemoveQueuedMessage,
                        topFadeEnabled: true,
                        loadEarlier: loadEarlierTurns,
                      },
                    }}
                    watcher={
                      watching
                        ? {
                            environmentId,
                            ownerName: foreignOwnerName,
                            banners: composerBannerItems,
                            pendingApprovals,
                            pendingUserInputs,
                          }
                        : undefined
                    }
                    overlay={
                      <>
                        {/* The conversation's tasks, watched for a refused stop; keyed by the
                    conversation so one never says another's. */}
                        {activeThreadTasks.length > 0 &&
                        isServerThread &&
                        activeThreadEnvironmentId !== null ? (
                          <MateTaskWatch
                            conversationId={activeThread.id}
                            environmentId={activeThreadEnvironmentId}
                            key={routeThreadKey}
                            tasks={activeThreadTasks}
                          />
                        ) : null}

                        {watching ? (
                          <div className="pointer-events-none absolute inset-x-0 bottom-0">
                            <ScrollToEndButton
                              onJumpToLatest={jumpToLatest}
                              shown={showScrollToBottom}
                            />
                          </div>
                        ) : null}
                        {admissionMate.kind === "mate" && !isDraftHeroState ? (
                          <ConversationWaitingPointer
                            bottom={
                              watching ? 0 : Math.max(composerOverlayHeight, composerAskingHeight)
                            }
                            cards={waitingCards}
                            listRef={legendListRef}
                            threadKey={routeThreadKey}
                          />
                        ) : null}
                      </>
                    }
                  />
                </DesignBesideContext>
              </OpenDraftHolderProvider>
            </OpenMateProvider>

            {/* Input bar — centered hero while a draft has no messages, docked at the bottom otherwise */}
            <ConversationOpeningWaits
              as="div"
              foot
              shown={!watching}
              ref={setComposerOverlayElement}
              data-conversation-footer=""
              data-chat-composer-overlay="true"
              data-chat-composer-hero={isDraftHeroState ? "true" : undefined}
              className={cn(
                isDraftHeroState
                  ? // Padded by what stands over the composer (the face, the question and their gaps), so
                    // the three are centred as one.
                    "pointer-events-none absolute inset-0 z-20 flex items-center pt-draft-lead"
                  : // Docked at the column's foot, a full-screen composer's overlay takes the whole
                    // column and keeps the composer at its foot.
                    "pointer-events-none absolute inset-x-0 bottom-0 z-20 pt-6 has-data-composer-full:top-0 has-data-composer-full:flex has-data-composer-full:flex-col has-data-composer-full:justify-end sm:pt-7",
                // Full screen, the conversation stands behind a backdrop that fades in and out.
                "group/foot has-data-composer-full:before:pointer-events-auto has-data-composer-full:before:absolute has-data-composer-full:before:inset-0 has-data-composer-full:before:z-0 has-data-composer-full:before:animate-backdrop-in has-data-composer-full:before:bg-background has-data-composer-full:before:transition-opacity has-data-composer-full:before:duration-200 has-data-composer-full:before:ease-out-strong has-data-[composer-full=leaving]:before:pointer-events-none has-data-[composer-full=leaving]:before:opacity-0 motion-reduce:before:animate-none motion-reduce:before:transition-none",
              )}
            >
              {isDraftHeroState ? null : (
                <ScrollToEndButton onJumpToLatest={jumpToLatest} shown={showScrollToBottom} />
              )}
              <div
                ref={attachDraftHeroTransitionGroupRef}
                className="w-full ps-(--workspace-gutter-start) pe-(--workspace-gutter-end)"
              >
                <ConversationOpeningArrival onArrive={scheduleComposerFocus} />
                {routeKind === "server" ? (
                  <FocusAhead key={routeThreadKey} onStand={scheduleComposerFocus} />
                ) : null}
                <div
                  className={cn(
                    "group/footer relative z-10",
                    // A held composer keeps its room unseen; that room lets presses through to
                    // what stands under it (a sign-in's last cards), its other parts still reached.
                    zeropsArrivalHoldsComposer
                      ? "pointer-events-none *:pointer-events-auto"
                      : "pointer-events-auto",
                  )}
                  data-footer-parts=""
                >
                  {isDraftHeroState ? (
                    // Makes room for a call over the box; the box itself keeps its place.
                    <div className="absolute inset-x-0 bottom-full z-0 transition-transform duration-300 ease-out-strong group-has-data-call-lane/footer:-translate-y-9 motion-reduce:transition-none">
                      <div
                        className="pb-9"
                        data-mobile-draft-headline={forceExpandedMobileComposer ? "" : undefined}
                      >
                        <DraftHeroHeadline
                          activeProjectRef={activeProjectRef}
                          activeProjectTitle={activeProjectDisplayName ?? null}
                        />
                      </div>
                      <NoticesOverComposer notices={conversationNotices} />
                    </div>
                  ) : (
                    <>
                      {noticesOverComposer ? (
                        // No conversation to hold them: they stand just above the composer, over
                        // the empty state, holding no room in the composer's frame.
                        <div className="pointer-events-auto absolute inset-x-0 bottom-full">
                          <NoticesOverComposer notices={conversationNotices} />
                        </div>
                      ) : null}
                      {/* The lead's plan waits above its composer, where its answer ends (PRD §4.6).
                        It is read after the conversation: it stands over the conversation's end,
                        as an ask does, and never moves it (`data-over-conversation`, read where
                        the footer is measured). */}
                      {activeCrewmate?.crewmate.kind === "lead" &&
                      activeCrewmate.crewmate.currentThreadId === threadId ? (
                        <div className="mx-auto w-full max-w-3xl pb-2" data-over-conversation="">
                          <CrewLeadPlan
                            crewId={crewOfThread(threadId) ?? ""}
                            environmentId={environmentId}
                          />
                        </div>
                      ) : null}
                    </>
                  )}
                  {shownThreadSyncPhase ? (
                    <ThreadSyncStatusPill phase={shownThreadSyncPhase} />
                  ) : null}
                  <div
                    // While a new Mate's stand-up waits on this person, the conversation's one
                    // message is its headline: the composer keeps its place (it is what sends the
                    // stand-up) but is neither seen nor reached, and fades back once it has gone.
                    aria-hidden={zeropsArrivalHoldsComposer ? true : undefined}
                    className="relative"
                    data-footer-composer=""
                    inert={zeropsArrivalHoldsComposer}
                    data-mobile-composer={forceExpandedMobileComposer ? "" : undefined}
                  >
                    {/* In a new conversation the box stands mid-page: a call beginning over it moves nothing. */}
                    <div
                      ref={setCallLane}
                      className={cn(isDraftHeroState && "absolute inset-x-0 bottom-full")}
                    />
                    <div
                      data-room-held={zeropsFooter === "held" ? "" : undefined}
                      data-slot="composer-shell"
                      className={cn(
                        // Unseen while the stand-up holds it, back in 200 ms once it has gone,
                        // nothing around it moving; unseen and shown in the frame the answer
                        // comes while who writes here is not known (`ComposerRoomHeld`).
                        "chat-composer-glass-shell relative mx-auto w-full max-w-3xl transition-opacity duration-200 ease-out-strong data-room-held:invisible",
                        zeropsArrivalHoldsComposer && "opacity-0",
                        // With notices in it the card is drawn whole, so its ground is theirs too.
                        externalComposerDrawerAttached &&
                          composerBannerItems.length === 0 &&
                          "chat-composer-glass-shell-attached",
                      )}
                    >
                      <div className="chat-composer-glass-host relative z-10 w-full">
                        <div ref={attachDraftHeroComposerAnchorRef} className="relative z-10">
                          <div data-over-conversation="">
                            <ComposerBannerStack items={composerBannerItems} />
                            <AgentAdmissionExplanation
                              attention={admissionPlacement.composer}
                              onAction={openAgentAuthDialog}
                            />
                          </div>
                          {zeropsFooter === "held" ? (
                            <ComposerRoomHeld draft={zeropsHeldDraft} />
                          ) : colleagueReadOnly !== null ? (
                            <ZeropsReadOnlyConversationFooter
                              environmentId={environmentId}
                              pendingApprovals={pendingApprovals}
                              pendingUserInputs={pendingUserInputs}
                              readOnly={colleagueReadOnly}
                            />
                          ) : composerPlace !== null ? (
                            <ComposerPlaceLine notice={composerPlace} />
                          ) : (
                            <ChatComposer
                              composerRef={composerRef}
                              composerDraftTarget={composerDraftTarget}
                              environmentId={environmentId}
                              routeKind={routeKind}
                              routeThreadRef={routeThreadRef}
                              draftId={draftId}
                              activeThreadId={activeThreadId}
                              activeThreadEnvironmentId={activeThread?.environmentId}
                              activeThread={activeThread}
                              activeThreadShell={threadShell}
                              threadDetailLoading={threadDetailLoading}
                              conversationIn={conversationIsIn({
                                serverThread: routeKind === "server",
                                status: routeThreadState.status,
                              })}
                              onWriting={onWriting}
                              promptHistoryMessages={timelineMessages}
                              isServerThread={isServerThread}
                              isLocalDraftThread={isLocalDraftThread}
                              forceExpandedOnMobile={
                                forceExpandedMobileComposer && isDraftHeroState
                              }
                              projectSelectionRequired={
                                isLocalDraftThread && activeProject === null
                              }
                              connectedPlaceholder={
                                crewComposerPlaceholder ?? composerPlaceholders.connected
                              }
                              idlePlaceholder={crewComposerPlaceholder ?? composerPlaceholders.idle}
                              drawPlaceholder={composerPlaceholders.draw}
                              mentionCrewmates={crewMentions}
                              // A crewmate's chat from its first paint: never the saved model.
                              crewmateModel={
                                inCrewChat ? (activeCrewmate?.crewmate.model ?? null) : undefined
                              }
                              mentionMates={mentionableMates}
                              {...(crewmateRunsOn === null || activeCrewmate === null
                                ? {}
                                : {
                                    crewRunsOn: {
                                      ...crewmateRunsOn,
                                      onEdit: () => editCrewmateJob(activeCrewmate.crewmate.handle),
                                    },
                                  })}
                              phase={phase}
                              // A session starting for the message just sent
                              // is the send still under way: the button keeps
                              // its spinner until the turn runs and it turns
                              // into Stop, never the arrow in between.
                              isSendBusy={isSendBusy || phase === "connecting"}
                              sendHint={alsoWorkingHint}
                              sendDisabledReason={
                                sendCheckWords ??
                                (feedbackUploading
                                  ? "Sending feedback"
                                  : threadDetailLoading
                                    ? "Messages loading"
                                    : // Out of reach, the send says why in the Mate's own words.
                                      mateAwayWords)
                              }
                              sendWaits={
                                activeEnvironmentUnavailable ||
                                conversationReading ||
                                pendingSend !== undefined ||
                                feedbackUploading ||
                                isSendBusy ||
                                admission.sendWaits
                              }
                              zeropsSendBlockReason={zeropsSendBlockReason ?? null}
                              onSendableChange={setComposerSendable}
                              // With attachments or contexts aboard the pick just inserts the
                              // text, so it sends as a prompt like the typed path would.
                              onUsageLimitsCommand={
                                usageLimitsOffered &&
                                usageLimitsKey !== null &&
                                !composerHasNonPromptContent
                                  ? openUsageLimits
                                  : undefined
                              }
                              onMcpCommand={openConversationTools}
                              boardTask={boardTask}
                              externalDrawerAttached={externalComposerDrawerAttached}
                              callLane={callLane}
                              onAnswerFromCall={handed.answerFromCall}
                              environmentUnavailable={activeEnvironmentUnavailable}
                              activePendingApproval={activePendingApproval}
                              pendingApprovals={pendingApprovals}
                              pendingUserInputs={pendingUserInputs}
                              activePendingProgress={activePendingProgress}
                              activePendingResolvedAnswers={activePendingResolvedAnswers}
                              activePendingIsResponding={activePendingIsResponding}
                              activePendingDraftAnswers={activePendingDraftAnswers}
                              questionAttachments={questionAttachments}
                              activePendingQuestionIndex={activePendingQuestionIndex}
                              respondingRequestIds={respondingRequestIds}
                              activeTasksProgress={activeComposerTasksProgress}
                              activeTaskSteps={activeComposerTaskSteps}
                              runtimeMode={runtimeMode}
                              threadDriver={threadDriver}
                              providerStatuses={providerStatuses as ServerProvider[]}
                              providerCatalogKnown={serverConfig !== null}
                              activeProjectDefaultModelSelection={
                                activeProjectDefaultModelSelection
                              }
                              activeThreadModelSelection={activeThread?.modelSelection}
                              zeropsAgentAvailabilityByInstanceId={
                                zeropsAgentAvailabilityByInstanceId
                              }
                              automatedMate={automatedHere}
                              activeContextWindow={activeContextWindow}
                              resumeCompaction={resumeCompaction}
                              compactDisabledReason={compactDisabledReason}
                              resolvedTheme={resolvedTheme}
                              settings={offered.settings}
                              keybindings={keybindings}
                              terminalOpen={Boolean(terminalUiState.terminalOpen)}
                              gitCwd={gitCwd}
                              promptRef={promptRef}
                              composerImagesRef={composerImagesRef}
                              composerTerminalContextsRef={composerTerminalContextsRef}
                              onCompactContext={handed.compactContext}
                              onStartFresh={startsFresh ? handed.startFreshConversation : undefined}
                              onSend={handed.send}
                              onInterrupt={onInterrupt}
                              backgroundWork={composerBackgroundWork}
                              stopping={isStopping}
                              stopHeld={mateAwayWords}
                              onRespondToApproval={onRespondToApproval}
                              onSelectActivePendingUserInputOption={
                                onSelectActivePendingUserInputOption
                              }
                              onAdvanceActivePendingUserInput={handed.advanceActivePendingUserInput}
                              onDismissActivePendingUserInput={handed.dismissUserInput}
                              onPreviousActivePendingUserInputQuestion={
                                onPreviousActivePendingUserInputQuestion
                              }
                              onChangeActivePendingUserInputCustomAnswer={
                                onChangeActivePendingUserInputCustomAnswer
                              }
                              onProviderModelSelect={onProviderModelSelect}
                              onOpenProviderSetup={openProviderSetup}
                              agentStatus={admission.providerStatus}
                              mateSignsIn={
                                openingMate.kind === "mate" &&
                                openingMate.mate.projectId !== undefined &&
                                matesSigningIn[openingMate.mate.projectId] === true
                              }
                              getModelDisabledReason={getModelDisabledReason}
                              handleRuntimeModeChange={handleRuntimeModeChange}
                              scheduleComposerFocus={scheduleComposerFocus}
                              setThreadError={setThreadError}
                            />
                          )}
                        </div>
                      </div>
                    </div>
                    <div
                      aria-hidden
                      className="h-[calc(env(safe-area-inset-bottom)+1rem)] in-data-keyboard:h-2! sm:h-[calc(env(safe-area-inset-bottom)+1.25rem)]"
                    />
                    {isDraftHeroState && composerShown && firstMateUnasked ? (
                      <div className="absolute inset-x-0 top-full">
                        <TourHint />
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            </ConversationOpeningWaits>
          </div>
          {/* end chat column */}
        </div>
        {/* end horizontal flex container */}

        {mountedTerminalThreadRefs
          .filter(({ threadRef }) => terminalOpens || threadRef.environmentId !== environmentId)
          .map(({ key: mountedThreadKey, threadRef: mountedThreadRef }) => (
            <PersistentThreadTerminalDrawer
              key={mountedThreadKey}
              threadRef={mountedThreadRef}
              threadId={mountedThreadRef.threadId}
              visible={mountedThreadKey === activeThreadKey && terminalUiState.terminalOpen}
              launchContext={
                mountedThreadKey === activeThreadKey ? (activeTerminalLaunchContext ?? null) : null
              }
              focusRequestId={mountedThreadKey === activeThreadKey ? terminalFocusRequestId : 0}
              splitShortcutLabel={splitTerminalShortcutLabel ?? undefined}
              splitVerticalShortcutLabel={splitTerminalVerticalShortcutLabel ?? undefined}
              newShortcutLabel={newTerminalShortcutLabel ?? undefined}
              closeShortcutLabel={closeTerminalShortcutLabel ?? undefined}
              keybindings={keybindings}
              onAddTerminalContext={addTerminalContextToDraft}
              files={mountedThreadKey === activeThreadKey ? terminalFiles : null}
            />
          ))}
      </div>

      <RightPanelBoundary
        activeSurfaceId={activeRightPanelSurface?.id ?? null}
        open={rightPanelOpen}
        render={renderRightPanel}
        threadRef={activeThreadRef}
      />

      {expandedImage && (
        <ExpandedImageDialog
          key={`${expandedImage.images[expandedImage.index]?.src ?? "image"}:${expandedImage.index}`}
          preview={expandedImage}
          onClose={closeExpandedImage}
          onEditInExpress={editPictureInExpress}
        />
      )}
    </ServiceBrowserScope>
  );
  return (
    <ConversationReachContext value={reach}>
      <ExpressHistoryContext value={expressHistory}>
        <PictureAskContext value={pictureAskScope}>
          <CrewAskSignInContext value={zeropsSignInDialog.openFor}>
            <ScheduleAskContext value={scheduleAsksSetAside}>
              <TurnAppServiceContext value={designAppService}>
                {/* A call from the box tells its voice what stands in the panel, and opens it. */}
                <CallPanelContext value={callPanel}>
                  <LocalPreviewRelease value={releaseLocalPreview}>{page}</LocalPreviewRelease>
                </CallPanelContext>
              </TurnAppServiceContext>
            </ScheduleAskContext>
          </CrewAskSignInContext>
        </PictureAskContext>
      </ExpressHistoryContext>
    </ConversationReachContext>
  );
}
