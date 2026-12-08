import {
  useMateConversationOffers,
  useMateReach,
  useMateReadOnly,
} from "../zerops/useMateReadOnly";
import { useBranchAdvice } from "./useBranchAdvice";
import { isUsageLimitError } from "@t3tools/client-runtime/data";
import { zeropsCommands } from "../state/zeropsCommands";
import {
  agentAdmission,
  engineCardsShowError,
  engineRunRefusal,
  type AgentRefusalSource,
} from "@t3tools/client-runtime/data";
import { useAgentAdmissionPlacement } from "../zerops/AgentAdmissionComposition";
import { AgentAdmissionExplanation } from "./chat/AgentAdmissionExplanation";
import {
  resolveZeropsProviderAvailability,
  isZeropsInstanceRunnable,
} from "@t3tools/client-runtime/data";
import { mateDiagnostics } from "@t3tools/client-runtime/zerops/diagnostics";
import { useMateRepositories } from "../zerops/useMateRepositories";
import { useThreadLeases } from "../zerops/useThreadLeases";
import { terminalStartCwd } from "@t3tools/client-runtime/zerops/terminalCwd";
import { useHqProjectPerson, zeropsMateOwnerOf } from "../zerops/useZeropsMateOwners";
import { useEngineRunCards } from "./chat/useEngineCardPaging";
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
  branchChangedNotice,
  crewNextConversationNotice,
  noticesHome,
  personNoticeArrived,
  resumeCompactionNotice,
  setupFailedNotice,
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
  type ProjectId,
  type ProviderApprovalDecision,
  ProviderInstanceId,
  type ServerProvider,
  type ScopedThreadRef,
  type ThreadId,
  type TurnId,
  type MateInterruption,
  OrchestrationThreadActivity,
  RuntimeMode,
  TerminalOpenInput,
} from "@t3tools/contracts";
import { type CodexFeedbackSubmission } from "@t3tools/client-runtime/state/threads";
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
import * as Schema from "effect/Schema";
import { AsyncResult, Atom } from "effect/reactivity";
import { isElectron } from "../env";
import { useDiffPanelStore } from "../diffPanelStore";
import { collapseExpandedComposerCursor } from "../composer-logic";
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
import { type LegendListRef } from "@legendapp/list/react";
import {
  getAnchoredTurnMetrics,
  readTimelinePosition,
  readDraftTimelineAnchor,
  rememberDraftTimelineAnchor,
  type TimelineScrollMode,
} from "./chat/timelineScrollAnchoring";
import {
  carryDisplacedCustomAnswerIntoPrompt,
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
} from "../types";
import { useTheme } from "../hooks/useTheme";
import { isCommandPaletteOpen } from "../commandPaletteBus";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY } from "../rightPanelLayout";
import { resolveRightPanelAvailability, type RightPanelLauncherKind } from "../rightPanelKinds";
import {
  selectThreadRightPanelState,
  type RightPanelSurface,
  useRightPanelStore,
} from "../rightPanelStore";
import { useConversationToolsStore } from "../conversationToolsStore";
import { conversationPanel, panelAvailability, panelDraws } from "./zerops/panelDoors.logic";
import { ConversationReachContext } from "./chat/conversationWatch";
import { makeWorkspaceFileDropHandlers } from "./chat/workspaceFileDrop";
import { RightPanelBoundary } from "./RightPanelBoundary";
import { RightPanelTabs, surfaceActions } from "./RightPanelTabs";
import { conversationPanelWidth } from "./chat/conversationPanelStandIn.logic";
import { PanelBrowser } from "./zerops/mateBrowser/PanelBrowser";
import { DraftPanels } from "./zerops/DraftPanel";
import { MateTaskBar } from "./zerops/MateTaskCard";
import { useConversationAddresses } from "./zerops/useConversationAddresses";
import { useCrewValue } from "../zerops/crew/useCrew";
import { useCrewAccess } from "../zerops/crew/useCrewAccess";
import { useOpenZeropsChange } from "../zerops/useOpenZeropsChange";
import { useEditPictureInExpress, useOpenExpressDesign } from "./express/useOpenExpressDesign";
import { ExpressHistoryContext, useExpressHistoryScope } from "./express/useExpressHistory";
import { CrewAskSignInContext } from "./ask/CrewAsk";
import { PictureAskContext, usePictureAsks } from "./ask/PictureAsk";
import { ScheduleAskContext, useScheduleAsksSetAside } from "./ask/ScheduleAsk";
import { useExpressGate } from "./express/useExpressGate";
import { useThreadOnScreen } from "../zerops/threadOnScreen";
import { startAskPlaces, startAskPlacesKey } from "./ask/startAsk.logic";
import { useZeropsMateStanding } from "~/components/zerops/SidebarProjectReview.logic";
import { ConversationWaitingIndicator } from "./chat/ConversationWaitingIndicator";
import { CONVERSATION_END_BAND } from "./ask/askReveal";
import { arrivalOffer } from "../zerops/mateArrival";
import { zeropsMateAt } from "../zerops/mateIdentities";
import {
  automatedMateEntries,
  chapterTaskKey,
  conversationTask,
  conversationTasks,
} from "../zerops/automatedMate.logic";
import { TaskAtWorkContext } from "../zerops/useTaskSession";
import { mateVoiceSpeaks } from "@t3tools/client-runtime/zerops/environments";
import { useMateVoice } from "../zerops/mateVoiceContext";
import { useZeropsMate, useZeropsMateDirectory } from "../zerops/useZeropsMates";
import { mateMentionNotes, useMentionableMates } from "../zerops/mateMentions";
import { mirrorAskPlaces, mirrorAskPlacesKey } from "./zerops/mirror/mirrorAsk.logic";
import { boardAskPlaces, boardAskPlacesKey } from "./zerops/board/boardAsk.logic";
import { useBoardOffers } from "../zerops/useBoardTasks";
import { useApplicationOfProject } from "./zerops/useGitEnvironmentFormInputs";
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
import { LadderFilmReplay } from "./zerops/ladderFilm";
import { useLadderFilmVisit } from "./zerops/ladderFilm/visit";
import { CrewLeadPlan } from "./zerops/crew/CrewLeadPlan";
import { type CrewTimeline } from "./zerops/crew/CrewTaskCard";
import { crewCardOrigin } from "./zerops/crew/CrewTaskCard.logic";
import { crewRunsOn } from "./zerops/crew/CrewEditors.logic";
import { crewChatNotices } from "./zerops/crew/crewChatNotices";
import { crewChatEntries } from "./zerops/crew/crewChatSeams";
import { crewComposerMentions } from "./zerops/crew/crewComposerSend";
import {
  crewMessagePlaceholder,
  crewRunsOnWord,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import { crewCommands } from "../zerops/crew/crewCommands";
import { crewOfThread, openCrewView } from "../zerops/crew/crewTab";
import { useCrewJobLine } from "../zerops/crew/useCrewJobLine";
import { resolveZeropsChatChrome } from "../zerops/chatChrome";
import { resolveComposerPlaceholders } from "../composerPlaceholder";
import {
  useEnvironmentProjectRef,
  useZeropsAgentAuth,
  useZeropsLifecycle,
} from "../zerops/useZeropsFeeds";
import { useDeployBuilds, useRunningBuildDemand } from "../zerops/activity/useDeployBuilds";
import {
  useZeropsChangeLandedEvents,
  useZeropsFlowRead,
  useZeropsMateAppDetailHold,
  useZeropsConversationChangeNotices,
  useZeropsConversationReleases,
  useZeropsProductionLive,
  useZeropsReleaseEnded,
} from "../zerops/useZeropsChangeLandedEvents";
import { useVaultTurnNotes } from "../zerops/vaultTurnNotes";
import { useMcpTurnNotes } from "../zerops/mcpTurnNotes";
import { useAddressTurnNotes } from "../zerops/addressTurnNotes";
import {
  conversationCodeFolder,
  agentLastSpokeAt,
  agentTurnNotes,
  productionTurnNotes,
} from "@t3tools/client-runtime/zerops";
import { MATE_READ_ACCESS_LINE } from "@t3tools/client-runtime/zerops/mateAccess";
import { useZeropsSessionOptional } from "../zerops/ZeropsSessionProvider";
import {
  nextTimelineFollow,
  type TimelineScrollDirection,
} from "@t3tools/client-runtime/zerops/timelineFollow";
import { useZeropsTopology } from "../zerops/useZeropsFeeds";
import {
  deriveAgentPanelModel,
  foldSubagentActivities,
} from "@t3tools/client-runtime/state/subagentRuntime";
import { BranchToolbar, type BranchToolbarHandle } from "./BranchToolbar";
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
import { cn } from "~/lib/utils";
import { stackedThreadToast, toastManager } from "~/lib/toasts";
import { projectScriptIdFromCommand } from "~/projectScripts";
import { newDraftId, newThreadId } from "~/lib/utils";
import { getProviderModelCapabilities } from "../providerModels";
import {
  applyProviderInstanceSettings,
  deriveProviderInstanceEntries,
  NO_PROVIDER_MODEL_SELECTION,
  sortProviderInstanceEntries,
} from "../providerInstances";
import {
  useClientSettings,
  useClientSettingsHydrated,
  useEnvironmentSettings,
} from "../hooks/useSettings";
import { useNowMinute } from "../hooks/useNowMinute";
import { useNewThreadHandler } from "../hooks/useHandleNewThread";
import { ThreadArchiveBlockedError, useThreadActions } from "../hooks/useThreadActions";
import { confirmTerminalClose, isTerminalCloseConfirmPending } from "../lib/terminalCloseConfirm";
import { getTerminalFocusOwner } from "../lib/terminalFocus";
import {
  preventRepeatedTerminalCloseShortcut,
  preventTerminalCloseShortcut,
} from "../lib/terminalCloseShortcut";
import { resolveNewDraftStartFromOrigin } from "../lib/chatThreadActions";
import {
  deriveLogicalProjectKeyFromSettings,
  selectProjectGroupingSettings,
} from "../logicalProject";
import { buildDraftThreadRouteParams, buildThreadRouteParams } from "../threadRoutes";
import {
  composerDraftHasUserContent,
  type ComposerImageAttachment,
  type DraftThreadEnvMode,
  useComposerDraftStore,
} from "../composerDraftStore";
import type { DraftId } from "../composerDraftId";
import { createConversationSendFlights } from "../lib/conversationSendFlights";
import { type TerminalContextDraft, type TerminalContextSelection } from "../lib/terminalContext";
import {
  isQueuedMessageDue,
  latestCompletedToolActivityId,
  type QueuedComposerMessage,
  useQueuedMessages,
  useQueuedMessageStore,
} from "../queuedMessageStore";
import { useStopConversation, useStopPress, useStopPressStore } from "../zerops/conversationStop";
import { conversationStop, STOPPED_WORDS } from "../zerops/conversationStop.logic";
import { environmentCatalog } from "../connection/catalog";
import { selectThreadTerminalUiState, useTerminalUiStateStore } from "../terminalUiStateStore";
import { useKnownTerminalSessions, useThreadRunningTerminalIds } from "../state/terminalSessions";
import { useEnvironmentQuery } from "../state/query";
import {
  primaryServerAvailableEditorsAtom,
  primaryServerKeybindingsAtom,
  primaryServerSettingsAtom,
  serverEnvironment,
} from "../state/server";
import { terminalEnvironment } from "../state/terminal";
import { threadEnvironment, useEnvironmentThread } from "../state/threads";
import {
  requestOlderThreadTurns,
  threadHasOlderTurns,
} from "@t3tools/client-runtime/state/threads";
import { resolveProviderSkillsForCwd } from "@t3tools/client-runtime/providerSkills";
import { vcsEnvironment } from "../state/vcs";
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
import { DraftHeroHeadline } from "./chat/DraftHeroHeadline";
import { useMatePersona } from "./persona/useMatePersonaAsk";
import { ConversationPersonaSheet } from "./persona/PersonaSheet";
import type { ComposerPersonaInput } from "./persona/useComposerPersona";
import { mateSignInNeeded } from "@t3tools/client-runtime/zerops/mateSignIn";
import { useMateSignIn } from "~/zerops/useMateSignIn";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import {
  mateRow,
  mateSigners,
  readerReach,
  type MateRowFacts,
} from "@t3tools/client-runtime/data/projections/mate";
import { useMateStandUp } from "~/zerops/useMateStandUp";
import { useZeropsAgentSignInDialog } from "~/components/zerops/useZeropsAgentSignInDialog";
import { ExpandedImageDialog } from "./chat/ExpandedImageDialog";
import { PullRequestThreadDialog } from "./PullRequestThreadDialog";
import { type TimelinePersonInput } from "./chat/useTimelinePersonInput";
import { ConversationTranscript } from "./chat/ConversationTranscript";
import { OpenMateProvider } from "./zerops/MateMessageRow";
import { useStableHandlers } from "../hooks/useStableHandlers";
import {
  ConversationOpeningArrival,
  ConversationOpeningWaits,
} from "./chat/ConversationOpeningStage";
import { useFillFact } from "~/lib/loadFills";
import { useWarmTimelineAsk } from "./chat/warmTimeline";
import { useChangesLeft } from "./chat/timelineContext";
import { shouldTypeToFocusComposer } from "./chat/typeToFocus";
import { rememberTimelineInset, rememberedTimelineInset } from "./chat/timelineInsets";
import { resolveTimelineIsAtEnd, type MateAway } from "./chat/MessagesTimeline.logic";
import { ChatHeader, headerLead } from "./chat/ChatHeader";
import { useAlsoWorkingHint } from "./chat/alsoWorking";
import { PanelLayoutControls, RightPanelMaximizeControl } from "./chat/PanelLayoutControls";
import { type ExpandedImagePreview } from "./chat/ExpandedImagePreview";
import { useOptimisticMessages } from "./chat/useOptimisticMessages";
import { NoActiveThreadState } from "./NoActiveThreadState";
import { WorkspacePageHeader } from "./WorkspacePageHeader";
import { RightPanelPage, RightPanelPageEdgeScope } from "./RightPanelPage";
import {
  resolveEffectiveEnvMode,
  resolveLocalCheckoutBranchMismatch,
  shouldShowComposerContextStrip,
  shouldShowEnvironmentIndicator,
} from "./BranchToolbar.logic";
import {
  dismissThreadError,
  threadErrorDismissalKey,
  threadErrorDismissed,
  threadErrorNotice,
} from "./chat/threadErrorNotice.logic";
import { ComposerBannerStack, type ComposerBannerStackItem } from "./chat/ComposerBannerStack";
import { deriveDock, foldBackgroundTasks } from "./chat/conversationDock.logic";
import { liveJobsOf } from "~/zerops/runSteps/liveJobs";
import { useLiveJobs } from "./chat/useLiveJobs";
import { environmentRetryFailureToast } from "./chat/EnvironmentConnectionBanner";
import {
  hasAvailableCompactionProvider,
  hasDismissedResumeCompaction,
  shouldOfferResumeCompaction,
} from "./chat/ContextWindowMeter.logic";
import { deriveLatestContextWindowSnapshot } from "../lib/contextWindow";
import { ThreadSyncStatusPill } from "./chat/ThreadSyncStatusPill";
import {
  MOBILE_COMPOSER_VIEW_TRANSITION_NAME,
  MOBILE_DRAFT_HEADLINE_VIEW_TRANSITION_NAME,
  runMobileComposerTransition,
} from "./chat/draftHeroTransition";
import { useDraftHeroLayoutTransition } from "./useDraftHeroLayoutTransition";
import { BranchRestoreConfirmDialog } from "./chat/BranchRestoreConfirmDialog";
import { ScrollToEndButton } from "./chat/ScrollToEndButton";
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
  PullRequestDialogState,
  deriveThreadDriver,
  reconcileMountedTerminalThreadIds,
  recallCheckoutIsRepo,
  rememberCheckoutIsRepo,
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
  resolveSendEnvMode,
  revokeUserMessagePreviewUrls,
  shouldWriteThreadErrorToCurrentServerThread,
  startNewThreadForProject,
  shouldRefocusComposerOnWindowFocus,
} from "./ChatView.logic";
import { useConversationSend } from "./chat/useConversationSend";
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
import { Button } from "./ui/button";
import { useAssetUrls } from "../assets/assetUrls";
import {
  AgentsPanel,
  ZeropsMacSurface,
  ZeropsGitSurface,
  ZeropsDataPanel,
  ZeropsChangeDetailPage,
  TaskSheetPanel,
  CrewPanel,
  ZeropsProjectsPage,
  McpPanel,
  ExpressPanel,
  VaultPanelContainer,
  FilePreviewPanel,
} from "./ConversationLazyPanels";
import { Text } from "~/components/ui/text";

const NO_READER_REACH = Atom.make<ReturnType<typeof readerReach.derive>>({
  said: false,
  doors: { read: true, work: true, administer: true, operate: true },
  conversation: { read: false, write: false, live: false },
});
const NO_MATE_ROW = Atom.make<MateRowFacts>({
  mate: false,
  name: "Mate",
  up: false,
  version: undefined,
  updateFailed: false,
  automated: false,
  moment: undefined,
});
const NO_SIGNERS = Atom.make<ReturnType<typeof mateSigners.derive>>(undefined);
const EMPTY_ACTIVITIES: OrchestrationThreadActivity[] = [];
const EMPTY_PROVIDERS: ServerProvider[] = [];
const EMPTY_USAGE_LIMIT_SOURCES: UsageLimitSourceSnapshots = [];
const EMPTY_PROVIDER_SKILLS: ServerProvider["skills"] = [];
const EMPTY_CONVERSATION_NOTICES: ReadonlyArray<ConversationNotice> = [];
/**
 * A Stop pressed here ended everything: the conversation's last row says so, calmly, unless the
 * stopped run's card already does.
 */
const STOPPED_NOTICE = { words: STOPPED_WORDS, calm: true, stop: true } as const;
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

const isThreadArchiveBlockedError = Schema.is(ThreadArchiveBlockedError);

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
  pullRequestDialog: PullRequestDialogState | null;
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
    pullRequestDialog: null,
    workspaceFileDragActive: false,
  };
}

interface ServerThreadWorkspaceChoice {
  envMode?: DraftThreadEnvMode;
  branch?: string | null;
}

function chatActionErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "An error occurred.";
}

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
  const admissionProject = useEnvironmentProjectRef(environmentId);
  const admissionPeople = useHqProjectPerson(admissionProject?.projectId ?? "");
  const admissionSignersOrgId = useAccountOrgId();
  const admissionSigners = useProjection(
    mateSigners,
    admissionSignersOrgId === null || admissionProject?.projectId === undefined
      ? null
      : { orgId: admissionSignersOrgId, projectId: admissionProject?.projectId },
    NO_SIGNERS,
  );
  const conversationOffers = useMateConversationOffers(environmentId, admissionPeople?.entry);
  const watching = conversationOffers.read && !conversationOffers.write;
  const reach = useMateReach(environmentId);
  const terminalOpens = panelDraws({ kind: "terminal" }, reach);
  const draftId = routeKind === "draft" ? props.draftId : null;
  const threadSyncPhase = routeKind === "server" ? (props.threadSyncPhase ?? null) : null;
  // Opening a running thread resyncs for a few frames. Show the sync pill only
  // when the sync lasts; logic that depends on the real phase keeps reading
  // `threadSyncPhase`.
  const shownThreadSyncPhase = useDelayedStatus(`${environmentId}:${threadId}`, threadSyncPhase);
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
  const updateProjectScriptSettings = useAtomCommand(serverEnvironment.updateSettings, {
    reportFailure: false,
  });
  const removeKeybinding = useAtomCommand(serverEnvironment.removeKeybinding, {
    reportFailure: false,
  });
  const upsertKeybinding = useAtomCommand(serverEnvironment.upsertKeybinding, {
    reportFailure: false,
  });
  const openTerminal = useAtomCommand(terminalEnvironment.open, "terminal open");
  const writeTerminal = useAtomCommand(terminalEnvironment.write, "terminal write");
  const closeTerminalMutation = useAtomCommand(terminalEnvironment.close, "terminal close");
  const updateThreadMetadata = useAtomCommand(threadEnvironment.updateMetadata, {
    reportFailure: false,
  });
  const switchGitRef = useAtomCommand(vcsEnvironment.switchRef, { reportFailure: false });
  const setThreadRuntimeMode = useAtomCommand(threadEnvironment.setRuntimeMode, {
    reportFailure: false,
  });
  const readCrewTaskPage = useAtomCommand(crewCommands.taskPage, { reportFailure: false });
  const saveCrewJobLine = useCrewJobLine(environmentId);
  const interruptThreadTurn = useAtomCommand(threadEnvironment.interruptTurn, {
    reportFailure: false,
  });
  const continueAfterLimit = useAtomCommand(threadEnvironment.continueAfterLimit);
  const respondToThreadApproval = useAtomCommand(threadEnvironment.respondToApproval, {
    reportFailure: false,
  });
  const respondToThreadUserInput = useAtomCommand(threadEnvironment.respondToUserInput, {
    reportFailure: false,
  });
  const dismissThreadUserInput = useAtomCommand(threadEnvironment.dismissUserInput, {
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
  const pendingSend = useComposerDraftStore((store) =>
    store
      .getComposerDraft(composerDraftTarget)
      ?.pendingSends?.findLast((send) => send.phase !== "failed"),
  );
  const recovering = pendingSend?.phase === "recovering" ? pendingSend : null;
  const pendingSendNotice = recovering
    ? "Your draft is saved. Waiting for the conversation history to confirm whether your message arrived."
    : null;
  const threadShell = useThreadShell(routeKind === "server" || recovering ? routeThreadRef : null);
  const routeServerThreadShell = routeKind === "server" ? threadShell : null;
  const serverThread = useThread(routeThreadRef, { waitForShell: draftThread !== null });
  const loadingServerThread = useMemo(
    () =>
      threadDetailLoading && routeServerThreadShell
        ? buildLoadingThreadFromShell(routeServerThreadShell)
        : null,
    [routeServerThreadShell, threadDetailLoading],
  );
  const activeServerThread = serverThread ?? loadingServerThread;
  // One model selection per thread: the composer shows and sends the thread's,
  // and a pick goes to the thread at once.
  const writeThreadModelSelection = useCallback(
    (modelSelection: ModelSelection) => {
      void updateThreadMetadata({
        environmentId,
        input: { threadId: routeThreadRef.threadId, modelSelection },
      });
    },
    [environmentId, routeThreadRef, updateThreadMetadata],
  );
  // Pagination window state for the routed server thread: drives the
  // "load earlier turns" header when the loaded window has older history.
  const readDetail = routeKind === "server" || (recovering !== null && threadShell !== null);
  const routeThreadState = useEnvironmentThread(
    readDetail ? environmentId : null,
    readDetail ? threadId : null,
  );
  const threadsListed = useAtomValue(environmentShell.threadsListedAtom(environmentId));
  const detailLive = routeThreadState.status === "live";
  const detailMessages =
    routeThreadState.data._tag === "Some" ? routeThreadState.data.value.messages : null;
  const olderCursor =
    routeThreadState.page._tag === "Some" ? routeThreadState.page.value.beforeCursor : null;
  const draftAbsent = draftId !== null && threadsListed && threadShell === null;
  const recoveredMessageFound =
    recovering !== null && detailMessages?.some((message) => message.id === recovering.messageId);
  // A live window containing a message seen before Send covers the outgoing message too.
  const reachedSend =
    recovering?.precedingMessageId != null &&
    detailMessages?.some((message) => message.id === recovering.precedingMessageId);
  useEffect(() => {
    if (!recovering) return;
    const settle = useComposerDraftStore.getState().settleComposerSend;
    if (recoveredMessageFound) {
      settle(routeThreadRef, recovering.messageId, "accepted");
    } else if (detailLive) {
      if (olderCursor && !reachedSend) {
        requestOlderThreadTurns(routeThreadRef.environmentId, routeThreadRef.threadId);
      } else {
        settle(routeThreadRef, recovering.messageId, "restore");
      }
    } else if (draftAbsent) {
      settle(routeThreadRef, recovering.messageId, "restore");
    }
  }, [
    recovering,
    recoveredMessageFound,
    reachedSend,
    detailLive,
    olderCursor,
    draftAbsent,
    routeThreadRef,
  ]);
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
  const markThreadUnread = useUiStateStore((store) => store.markThreadUnread);
  const settings = useEnvironmentSettings(environmentId);
  const primaryServerSettings = useAtomValue(primaryServerSettingsAtom);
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
  const setComposerDraftPrompt = useComposerDraftStore((store) => store.setPrompt);
  const setComposerDraftModelSelection = useComposerDraftStore((store) => store.setModelSelection);
  const setComposerDraftRuntimeMode = useComposerDraftStore((store) => store.setRuntimeMode);
  const setDraftThreadContext = useComposerDraftStore((store) => store.setDraftThreadContext);
  const getDraftSessionByLogicalProjectKey = useComposerDraftStore(
    (store) => store.getDraftSessionByLogicalProjectKey,
  );
  const getDraftSession = useComposerDraftStore((store) => store.getDraftSession);
  const setLogicalProjectDraftThreadId = useComposerDraftStore(
    (store) => store.setLogicalProjectDraftThreadId,
  );
  const promptRef = useRef("");
  const composerImagesRef = useRef<ComposerImageAttachment[]>([]);
  const composerTerminalContextsRef = useRef<TerminalContextDraft[]>([]);
  const localComposerRef = useRef<ChatComposerHandle | null>(null);
  const composerRef = useComposerHandleContext() ?? localComposerRef;
  const branchToolbarRef = useRef<BranchToolbarHandle>(null);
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
  const {
    expandedImage,
    pullRequestDialog: pullRequestDialogState,
    workspaceFileDragActive: isWorkspaceFileDragActive,
  } = conversationOverlays;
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
  const [maximizedRightPanelThreadKey, setMaximizedRightPanelThreadKey] = useState<string | null>(
    null,
  );
  const [respondingRequestIds, setRespondingRequestIds] = useState<ApprovalRequestId[]>([]);
  const [respondingUserInputRequestIds, setRespondingUserInputRequestIds] = useState<
    ApprovalRequestId[]
  >([]);
  // The synchronous owner of the hold: a question this page has answered or
  // dismissed is never sent again, from the moment it is sent until the answer
  // is refused. On success the id stays held; the question leaves with its
  // answered event. The state above mirrors it for rendering.
  const heldUserInputRequestIdsRef = useRef<Set<ApprovalRequestId>>(new Set());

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
  const [pendingServerThreadWorkspace, setPendingServerThreadWorkspace] = useState<
    (ServerThreadWorkspaceChoice & { threadKey: string }) | null
  >(null);
  const chooseServerThreadWorkspace = useCallback(
    (choice: ServerThreadWorkspaceChoice) => {
      if (!isShowingThisConversation()) return;
      setPendingServerThreadWorkspace((current) => ({
        ...(current?.threadKey === routeThreadKey ? current : { threadKey: routeThreadKey }),
        ...choice,
      }));
    },
    [isShowingThisConversation, routeThreadKey],
  );
  const onServerThreadBranchChange = useCallback(
    (branch: string | null) => chooseServerThreadWorkspace({ branch }),
    [chooseServerThreadWorkspace],
  );
  const [
    pendingServerThreadStartFromOriginByThreadKey,
    setPendingServerThreadStartFromOriginByThreadKey,
  ] = useState<Record<string, boolean>>({});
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
  const threadError = isServerThread
    ? (localServerError ?? activeServerThread?.session?.lastError ?? null)
    : localDraftError;
  // A persisted runtime failure already has its place in the conversation.
  // Keep command refusals in the banner; they have no durable timeline entry.
  const threadErrorInTimeline =
    localServerError == null &&
    activeServerThread?.activities.some(
      (activity) =>
        activity.kind === "runtime.error" &&
        typeof activity.payload === "object" &&
        activity.payload !== null &&
        "turnEnd" in activity.payload &&
        (activity.payload.turnEnd === "crash" || activity.payload.turnEnd === "failed") &&
        activity.turnId === activeServerThread.latestTurn?.turnId &&
        (activity.summary === threadError ||
          (typeof activity.payload === "object" &&
            activity.payload !== null &&
            "message" in activity.payload &&
            activity.payload.message === threadError)),
    );
  const visibleThreadError = threadErrorInTimeline ? null : threadError;
  const runtimeMode = composerRuntimeMode ?? activeThread?.runtimeMode ?? DEFAULT_RUNTIME_MODE;
  const isLocalDraftThread = !isServerThread && localDraftThread !== undefined;
  const canCheckoutPullRequestIntoThread = isLocalDraftThread;
  const activeThreadId = activeThread?.id ?? null;
  const activeThreadEnvironmentId = activeThread?.environmentId ?? null;
  const runningTerminalIds = useThreadRunningTerminalIds({
    environmentId: activeThread?.environmentId ?? null,
    threadId: activeThreadId,
  });
  const activeThreadKnownSessionsRaw = useKnownTerminalSessions({
    environmentId: activeThread?.environmentId ?? null,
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
  const activeThreadRef = useMemo(
    () =>
      activeThreadEnvironmentId && activeThreadId
        ? scopeThreadRef(activeThreadEnvironmentId, activeThreadId)
        : null,
    [activeThreadEnvironmentId, activeThreadId],
  );
  const activeThreadKey = activeThreadRef ? scopedThreadKey(activeThreadRef) : null;
  const zeropsMates = useZeropsMateDirectory();
  const openingMate = zeropsMateAt(zeropsMates, environmentId);
  const chiefConversation = openingMate.kind === "mate" && openingMate.mate.chief === true;
  const toolsRequest = useConversationToolsStore((state) =>
    state.request?.threadKey === activeThreadKey ? state.request : null,
  );
  const openConversationTools = useCallback(() => {
    if (!activeThreadRef || !panelDraws({ kind: "mcp" }, reach)) return;
    useConversationToolsStore.getState().open(activeThreadRef, { chief: chiefConversation });
  }, [activeThreadRef, chiefConversation, reach]);
  // A Mate's Tools sheet belongs to the conversation it opened over: leaving it closes the sheet.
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
  const storedRightPanel = useRightPanelStore((state) =>
    selectThreadRightPanelState(state.byThreadKey, activeThreadRef),
  );
  const drawnRightPanel = useMemo(
    () => conversationPanel(storedRightPanel, reach, chiefConversation),
    [storedRightPanel, reach, chiefConversation],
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
  const rightPanelMaximized =
    canMaximizeRightPanel && maximizedRightPanelThreadKey === routeThreadKey;
  const inlineRightPanelOwnsTitleBar = rightPanelOpen && !shouldUseRightPanelSheet;

  const existingOpenTerminalThreadKeys = useMemo(() => {
    const existingThreadKeys = new Set<string>([...serverThreadKeys, ...draftThreadKeys]);
    return openTerminalThreadKeys.filter((nextThreadKey) => existingThreadKeys.has(nextThreadKey));
  }, [draftThreadKeys, openTerminalThreadKeys, serverThreadKeys]);
  const activeThreadShell = useThreadShell(isServerThread ? activeThreadRef : null);
  const limit = useAtomValue(
    mateLimitAtom(
      activeThreadShell === null
        ? ""
        : scopedThreadKey(scopeThreadRef(activeThreadShell.environmentId, activeThreadShell.id)),
    ),
  );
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
  // timestamp backwards).
  useEffect(() => {
    if (serverThreadKey === null || !completedAt) return;
    markThreadVisited(serverThreadKey, completedAt);
  }, [completedAt, markThreadVisited, serverThreadKey]);
  // A Mate's reply marks the conversation unread from its own words on (`markThreadUnread`).
  const markUnreadFrom = useCallback(
    (at: string) => {
      if (serverThreadKey !== null) markThreadUnread(serverThreadKey, at);
    },
    [markThreadUnread, serverThreadKey],
  );
  useEffect(() => {
    setMountedTerminalThreadKeys((currentThreadIds) => {
      const nextThreadIds = reconcileMountedTerminalThreadIds({
        currentThreadIds,
        openThreadIds: existingOpenTerminalThreadKeys,
        activeThreadId: activeThreadKey,
        activeThreadTerminalOpen: Boolean(activeThreadKey && terminalUiState.terminalOpen),
        maxHiddenThreadCount: MAX_HIDDEN_MOUNTED_TERMINAL_THREADS,
      });
      return currentThreadIds.length === nextThreadIds.length &&
        currentThreadIds.every((nextThreadId, index) => nextThreadId === nextThreadIds[index])
        ? currentThreadIds
        : nextThreadIds;
    });
  }, [activeThreadKey, existingOpenTerminalThreadKeys, terminalUiState.terminalOpen]);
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

  // Compute the list of environments this logical project spans, used to
  // drive the environment picker in BranchToolbar.
  const allProjects = useProjects();
  const primaryEnvironmentId = primaryEnvironment?.environmentId ?? null;
  const activeEnvironment =
    activeThread == null ? null : (environmentById.get(activeThread.environmentId) ?? null);
  const activeEnvironmentConnectionPhase = activeEnvironment?.connection.phase ?? "available";
  const activeEnvironmentUnavailable =
    activeEnvironment !== null && activeEnvironmentConnectionPhase !== "connected";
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
      if (toast !== null) toastManager.add(stackedThreadToast({ type: "error", ...toast }));
    },
    [retryEnvironment],
  );
  const logicalProjectEnvironments = useMemo(() => {
    if (!activeProject) return [];
    const logicalKey = deriveLogicalProjectKeyFromSettings(activeProject, projectGroupingSettings);
    const memberProjects = allProjects.filter(
      (p) => deriveLogicalProjectKeyFromSettings(p, projectGroupingSettings) === logicalKey,
    );
    const seen = new Set<string>();
    const envs: Array<{
      environmentId: EnvironmentId;
      projectId: ProjectId;
      label: string;
      isPrimary: boolean;
    }> = [];
    for (const p of memberProjects) {
      if (seen.has(p.environmentId)) continue;
      seen.add(p.environmentId);
      const isPrimary = p.environmentId === primaryEnvironmentId;
      const label = environmentById.get(p.environmentId)?.label ?? p.environmentId;
      envs.push({
        environmentId: p.environmentId,
        projectId: p.id,
        label,
        isPrimary,
      });
    }
    // Sort: primary first, then alphabetical
    envs.sort((a, b) => {
      if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
      return a.label.localeCompare(b.label);
    });
    return envs;
  }, [activeProject, allProjects, projectGroupingSettings, primaryEnvironmentId, environmentById]);
  const hasMultipleEnvironments = logicalProjectEnvironments.length > 1;
  const activeEnvironmentOption =
    logicalProjectEnvironments.find(
      (environment) => environment.environmentId === activeThread?.environmentId,
    ) ?? null;
  const showComposerEnvironmentIndicator = shouldShowEnvironmentIndicator({
    activeEnvironment: activeEnvironmentOption,
    canPickEnvironment: hasMultipleEnvironments,
  });

  const openPullRequestDialog = useCallback(
    (reference?: string) => {
      if (!canCheckoutPullRequestIntoThread) {
        return;
      }
      const dialog = { initialReference: reference ?? null, key: Date.now() };
      updateConversationOverlays((current) => ({ ...current, pullRequestDialog: dialog }));
    },
    [canCheckoutPullRequestIntoThread, updateConversationOverlays],
  );

  const closePullRequestDialog = useCallback(() => {
    updateConversationOverlays((current) => ({ ...current, pullRequestDialog: null }));
  }, [updateConversationOverlays]);

  const openOrReuseProjectDraftThread = useCallback(
    async (input: { branch: string; worktreePath: string | null; envMode: DraftThreadEnvMode }) => {
      if (!activeProject) {
        throw new Error("No active project is available for this pull request.");
      }
      const activeProjectRef = scopeProjectRef(activeProject.environmentId, activeProject.id);
      const logicalProjectKey = deriveLogicalProjectKeyFromSettings(
        activeProject,
        projectGroupingSettings,
      );
      const storedDraftSession = getDraftSessionByLogicalProjectKey(logicalProjectKey);
      if (storedDraftSession) {
        setDraftThreadContext(storedDraftSession.draftId, input);
        setLogicalProjectDraftThreadId(
          logicalProjectKey,
          activeProjectRef,
          storedDraftSession.draftId,
          {
            threadId: storedDraftSession.threadId,
            ...input,
          },
        );
        if (routeKind !== "draft" || draftId !== storedDraftSession.draftId) {
          await navigate({
            to: "/draft/$draftId",
            params: buildDraftThreadRouteParams(storedDraftSession.draftId),
          });
        }
        return storedDraftSession.threadId;
      }

      const activeDraftSession = routeKind === "draft" && draftId ? getDraftSession(draftId) : null;
      if (
        !isServerThread &&
        activeDraftSession?.logicalProjectKey === logicalProjectKey &&
        draftId
      ) {
        setDraftThreadContext(draftId, input);
        setLogicalProjectDraftThreadId(logicalProjectKey, activeProjectRef, draftId, {
          threadId: activeDraftSession.threadId,
          createdAt: activeDraftSession.createdAt,
          runtimeMode: activeDraftSession.runtimeMode,
          ...input,
        });
        return activeDraftSession.threadId;
      }

      const nextDraftId = newDraftId();
      const nextThreadId = newThreadId();
      setLogicalProjectDraftThreadId(logicalProjectKey, activeProjectRef, nextDraftId, {
        threadId: nextThreadId,
        createdAt: new Date().toISOString(),
        runtimeMode: DEFAULT_RUNTIME_MODE,
        ...input,
      });
      await navigate({
        to: "/draft/$draftId",
        params: buildDraftThreadRouteParams(nextDraftId),
      });
      return nextThreadId;
    },
    [
      activeProject,
      draftId,
      getDraftSession,
      getDraftSessionByLogicalProjectKey,
      isServerThread,
      navigate,
      projectGroupingSettings,
      routeKind,
      setDraftThreadContext,
      setLogicalProjectDraftThreadId,
    ],
  );

  const handlePreparedPullRequestThread = useCallback(
    async (input: { branch: string; worktreePath: string | null }) => {
      await openOrReuseProjectDraftThread({
        branch: input.branch,
        worktreePath: input.worktreePath,
        envMode: input.worktreePath ? "worktree" : "local",
      });
    },
    [openOrReuseProjectDraftThread],
  );

  // Once a thread selects an environment, never substitute the primary
  // environment's config while the selected environment is still loading.
  const serverConfig = activeThread
    ? (activeEnvironment?.serverConfig ?? null)
    : (primaryEnvironment?.serverConfig ?? null);
  const providerStatuses = serverConfig?.providers ?? EMPTY_PROVIDERS;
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
  const mateReadOnly = useMateReadOnly(environmentId);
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
  const systemComposerBannerItems = useSystemComposerBannerItems({
    zeropsMates,
    environmentId,
    mateLinkVoice,
    activeEnvironmentUnavailableState,
    reconnectWarningGraceElapsed,
    handleReconnectActiveEnvironment,
  });
  const activeThreadMessages: ReadonlyArray<ChatMessage> | undefined = activeThread?.messages;
  // Adobe Express is a Labs preview: while the person's switch is off, nothing of it shows.
  const expressOn = useExpressGate() === "on";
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
  const automatedHere = useProjection(
    mateRow,
    admissionSignersOrgId === null ||
      activeMate?.kind !== "mate" ||
      activeMate.mate.projectId === undefined
      ? null
      : { orgId: admissionSignersOrgId, projectId: activeMate.mate.projectId },
    NO_MATE_ROW,
  ).automated;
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
          applyProviderInstanceSettings(deriveProviderInstanceEntries(providerStatuses), settings),
        ),
        automatedHere,
      ),
    [automatedHere, providerStatuses, settings],
  );
  // The composer and picker read the same scoped authentication facts.
  const zeropsAgentAuthRead = useZeropsAgentAuth(activeThreadEnvironmentId);
  const checkAgentAuth = useAtomCommand(zeropsCommands.agentAuthCheck, "zerops agent auth check");
  const zeropsViewerSubject = useZeropsSessionOptional()?.user?.id;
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
      }),
    [providerInstanceEntries, zeropsAgentAuthRead],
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
  useRunningBuildDemand(zeropsBuilds.projectId, zeropsThreadModel.running);
  const changesLeft = useChangesLeft(zeropsThreadModel.entries);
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
  const {
    pendingUserInputAnswersByRequestId,
    setPendingUserInputAnswersByRequestId,
    pendingUserInputQuestionIndexByRequestId,
    setPendingUserInputQuestionIndexByRequestId,
    forget: forgetPendingUserInputDraft,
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
    scope: activePendingUserInput ? `${activeThreadKey}:${activePendingUserInput.requestId}` : null,
    environmentId,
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
    respondingUserInputRequestIds,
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
    isPreparingWorktree,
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
  const isWorking =
    (phase === "running" && !usageRefused) || phase === "connecting" || isSendBusy || isCompacting;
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
  const taskAtWork = useMemo(
    () => (isWorking ? chapterTaskKey(timelineMessages) : null),
    [isWorking, timelineMessages],
  );
  // A change of this Mate's landing is a fact about the forge, not about the
  // agent, so it does not come from the activity stream.
  useZeropsMateAppDetailHold(activeThreadEnvironmentId);
  const changeLandedEvents = useZeropsChangeLandedEvents(activeThreadEnvironmentId);
  // Production running a release is news to the Mate too: where the app answers now.
  const productionLive = useZeropsProductionLive(activeThreadEnvironmentId);
  // How its application's releases ended: a release that did not go live is news to the Mate too.
  const releasesEnded = useZeropsReleaseEnded(activeThreadEnvironmentId);
  // Read from HQ apart from the conversation: its list waits a moment for it, out of sight.
  const flowRead = useZeropsFlowRead(activeThreadEnvironmentId);
  // When the agent last spoke — the line between what it knows and what has
  // happened since. Without one nothing is said rather than everything.
  const agentSpokeAt = useMemo(() => agentLastSpokeAt(timelineMessages), [timelineMessages]);
  // What the Mate hears of its vault: the person's changes since it last spoke, as chips and a note.
  const vaultTurn = useVaultTurnNotes(activeThreadEnvironmentId, activeThreadKey, agentSpokeAt);
  // What the Mate hears of an MCP server the person added from its proposal card.
  const mcpTurn = useMcpTurnNotes(activeThreadEnvironmentId);
  // Where its production and stage answer, once those addresses change.
  const addressTurn = useAddressTurnNotes(activeThreadEnvironmentId, activeThreadKey);
  // The person's other Mates, named with `@`: the Mate hears which Mate is meant and how to ask it.
  // A crewmate's chat is written to the crewmate, and names none.
  const ownMate = useZeropsMate(environmentId);
  // Put on board, from Send's menu or `/board`: a person's own Mate's chat (never a crewmate's, nor
  // an automated Mate's), in an application whose Board the rule lets them put on.
  const ownMateAutomated = useProjection(
    mateRow,
    admissionSignersOrgId === null ||
      ownMate.kind !== "mate" ||
      ownMate.mate.projectId === undefined
      ? null
      : { orgId: admissionSignersOrgId, projectId: ownMate.mate.projectId },
    NO_MATE_ROW,
  ).automated;
  const boardMateProjectId =
    ownMate.kind === "mate" && !ownMateAutomated && (activeThreadShell?.crew ?? null) === null
      ? ownMate.mate.projectId
      : undefined;
  const boardApp = useApplicationOfProject(boardMateProjectId);
  const boardPutFrom = useBoardOffers(boardApp?.id ?? null)?.putFrom;
  const boardOffered =
    boardMateProjectId !== undefined && boardPutFrom?.includes(boardMateProjectId) === true;
  const mentionableMates = useMentionableMates(
    ownMate.kind === "mate" ? ownMate.mate.projectId : undefined,
    (activeThreadShell?.crew ?? null) === null,
  );
  // Fitted to the bound a send takes: the Mates the words name first, then a vault change a line,
  // the rest counted and told later.
  const turnContextFor = useCallback(
    (text: string) => {
      const context = agentContext(
        [
          ...agentTurnNotes(changeLandedEvents, agentSpokeAt),
          ...productionTurnNotes(productionLive, agentSpokeAt, releasesEnded),
          ...addressTurn.lines,
          ...mcpTurn.lines,
        ],
        vaultTurn.changes,
        mateMentionNotes(text, mentionableMates),
      );
      return { notes: context.lines, vaultChanges: context.told };
    },
    [
      addressTurn.lines,
      agentSpokeAt,
      changeLandedEvents,
      mcpTurn.lines,
      mentionableMates,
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
  // The conversation hears the end of releases made after the Mate asked to release here.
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
        activeThread?.proposedPlans ?? [],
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
    activeThread?.proposedPlans,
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
  const mateSignIn = timelineEntries.length === 0 && mateSignInNeeded(signInStanding);
  const isDraftHeroState =
    !mateSignIn &&
    resolveDraftHeroState({
      isLocalDraftThread,
      hasTimelineEntries: timelineEntries.length > 0,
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
  const mateLeases = useThreadLeases(activeProject ? environmentId : null, activeThread?.leases);
  const mateRepositories = useMateRepositories(activeProject ? environmentId : null, mateLeases);
  const terminalOpenCwd = activeProject
    ? terminalStartCwd({
        launchCwd: null,
        workspaceRoot: activeProject.workspaceRoot,
        leases: activeThread?.leases,
        worktreePath: activeThread?.worktreePath ?? null,
        repositories: mateRepositories,
      })
    : null;
  const gitStatusQuery = useEnvironmentQuery(
    gitCwd === null
      ? null
      : vcsEnvironment.status({
          environmentId,
          input: { cwd: gitCwd },
        }),
  );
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
  const resumeCompactionDismissedPreference = useMemo(
    () =>
      storedValue(
        `t3code:resume-compaction-dismissed:${environmentId}:${activeProviderInstanceId ?? "claudeAgent"}`,
        Schema.Boolean,
        false,
      ),
    [environmentId, activeProviderInstanceId],
  );
  const [resumeCompactionPermanentlyDismissed, setResumeCompactionPermanentlyDismissed] =
    resumeCompactionDismissedPreference.useValue();
  const nativeResumeCompactionDismissed = useMemo(
    () => hasDismissedResumeCompaction(threadActivities),
    [threadActivities],
  );
  useEffect(() => {
    if (nativeResumeCompactionDismissed && !resumeCompactionPermanentlyDismissed) {
      setResumeCompactionPermanentlyDismissed(true);
    }
  }, [
    nativeResumeCompactionDismissed,
    resumeCompactionPermanentlyDismissed,
    setResumeCompactionPermanentlyDismissed,
  ]);
  const mateStandUp = useMateStandUp({
    environmentId: activeThreadEnvironmentId,
    threadRef: isServerThread ? activeThreadRef : null,
    messageCount: activeThread?.messages.length ?? 0,
    // Held while it is read again (a reload): a conversation with messages gives the composer back
    // at once, and its room with it, rather than when the read settles and the end moves.
    live: threadSyncPhase === null,
  });
  // Whose Mate it is, as HQ records it: a colleague's is read along, never written to.
  const admissionMate = zeropsMateAt(zeropsMates, environmentId);
  const mateStanding = useZeropsMateStanding(
    admissionMate.kind === "mate" ? admissionMate.mate : undefined,
  );
  const pageMateName = admissionMate.kind === "mate" ? admissionMate.mate.name : undefined;
  const admissionReach = useProjection(
    readerReach,
    admissionSignersOrgId === null || admissionProject === null
      ? null
      : { orgId: admissionSignersOrgId, projectId: admissionProject.projectId },
    NO_READER_REACH,
  );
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
  const engineCards = useEngineRunCards(activeThreadRef);
  // The engine answers a send before admission does: a message sent from here that admission
  // then refused goes back into the composer, as a refused send always did, unless the person has
  // started writing something else there.
  const sentHereRef = useRef(new Set<string>());
  useEffect(() => {
    for (const card of Object.values(engineCards ?? {})) {
      const refused = card.refused;
      if (refused === undefined || !sentHereRef.current.delete(refused.messageId)) continue;
      if (promptRef.current.length > 0) continue;
      promptRef.current = refused.text;
      setComposerDraftPrompt(composerDraftTarget, refused.text);
      composerRef.current?.resetCursorState({
        cursor: collapseExpandedComposerCursor(refused.text, refused.text.length),
        prompt: refused.text,
        detectTrigger: true,
      });
    }
  }, [composerDraftTarget, composerRef, engineCards, setComposerDraftPrompt]);
  const admission = agentAdmission({
    environmentId,
    operate: watching
      ? false
      : admissionProject === null || !admissionReach.said
        ? undefined
        : admissionReach.doors.operate,
    instanceId: activeProviderInstanceId ?? activeThread?.modelSelection.instanceId,
    viewerSubject: zeropsViewerSubject,
    read: zeropsAgentAuthRead,
    standUpHolds: mateStandUp.holdsComposer,
    empty: isServerThread && (activeThread?.messages.length ?? 0) === 0,
    refusalSource:
      localServerError !== null
        ? localServerErrorsByThreadKey[routeThreadKey]?.refusalSource
        : localDraftError !== null
          ? localDraftErrorsByDraftId[draftId ?? ""]?.refusalSource
          : engineRunRefusal(
              engineCards === null
                ? undefined
                : Object.values(engineCards).flatMap((card) => card.runs),
            ),
    providers: providerStatuses,
    mateName: admissionMate.kind === "mate" ? admissionMate.mate.name : "This Mate",
    // It runs on the organization's key: no sign-in, and with no agent to run, it says so.
    automated: automatedHere,
    hqSigners: admissionSigners,
    mateSignIn: signInStanding,
    owner:
      admissionMate.kind === "nobody" || admissionPeople?.owned === false
        ? null
        : admissionPeople?.mine === undefined
          ? undefined
          : { mine: admissionPeople.mine },
  });
  const colleagueReadOnly = conversationReadOnly({
    mateName: admissionMate.kind === "mate" ? admissionMate.mate.name : "This Mate",
    owner: admissionOwner,
    readOnly: admission.readOnly,
    reason: admission.sendBlockReason,
  });
  // Who a waiting helper waits on, for every helpers line, record and card: a watcher reads
  // the owner, or "a person" on an automated Mate.
  const helpersWaitOn =
    watching || colleagueReadOnly !== null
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
    readAlong: watching || colleagueReadOnly !== null,
  });
  // Kept as it is derived, in the render that derived it: kept after the commit, every switch drew
  // the conversation a second time in its first frame to store a room nobody had asked for.
  if (readAlongRoom !== readAlongRoomState) setReadAlongRoom(readAlongRoom);
  const warmTimelineAsk = useWarmTimelineAsk();
  const rememberedInset = rememberedTimelineInset(routeThreadKey);
  const timelineInsetMeasured = composerOverlaySettledFor === routeThreadKey;
  const timelineInsetEnd =
    composerOverlaySettledFor === routeThreadKey
      ? Math.max(composerOverlayHeight, readAlongRoom.heldHeight)
      : (rememberedInset ?? Math.max(composerOverlayHeight, readAlongRoom.heldHeight));

  // An engine run that broke off says so on its card, as a V1 turn's error activity did.
  const shownThreadError =
    admission.explainsRefusal || engineCardsShowError(engineCards, visibleThreadError)
      ? null
      : visibleThreadError;
  const activeProjectCwd = activeProject?.workspaceRoot ?? null;
  const activeThreadWorktreePath = activeThread?.worktreePath ?? null;
  const activeTerminalLaunchContext =
    terminalUiLaunchContext?.threadId === activeThreadId ? terminalUiLaunchContext : null;
  // Git status arrives after the composer paints. A checkout seen earlier in
  // this session answers from memory, so a non-Git project does not mount the
  // branch strip and then drop it. A never-seen checkout assumes Git, which
  // is what nearly every project is.
  const liveIsGitRepo = gitStatusQuery.data?.isRepo;
  useEffect(() => {
    if (gitCwd !== null && liveIsGitRepo !== undefined) {
      rememberCheckoutIsRepo(environmentId, gitCwd, liveIsGitRepo);
    }
  }, [environmentId, gitCwd, liveIsGitRepo]);
  const isGitRepo = liveIsGitRepo ?? recallCheckoutIsRepo(environmentId, gitCwd) ?? true;
  const showComposerContextStrip = shouldShowComposerContextStrip({
    hasActiveProject: activeProject !== null,
    isGitRepo,
    showEnvironmentIndicator: showComposerEnvironmentIndicator,
  });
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
  // The diff shortcut opens Code at "What changed", and closes it from there.
  const onToggleDiff = useCallback(() => {
    // A Chief's panel offers no Code (`rightPanelKinds.ts`): its shortcut opens none either.
    if (!isServerThread || chiefConversation || !activeThreadRef) {
      return;
    }
    if (codeOpen) {
      useRightPanelStore.getState().toggle(activeThreadRef, "git");
      return;
    }
    useDiffPanelStore.getState().askChanges(activeThreadRef);
    useRightPanelStore.getState().open(activeThreadRef, "git");
  }, [activeThreadRef, chiefConversation, codeOpen, isServerThread]);

  const envLocked = Boolean(
    activeThread &&
    (activeThread.messages.length > 0 ||
      (activeThread.session !== null && activeThread.session.status !== "stopped")),
  );

  // Handle environment change for draft threads.  When the user picks a
  // different environment we update the draft context to point at the physical
  // project in that environment while keeping the same logical project.
  const onEnvironmentChange = useCallback(
    (nextEnvironmentId: EnvironmentId) => {
      if (envLocked || !draftId) return;
      const target = logicalProjectEnvironments.find(
        (env) => env.environmentId === nextEnvironmentId,
      );
      if (!target) return;
      setDraftThreadContext(draftId, {
        projectRef: scopeProjectRef(target.environmentId, target.projectId),
      });
    },
    [draftId, envLocked, logicalProjectEnvironments, setDraftThreadContext],
  );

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

  // `afterTurn`: work its turn left runs on (set below, once the view knows it): a Stop then
  // needs no running turn.
  const interruptContextRef = useRef({ activeThread, phase, setThreadError, afterTurn: false });
  interruptContextRef.current = { activeThread, phase, setThreadError, afterTurn: false };
  // Assigned once the composer queue helpers exist further down.
  const restoreQueuedMessagesRef = useRef<(messages: ReadonlyArray<QueuedComposerMessage>) => void>(
    () => {},
  );
  // The one Stop (`useStopConversation`): the turn and everything it started — its helpers, its
  // shells, the work it left running after it — whichever control or key pressed it.
  const stopConversation = useStopConversation();
  const onInterrupt = useCallback(async () => {
    const { activeThread, phase, setThreadError, afterTurn } = interruptContextRef.current;
    if (!activeThread) return;
    if (!afterTurn && buildRunningThreadTurnInterruptInput(activeThread, phase) === null) return;
    // Stop also cancels the queue: the messages return to the composer instead
    // of starting a new turn the moment the interrupted one settles.
    restoreQueuedMessagesRef.current(
      useQueuedMessageStore
        .getState()
        .drain(scopedThreadKey(scopeThreadRef(activeThread.environmentId, activeThread.id))),
    );
    const answer = await stopConversation({
      environmentId: activeThread.environmentId,
      threadId: activeThread.id,
      turnId: activeThread.latestTurn?.turnId ?? null,
    });
    if (answer.kind === "refused") setThreadError(activeThread.id, answer.reason);
  }, [stopConversation]);
  /** A held message withdrawn: the engine's Stop ends its queued run before any agent has it. */
  const onWithdrawHeldMessage = async (runId: string) => {
    if (!activeThread) return;
    const result = await interruptThreadTurn({
      environmentId: activeThread.environmentId,
      input: { threadId: activeThread.id, turnId: runId as TurnId },
    });
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      const error = squashAtomCommandFailure(result);
      setThreadError(
        activeThread.id,
        error instanceof Error ? error.message : "The message could not be withdrawn.",
      );
    }
  };
  const canInterruptRunningThread =
    buildRunningThreadTurnInterruptInput(activeThread, phase) !== null;

  const focusComposer = useCallback(() => {
    composerRef.current?.focusAtEnd();
  }, [composerRef]);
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
      const cwdForOpen = terminalOpenCwd ?? activeProject.workspaceRoot;
      if (!cwdForOpen) {
        return;
      }
      const terminalId = nextTerminalId(allocatableActiveTerminalIds);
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
    terminalOpenCwd,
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
      const cwdForOpen = terminalOpenCwd ?? activeProject.workspaceRoot;
      if (!cwdForOpen) {
        return;
      }
      const terminalId = nextTerminalId(allocatableActiveTerminalIds);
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
    },
    [
      activeProject,
      activeThreadId,
      allocatableActiveTerminalIds,
      activeThreadRef,
      openTerminal,
      activeThreadWorktreePath,
      environmentId,
      terminalOpenCwd,
      hasReachedSplitLimit,
      storeSplitTerminal,
      storeSplitTerminalVertical,
    ],
  );
  const createNewTerminal = useCallback(() => {
    if (!activeThreadRef || !activeThreadId || !activeProject) {
      return;
    }
    const cwdForOpen = terminalOpenCwd ?? activeProject.workspaceRoot;
    if (!cwdForOpen) {
      return;
    }
    const terminalId = nextTerminalId(allocatableActiveTerminalIds);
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
  }, [
    activeProject,
    activeThreadId,
    allocatableActiveTerminalIds,
    activeThreadRef,
    openTerminal,
    activeThreadWorktreePath,
    environmentId,
    terminalOpenCwd,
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
            error instanceof Error ? error.message : `Failed to run script "${script.name}".`,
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
          error instanceof Error ? error.message : `Failed to run script "${script.name}".`,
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
        runOnWorktreeCreate: false,
      },
      { rememberAsLastInvoked: false },
    );
  }, []);

  const { saveProjectScript, updateProjectScript, deleteProjectScript } = useProjectScriptEditing({
    updateProjectScriptSettings,
    removeKeybinding,
    upsertKeybinding,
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
    addCodeChangesSurface,
    addCrewSurface,
    addVaultSurface,
    addExpressSurface,
  } = useRightPanelSurfaceOpeners({ activeThreadRef, activeProject });
  // Turning Express off closes its tab; read only once the switch is known, so a reload keeps it.
  const clientSettingsHydrated = useClientSettingsHydrated();
  const expressTabOpen = rightPanelState.surfaces.some((surface) => surface.kind === "express");
  useEffect(() => {
    if (expressOn || !clientSettingsHydrated || !expressTabOpen || !activeThreadRef) return;
    useRightPanelStore.getState().closeSurface(activeThreadRef, "express");
  }, [activeThreadRef, clientSettingsHydrated, expressOn, expressTabOpen]);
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
        const drafts = useComposerDraftStore.getState();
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
    changes: addressChanges,
    crewCopies,
    read: appAddressesRead,
    from: appAddressesFrom,
  } = useConversationAddresses(activeThreadRef);
  // Browser opens on the address it last showed, or on the conversation's first.
  const addBrowserSurface = useCallback(() => {
    if (!activeThreadRef) return;
    useRightPanelStore.getState().open(activeThreadRef, "browser");
  }, [activeThreadRef]);
  const addMacSurface = useCallback(() => {
    if (!activeThreadRef) return;
    useRightPanelStore.getState().open(activeThreadRef, "mac");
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
    addressChanges,
    zeropsThreadModel.calls,
  );
  const zeropsChrome = resolveZeropsChatChrome(activeThreadRef, {
    topology: zeropsTopology,
    appName: chromeMate?.kind === "mate" ? chromeMate.mate.project : undefined,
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
  // Who writes here is read after the messages: the conversation's fill holds a moment for it,
  // so the composer comes in with the conversation (`useFillFact`). No box stands ahead of it:
  // an empty one stood for as long as a slow Mate took to open, and went before the composer came.
  useFillFact("page", zeropsFooter !== "held");
  const admissionPlacement = useAgentAdmissionPlacement(admission.attention);
  const zeropsHeldDraft = useComposerDraftStore((store) =>
    zeropsFooter === "held" ? (store.getComposerDraft(composerDraftTarget)?.prompt ?? "") : "",
  );
  // A started conversation keeps its login; its admission item explains why Send waits.
  const zeropsSendBlockReason = admission.sendBlockReason;
  const zeropsArrivalHoldsComposer = admission.holdsComposer || mateSignIn;
  const persona = useAtomValue(
    serverEnvironment.settingsValueAtom(environmentId),
    (settings) => settings?.persona,
  );
  const writtenPersona = useAtomValue(
    serverEnvironment.settingsValueAtom(environmentId),
    (settings) => settings?.writtenPersona,
  );
  const personaMate =
    admissionMate.kind === "mate" &&
    admissionMate.mate.chief !== true &&
    activeThreadShell?.crew == null
      ? admissionMate.mate
      : null;
  // Choosing and writing it are its operator's (`mateReach`): anyone else reads it.
  const mayChangePersona = reach.operate;
  const personaMateName = personaMate?.name ?? null;
  const personaMateAutomated = useProjection(
    mateRow,
    admissionSignersOrgId === null || personaMate?.projectId === undefined
      ? null
      : { orgId: admissionSignersOrgId, projectId: personaMate.projectId },
    NO_MATE_ROW,
  ).automated;
  const personaAvailable = !activeEnvironmentUnavailable && mateAwayWords === null;
  const composerPersona = useMemo<ComposerPersonaInput | undefined>(
    () =>
      personaMateName === null
        ? undefined
        : {
            mate: personaMateName,
            automated: personaMateAutomated,
            mayChange: mayChangePersona,
            available: personaAvailable,
            persona,
            written: writtenPersona,
          },
    [
      personaMateName,
      personaMateAutomated,
      mayChangePersona,
      personaAvailable,
      persona,
      writtenPersona,
    ],
  );
  const heroPersona = useMatePersona({
    environmentId,
    threadRef: routeThreadRef,
    here: isDraftHeroState && !zeropsArrivalHoldsComposer && personaMate !== null,
  });
  const activeProjectDisplayName = zeropsChrome.projectName ?? activeProject?.title;
  const chromeLogicalProjectEnvironments = useMemo(
    () =>
      logicalProjectEnvironments.map((environment) =>
        zeropsChrome.projectName !== null &&
        environment.environmentId === activeThread?.environmentId
          ? { ...environment, label: zeropsChrome.projectName }
          : environment,
      ),
    [activeThread?.environmentId, logicalProjectEnvironments, zeropsChrome.projectName],
  );
  const composerPlaceholders = resolveComposerPlaceholders({
    whoLivesHere: whoLivesHereKind,
    zeropsAvailable: zeropsChrome.projectAvailability === "available",
    chief: chiefConversation,
    ...(activeThreadTask === null
      ? {}
      : { task: { mate: admissionMate.kind === "mate" ? admissionMate.mate.name : null } }),
  });
  const openFileSurface = useCallback(
    (relativePath: string) => {
      if (!activeThreadRef || !activeProject) return;
      useRightPanelStore.getState().openFile(activeThreadRef, relativePath);
    },
    [activeProject, activeThreadRef],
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
  const addTerminalSurface = useCallback(() => {
    if (!activeThreadRef || !activeThreadId || !activeProject) return;
    const cwd = terminalOpenCwd ?? activeProject.workspaceRoot;
    const terminalId = nextTerminalId(allocatableActiveTerminalIds);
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
  }, [
    activeProject,
    activeThreadId,
    activeThreadRef,
    activeThreadWorktreePath,
    allocatableActiveTerminalIds,
    terminalOpenCwd,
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
      const terminalId = nextTerminalId(allocatableActiveTerminalIds);
      const cwd = terminalOpenCwd ?? activeProject.workspaceRoot;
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
    },
    [
      activeProject,
      activeRightPanelSurface,
      activeThreadId,
      activeThreadRef,
      activeThreadWorktreePath,
      allocatableActiveTerminalIds,
      terminalOpenCwd,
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
    if (rightPanelOpen) {
      closePreviewPanel();
      return;
    }
    useRightPanelStore.getState().toggleVisibility(activeThreadRef);
  }, [activeThreadRef, closePreviewPanel, rightPanelOpen]);
  const toggleRightPanelMaximized = useCallback(() => {
    if (!canMaximizeRightPanel) return;
    setMaximizedRightPanelThreadKey((threadKey) =>
      threadKey === routeThreadKey ? null : routeThreadKey,
    );
  }, [canMaximizeRightPanel, routeThreadKey]);
  // Adobe's editor is a desktop tool: the panel takes the room while it is open and gives back
  // only the room it took.
  const expressMaximizedPanel = useRef(false);
  const onExpressEditingChange = useCallback(
    (editing: boolean) => {
      if (editing) {
        if (!canMaximizeRightPanel || maximizedRightPanelThreadKey === routeThreadKey) return;
        expressMaximizedPanel.current = true;
        setMaximizedRightPanelThreadKey(routeThreadKey);
      } else if (expressMaximizedPanel.current) {
        expressMaximizedPanel.current = false;
        setMaximizedRightPanelThreadKey(null);
      }
    },
    [canMaximizeRightPanel, maximizedRightPanelThreadKey, routeThreadKey],
  );
  const {
    closeRightPanelSurface,
    closeOtherRightPanelSurfaces,
    closeRightPanelSurfacesToRight,
    closeAllRightPanelSurfaces,
  } = useRightPanelSurfaceClosers({
    activeThreadRef,
    rightPanelState,
    allDrawn: rightPanelState.surfaces.length === storedRightPanel.surfaces.length,
    storeCloseTerminal,
    closeTerminalMutation,
    activeTerminalLabelsById,
  });
  const copyRightPanelFilePath = useCallback((relativePath: string) => {
    if (typeof window === "undefined" || !navigator.clipboard?.writeText) {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: "Failed to copy path",
          description: "Clipboard API unavailable.",
        }),
      );
      return;
    }

    void navigator.clipboard.writeText(relativePath).then(
      () => {
        toastManager.add({
          type: "success",
          title: "Path copied",
          description: relativePath,
        });
      },
      (error) => {
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: "Failed to copy path",
            description: error instanceof Error ? error.message : "An error occurred.",
          }),
        );
      },
    );
  }, []);
  const persistThreadSettingsForNextTurn = useCallback(
    async (input: {
      threadId: ThreadId;
      createdAt: string;
      modelSelection?: ModelSelection;
      branch?: string;
      runtimeMode: RuntimeMode;
    }): Promise<AtomCommandResult<void, unknown>> => {
      if (!serverThread) {
        return AsyncResult.success(undefined);
      }

      let result: AtomCommandResult<void, unknown> = AsyncResult.success(undefined);
      // A crewmate's model is its own, set in its job (`crewRunsOn`): its chat never changes it.
      const crewmateChat = activeThreadShell?.crew != null;
      const metadataUpdate = resolveThreadMetadataUpdateForNextTurn({
        currentModelSelection: serverThread.modelSelection,
        ...(input.modelSelection && !crewmateChat
          ? { nextModelSelection: input.modelSelection }
          : {}),
        currentBranch: serverThread.branch,
        ...(input.branch ? { nextBranch: input.branch } : {}),
      });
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
          return result;
        }
      }

      if (input.runtimeMode !== serverThread.runtimeMode) {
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
      return result;
    },
    [
      activeThreadShell?.crew,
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
    // A thread left mid-read reopens where the reader was; any other opens at its end.
    const followEnd = nextTimelineFollow(
      liveFollowUserScrollGenerationRef.current === anchorUserScrollGenerationRef.current,
      { type: "opened", atEnd: readTimelinePosition(routeThreadKey)?.atEnd !== false },
    );
    isAtEndRef.current = followEnd;
    timelineScrollModeRef.current = followEnd
      ? readDraftTimelineAnchor(routeThreadKey) !== null
        ? "anchoring-new-turn"
        : "following-end"
      : "free-scrolling";
    liveFollowUserScrollGenerationRef.current = followEnd
      ? anchorUserScrollGenerationRef.current
      : null;
    setTimelineLiveFollowEnabled(followEnd);
    pendingTimelineAnchorRef.current = null;
    positionedTimelineAnchorRef.current = null;
    settledTimelineAnchorRef.current = null;
    activeTimelineAnchorIndexRef.current = null;
    showScrollDebouncer.current.cancel();
    setShowScrollToBottom(!followEnd);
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
  const ladderFilmVisit = useLadderFilmVisit();
  const showFilmReplay =
    ladderFilmVisit !== undefined &&
    composerShown &&
    !zeropsArrivalHoldsComposer &&
    !threadDetailLoading &&
    timelineEntries.length === 0;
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
    const onWindowFocus = () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      // The element that held focus receives it again after the window's own event, and the
      // composer ignores that same frame so a restored focus does not lift a scroll-collapsed
      // composer. Wait one more frame so this focus counts as a request to expand it.
      frame = window.requestAnimationFrame(() => {
        frame = window.requestAnimationFrame(() => {
          frame = null;
          if (shouldRefocusComposerOnWindowFocus(document.activeElement, document.getSelection())) {
            focusComposer();
          }
        });
      });
    };
    window.addEventListener("focus", onWindowFocus);
    return () => {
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

  const activeWorktreePath = activeThread?.worktreePath ?? null;
  const derivedEnvMode: DraftThreadEnvMode = resolveEffectiveEnvMode({
    activeWorktreePath,
    hasServerThread: isServerThread,
    draftThreadEnvMode: isLocalDraftThread ? draftThread?.envMode : undefined,
    preparingWorktree: isPreparingWorktree,
  });
  const canOverrideServerThreadEnvMode = Boolean(
    isServerThread &&
    activeThread &&
    activeThread.messages.length === 0 &&
    activeThread.worktreePath === null &&
    !envLocked,
  );
  const workspaceChoice =
    canOverrideServerThreadEnvMode && pendingServerThreadWorkspace?.threadKey === routeThreadKey
      ? pendingServerThreadWorkspace
      : null;
  if (pendingServerThreadWorkspace !== workspaceChoice) {
    setPendingServerThreadWorkspace(null);
  }
  const envMode: DraftThreadEnvMode = canOverrideServerThreadEnvMode
    ? (workspaceChoice?.envMode ?? draftThread?.envMode ?? derivedEnvMode)
    : derivedEnvMode;
  const activeThreadBranch =
    workspaceChoice?.branch !== undefined ? workspaceChoice.branch : (activeThread?.branch ?? null);
  const startFromOrigin = isLocalDraftThread
    ? (draftThread?.startFromOrigin ?? false)
    : canOverrideServerThreadEnvMode
      ? (pendingServerThreadStartFromOriginByThreadKey[routeThreadKey] ??
        primaryServerSettings.newWorktreesStartFromOrigin)
      : false;
  const sendEnvMode = resolveSendEnvMode({
    requestedEnvMode: envMode,
    isGitRepo,
  });
  const localCheckoutBranchMismatch = useMemo(
    () =>
      isServerThread
        ? resolveLocalCheckoutBranchMismatch({
            effectiveEnvMode: envMode,
            activeWorktreePath,
            activeThreadBranch,
            currentGitBranch: gitStatusQuery.data?.refName ?? null,
          })
        : null,
    [activeThreadBranch, activeWorktreePath, envMode, gitStatusQuery.data?.refName, isServerThread],
  );
  const activeComposerTasksProgress =
    activeLatestTurn !== null && !latestTurnSettled
      ? (activeThreadShell?.planProgress ?? null)
      : null;
  const activeComposerTaskSteps =
    activeComposerTasksProgress && activePlan && activePlan.turnId === activeLatestTurn?.turnId
      ? activePlan.steps
      : null;
  const nowMinute = useNowMinute();
  const [isRestoringThreadBranch, setIsRestoringThreadBranch] = useState(false);
  const [branchRestoreConfirmOpen, setBranchRestoreConfirmOpen] = useState(false);
  // Whether the composer holds anything is read only where it is asked: read plain, a draft's
  // first key rendered this whole view to tell two readers that almost never look.
  const branchAdviceComposerHasContent = useComposerDraftStore(
    (store) =>
      localCheckoutBranchMismatch !== null &&
      composerDraftHasUserContent(store.getComposerDraft(composerDraftTarget)),
  );
  const branchAdvice = useBranchAdvice({
    threadKey: activeThread ? routeThreadKey : null,
    mismatch: localCheckoutBranchMismatch,
    composerHasContent: branchAdviceComposerHasContent,
  });
  const activeBranchMismatchKey = branchAdvice.key;
  const showBranchMismatchBanner = branchAdvice.visible;
  const handleSwitchCheckoutToThread = useCallback(async () => {
    if (
      !activeProjectCwd ||
      !activeThread ||
      !localCheckoutBranchMismatch ||
      isRestoringThreadBranch
    ) {
      return;
    }
    setIsRestoringThreadBranch(true);
    const checkoutResult = await switchGitRef({
      environmentId,
      input: {
        cwd: activeProjectCwd,
        refName: localCheckoutBranchMismatch.threadBranch,
      },
    });
    if (checkoutResult._tag === "Failure") {
      setIsRestoringThreadBranch(false);
      if (!isAtomCommandInterrupted(checkoutResult)) {
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: "Failed to switch checkout",
            description: chatActionErrorMessage(squashAtomCommandFailure(checkoutResult)),
          }),
        );
      }
      return;
    }

    const nextBranch = checkoutResult.value.refName ?? localCheckoutBranchMismatch.threadBranch;
    if (nextBranch !== activeThread.branch) {
      const updateResult = await updateThreadMetadata({
        environmentId,
        input: { threadId: activeThread.id, branch: nextBranch, worktreePath: null },
      });
      if (updateResult._tag === "Failure") {
        setIsRestoringThreadBranch(false);
        if (!isAtomCommandInterrupted(updateResult)) {
          toastManager.add(
            stackedThreadToast({
              type: "error",
              title: "Checkout switched, but the thread could not be updated",
              description: chatActionErrorMessage(squashAtomCommandFailure(updateResult)),
            }),
          );
        }
        gitStatusQuery.refresh();
        return;
      }
    }
    gitStatusQuery.refresh();
    setIsRestoringThreadBranch(false);
    scheduleComposerFocus();
  }, [
    activeProjectCwd,
    activeThread,
    environmentId,
    gitStatusQuery,
    isRestoringThreadBranch,
    localCheckoutBranchMismatch,
    scheduleComposerFocus,
    switchGitRef,
    updateThreadMetadata,
  ]);
  // Background work (subagent fleets, workflow runs, watch loops) can outlive
  // the turn; once it settles, the composer's Stop stops it, the only Stop.
  // It routes through the stop-everything interrupt: it kills every live
  // background task before interrupting, and works by session, so no active
  // turn is needed.
  const activeBackgroundLiveness =
    !isWorking && activeThread ? (activeThreadShell?.backgroundLiveness ?? null) : null;
  // The row names the Mate's own jobs. Helpers have their own roster.
  const activeBackgroundWork = activeThreadShell?.backgroundWork;
  // Which background jobs the server holds live: one it does not, unreported,
  // never will report — one judgement for the band and the run cards.
  const shellTaskIds = activeThreadShell?.backgroundTaskIds;
  const shellLiveness = activeThreadShell?.backgroundLiveness ?? null;
  const shellTaskKey = shellTaskIds === undefined ? null : shellTaskIds.join("\n");
  const engineConversation = engineCards !== null;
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
    activeBackgroundLiveness ??
    (!isWorking && engineCards !== null && engineWorkRunsOn(engineCards) ? "working" : null);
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
  });
  const isStopping = stopNow.kind === "stopping";
  const stopBackgroundWork = useCallback(() => {
    void onInterrupt();
  }, [onInterrupt]);
  const composerBackgroundWork = useMemo(
    () => (backgroundRunsOn ? { stopping: isStopping, onStop: stopBackgroundWork } : null),
    [backgroundRunsOn, isStopping, stopBackgroundWork],
  );
  // An archived conversation reads as one and offers its way back: reopened from the chats menu it
  // drew a live composer that sent nothing, and Restore was gone with the archive's toast (engine
  // final run, G10).
  const activeThreadArchived = activeServerThread?.archivedAt != null;
  const [restoringThreadKey, setRestoringThreadKey] = useState<string | null>(null);
  // Session-scoped dismissals, one key per (thread, snapshot). A set rather
  // than a single slot so dismissing the banner on one thread does not
  // resurface it on another thread dismissed earlier.
  const [dismissedResumeCompactionKeys, setDismissedResumeCompactionKeys] = useState<
    ReadonlySet<string>
  >(new Set());
  const resumeCompactionKey =
    activeThread && activeContextWindow
      ? `${activeThread.id}:${activeContextWindow.updatedAt}`
      : null;
  const activeThreadHasCompactableConversation =
    activeThread?.messages.some(
      (message) => message.role === "user" && !isCompactCommandMessage(message),
    ) ?? false;
  // A crewmate's conversation is the crew engine's to compact and rotate;
  // `/compact` from here would start a turn around it.
  const compactThreadUnavailable =
    !activeThread ||
    !activeThreadHasCompactableConversation ||
    !activeProject ||
    !isServerThread ||
    activeThreadShell?.crew != null ||
    !manualCompactionProviderAvailable ||
    isWorking ||
    threadDetailLoading ||
    isPreparingWorktree ||
    activeEnvironmentUnavailable ||
    feedbackUploading ||
    pendingApprovals.length > 0 ||
    pendingUserInputs.length > 0;
  const compactDisabled = compactThreadUnavailable;
  const compactDisabledReason = compactDisabled
    ? !activeProject
      ? "Choose a project before compacting"
      : activeThreadShell?.crew != null
        ? "A crewmate's chat compacts on its own"
        : !manualCompactionProviderAvailable
          ? "This coding agent can't compact"
          : "Compacting is unavailable right now"
    : null;
  const resumeCompactionNoticeItem = useMemo<ConversationNotice | null>(() => {
    if (
      !activeThread ||
      !activeContextWindow ||
      resumeCompactionKey === null ||
      dismissedResumeCompactionKeys.has(resumeCompactionKey) ||
      resumeCompactionPermanentlyDismissed ||
      nativeResumeCompactionDismissed ||
      pendingUserInputs.length > 0 ||
      // From the person's send on, before the turn says it runs: never between the sent
      // message and the work it starts.
      phase === "running" ||
      isSendBusy ||
      !shouldOfferResumeCompaction({
        provider: selectedProvider,
        usedTokens: activeContextWindow.usedTokens,
        updatedAt: activeContextWindow.updatedAt,
        now: `${nowMinute}:00.000Z`,
      })
    ) {
      return null;
    }
    return resumeCompactionNotice({
      key: resumeCompactionKey,
      usedTokens: activeContextWindow.usedTokens,
      unavailable: compactDisabledReason,
      onCompact: () => {
        if (compactDisabled) return;
        composerRef.current?.compactContext();
      },
      onKeepFullHistory: () =>
        setDismissedResumeCompactionKeys((keys) => new Set(keys).add(resumeCompactionKey)),
    });
  }, [
    activeContextWindow,
    activeThread,
    compactDisabled,
    compactDisabledReason,
    composerRef,
    dismissedResumeCompactionKeys,
    isSendBusy,
    nativeResumeCompactionDismissed,
    nowMinute,
    pendingUserInputs.length,
    phase,
    resumeCompactionKey,
    resumeCompactionPermanentlyDismissed,
    selectedProvider,
  ]);
  const handleRestoreThreadBranch = useCallback(() => {
    if (gitStatusQuery.data?.hasWorkingTreeChanges) {
      setBranchRestoreConfirmOpen(true);
      return;
    }
    void handleSwitchCheckoutToThread();
  }, [gitStatusQuery.data?.hasWorkingTreeChanges, handleSwitchCheckoutToThread]);

  const pendingStart = activeThreadShell?.pendingAsk === "start";
  const activeStart = pendingStart ? startAsks.findLast((ask) => ask.state === "open") : undefined;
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
  // The start question counts above the composer where this person may answer it.
  const indicatorStart = startUnavailable === undefined ? activeStart : undefined;
  // A Mate's conversation keeps a band clear over its composer for the indicator: its last card
  // scrolls above the pill, and the way back to the end stands over it.
  const indicatorShown =
    admissionMate.kind === "mate" && activeThreadRef !== null && zeropsFooter !== "held";
  const endBand = indicatorShown && !watching ? CONVERSATION_END_BAND : 0;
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
  const endNoticeDriver = activeServerThread?.session?.providerName ?? null;
  const latestTurnIdForNotice = activeThread?.latestTurn?.turnId;
  const endNoticeLimitShown = useMemo(
    () =>
      shownThreadError !== null &&
      conversationEntries.some(
        (entry) => isUsageLimitError(entry) && timelineEntryTurnId(entry) === latestTurnIdForNotice,
      ),
    [conversationEntries, latestTurnIdForNotice, shownThreadError],
  );
  // The row's ×: a local error is cleared, a server-held one masked for the session; the mask is
  // no state of the view's, so the × bumps a render of its own.
  const [, setEndNoticeDismissals] = useState(0);
  const endNoticeKey =
    shownThreadError === null ? null : threadErrorDismissalKey(routeThreadKey, shownThreadError);
  const endNoticeDismissed = endNoticeKey !== null && threadErrorDismissed(endNoticeKey);
  const errorNotice = useMemo(
    () =>
      threadErrorNotice({
        error: shownThreadError,
        mateName: endNoticeMateName,
        driver: endNoticeDriver,
        usageLimitShown: endNoticeLimitShown,
        dismissed: endNoticeDismissed,
      }),
    [endNoticeDismissed, endNoticeDriver, endNoticeLimitShown, endNoticeMateName, shownThreadError],
  );
  // A Stop pressed here that ended everything says so plainly, as the conversation's last row,
  // until the next turn or its ×.
  const stoppedShown = errorNotice === null && stopNow.kind === "stopped";
  const endNotice = stoppedShown ? STOPPED_NOTICE : errorNotice;
  const activeThreadIdForNotice = activeThread?.id ?? null;
  const dismissEndNotice = useCallback(() => {
    if (stoppedShown) {
      if (stopKey !== null) useStopPressStore.getState().clear(stopKey);
      return;
    }
    if (endNoticeKey === null) return;
    dismissThreadError(endNoticeKey);
    setThreadError(activeThreadIdForNotice, null);
    setEndNoticeDismissals((count) => count + 1);
  }, [activeThreadIdForNotice, endNoticeKey, setThreadError, stopKey, stoppedShown]);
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
  const crewRunsOnLabel =
    activeCrewmate === null
      ? null
      : crewRunsOnWord(crewRunsOn(activeCrewmate.crewmate, providerStatuses));
  // The lead's chat names crewmates on `@`; no other chat does (PRD §5.3).
  const crewMentions = useMemo(
    () => crewComposerMentions(activeCrewmate, crew.snapshot?.crewmates ?? []),
    [activeCrewmate, crew.snapshot],
  );
  // A crewmate's chat is written to the crewmate (PRD §4.5).
  const crewComposerPlaceholder =
    activeCrewOrigin === null
      ? null
      : crewMessagePlaceholder(activeCrewmate?.crewmate.displayName ?? activeCrewOrigin.crewmate);
  // A crewmate's chat: an earlier conversation points at the one it talks in
  // now and sends nothing, as its send would land there; the current one says
  // what its next turn brings in.
  const crewNotices = useMemo(
    () => (activeCrewmate === null ? null : crewChatNotices(activeCrewmate, threadId)),
    [activeCrewmate, threadId],
  );
  // What stops the person writing takes the composer's own place, with its one way out (S6): the
  // conversation archived, a crewmate's earlier conversation.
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
          restore: () => {
            if (activeThreadRef === null) return;
            setRestoringThreadKey(activeThreadKey);
            // The action leaves its failure to its caller (Settings and the Undo toast say it in
            // their own words); this place says it here.
            void unarchiveThread(activeThreadRef)
              .then((result) => {
                if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
                  toastManager.add(
                    stackedThreadToast({
                      type: "error",
                      title: "Couldn't restore the conversation",
                      description: chatActionErrorMessage(squashAtomCommandFailure(result)),
                    }),
                  );
                }
              })
              .finally(() => setRestoringThreadKey(null));
          },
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
      restoringThreadKey,
      unarchiveThread,
    ],
  );
  // What a crew thread's task cards need beyond their text: the board, and
  // for the stint's first card — while the conversation is loaded from its
  // start — why this conversation began and the one before it, unless the
  // engine's own stint seam says so already.
  const crewTimeline = useMemo<CrewTimeline | null>(() => {
    if (activeCrewOrigin === null) return null;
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
      mateName: (() => {
        const mateAt = zeropsMateAt(zeropsMates, environmentId);
        return mateAt.kind === "mate" ? mateAt.mate.name : "the Mate";
      })(),
      onOpenThread: (target) =>
        void navigate({
          to: "/$environmentId/$threadId",
          params: buildThreadRouteParams(scopeThreadRef(environmentId, target)),
        }),
      // Its job written in place on its empty conversation: offered once whose
      // logins they are is read, and only where the crew's door would take the save.
      onSaveJob:
        !crewDoor.reading && crewDoor.crewmate(activeCrewOrigin.crewmate) === null
          ? (line) => saveCrewJobLine(activeCrewOrigin.crewmate, line)
          : null,
      // The engine crew's board is bounded: older finished work is read a page at a time.
      readTaskPage: (input) =>
        readCrewTaskPage({ environmentId, input }).then((result) =>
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
        backgroundWork: activeBackgroundWork,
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
      activeBackgroundWork,
      limit,
    ],
  );
  // Over the composer stands only the Mate's link and the connection (S6 sends the rest to the
  // conversation and to the composer's place). Someone else's conversation is read, not run: a
  // calm word about this Mate's link offers a step on it, so only an urgent one is said there.
  const composerBannerItems = useMemo<ComposerBannerStackItem[]>(() => {
    const isUrgentSystemItem = (item: ComposerBannerStackItem) =>
      item.urgent === true || item.variant === "error" || item.variant === "warning";
    const urgentSystemItems = systemComposerBannerItems.filter(isUrgentSystemItem);
    if (watching || colleagueReadOnly !== null) return urgentSystemItems;
    const calmSystemItems = systemComposerBannerItems.filter((item) => !isUrgentSystemItem(item));
    return [...urgentSystemItems, ...calmSystemItems];
  }, [colleagueReadOnly, systemComposerBannerItems, watching]);
  // What happened that the person may still act on: quiet rows at the conversation's end, in the
  // order they come (S6). A colleague's conversation is read, not run, and says none of them.
  const crewNextNotice = useMemo(() => crewNextConversationNotice(crewNotices), [crewNotices]);
  const branchChangedNoticeItem = useMemo(
    () =>
      localCheckoutBranchMismatch === null ||
      localCheckoutBranchMismatch === undefined ||
      !showBranchMismatchBanner ||
      !activeBranchMismatchKey
        ? null
        : branchChangedNotice({
            key: activeBranchMismatchKey,
            mismatch: localCheckoutBranchMismatch,
            restoring: isRestoringThreadBranch,
            onRestore: handleRestoreThreadBranch,
            onDismiss: branchAdvice.dismiss,
          }),
    [
      activeBranchMismatchKey,
      branchAdvice.dismiss,
      handleRestoreThreadBranch,
      isRestoringThreadBranch,
      localCheckoutBranchMismatch,
      showBranchMismatchBanner,
    ],
  );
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
  const conversationNotices = useMemo<ReadonlyArray<ConversationNotice>>(() => {
    if (threadDetailLoading || watching || colleagueReadOnly !== null)
      return EMPTY_CONVERSATION_NOTICES;
    const notices = [
      setupFailedNoticeItem,
      crewNextNotice,
      ...feedbackNotices,
      usageLimitsAnswer,
      resumeCompactionNoticeItem,
      branchChangedNoticeItem,
    ].filter((notice): notice is ConversationNotice => notice !== null);
    return notices.length === 0 ? EMPTY_CONVERSATION_NOTICES : notices;
  }, [
    branchChangedNoticeItem,
    colleagueReadOnly,
    watching,
    crewNextNotice,
    feedbackNotices,
    resumeCompactionNoticeItem,
    setupFailedNoticeItem,
    threadDetailLoading,
    usageLimitsAnswer,
  ]);
  useEffect(() => {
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
    if (!activeThreadId || !gitCwd) {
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
    if (terminalUiState.terminalOpen) {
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
        // Under the stage the composer is a stand-in: no key is written anywhere.
        if (
          document.querySelector("[data-conversation-footer][inert]") === null &&
          composerRef.current?.insertTextAtEnd(event.key)
        ) {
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

      if (command === "composer.branch") {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) branchToolbarRef.current?.openBranchPicker();
        return;
      }

      if (command === "composer.previousWorktree") {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) branchToolbarRef.current?.usePreviousWorktree();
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

  const queuedMessages = useQueuedMessages(activeThreadKey ?? "");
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
      threadActivities,
      isServerThread,
      isLocalDraftThread,
      draftId,
      phase,
      followUpBehavior: settings.followUpBehavior,
      runtimeMode,
      sendEnvMode,
      activeThreadBranch,
      checkoutBranch: localCheckoutBranchMismatch?.currentBranch,
      startFromOrigin,
      admission,
      readOnlyNotice: colleagueReadOnly?.notice ?? null,
      pageMateName,
      pendingQuestion: activePendingProgress !== null,
      pendingSend: pendingSend !== undefined,
      threadDetailLoading,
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
      localDispatch: { beginLocalDispatch, resetLocalDispatch, isSendBusy },
      updateThreadMetadata,
      persistThreadSettingsForNextTurn,
      turnContextFor,
      onTurnContextTold: (notes, vaultChanges) => {
        vaultTurn.told(vaultChanges);
        mcpTurn.told(notes);
        addressTurn.told(notes);
      },
      onTurnAccepted: (messageId) => {
        if (engineConversation) sentHereRef.current.add(messageId);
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
  restoreQueuedMessagesRef.current = restoreQueuedMessagesToComposer;

  // Sends the oldest queued message once it is due: a tool call finished
  // after it was queued, or the turn ended. Only one leaves per boundary; the
  // take inside onSend re-anchors the rest.
  const sendQueuedMessage = useEffectEvent((message: QueuedComposerMessage) => {
    void onSend(undefined, message.submissionIntent, message, undefined, "queue");
  });
  const nextQueuedMessage = queuedMessages[0] ?? null;
  const latestToolActivityId = useMemo(
    () => (nextQueuedMessage ? latestCompletedToolActivityId(threadActivities) : null),
    [nextQueuedMessage, threadActivities],
  );
  // Approvals and questions block the agent; a steer landing on top of them
  // would answer nothing and confuse the turn, so the queue holds until the
  // user resolves them.
  const queueBlockedByPendingRequest =
    activePendingApproval !== null || pendingUserInputs.length > 0 || pendingStart;
  // A queued send in flight is waited for here: the next one never leaves on its boundary.
  const queuedSendInFlight = useQueuedMessageStore((state) =>
    activeThreadKey ? state.queuedSendByThreadKey[activeThreadKey] : undefined,
  );
  const queuedSendInFlightAwaitsServer = queuedSendAwaitsServer({
    send: queuedSendInFlight,
    thread: activeThread ?? null,
    phase,
    pendingRequest: queueBlockedByPendingRequest,
  });
  // onSend bails early on transient gates (environment offline, checkpoint
  // rewinding, messages loading, no provider yet, zerops D6 block) and
  // leaves the message queued. Re-run when any of them clear so a due
  // message does not wait for an unrelated phase change.
  const queueSendGate =
    sendInFlight ||
    queuedSendInFlightAwaitsServer ||
    activeEnvironmentUnavailable ||
    threadDetailLoading ||
    activeProviderStatus === null ||
    !admission.canSend;
  useEffect(() => {
    if (!nextQueuedMessage || isSendBusy || queueBlockedByPendingRequest || queueSendGate) return;
    if (!isQueuedMessageDue({ message: nextQueuedMessage, phase, latestToolActivityId })) return;
    sendQueuedMessage(nextQueuedMessage);
  }, [
    isSendBusy,
    latestToolActivityId,
    nextQueuedMessage,
    phase,
    queueBlockedByPendingRequest,
    queueSendGate,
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
      if (!message || sendFlights.has(routeThreadKey) || queueBlockedByPendingRequest) return;
      // Retry on a held send: its hold goes first, so a gate that turns it back
      // leaves it for the drain rather than held again with nothing to say.
      const released =
        message.holdUntilUserAction && activeThreadKey
          ? (useQueuedMessageStore.getState().release(activeThreadKey, id) ?? message)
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
  // in place of the main chat it takes the pin at its first send. Blocked
  // while a turn is running, the same as archiving from the sidebar.
  const startFreshConversation = async () => {
    if (!activeThreadRef) return;
    const result = await archiveThread(activeThreadRef, {
      toast: { title: "Started fresh", description: "The last conversation is under Archived." },
    });
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      const error = squashAtomCommandFailure(result);
      const blocked = isThreadArchiveBlockedError(error);
      toastManager.add(
        stackedThreadToast({
          type: "warning",
          title: blocked ? "Stop the agent before starting fresh" : "Couldn't start fresh",
          description: blocked ? undefined : String(error),
        }),
      );
    }
  };

  const onRespondToApproval = useCallback(
    async (requestId: ApprovalRequestId, decision: ProviderApprovalDecision) => {
      if (!activeThreadId) return;

      setRespondingRequestIds((existing) =>
        existing.includes(requestId) ? existing : [...existing, requestId],
      );
      const result = await respondToThreadApproval({
        environmentId,
        input: {
          threadId: activeThreadId,
          requestId,
          decision,
        },
      });
      if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        setThreadError(
          activeThreadId,
          error instanceof Error ? error.message : "Failed to submit approval decision.",
        );
      }
      setRespondingRequestIds((existing) => existing.filter((id) => id !== requestId));
      return result;
    },
    [activeThreadId, environmentId, respondToThreadApproval, setThreadError],
  );

  const onRespondToUserInput = useCallback(
    async (requestId: ApprovalRequestId, answers: Record<string, unknown>) => {
      if (!activeThreadId) return;
      const held = heldUserInputRequestIdsRef.current;
      if (held.has(requestId)) return;

      const attachmentsByQuestionId = questionAttachments.forResponse();
      if (attachmentsByQuestionId === null) return;
      held.add(requestId);
      setRespondingUserInputRequestIds((existing) =>
        existing.includes(requestId) ? existing : [...existing, requestId],
      );
      const result = await respondToThreadUserInput({
        environmentId,
        input: {
          threadId: activeThreadId,
          requestId,
          answers,
          attachmentsByQuestionId,
        },
      });
      if (result._tag === "Success") {
        questionAttachments.clear();
        forgetPendingUserInputDraft(requestId);
      }
      if (result._tag === "Failure") {
        if (!isAtomCommandInterrupted(result)) {
          const error = squashAtomCommandFailure(result);
          setThreadError(
            activeThreadId,
            error instanceof Error ? error.message : "Failed to submit user input.",
          );
        }
        held.delete(requestId);
        setRespondingUserInputRequestIds((existing) => existing.filter((id) => id !== requestId));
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

  // Closes an async question without messaging the agent. The server records
  // the dismissal so every client releases the composer.
  const onDismissUserInput = useCallback(
    async (requestId: ApprovalRequestId) => {
      if (!activeThreadId) return;
      const held = heldUserInputRequestIdsRef.current;
      if (held.has(requestId)) return;

      held.add(requestId);
      setRespondingUserInputRequestIds((existing) =>
        existing.includes(requestId) ? existing : [...existing, requestId],
      );
      const result = await dismissThreadUserInput({
        environmentId,
        input: { threadId: activeThreadId, requestId },
      });
      if (result._tag === "Success") {
        questionAttachments.clear();
        forgetPendingUserInputDraft(requestId);
      }
      if (result._tag === "Failure") {
        if (!isAtomCommandInterrupted(result)) {
          const error = squashAtomCommandFailure(result);
          setThreadError(
            activeThreadId,
            error instanceof Error ? error.message : "Failed to dismiss the question.",
          );
        }
        held.delete(requestId);
        setRespondingUserInputRequestIds((existing) => existing.filter((id) => id !== requestId));
      }
      return result;
    },
    [
      activeThreadId,
      dismissThreadUserInput,
      environmentId,
      setThreadError,
      questionAttachments,
      forgetPendingUserInputDraft,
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
      const displacedAnswer =
        pendingUserInputAnswersByRequestId[activePendingUserInput.requestId]?.[questionId]
          ?.customAnswer;
      const currentPrompt =
        useComposerDraftStore.getState().getComposerDraft(composerDraftTarget)?.prompt ?? "";
      const nextPrompt = carryDisplacedCustomAnswerIntoPrompt(currentPrompt, displacedAnswer);
      if (nextPrompt !== currentPrompt) {
        setComposerDraftPrompt(composerDraftTarget, nextPrompt);
      }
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
      setComposerDraftPrompt,
    ],
  );

  const onChangeActivePendingUserInputCustomAnswer = useCallback(
    (
      questionId: string,
      value: string,
      nextCursor: number,
      expandedCursor: number,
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
      const snapshot = composerRef.current?.readSnapshot();
      if (
        snapshot?.value !== value ||
        snapshot.cursor !== nextCursor ||
        snapshot.expandedCursor !== expandedCursor
      ) {
        composerRef.current?.focusAt(nextCursor);
      }
    },
    [activePendingUserInput, composerRef],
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
    settings,
    setComposerDraftModelSelection,
    setStickyComposerModelSelection,
  });
  const onEnvModeChange = useCallback(
    (mode: DraftThreadEnvMode) => {
      if (canOverrideServerThreadEnvMode) {
        chooseServerThreadWorkspace({ envMode: mode });
        scheduleComposerFocus();
        return;
      }
      if (isLocalDraftThread) {
        setDraftThreadContext(composerDraftTarget, {
          envMode: mode,
          startFromOrigin: resolveNewDraftStartFromOrigin({
            envMode: mode,
            newWorktreesStartFromOrigin: primaryServerSettings.newWorktreesStartFromOrigin,
          }),
          ...(mode === "worktree" && draftThread?.worktreePath ? { worktreePath: null } : {}),
        });
      }
      scheduleComposerFocus();
    },
    [
      canOverrideServerThreadEnvMode,
      composerDraftTarget,
      draftThread?.worktreePath,
      isLocalDraftThread,
      primaryServerSettings.newWorktreesStartFromOrigin,
      chooseServerThreadWorkspace,
      scheduleComposerFocus,
      setDraftThreadContext,
    ],
  );

  const onStartFromOriginChange = (nextStartFromOrigin: boolean) => {
    if (canOverrideServerThreadEnvMode) {
      setPendingServerThreadStartFromOriginByThreadKey((current) =>
        current[routeThreadKey] === nextStartFromOrigin
          ? current
          : { ...current, [routeThreadKey]: nextStartFromOrigin },
      );
      return;
    }
    if (isLocalDraftThread) {
      setDraftThreadContext(composerDraftTarget, {
        startFromOrigin: nextStartFromOrigin,
      });
    }
  };

  const onExpandTimelineImage = useCallback(
    (preview: ExpandedImagePreview) => {
      updateConversationOverlays((current) => ({ ...current, expandedImage: preview }));
    },
    [updateConversationOverlays],
  );

  const restartContinue = (interruption: MateInterruption) => {
    const pending = activeServerThread?.session?.interruption;
    if (
      activeThreadKey === null ||
      pending == null ||
      pending.turnId !== interruption.turnId ||
      pending.messageId !== interruption.messageId
    )
      return;
    const message = useQueuedMessageStore.getState().enqueue(activeThreadKey, {
      prompt: "Continue the work that was interrupted by the restart.",
      images: [],
      terminalContexts: [],
      reviewComments: [],
      submissionIntent: "foreground",
      queuedAfterToolActivityId: null,
      createdAt: new Date().toISOString(),
      holdUntilUserAction: true,
    });
    void onSend(undefined, "foreground", message);
  };
  const usageContinue = () => {
    if (activeThreadKey === null || activeThread === undefined) return;
    // The engine tries the provider itself: the held message, else the
    // limited work's resume. V1 continues by a message.
    if (engineConversation) {
      void continueAfterLimit({
        environmentId: activeThread.environmentId,
        input: { threadId: activeThread.id },
      });
      return;
    }
    const message = useQueuedMessageStore.getState().enqueue(activeThreadKey, {
      prompt: "Continue the work that was paused.",
      images: [],
      terminalContexts: [],
      reviewComments: [],
      submissionIntent: "foreground",
      queuedAfterToolActivityId: null,
      createdAt: new Date().toISOString(),
      holdUntilUserAction: true,
    });
    void onSend(undefined, "foreground", message);
  };
  // What the header, the composer and the conversation's rows are handed to call: the same
  // functions for this view's life (`useStableHandlers`), so those children render for what they
  // show and not for each of the many reads this view renders for.
  const handed = useStableHandlers({
    restartContinue,
    usageContinue,
    withdrawHeldMessage: onWithdrawHeldMessage,
    startFreshConversation,
    runProjectScript,
    compactContext: onCompactContext,
    send: onSend,
    advanceActivePendingUserInput: onAdvanceActivePendingUserInput,
    dismissUserInput: onDismissUserInput,
    startFromOriginChange: onStartFromOriginChange,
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
  // The "+" and the app bar's side panel press offer only the pages the person's reach opens.
  const rightPanelAvailability = panelAvailability(
    resolveRightPanelAvailability({
      projectOpen: activeProject !== null,
      gitRepo: isGitRepo,
      serverThread: isServerThread,
      hasHelpers: agentPanelModel.hasAgents,
      zeropsProject: zeropsChrome.projectAvailability,
      crewStatus: crew.status,
      chief: chiefConversation,
      express: expressOn,
    }),
    reach,
  );
  const conversationTools = isServerThread
    ? {
        threadId: activeThread.id,
        driver: threadDriver,
        proposals: mcpProposals,
        run: {
          phase,
          turnId: activeLatestTurn?.turnId ?? null,
          completedAt: activeLatestTurn?.completedAt ?? null,
        },
      }
    : undefined;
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
      case "mac":
        addMacSurface();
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
      case "express":
        addExpressSurface();
        return;
      case "overview":
        addOverviewSurface();
        return;
    }
    kind satisfies never;
  };
  // The app bar's side panel press lists the same pages as the tab strip's "+", checking those
  // standing open (`MateAppBar`).
  const sidePanel = {
    actions: surfaceActions({
      availability: rightPanelAvailability,
      onAdd: onAddRightPanelSurface,
      onAddAt: addCodeChangesSurface,
      onAddTerminal: addTerminalSurface,
      liveAgentCount: agentPanelModel.liveCount,
    }),
    open: new Set<string>(
      rightPanelOpen ? rightPanelState.surfaces.map((surface) => surface.kind) : [],
    ),
    isOpen: rightPanelOpen,
    shortcut: shortcutLabelForCommand(keybindings, "rightPanel.toggle"),
  };
  // A Mate's conversation is headed by its app bar, whose last part is the side panel press: no
  // corner toggles over it.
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
      activeRightPanelSurface &&
      activeRightPanelSurface.kind !== "draft" &&
      activeRightPanelSurface.kind !== "browser" ? (
        <Suspense fallback={<Loading label="The panel" shape="room" />}>
          {(() => {
            switch (activeRightPanelSurface.kind) {
              case "terminal":
                return (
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
                  />
                );
              case "agents":
                return (
                  <AgentsPanel
                    key={scopedThreadKey(threadRef)}
                    model={agentPanelModel}
                    groups={helperGroups}
                    activities={threadActivities}
                    environmentId={threadRef.environmentId}
                    threadId={threadRef.threadId}
                    waitingOn={helpersWaitOn}
                    onAnswer={
                      conversationOffers.write &&
                      helpersWaitOn === null &&
                      (activePendingApproval !== null || activePendingUserInput !== null)
                        ? focusHelperAsk
                        : undefined
                    }
                  />
                );
              case "mac":
                return <ZeropsMacSurface threadRef={zeropsChrome.threadRef} />;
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
                        <RightPanelPageEdgeScope hidden={surface.id !== activeRightPanelSurface.id}>
                          <ZeropsDataPanel
                            maximized={rightPanelMaximized}
                            onAddContext={addTerminalContextToDraft}
                            onOpenService={openDataSurface}
                            onToggleMaximized={
                              canMaximizeRightPanel ? toggleRightPanelMaximized : undefined
                            }
                            service={service}
                            threadRef={zeropsChrome.threadRef}
                          />
                        </RightPanelPageEdgeScope>
                      </div>
                    );
                  });
              case "git":
                return (
                  <ZeropsGitSurface
                    composerDraftTarget={composerDraftTarget}
                    key={activeThreadKey}
                    threadRef={zeropsChrome.threadRef}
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
                    onEditingChange={onExpressEditingChange}
                  />
                ) : null;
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
              case "change":
                return (
                  <ZeropsChangeDetailPage
                    groupId={activeRightPanelSurface.groupId}
                    number={activeRightPanelSurface.number}
                    repository={activeRightPanelSurface.repository}
                  />
                );
              case "task":
                return (
                  <TaskSheetPanel
                    groupId={activeRightPanelSurface.groupId}
                    key={activeRightPanelSurface.id}
                    taskId={activeRightPanelSurface.taskId}
                    threadRef={threadRef}
                  />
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
    // Every page opens the same way, its head painted before the page itself has read anything.
    const rightPanelContent =
      rightPanelPageBody === null ||
      activeRightPanelSurface === null ||
      activeRightPanelSurface.kind === "draft" ? null : (
        <RightPanelPage kind={activeRightPanelSurface.kind} mate={pageMateName}>
          {rightPanelPageBody}
        </RightPanelPage>
      );

    const tabs = (
      <RightPanelTabs
        addresses={appAddresses}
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
        {...(appBarHeads && !shouldUseRightPanelSheet ? { onClosePanel: closePreviewPanel } : {})}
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
                panelToggleControls
              )}
            </div>
          ) : null
        }
        maximized={rightPanelMaximized}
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
        onAddAt={addCodeChangesSurface}
        onAddTerminal={addTerminalSurface}
        liveAgentCount={agentPanelModel.liveCount}
        keybindings={keybindings}
        getShortcutContext={getShortcutContext}
      >
        {rightPanelContent}
        <DraftPanels
          addresses={appAddresses}
          surfaces={rightPanelState.surfaces}
          activeSurfaceId={activeRightPanelSurface?.id ?? null}
          threadRef={threadRef}
        />
        <PanelBrowser
          key={activeThreadKey}
          threadRef={threadRef}
          surfaces={rightPanelState.surfaces}
          activeSurfaceId={activeRightPanelSurface?.id ?? null}
          addresses={appAddresses}
          crewCopies={crewCopies}
          read={appAddressesRead}
          from={appAddressesFrom}
          groupId={viewGroupId}
        />
      </RightPanelTabs>
    );
    return shouldUseRightPanelSheet ? (
      <RightPanelSheet open onClose={closePreviewPanel}>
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
      toastManager.add({
        type: "error",
        title: "Folders can't be dropped into remote environments",
        description: "Drop the files themselves instead.",
      });
    },
  });
  const externalComposerDrawerAttached =
    composerBannerItems.length > 0 ||
    Boolean(shownThreadSyncPhase && !activeEnvironmentUnavailable);

  const page = (
    <ServiceBrowserScope
      threadRef={activeThreadRef}
      addresses={appAddresses}
      resolveAppLink={resolveAppLink}
      resolveDraftAddress={resolveDraftAddress}
      className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden bg-background"
    >
      {rightPanelOpen && !shouldUseRightPanelSheet && !appBarHeads ? panelLayoutControls : null}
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
          className="relative bg-toolbar text-toolbar-foreground"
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
            onNewThreadInProject={handleNewThreadInActiveProject}
            {...(activeDraftLogicalProjectKey
              ? { onOpenProjectSettings: handleOpenDraftProjectSettings }
              : {})}
            onRunProjectScript={handed.runProjectScript}
            onAddProjectScript={saveProjectScript}
            onUpdateProjectScript={updateProjectScript}
            onDeleteProjectScript={deleteProjectScript}
            sidePanel={sidePanel}
          />
        </WorkspacePageHeader>
        {watching ? null : zeropsSignInDialog.dialog}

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
              <ConversationTranscript
                timeline={{
                  open: routeThreadKey,
                  warm: warmTimelineAsk,
                  insetMeasured: watching || timelineInsetMeasured,
                  insetRemembered: watching || rememberedInset !== undefined,
                  crewTimeline,
                  timeline: {
                    watching,
                    arrivalOffer: stageOffer,
                    agentPanelModel,
                    helperGroups,
                    helpersWaitOn,
                    onOpenAgents: panelDraws({ kind: "agents" }, reach)
                      ? addAgentsSurface
                      : undefined,
                    onMarkUnreadFrom: serverThreadKey === null ? undefined : markUnreadFrom,
                    working: dockModel,
                    afterTurnWork: activeBackgroundLiveness,
                    endNotice,
                    onDismissEndNotice: watching ? undefined : dismissEndNotice,
                    liveJobs,
                    isWorking,
                    workingStepLabel,
                    isCompacting,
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
                    ...(!watching && activeProject ? { onRunShellCommand: runShellCommand } : {}),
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
                      watching || zeropsArrivalHoldsComposer ? 0 : timelineInsetEnd + endBand,
                    askRoomEnd:
                      watching || zeropsArrivalHoldsComposer
                        ? 0
                        : roomOverEnd({
                            asking: composerAskingHeight,
                            inset: composerOverlayHeight,
                            band: endBand,
                          }),
                    askInComposer: composerAsks,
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
                    notices: noticesOverComposer ? EMPTY_CONVERSATION_NOTICES : conversationNotices,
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
                    onUsageContinue:
                      watching || isWorking || isSendBusy || queueBlockedByPendingRequest
                        ? null
                        : handed.usageContinue,
                    usageContinueTries: engineConversation,
                    onWithdrawHeldMessage:
                      !watching && engineConversation ? handed.withdrawHeldMessage : null,
                    asker: mateAsker(admissionOwner),
                    onSteerQueuedMessage: watching ? undefined : onSteerQueuedMessage,
                    queueBlockedByAnswer: queueBlockedByPendingRequest,
                    automatedTask: activeThreadTask,
                    steerQueuedMessageShortcutLabel: shortcutLabelForCommand(
                      keybindings,
                      "thread.steerQueuedMessage",
                      { context: { terminalFocus: false } },
                    ),
                    onRemoveQueuedMessage: watching ? undefined : onRemoveQueuedMessage,
                    topFadeEnabled: true,
                    loadEarlier: loadEarlierTurns,
                    flowRead,
                  },
                }}
                watcher={
                  watching
                    ? {
                        environmentId,
                        mateName: pageMateName,
                        ownerName: foreignOwnerName,
                        pendingApprovals,
                        pendingUserInputs,
                      }
                    : undefined
                }
                overlay={
                  <>
                    {/* The conversation's live tasks over the column's top once their cards scrolled
                    away, keyed by the conversation so one never shows another's. */}
                    {activeThreadTasks.length > 0 &&
                    isServerThread &&
                    activeThreadEnvironmentId !== null ? (
                      <TaskAtWorkContext value={taskAtWork}>
                        <MateTaskBar
                          conversationId={activeThread.id}
                          environmentId={activeThreadEnvironmentId}
                          key={routeThreadKey}
                          tasks={activeThreadTasks}
                        />
                      </TaskAtWorkContext>
                    ) : null}

                    <ScrollToEndButton
                      showScrollToBottom={showScrollToBottom}
                      composerOverlayHeight={watching ? 0 : composerOverlayHeight}
                      clearBand={endBand}
                      onJumpToLatest={() => {
                        if (nextTimelineFollow(false, { type: "jump-to-latest" }))
                          scrollToEnd(true);
                      }}
                    />
                  </>
                }
              />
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
                  ? "pointer-events-none absolute inset-0 z-20 flex items-center"
                  : // Docked at the column's foot, a full-screen composer's overlay takes the whole
                    // column and keeps the composer at its foot.
                    "pointer-events-none absolute inset-x-0 bottom-0 z-20 pt-6 has-data-composer-full:top-0 has-data-composer-full:flex has-data-composer-full:flex-col has-data-composer-full:justify-end sm:pt-7",
                // Full screen, the conversation stands behind a backdrop that fades in and out.
                "has-data-composer-full:before:pointer-events-auto has-data-composer-full:before:absolute has-data-composer-full:before:inset-0 has-data-composer-full:before:z-0 has-data-composer-full:before:animate-backdrop-in has-data-composer-full:before:bg-background has-data-composer-full:before:transition-opacity has-data-composer-full:before:duration-200 has-data-composer-full:before:ease-out-strong has-data-[composer-full=leaving]:before:pointer-events-none has-data-[composer-full=leaving]:before:opacity-0 motion-reduce:before:animate-none motion-reduce:before:transition-none",
              )}
            >
              <div
                ref={attachDraftHeroTransitionGroupRef}
                className="w-full ps-(--workspace-gutter-start) pe-(--workspace-gutter-end)"
              >
                <ConversationOpeningArrival onArrive={scheduleComposerFocus} />
                <div
                  className={cn(
                    "relative z-10",
                    // A held composer keeps its room unseen; that room lets presses through to
                    // what stands under it (a sign-in's last cards), its other parts still reached.
                    zeropsArrivalHoldsComposer
                      ? "pointer-events-none *:pointer-events-auto"
                      : "pointer-events-auto",
                  )}
                  data-footer-parts=""
                >
                  {isDraftHeroState ? (
                    <div className="absolute inset-x-0 bottom-full z-0">
                      <div
                        className="pb-4"
                        style={
                          forceExpandedMobileComposer
                            ? { viewTransitionName: MOBILE_DRAFT_HEADLINE_VIEW_TRANSITION_NAME }
                            : undefined
                        }
                      >
                        <DraftHeroHeadline
                          activeProjectRef={activeProjectRef}
                          activeProjectTitle={activeProjectDisplayName ?? null}
                          persona={heroPersona}
                        />
                      </div>
                      <NoticesOverComposer notices={conversationNotices} />
                      <ComposerBannerStack className="relative z-0" items={composerBannerItems} />
                    </div>
                  ) : (
                    <>
                      {indicatorShown && admissionMate.kind === "mate" ? (
                        // The top of what stands over the conversation's end, 8 px over the next
                        // part as each part there: never on an ask in the composer, and in the
                        // room the end keeps for that stack. Only its pill takes the pointer; it
                        // is held unseen with the composer.
                        <div
                          aria-hidden={zeropsArrivalHoldsComposer ? true : undefined}
                          className={cn(
                            "pointer-events-none mx-auto w-full max-w-3xl pb-2 transition-opacity duration-200 ease-out-strong empty:hidden",
                            zeropsArrivalHoldsComposer && "opacity-0",
                          )}
                          data-over-conversation=""
                          inert={zeropsArrivalHoldsComposer}
                        >
                          <ConversationWaitingIndicator
                            mate={admissionMate.mate}
                            mine={colleagueReadOnly === null && !watching}
                            start={indicatorStart}
                            threadRef={activeThreadRef}
                          />
                        </div>
                      ) : null}
                      {noticesOverComposer ? (
                        // No conversation to hold them: they stand just above the composer, over
                        // the empty state, holding no room in the composer's frame.
                        <div className="pointer-events-auto absolute inset-x-0 bottom-full">
                          <NoticesOverComposer notices={conversationNotices} />
                        </div>
                      ) : null}
                      {/* What stands above the composer is read after the conversation (a notice of
                        the Mate's health or link, a lead's plan): it stands over the
                        conversation's end, as an ask does, and never moves it
                        (`data-over-conversation`, read where the footer is measured). */}
                      <div data-over-conversation="">
                        <ComposerBannerStack className="relative z-0" items={composerBannerItems} />
                      </div>
                      {/* The lead's plan waits above its composer, where its
                        answer ends (PRD §4.6). */}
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
                  {shownThreadSyncPhase && !activeEnvironmentUnavailable ? (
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
                    style={
                      forceExpandedMobileComposer
                        ? { viewTransitionName: MOBILE_COMPOSER_VIEW_TRANSITION_NAME }
                        : undefined
                    }
                  >
                    <div
                      data-room-held={zeropsFooter === "held" ? "" : undefined}
                      data-slot="composer-shell"
                      className={cn(
                        // Unseen while the stand-up holds it, back in 200 ms once it has gone,
                        // nothing around it moving; unseen and shown in the frame the answer
                        // comes while who writes here is not known (`ComposerRoomHeld`).
                        "chat-composer-glass-shell relative mx-auto w-full max-w-3xl transition-opacity duration-200 ease-out-strong data-room-held:invisible",
                        zeropsArrivalHoldsComposer && "opacity-0",
                        externalComposerDrawerAttached && "chat-composer-glass-shell-attached",
                        showComposerContextStrip &&
                          zeropsFooter !== "read-only" &&
                          "chat-composer-glass-shell-with-context",
                      )}
                    >
                      <div className="chat-composer-glass-host relative z-10 w-full">
                        <div ref={attachDraftHeroComposerAnchorRef} className="relative z-10">
                          <div data-over-conversation="">
                            {pendingSendNotice && (
                              <Text
                                className="px-4 py-2"
                                render={<p />}
                                variant="description"
                                role="status"
                              >
                                {pendingSendNotice}
                              </Text>
                            )}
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
                              personaName={composerPersona?.automated ? persona?.name : undefined}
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
                              activeThreadShell={routeServerThreadShell}
                              threadDetailLoading={threadDetailLoading}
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
                              mentionCrewmates={crewMentions}
                              // A crewmate's chat from its first paint: never the saved model.
                              crewmateModel={
                                inCrewChat ? (activeCrewmate?.crewmate.model ?? null) : undefined
                              }
                              mentionMates={mentionableMates}
                              {...(crewRunsOnLabel === null || activeCrewmate === null
                                ? {}
                                : {
                                    crewRunsOn: {
                                      label: crewRunsOnLabel,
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
                                pendingSendNotice ??
                                (feedbackUploading
                                  ? "Sending feedback"
                                  : threadDetailLoading
                                    ? "Messages loading"
                                    : // Out of reach, the send says why in the Mate's own words.
                                      mateAwayWords)
                              }
                              zeropsSendBlockReason={zeropsSendBlockReason ?? null}
                              onSendableChange={setComposerSendable}
                              isPreparingWorktree={isPreparingWorktree}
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
                              boardOffered={boardOffered}
                              externalDrawerAttached={externalComposerDrawerAttached}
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
                              persona={composerPersona}
                              activeContextWindow={activeContextWindow}
                              compactThreadUnavailable={compactThreadUnavailable}
                              compactDisabled={compactDisabled}
                              compactDisabledReason={compactDisabledReason}
                              resolvedTheme={resolvedTheme}
                              settings={settings}
                              keybindings={keybindings}
                              terminalOpen={Boolean(terminalUiState.terminalOpen)}
                              gitCwd={gitCwd}
                              promptRef={promptRef}
                              composerImagesRef={composerImagesRef}
                              composerTerminalContextsRef={composerTerminalContextsRef}
                              onCompactContext={handed.compactContext}
                              onStartFresh={
                                startsFresh ? () => void handed.startFreshConversation() : undefined
                              }
                              onSend={handed.send}
                              onInterrupt={onInterrupt}
                              backgroundWork={composerBackgroundWork}
                              stopping={isStopping}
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
                              getModelDisabledReason={getModelDisabledReason}
                              handleRuntimeModeChange={handleRuntimeModeChange}
                              scheduleComposerFocus={scheduleComposerFocus}
                              setThreadError={setThreadError}
                            />
                          )}
                        </div>
                      </div>
                      <div className="min-h-0">
                        <div
                          data-terminal-open={terminalUiState.terminalOpen ? "true" : undefined}
                          className="relative z-0"
                        >
                          {/* Drawn in the held room too, unseen with it, so the composer's
                            arrival keeps the page where it stands. */}
                          {showComposerContextStrip && zeropsFooter !== "read-only" && (
                            <div className="pointer-events-auto">
                              <BranchToolbar
                                ref={branchToolbarRef}
                                environmentId={activeThread.environmentId}
                                threadId={activeThread.id}
                                showGitControls={isGitRepo}
                                {...(routeKind === "draft" && draftId ? { draftId } : {})}
                                onEnvModeChange={onEnvModeChange}
                                startFromOrigin={startFromOrigin}
                                onStartFromOriginChange={handed.startFromOriginChange}
                                {...(canOverrideServerThreadEnvMode || isPreparingWorktree
                                  ? { effectiveEnvModeOverride: envMode }
                                  : {})}
                                {...(canOverrideServerThreadEnvMode
                                  ? {
                                      activeThreadBranchOverride: activeThreadBranch,
                                      onActiveThreadBranchOverrideChange:
                                        onServerThreadBranchChange,
                                    }
                                  : {})}
                                envLocked={envLocked}
                                onComposerFocusRequest={scheduleComposerFocus}
                                {...(canCheckoutPullRequestIntoThread
                                  ? { onCheckoutPullRequestRequest: openPullRequestDialog }
                                  : {})}
                                {...(hasMultipleEnvironments ? { onEnvironmentChange } : {})}
                                availableEnvironments={chromeLogicalProjectEnvironments}
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                    {showFilmReplay && <LadderFilmReplay />}
                    <div
                      aria-hidden
                      className="h-[calc(env(safe-area-inset-bottom)+1rem)] sm:h-[calc(env(safe-area-inset-bottom)+1.25rem)]"
                    />
                  </div>
                </div>
              </div>
            </ConversationOpeningWaits>

            <BranchRestoreConfirmDialog
              open={!watching && branchRestoreConfirmOpen}
              onOpenChange={setBranchRestoreConfirmOpen}
              threadBranch={localCheckoutBranchMismatch?.threadBranch ?? ""}
              onConfirm={() => {
                setBranchRestoreConfirmOpen(false);
                void handleSwitchCheckoutToThread();
              }}
            />

            {!watching && canCheckoutPullRequestIntoThread && pullRequestDialogState ? (
              <PullRequestThreadDialog
                key={pullRequestDialogState.key}
                open
                environmentId={activeThread.environmentId}
                threadId={activeThread.id}
                cwd={activeProject?.workspaceRoot ?? null}
                initialReference={pullRequestDialogState.initialReference}
                onOpenChange={(open) => {
                  if (!open) {
                    closePullRequestDialog();
                  }
                }}
                onPrepared={handlePreparedPullRequestThread}
              />
            ) : null}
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
            />
          ))}
      </div>

      {personaMate !== null && reach.read ? (
        <ConversationPersonaSheet
          automated={personaMateAutomated}
          environmentId={environmentId}
          mate={personaMate.name}
          threadKey={routeThreadKey}
          writable={mayChangePersona}
        />
      ) : null}

      <RightPanelBoundary
        activeSurfaceId={activeRightPanelSurface?.id ?? null}
        open={rightPanelOpen}
        render={renderRightPanel}
        threadRef={activeThreadRef}
      />

      {!chiefConversation && toolsRequest !== null ? (
        <Suspense fallback={null}>
          <McpPanel
            conversation={conversationTools}
            environmentId={activeThread.environmentId}
            focus={toolsRequest.focus}
            key={toolsRequest.threadKey}
            mateName={pageMateName}
            presentation={{
              kind: "sheet",
              close: () => useConversationToolsStore.getState().close(toolsRequest.threadKey),
            }}
            writable={conversationOffers.write}
          />
        </Suspense>
      ) : null}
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
              <LocalPreviewRelease value={releaseLocalPreview}>{page}</LocalPreviewRelease>
            </ScheduleAskContext>
          </CrewAskSignInContext>
        </PictureAskContext>
      </ExpressHistoryContext>
    </ConversationReachContext>
  );
}
