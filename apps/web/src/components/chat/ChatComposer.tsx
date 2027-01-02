import type { useQuestionAttachments } from "./useQuestionAttachments";
import type {
  ApprovalRequestId,
  Crewmate,
  KeybindingCommand,
  EnvironmentId,
  ModelSelection,
  ProviderApprovalDecision,
  ResolvedKeybindingsConfig,
  RuntimeMode,
  ScopedThreadRef,
  ServerProvider,
  ThreadId,
  TurnId,
} from "@t3tools/contracts";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts";
import {
  attachmentDestination,
  attachmentRefusal,
  attachmentSendBlock,
} from "@t3tools/client-runtime/zerops/composer/attachments";
import {
  commandStandsAlone,
  compactCommandOffered,
} from "@t3tools/client-runtime/zerops/composer/commandOffers";
import type { ComposerWaits } from "@t3tools/client-runtime/zerops/composer/facts";
import { readOncePerFile } from "@t3tools/client-runtime/zerops/composer/fileReads";
import { sendAway, sendHeld } from "@t3tools/client-runtime/zerops/composer/footerActions";
import { SIGN_IN_WORDS } from "@t3tools/client-runtime/zerops/signInWords";
import {
  compactRefusal,
  composerInputClosed,
  composerTurnAsk,
  editorHolds,
  insertionRefused,
  sendRefusal,
} from "@t3tools/client-runtime/zerops/composer/pending";
import {
  promptFieldCarriesDraft,
  promptFieldSays,
  type PromptFieldSays,
} from "@t3tools/client-runtime/zerops/composer/promptField";
import {
  agentTakesTurn,
  modelStanding,
  pressWaitsFor,
  providerChrome,
  sendBlock,
} from "@t3tools/client-runtime/zerops/composer/sendBlock";
import type { ZeropsAgentAvailability } from "@t3tools/client-runtime/zerops/agentAvailability";
import { serializeComposerFileLink } from "@t3tools/shared/composerTrigger";
import {
  createModelSelection,
  isClaudeUltrathinkPrompt,
  normalizeModelSlug,
} from "@t3tools/shared/model";
import { USAGE_LIMITS_COMMAND } from "@t3tools/shared/usageLimits";
import { isZeropsInstanceRunnable } from "@t3tools/client-runtime/data";
import { useZeropsAgentSignInDialog } from "../zerops/useZeropsAgentSignInDialog";
import { useGivenFiles } from "../../zerops/useGivenFiles";
import { automatedMateEntries, automatedRunsOnLine } from "../../zerops/automatedMate.logic";
import { CrewRunsOnControl, type CrewRunsOnShown } from "../zerops/crew/CrewRunsOnControl";
import {
  mateMentionName,
  mateMentionText,
  useMatePeersReadAgain,
  type MentionableMate,
} from "../../zerops/mateMentions";
import {
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import {
  boardCommandWords,
  clampCollapsedComposerCursor,
  type ComposerSubmissionIntent,
  type ComposerTrigger,
  type ComposerTriggerOptions,
  collapseExpandedComposerCursor,
  composerStateAtPromptEnd,
  composerSubmissionIntentForEnter,
  detectComposerTrigger,
  expandCollapsedComposerCursor,
  isPathSuggestionCurrent,
  isStandaloneMcpCommand,
  replaceTextRange,
  withBoardCommand,
} from "../../composer-logic";
import { isUsageLimitsCommand } from "@t3tools/shared/usageLimits";
import {
  DEFAULT_CONNECTED_COMPOSER_PLACEHOLDER,
  DISCONNECTED_COMPOSER_PLACEHOLDER,
} from "../../composerPlaceholder";
import {
  composerHasSendableContent,
  composerSendableWords,
  getAntigravitySendBlockReason,
  getProviderCatalogSendBlockReason,
  readFileAsDataUrl,
  resolveComposerProviderSelection,
  threadShellHasStarted,
} from "../ChatView.logic";
import { heldSettingsKey, type PressSettings } from "./leftSend.logic";
import {
  beginPictureReads,
  heldSendStep,
  holdSend,
  picturesBeingRead,
  takeHeldSend,
  useComposerShown,
  useHeldSend,
  usePicturesBeingRead,
} from "../../composerHeldSends";
import {
  dataTransferHasComposerMention,
  makeComposerMentionDragHandlers,
} from "./composerMentionDrag";
import {
  composerTargetKey,
  type ComposerImageAttachment,
  persistableImageAttachments,
  composerDraftWords,
  readComposerDraftWords,
  useComposerDraftStore,
  useComposerThreadDraftBesideWords,
  useComposerDraftWordsChange,
  useEffectiveComposerModelState,
  watchComposerDraftWords,
} from "../../composerDraftStore";
import type { DraftId } from "../../composerDraftId";
import { useWordsBackReading } from "../../composerWordsBack";
import { usePromptStashStore } from "../../promptStashStore";
import { ComposerStashBadge } from "./ComposerStashBadge";
import { FULL_COMPOSER_MS, fullComposerHeight } from "./fullComposer.logic";
import { composerFolded, composerFoldsOnBlur, foldedComposerEnd } from "./composerFold.logic";
import { ComposerStashMenu } from "./ComposerStashMenu";
import { useComposerTriggerState } from "./useComposerTriggerState";
import {
  ComposerTasksBadge,
  ComposerTasksDrawer,
  type ComposerTaskStep,
  type ComposerTasksProgress,
} from "./ComposerTasksBadge";
import {
  type ComposerFileAttachment,
  composerAttachmentRoute,
  PICTURE_NOT_READY,
} from "../../lib/composerFiles";
import {
  attachmentUploadKeys,
  retryFailedAttachmentUploads,
  startAttachmentUpload,
  startFileUpload,
  useAttachmentUploadStore,
} from "../../lib/attachmentUploadQueue";
import { attachmentUploadBlockReason } from "../../lib/attachmentUploadState";
import { draftOnOneLine } from "../../lib/draftOnOneLine";
import { pictureCopyGoes, picturesBlockReason, picturesFailed } from "../../lib/composerPictures";
import type { ComposerPictureView } from "./ComposerPicture";
import { type ComposerPictureOptions, useComposerPictures } from "./useComposerPictures";
import type { ComposerFileView } from "./ComposerFile";
import { insertionPoint } from "./insertionPoint";
import { useComposerFiles } from "./useComposerFiles";
import { isCommandPaletteOpen } from "../../commandPaletteBus";
import { isComposerStashKey } from "./composerStashKey";
import { composerPaste, pastedPictureNotReady } from "./composerPaste";
import { getTerminalFocusOwner } from "../../lib/terminalFocus";
import { resolveShortcutCommand } from "../../keybindings";
import {
  type TerminalContextDraft,
  type TerminalContextSelection,
  contextsSendableAlone,
  insertInlineTerminalContextPlaceholder,
  replaceMentionWithInlineContextPlaceholder,
  removeInlineTerminalContextPlaceholder,
  inlineContexts,
  stripInlineTerminalContextPlaceholders,
} from "../../lib/terminalContext";
import { newDesignOf, pointingContext } from "../zerops/designs/panel/designPointing";
import { PointedThing } from "../zerops/designs/panel/PointedThing";
import { useDesignMentions } from "../zerops/designs/panel/designData";
import { mentionPointed, type DesignMention } from "../zerops/designs/panel/designMentions";
import { useComposerPathSearch } from "../../lib/composerPathSearchState";
import {
  type DataMentionEntry,
  describeServiceContext,
} from "@t3tools/client-runtime/zerops/dataConsole";
import { useDatabaseCatalog, useDatabaseMentionRead } from "../../zerops/useDatabase";
import { useZeropsDataMentions } from "../../zerops/useZeropsDataMentions";
import { ComposerPendingReviewComments } from "./ComposerPendingReviewComments";
import { CatchBoundary } from "@tanstack/react-router";
import { ComposerAim } from "./ComposerAim";
import { shouldUseCompactComposerPrimaryActions } from "../composerFooterLayout";
import {
  ComposerVaultKeysContext,
  type ComposerEditorSnapshot,
  type ComposerPromptEditorHandle,
} from "../ComposerPromptEditor";
import {
  type ComposerEditorWords,
  ComposerEditorOnWords,
  createComposerCaret,
} from "./ComposerEditorOnWords";
import { ProviderModelPicker } from "./ProviderModelPicker";
import { composerThreadControlKey } from "./composerControlMemory";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  type ComposerCommandItem,
  ComposerCommandMenu,
  composerSuggestionOptionId,
} from "./ComposerCommandMenu";
import { ComposerPendingApprovalActions } from "./ComposerPendingApprovalActions";
import { ComposerPrimaryActions } from "./ComposerPrimaryActions";
import { useMayCall } from "~/zerops/voice/useVoice";
import { ComposerAskArrival, ComposerAskFace, useComposerAskName } from "./ComposerAsk";
import { ComposerPendingApprovalPanel } from "./ComposerPendingApprovalPanel";
import { ComposerPendingUserInputPanel } from "./ComposerPendingUserInputPanel";
import {
  ComposerAccessControl,
  ComposerModelChoices,
  type ComposerTraitsInput,
} from "./ComposerModelControl";
import { showsAccessControl } from "./ComposerModelControl.logic";
import { resolveComposerMenuActiveItemId, useComposerMenuHighlight } from "./composerMenuHighlight";
import { useSyncStateOnChange } from "./composerStateSync";
import { getComposerPromptInjectionState, getComposerProviderState } from "./composerProviderState";
import { getTraitsSectionVisibility } from "./TraitsPicker";
import {
  ContextWindowMeter,
  ContextWindowMeterPlaceholder,
  type ResumeCompactionHint,
} from "./ContextWindowMeter";
import { ComposerModeChip, ComposerModeRoom } from "./ComposerModeChip";
import {
  ANY_MATE_NORMAL,
  cardAfterPut,
  CHECKING_ACCESS,
  composerStanding,
  draftStands,
  putAtItem,
  taskModeExit,
  type ComposerMode,
  type ComposerTaskChoice,
} from "~/zerops/composerTask";
import {
  type ComposerBoardTask,
  useDraftStillReads,
  useManualTaskPut,
} from "~/zerops/useComposerTask";
import { useOpenReview } from "~/zerops/review";
import { alreadyWords } from "../zerops/board/boardAsk.logic";
import { ComposerAddButton, useComposerVaultKeys } from "../zerops/vault/ComposerVaultAdd";
import { ComposerFullScreenToggle } from "./ComposerFullScreenToggle";
import { ComposerQuestionAttachments } from "./ComposerQuestionAttachments";
import { isInsideComposerFloatingLayer } from "./composerFloatingLayer";
import { syncTerminalContextsByIds, terminalContextIdListsEqual } from "./composerTerminalContexts";
import { useWorkspaceSnapshotRefresh } from "./useWorkspaceSnapshotRefresh";
import { workspaceMenuNote, workspaceMenuScan } from "./workspaceSnapshotRefresh.logic";
import { ComposerFoldedPromptRow } from "./ComposerFoldedPromptRow";
import { Failure } from "../ui/failure";
import { ComposerFoldedAnswerRow } from "./ComposerFoldedAnswerRow";
import {
  providerSupportsManualCompaction,
  resolveContextWindowModelDisplayName,
  shouldReserveContextWindowMeter,
} from "./ContextWindowMeter.logic";
import { cn, randomUUID } from "~/lib/utils";
import {
  getComposerPromptLengthValidationMessage,
  submitComposerDraft,
} from "./composerSubmission";
import { ComposerPromptLengthValidation } from "./ComposerPromptLengthValidation";
import { openDoom, writtenCheat } from "../doom/doom";
import { ComposerCommandMenuLayer } from "./ComposerCommandMenuLayer";
import { Button, InlineButton } from "../ui/button";
import { NEED_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { CircleAlertIcon } from "lucide-react";
import { providerAvailability, providerNameOf } from "./providerAvailability.logic";
import { useAgentLimitClock } from "./agentUsageLimit";
import { useAgentPickerPanel } from "./ModelListPanel";
import type { KeptChoices } from "./ModelPickerAccounts.logic";
import { UnavailableAgentControl } from "./AgentAvailability";
import {
  applyProviderInstanceSettings,
  deriveProviderInstanceEntries,
  NO_PROVIDER_MODEL_SELECTION,
  sortProviderInstanceEntries,
  type ProviderInstanceEntry,
} from "../../providerInstances";
import { type AppModelOption, getAppModelOptionsForInstance } from "../../modelSelection";
import type { UnifiedSettings } from "@t3tools/contracts/settings";
import type { ChatMessage, SessionPhase, Thread, ThreadShell } from "../../types";
import {
  buildComposerPromptHistoryEntries,
  stepComposerPromptHistory,
  type ComposerPromptHistoryPosition,
} from "./composerPromptHistory";
import { useComposerStash } from "./useComposerStash";
import { useComposerMenuItems } from "./useComposerMenuItems";
import type { PendingUserInputDraftAnswer } from "../../pendingUserInput";
import type { PendingApproval, PendingUserInput } from "../../session-logic";
import type { ContextWindowSnapshot } from "../../lib/contextWindow";
import {
  resolveProviderSkillsForCwd,
  resolveProviderSlashCommandsForCwd,
} from "@t3tools/client-runtime/providerSkills";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import type { ReviewCommentContext } from "../../reviewCommentContext";
import { Text } from "~/components/ui/text";
import { Textarea } from "~/components/ui/textarea";
import { noticeDoor } from "~/lib/notices";

const CallOnBox = lazy(() =>
  import("./call/ComposerCall").then((module) => ({ default: module.ComposerCall })),
);
/** A call that could not load leaves the box as it is without one. */
const NoCall = () => null;

/** Stable empty skills and commands while no provider is selected, so the menu items keep their identity. */
const NO_PROVIDER_SKILLS: ServerProvider["skills"] = [];
/** `@` names crewmates first (`mentionCrewmates`). */
const CREWMATE_MENTIONS = { mentions: "crewmate" } as const satisfies ComposerTriggerOptions;
const NO_PROVIDER_SLASH_COMMANDS: ServerProvider["slashCommands"] = [];

const extendReplacementRangeForTrailingSpace = (
  text: string,
  rangeEnd: number,
  replacement: string,
): number => {
  if (!replacement.endsWith(" ")) {
    return rangeEnd;
  }
  return text[rangeEnd] === " " ? rangeEnd + 1 : rangeEnd;
};

const NO_PICTURES: ReadonlyArray<ComposerPictureView> = [];
const NO_FILES: ReadonlyArray<ComposerFileView> = [];

/** A draft's image as its save for a reload reads it: each file once. */
export const readComposerFileDataUrl = readOncePerFile(readFileAsDataUrl);

// --------------------------------------------------------------------------
// Handle exposed to ChatView
// --------------------------------------------------------------------------

export interface ChatComposerHandle {
  focusAtEnd: () => void;
  /** The phone's folded box opens on what was just put in it (a page asked about), caret at its end. */
  unfold: () => void;
  focusAt: (cursor: number) => void;
  /** Focuses the prompt with all its text selected: what is typed next replaces it. */
  selectAll: () => void;
  focusAsk: () => void;
  /** `keepOriginal`: each picture sends its untouched file beside the copy fitted for the agent. */
  /** Settles once every picture is read into the draft, so a send after it carries them. */
  addDroppedFiles: (files: File[], options?: ComposerPictureOptions) => Promise<void>;
  insertTextAtEnd: (text: string, options?: { ensureLeadingBoundary?: boolean }) => boolean;
  openModelPicker: () => void;
  toggleModelPicker: () => void;
  openControl: (command: KeybindingCommand) => void;
  isModelPickerOpen: () => boolean;
  readSnapshot: () => ComposerEditorSnapshot;
  /** Reset composer cursor/trigger/highlight after external prompt mutations (e.g. onSend). */
  resetCursorState: (options?: {
    cursor?: number;
    prompt?: string;
    detectTrigger?: boolean;
  }) => void;
  /** Insert a terminal context from the terminal drawer. */
  addTerminalContext: (selection: TerminalContextSelection) => void;
  /**
   * What the design canvas points at, as the message's one attachment above its words; null
   * takes it away. The caret stays where it is unless `focus` puts it after the chip.
   */
  pointDesign: (
    selection: TerminalContextSelection | null,
    /**
     * `held`: only changes a chip that stands; one the person took off does not come back.
     * `pending`: a selection on the canvas, which joins the message only once the person turns to
     * the box, and leaves it again when they turn away without a word.
     */
    options?: { focus?: boolean; held?: boolean; pending?: boolean },
  ) => void;
  /** Get the current prompt/effort/model state for use in send. */
  getSendContext: () => {
    prompt: string;
    images: ComposerImageAttachment[];
    files: ComposerFileAttachment[];
    terminalContexts: TerminalContextDraft[];
    reviewComments: ReviewCommentContext[];
    selectedPromptEffort: string | null;
    selectedModelOptionsForDispatch: unknown;
    selectedModelSelection: ModelSelection;
    providerAvailable: boolean;
    selectedProvider: ProviderDriverKind;
    selectedModel: string;
    selectedProviderModels: ReadonlyArray<ServerProvider["models"][number]>;
  };
  /** Shows the send decision's validation result for the fully composed text. */
  reportProviderInputValidation: (validationMessage: string | null) => void;
}

// --------------------------------------------------------------------------
// Props
// --------------------------------------------------------------------------

interface ChatComposerProps {
  composerDraftTarget: ScopedThreadRef | DraftId;
  environmentId: EnvironmentId;
  routeKind: "server" | "draft";
  routeThreadRef: ScopedThreadRef;
  draftId: DraftId | null;

  // Thread context
  activeThreadId: ThreadId | null;
  activeThreadEnvironmentId: EnvironmentId | undefined;
  activeThread: Thread | undefined;
  /** The routed server thread's shell, present before its detail loads. */
  activeThreadShell: ThreadShell | null;
  /** True while the routed thread's detail is still loading. */
  threadDetailLoading: boolean;
  /** The conversation's thread is live, or there is none to wait for (a draft). */
  conversationIn: boolean;
  /** The person edits the message: the conversation's agent may get ready for it. */
  onWriting: () => void;
  /** Timeline messages including optimistic sends, for ArrowUp prompt recall. */
  promptHistoryMessages: ReadonlyArray<ChatMessage>;
  isServerThread: boolean;
  isLocalDraftThread: boolean;
  forceExpandedOnMobile: boolean;
  projectSelectionRequired: boolean;
  connectedPlaceholder?: string;
  /**
   * What the composer invites before a session runs. A Mate is there whether
   * or not its session started, so its conversation says the same both ways.
   */
  idlePlaceholder?: string;
  /** What the box invites while a new design with nothing drawn yet waits above it, without words. */
  drawPlaceholder?: string | undefined;
  /**
   * The lead's chat (PRD §4.6, §5.3): `@` offers these crewmates, then files.
   * Absent in every other chat — a person's or a crewmate's — whose `@` keeps
   * to files and data.
   */
  mentionCrewmates?: ReadonlyArray<Crewmate> | undefined;
  /**
   * The person's other Mates, which `@` offers after any crewmates and before files: a pick writes
   * `@Name`, and the message tells the Mate which Mate it names. Absent in a crewmate's chat.
   */
  mentionMates?: ReadonlyArray<MentionableMate> | undefined;
  /**
   * A crewmate's chat (PRD §2.3): what the crewmate runs on, read-only in
   * place of the model, effort and permission-mode pickers — its *Runs on* and
   * the crew gate decide those — with a way into its editor.
   */
  crewRunsOn?: (CrewRunsOnShown & { readonly onEdit: () => void }) | undefined;
  /**
   * A crewmate's chat, known from its first paint: the model the crewmate is set to, which Send
   * checks in place of the one its conversation last saved; `null` for its login's default, and
   * while the crew is unread. Absent in every other chat.
   */
  crewmateModel?: string | null | undefined;

  // Session phase
  phase: SessionPhase;
  isSendBusy: boolean;
  sendDisabledReason: string | null;
  /**
   * What stops a send passes by itself (the conversation loading, the link down, the last send
   * still out): a press now is held and goes once it is over, never swallowed.
   */
  sendWaits: boolean;
  /** What Send's hover says before it sends: the Mate at work in another chat on the same files. */
  sendHint?: string | null | undefined;
  /**
   * D6: this agent is not runnable by this viewer right now, on a thread
   * that stays locked to it (the picker offers sign-in instead of a
   * different selection). Kept separate from `sendDisabledReason` — unlike
   * that generic reason, this one must never block answering a pending
   * question: that is not a turn-starting command, so the server never
   * refused it either.
   */
  zeropsSendBlockReason: string | null;
  externalDrawerAttached: boolean;
  /** The room over the composer where a call stands. */
  callLane?: HTMLElement | null | undefined;
  /** Answers the question that waits with what its person said on a call; false: it was not taken. */
  onAnswerFromCall?:
    | ((
        question: { readonly id: string; readonly questionId: string },
        value: string,
      ) => Promise<boolean>)
    | undefined;
  /** Picking /usage-limits from the menu is the action itself; the draft keeps nothing of it. */
  onUsageLimitsCommand?: (() => void) | undefined;
  /** Mate's own /mcp: opens the conversation's Tools; nothing is sent. */
  onMcpCommand?: (() => void) | undefined;
  /**
   * The conversation's Mate may put work on its application's Board (never a Reader's): the mode
   * chip offers a task (`~/zerops/composerTask`), and `/board` asks the Mate to write one
   * (`boardCommandWords`). `null`: Chat alone; `"reading"`: not read yet, the chip's place held.
   * Absent: a chat that never has one, whose toolbar holds no place for it, not even as it loads.
   */
  boardTask?: ComposerBoardTask | "reading" | null | undefined;
  /** The composer's environment is not connected: nothing can be sent. */
  environmentUnavailable: boolean;

  // Pending approvals / inputs
  activePendingApproval: PendingApproval | null;
  pendingApprovals: PendingApproval[];
  pendingUserInputs: PendingUserInput[];
  activePendingProgress: {
    questionIndex: number;
    isLastQuestion: boolean;
    canAdvance: boolean;
    customAnswer: string;
    activeQuestion: {
      id: string;
      multiSelect?: boolean | undefined;
      allowCustomAnswer?: boolean | undefined;
    } | null;
  } | null;
  activePendingResolvedAnswers: Record<string, unknown> | null;
  activePendingIsResponding: boolean;
  activePendingDraftAnswers: Record<string, PendingUserInputDraftAnswer>;
  questionAttachments?: ReturnType<typeof useQuestionAttachments>;
  activePendingQuestionIndex: number;
  respondingRequestIds: ReadonlyArray<ApprovalRequestId>;

  // Plan
  activeTasksProgress: ComposerTasksProgress | null;
  activeTaskSteps: readonly ComposerTaskStep[] | null;

  // Mode
  runtimeMode: RuntimeMode;

  // Provider / model
  /** The driver a started conversation runs on now (`deriveThreadDriver`); null before it started. */
  threadDriver: ProviderDriverKind | null;
  providerStatuses: ServerProvider[];
  /** False until the environment's server config has arrived at least once. */
  providerCatalogKnown: boolean;
  activeProjectDefaultModelSelection: ModelSelection | null | undefined;
  activeThreadModelSelection: ModelSelection | null | undefined;
  /**
   * Per-instance zerops runnability (D6) — `ChatView`'s
   * `resolveZeropsProviderAvailability`, so the composer's selection gate and
   * the picker's per-agent panels read the same answer. `undefined` on a
   * non-Zerops environment; behavior is then exactly as before zerops
   * existed.
   */
  zeropsAgentAvailabilityByInstanceId?:
    | ReadonlyMap<ProviderInstanceId, ZeropsAgentAvailability>
    | undefined;
  /** An automated Mate's: it runs on the organization's key, so no agent a person signs in. */
  automatedMate?: boolean | undefined;

  // Context window
  activeContextWindow: ContextWindowSnapshot | null;
  resumeCompaction: ResumeCompactionHint | null;
  compactDisabledReason: string | null;

  // Misc
  resolvedTheme: "light" | "dark";
  settings: UnifiedSettings;
  keybindings: ResolvedKeybindingsConfig;
  terminalOpen: boolean;
  gitCwd: string | null;

  // Refs the parent needs kept in sync
  promptRef: React.RefObject<string>;
  composerImagesRef: React.RefObject<ComposerImageAttachment[]>;
  composerTerminalContextsRef: React.RefObject<TerminalContextDraft[]>;
  composerRef: React.RefObject<ChatComposerHandle | null>;

  // Callbacks
  onCompactContext: () => void;
  /** Archives the Mate's conversation for a fresh one; absent where this person may not. */
  onStartFresh?: (() => void) | undefined;
  onSend: (e?: { preventDefault: () => void }, intent?: ComposerSubmissionIntent) => void;
  /** Whether this composer's send would go now: told as it changes, and false once it unmounts. */
  onSendableChange?: (sendable: boolean) => void;
  /** Work the turn started that runs on after it, which the composer offers to stop. */
  backgroundWork: {
    readonly stopping: boolean;
    /** A usage limit holds the turn: the Stop ends its wait too. */
    readonly turnHeld: boolean;
    readonly onStop: () => void;
  } | null;
  /** A person's Stop is in force (`conversationStop`): the Stop says so. */
  stopping?: boolean;
  /** Why no Stop can reach the Mate now ("Ana is stopped."); null while one can. */
  stopHeld?: string | null;
  /** Stops the conversation's work; false: nothing was stopped. */
  onInterrupt: () => Promise<boolean>;
  onRespondToApproval: (
    requestId: ApprovalRequestId,
    decision: ProviderApprovalDecision,
  ) => Promise<unknown>;
  onSelectActivePendingUserInputOption: (questionId: string, optionValue: string) => void;
  onAdvanceActivePendingUserInput: () => void;
  onDismissActivePendingUserInput: (requestId: ApprovalRequestId) => void;
  onPreviousActivePendingUserInputQuestion: () => void;
  onChangeActivePendingUserInputCustomAnswer: (
    questionId: string,
    value: string,
    nextCursor: number,
    expandedCursor: number,
    cursorAdjacentToMention: boolean,
  ) => void;

  onProviderModelSelect: (
    instanceId: ProviderInstanceId,
    model: string,
    options?: KeptChoices,
  ) => void;
  onOpenProviderSetup: (instanceId: ProviderInstanceId) => void;
  /** The status of the agent the conversation runs on, as admission reads it (the model control's dot). */
  agentStatus: ServerProvider | null;
  /**
   * The Mate's sign-in waits on the reader (`mateSignInWaitsOnViewer`): its agent has no effort or
   * access to choose until they sign it in.
   */
  mateSignsIn?: boolean | undefined;
  getModelDisabledReason: (instanceId: ProviderInstanceId, model: string) => string | null;
  handleRuntimeModeChange: (mode: RuntimeMode) => void;

  scheduleComposerFocus: () => void;
  setThreadError: (threadId: ThreadId | null, error: string | null) => void;
}

// --------------------------------------------------------------------------
// Component
// --------------------------------------------------------------------------

export const ChatComposer = memo(function ChatComposer(props: ChatComposerProps) {
  const {
    composerDraftTarget,
    environmentId,
    routeKind,
    routeThreadRef,
    draftId,
    activeThreadId,
    activeThreadEnvironmentId: _activeThreadEnvironmentId,
    activeThread,
    onWriting,
    promptHistoryMessages,
    isServerThread: _isServerThread,
    isLocalDraftThread: _isLocalDraftThread,
    forceExpandedOnMobile,
    projectSelectionRequired,
    connectedPlaceholder = DEFAULT_CONNECTED_COMPOSER_PLACEHOLDER,
    idlePlaceholder = DISCONNECTED_COMPOSER_PLACEHOLDER,
    drawPlaceholder,
    mentionCrewmates,
    mentionMates,
    crewRunsOn,
    crewmateModel,
    phase,
    isSendBusy,
    sendDisabledReason: externalSendDisabledReason,
    sendWaits,
    sendHint = null,
    zeropsSendBlockReason,
    onSendableChange,
    environmentUnavailable,
    activePendingApproval,
    pendingApprovals,
    pendingUserInputs,
    activePendingProgress,
    activePendingResolvedAnswers,
    activePendingIsResponding,
    activePendingDraftAnswers,
    activePendingQuestionIndex,
    respondingRequestIds,
    activeTasksProgress,
    activeTaskSteps,
    runtimeMode,
    threadDriver,
    providerStatuses,
    providerCatalogKnown,
    activeProjectDefaultModelSelection,
    activeThreadModelSelection,
    zeropsAgentAvailabilityByInstanceId,
    automatedMate = false,
    activeContextWindow,
    resumeCompaction,
    compactDisabledReason,
    resolvedTheme,
    settings,
    keybindings,
    terminalOpen,
    gitCwd,
    promptRef,
    composerRef,
    composerImagesRef,
    composerTerminalContextsRef,
    onCompactContext,
    onStartFresh,
    onSend,
    onInterrupt,
    backgroundWork,
    stopping,
    stopHeld,
    onRespondToApproval,
    onSelectActivePendingUserInputOption,
    onAdvanceActivePendingUserInput,
    onDismissActivePendingUserInput,
    onPreviousActivePendingUserInputQuestion,
    onChangeActivePendingUserInputCustomAnswer,
    onProviderModelSelect,
    onOpenProviderSetup,
    agentStatus,
    mateSignsIn = false,
    getModelDisabledReason,
    handleRuntimeModeChange,
    scheduleComposerFocus,
    setThreadError,
  } = props;
  // ------------------------------------------------------------------
  // Store subscriptions (prompt / images / terminal contexts)
  // ------------------------------------------------------------------
  // The draft's words are the editor's to read (`ComposerEditorOnWords`). What stands around it
  // reads what it shows of them and no more — that there are any, that they could be sent, that
  // they set the effort — so a key typed draws none of it again.
  const composerDraft = useComposerThreadDraftBesideWords(composerDraftTarget);
  // Pictures and files of words taken back still read from the Mate (`putWordsBack`): a send
  // waits for them as for a pasted picture.
  const wordsComingBack = useWordsBackReading(composerDraftTarget);
  const promptHasSendableWords = useComposerDraftStore(
    (store) => composerSendableWords(composerDraftWords(store, composerDraftTarget)).length > 0,
  );
  // The words while they say "ultrathink", which sets the effort and which the one control
  // rewrites; none otherwise.
  const effortWords = useComposerDraftStore((store) => {
    const words = composerDraftWords(store, composerDraftTarget);
    return isClaudeUltrathinkPrompt(words) ? words : "";
  });
  const composerImages = composerDraft.images;
  const composerFiles = composerDraft.files;
  const composerTerminalContexts = composerDraft.terminalContexts;
  // The chips that stand in the words, each at its place; what the canvas points at stands above
  // them, an attachment of the message (`pointed`).
  const wordContexts = useMemo(
    () => inlineContexts(composerTerminalContexts),
    [composerTerminalContexts],
  );
  const pointedContext = composerTerminalContexts.find((context) => context.pointed === true);
  const composerReviewComments = composerDraft.reviewComments;
  const nonPersistedComposerImageIds = composerDraft.nonPersistedImageIds;
  const uploadsByImageId = useAttachmentUploadStore((state) => state.uploadsByImageId);
  const attachmentBlockReason = attachmentSendBlock({
    picturesBlock: picturesBlockReason(composerImages),
    uploadBlock: attachmentUploadBlockReason({
      imageIds: composerImages.flatMap(attachmentUploadKeys),
      fileIds: composerFiles.map((file) => file.id),
      uploadsByImageId,
      environmentId,
    }),
  });
  // An upload that failed holds the send until the person retries or removes it: a held send ends.
  const attachmentUploadFailed = [
    ...composerImages.flatMap(attachmentUploadKeys),
    ...composerFiles.map((file) => file.id),
  ].some((id) => {
    const upload = uploadsByImageId[id];
    return upload?.status === "failed" && upload.environmentId === environmentId;
  });
  // So does a picture that could not be made as it is seen, until it is made again or removed.
  const pictureFailed = picturesFailed(composerImages);
  const setComposerDraftPrompt = useComposerDraftStore((store) => store.setPrompt);
  const addComposerDraftImages = useComposerDraftStore((store) => store.addImages);
  const insertComposerDraftTerminalContext = useComposerDraftStore(
    (store) => store.insertTerminalContext,
  );
  const removeComposerDraftTerminalContext = useComposerDraftStore(
    (store) => store.removeTerminalContext,
  );
  const setComposerDraftTerminalContexts = useComposerDraftStore(
    (store) => store.setTerminalContexts,
  );
  const removeComposerDraftReviewComment = useComposerDraftStore(
    (store) => store.removeReviewComment,
  );
  const clearComposerDraftPersistedAttachments = useComposerDraftStore(
    (store) => store.clearPersistedAttachments,
  );
  const clearComposerDraftPromptAndImages = useComposerDraftStore(
    (store) => store.clearComposerPromptAndImages,
  );
  const syncComposerDraftPersistedAttachments = useComposerDraftStore(
    (store) => store.syncPersistedAttachments,
  );
  const { getComposerDraft, getComposerAim, clearComposerAim } = useComposerDraftStore.getState();

  useEffect(() => {
    for (const image of composerImages) {
      // A picture's copy uploads once it is made as it is seen.
      if (image.picture && !pictureCopyGoes(image.picture)) continue;
      startAttachmentUpload({ environmentId, image });
    }
    // A file uploads as soon as it is added.
    for (const file of composerFiles) startFileUpload({ environmentId, file });
  }, [composerFiles, composerImages, environmentId]);

  // ------------------------------------------------------------------
  // Model state
  // ------------------------------------------------------------------
  // Instance-aware projection of the wire provider list. One entry per
  // configured instance (default built-in + any custom `providerInstances.*`),
  // sorted default-first per driver kind for a stable picker order.
  const providerInstanceEntries = useMemo<ReadonlyArray<ProviderInstanceEntry>>(
    () =>
      automatedMateEntries(
        sortProviderInstanceEntries(
          applyProviderInstanceSettings(deriveProviderInstanceEntries(providerStatuses), settings),
        ),
        automatedMate,
      ),
    [automatedMate, providerStatuses, settings],
  );
  const selectedProviderByThreadId = composerDraft.activeProvider ?? null;
  const isZeropsAgentRunnable = useCallback(
    (instanceId: ProviderInstanceId) =>
      isZeropsInstanceRunnable(zeropsAgentAvailabilityByInstanceId, instanceId),
    [zeropsAgentAvailabilityByInstanceId],
  );
  const {
    selectedProviderEntry,
    requestedDriverKind,
    unavailableProviderInstanceId,
    zeropsSignInRequired,
  } = useMemo(
    () =>
      resolveComposerProviderSelection({
        entries: providerInstanceEntries,
        candidateInstanceIds: [
          selectedProviderByThreadId,
          activeThread?.session?.providerInstanceId,
          activeThreadModelSelection?.instanceId,
          activeProjectDefaultModelSelection?.instanceId,
        ],
        threadDriver,
        zerops:
          zeropsAgentAvailabilityByInstanceId !== undefined
            ? { available: true, isAgentRunnable: isZeropsAgentRunnable }
            : undefined,
      }),
    [
      activeProjectDefaultModelSelection?.instanceId,
      activeThread?.session?.providerInstanceId,
      activeThreadModelSelection?.instanceId,
      isZeropsAgentRunnable,
      selectedProviderByThreadId,
      threadDriver,
      providerInstanceEntries,
      zeropsAgentAvailabilityByInstanceId,
    ],
  );
  const zeropsSignInDialog = useZeropsAgentSignInDialog(environmentId);
  const openZeropsAgentSignIn = zeropsSignInDialog.openFor;
  // The instance a started conversation runs on now: another agent's continues it.
  const runsOn =
    threadDriver === null
      ? null
      : (activeThread?.session?.providerInstanceId ??
        activeThreadModelSelection?.instanceId ??
        null);
  // Signing an agent in is project-wide: on a started conversation another agent's panel says
  // that it can continue it.
  const continuesConversation = useCallback(
    (entry: ProviderInstanceEntry) => threadDriver !== null && entry.driverKind !== threadDriver,
    [threadDriver],
  );
  // An agent's own panel in the picker: its sign-in while it cannot run, else its model list's
  // state while its models cannot be shown.
  const agentPanels = useAgentPickerPanel({
    environmentId,
    availability: zeropsAgentAvailabilityByInstanceId,
    onSignIn: openZeropsAgentSignIn,
    continues: continuesConversation,
  });
  const selectedInstanceId =
    selectedProviderEntry?.instanceId ?? NO_PROVIDER_MODEL_SELECTION.instanceId;
  const providerState = providerChrome({
    picked: selectedProviderEntry !== undefined,
    catalogKnown: providerCatalogKnown,
  });
  const noProviderAvailable = providerState !== "picked";
  // Before the catalog arrives, a thread this browser remembers no agent of resolves to "no
  // provider": the picker keeps the thread's own selection instead of swapping in the setup button
  // and back once the catalog lands.
  const providerCatalogPending = providerState === "pending";
  const modelPending =
    providerCatalogPending ||
    modelStanding({ model: activeThreadModelSelection?.model, begun: routeKind === "server" }) ===
      "unread";
  const showProviderUnavailable = providerState === "unavailable";
  const providerSetupInstanceId = noProviderAvailable ? unavailableProviderInstanceId : undefined;
  // The agent the conversation asked for while none is picked: Send names it as away.
  const providerSetupSnapshot =
    providerInstanceEntries.find((entry) => entry.instanceId === providerSetupInstanceId)
      ?.snapshot ?? null;
  const unavailableAgentName = providerSetupSnapshot ? providerNameOf(providerSetupSnapshot) : null;
  // The agent's availability, wherever this person can act on the agent (S6). A colleague's
  // read-along footer and a held footer replace these controls and say none of it: that viewer
  // cannot act on the agent.
  // An agent at its usage limit says so, its reset in the reader's own time.
  const limitClock = useAgentLimitClock();
  const agentAvailability = providerAvailability(agentStatus, limitClock);
  const unavailableAgent = showProviderUnavailable
    ? (agentAvailability ?? providerAvailability(providerSetupSnapshot))
    : null;
  const compactDisabled = compactDisabledReason !== null;
  // The driver kind follows the instance that will actually run the turn,
  // which can differ from the persisted selection when that selection is
  // disabled.
  const selectedProvider: ProviderDriverKind =
    selectedProviderEntry?.driverKind ?? requestedDriverKind;

  const threadStarted = threadShellHasStarted(props.activeThreadShell);
  const { modelOptions: composerModelOptions, selectedModel } = useEffectiveComposerModelState({
    threadRef: composerDraftTarget,
    providers: providerStatuses,
    selectedProvider,
    selectedInstanceId,
    threadStarted,
    threadModelSelection: activeThreadModelSelection,
    projectModelSelection: activeProjectDefaultModelSelection,
    settings,
  });
  // A crewmate's chat runs the model the crewmate is set to, never the one its conversation last
  // saved: that is the model Send checks.
  const providerSendBlockReason =
    getAntigravitySendBlockReason(
      selectedProviderEntry?.snapshot,
      crewmateModel === undefined ? selectedModel : crewmateModel,
    ) ?? getProviderCatalogSendBlockReason(selectedProviderEntry?.snapshot);
  const providerSendable = agentTakesTurn({
    providerPicked: !noProviderAvailable && providerCatalogKnown,
    providerBlock: providerSendBlockReason,
    zeropsBlock: zeropsSendBlockReason,
  });
  useEffect(() => {
    onSendableChange?.(providerSendable);
    return () => onSendableChange?.(false);
  }, [onSendableChange, providerSendable]);
  const sendDisabledReason = sendBlock({
    conversationBlock: externalSendDisabledReason,
    answering: activePendingProgress !== null,
    attachmentBlock: attachmentBlockReason,
    providerBlock: providerSendBlockReason,
    zeropsBlock: zeropsSendBlockReason,
  });
  const isSendDisabled = sendDisabledReason !== null;
  const pressWaits = pressWaitsFor({
    answering: activePendingProgress !== null,
    sendWaits,
    catalogKnown: providerCatalogKnown,
  });
  const selectedProviderStatus = useMemo(
    () => selectedProviderEntry?.snapshot ?? null,
    [selectedProviderEntry],
  );
  const compactCommandAvailable = providerSupportsManualCompaction(selectedProviderEntry);
  const selectedProviderSkills = selectedProviderStatus
    ? resolveProviderSkillsForCwd(selectedProviderStatus, gitCwd)
    : NO_PROVIDER_SKILLS;
  const selectedProviderSlashCommands = selectedProviderStatus
    ? resolveProviderSlashCommandsForCwd(selectedProviderStatus, gitCwd)
    : NO_PROVIDER_SLASH_COMMANDS;
  const selectedProviderModels = useMemo<ReadonlyArray<ServerProvider["models"][number]>>(
    () => selectedProviderEntry?.models ?? [],
    [selectedProviderEntry],
  );

  const composerPromptInjectionState = useMemo(
    () => getComposerPromptInjectionState(effortWords),
    [effortWords],
  );
  const selectedComposerModelOptions = composerModelOptions?.[selectedInstanceId];
  const composerProviderState = useMemo(
    () =>
      getComposerProviderState({
        provider: selectedProvider,
        model: selectedModel,
        models: selectedProviderModels,
        promptInjectionState: composerPromptInjectionState,
        modelOptions: selectedComposerModelOptions,
      }),
    [
      composerPromptInjectionState,
      selectedComposerModelOptions,
      selectedModel,
      selectedProvider,
      selectedProviderModels,
    ],
  );

  const selectedPromptEffort = composerProviderState.promptEffort;
  const selectedModelOptionsForDispatch = composerProviderState.modelOptionsForDispatch;
  const selectedModelSelection = useMemo<ModelSelection>(
    () => createModelSelection(selectedInstanceId, selectedModel, selectedModelOptionsForDispatch),
    [selectedInstanceId, selectedModel, selectedModelOptionsForDispatch],
  );
  const selectedModelForPicker = selectedModel;
  const sendSettingsKey = useMemo(
    () => heldSettingsKey(selectedModelSelection, runtimeMode),
    [runtimeMode, selectedModelSelection],
  );
  const shownModel = activeThread?.modelSelection;
  const shownMode = activeThread?.runtimeMode;
  const pressSettings = useMemo<PressSettings | undefined>(
    () =>
      shownModel === undefined || shownMode === undefined
        ? undefined
        : {
            picked: { modelSelection: selectedModelSelection, runtimeMode },
            shown: { modelSelection: shownModel, runtimeMode: shownMode },
          },
    [runtimeMode, selectedModelSelection, shownMode, shownModel],
  );
  // Instance-keyed option list so the picker can show each configured
  // instance (built-in + custom) as a first-class sidebar entry. The
  // options are server-reported models plus that exact instance's
  // configured custom models. A missing OpenCode selection is included as
  // an unavailable row until the catalog reports it again.
  const modelOptionsByInstance = useMemo<
    ReadonlyMap<ProviderInstanceId, ReadonlyArray<AppModelOption>>
  >(() => {
    const out = new Map<ProviderInstanceId, ReadonlyArray<AppModelOption>>();
    for (const entry of providerInstanceEntries) {
      out.set(
        entry.instanceId,
        getAppModelOptionsForInstance(
          settings,
          entry,
          entry.instanceId === selectedInstanceId ? selectedModelForPicker : null,
          // The composer resolves to a hidden model only where a started conversation keeps its own.
          { keepHiddenSelection: true },
        ),
      );
    }
    return out;
  }, [providerInstanceEntries, selectedInstanceId, selectedModelForPicker, settings]);
  const selectedModelForPickerWithCustomFallback = useMemo(() => {
    const currentOptions = modelOptionsByInstance.get(selectedInstanceId) ?? [];
    return currentOptions.some((option) => option.slug === selectedModelForPicker)
      ? selectedModelForPicker
      : (normalizeModelSlug(selectedModelForPicker, selectedProvider) ?? selectedModelForPicker);
  }, [modelOptionsByInstance, selectedInstanceId, selectedModelForPicker, selectedProvider]);

  // ------------------------------------------------------------------
  // Context window
  // ------------------------------------------------------------------
  const activeThreadModelDisplayName = useMemo(
    () => resolveContextWindowModelDisplayName(activeThreadModelSelection, modelOptionsByInstance),
    [activeThreadModelSelection, modelOptionsByInstance],
  );
  const reserveContextWindowMeter = shouldReserveContextWindowMeter({
    detailLoading: props.threadDetailLoading || !providerCatalogKnown,
    threadStarted,
    providerReportsContextWindow: selectedProviderStatus
      ? selectedProviderStatus.reportsContextWindow === true
      : null,
  });

  // ------------------------------------------------------------------
  // Composer-local state
  // ------------------------------------------------------------------
  // The caret moves with every key: held beside the composer, where the editor reads it.
  const draftWords = useCallback(
    () => readComposerDraftWords(composerDraftTarget),
    [composerDraftTarget],
  );
  const [composerCaret] = useState(() => {
    const words = draftWords();
    return createComposerCaret(collapseExpandedComposerCursor(words, words.length));
  });
  const setComposerCursor = composerCaret.set;
  const offersCrewmates = mentionCrewmates !== undefined;
  // What the editor draws as a face: a crewmate's `@handle`, another Mate's `@Name`.
  const editorMentionChips = useMemo(
    () =>
      mentionMates === undefined || mentionMates.length === 0
        ? mentionCrewmates
        : [
            ...(mentionCrewmates ?? []),
            ...mentionMates.map((mate) => ({
              handle: mate.name,
              tint: mate.tint,
              shape: mate.shape,
              mate: true as const,
            })),
            // The name a pick of one of two namesakes writes.
            ...mentionMates.flatMap((mate) => {
              const handle = mateMentionName(mate, mentionMates);
              return handle === mate.name
                ? []
                : [{ handle, tint: mate.tint, shape: mate.shape, mate: true as const }];
            }),
          ],
    [mentionCrewmates, mentionMates],
  );
  const detectTrigger = useCallback(
    (text: string, cursor: number) =>
      detectComposerTrigger(text, cursor, offersCrewmates ? CREWMATE_MENTIONS : undefined),
    [offersCrewmates],
  );
  const {
    trigger: composerTrigger,
    setTrigger: setComposerTrigger,
    resolveTrigger: resolveComposerTrigger,
    dismissTrigger: dismissComposerTrigger,
    resetTrigger: resetComposerTrigger,
  } = useComposerTriggerState(() => {
    const words = draftWords();
    return detectTrigger(words, words.length);
  });
  // Active ArrowUp recall. Cleared on edit and on thread switch.
  const promptHistoryPositionRef = useRef<ComposerPromptHistoryPosition | null>(null);
  const [isDragOverComposer, setIsDragOverComposer] = useState(false);
  const [isComposerPrimaryActionsCompact, setIsComposerPrimaryActionsCompact] = useState(false);
  const [isComposerModelPickerOpen, setIsComposerModelPickerOpen] = useState(false);
  const [composerModelPickerStart, setComposerModelPickerStart] = useState<
    "models" | "effort" | "access"
  >("models");
  const [isComposerFocused, setIsComposerFocused] = useState(false);
  // Full screen (`fullComposer.logic.ts`): grown over the conversation, or on its way back.
  // It belongs to the conversation it was opened in: another opens at its own size.
  const [fullComposerAt, setFullComposerAt] = useState<{
    readonly threadId: typeof activeThreadId;
    readonly state: "on" | "leaving";
  } | null>(null);
  const fullComposer =
    fullComposerAt !== null && fullComposerAt.threadId === activeThreadId
      ? fullComposerAt.state
      : "off";
  const [composerSubmissionError, setComposerSubmissionError] = useState<string | null>(null);
  const [providerInputSubmissionError, setProviderInputSubmissionError] = useState<string | null>(
    null,
  );
  const [composerMenuAnchor, setComposerMenuAnchor] = useState<HTMLDivElement | null>(null);
  const [isStashMenuOpen, setIsStashMenuOpen] = useState(false);
  const [isTasksDrawerOpen, setIsTasksDrawerOpen] = useState(false);
  const [dismissedTasksTurnId, setDismissedTasksTurnId] = useState<TurnId | null>(null);
  const [stashPulse, setStashPulse] = useState<{ key: number; active: boolean }>({
    key: 0,
    active: false,
  });
  const isMobileViewport = useMediaQuery("max-sm");
  // The composer's mode (`~/zerops/composerTask`): Chat wherever no task may be put. The words typed
  // stay in the one editor, so they carry between modes.
  const [chosenMode, setComposerMode] = useState<ComposerMode>("chat");
  const [taskTitle, setTaskTitleState] = useState("");
  // The title as it stands now, for a put answered after it was changed.
  const taskTitleRef = useRef("");
  const setTaskTitle = useCallback((title: string) => {
    taskTitleRef.current = title;
    setTaskTitleState(title);
  }, []);
  const isComposerCollapsedMobile = composerFolded({
    phone: isMobileViewport,
    heldOpen: forceExpandedOnMobile,
    focused: isComposerFocused,
    taskWritten:
      chosenMode !== "chat" &&
      (promptHasSendableWords ||
        taskTitle.trim() !== "" ||
        composerImages.length + composerFiles.length > 0),
  });

  // ------------------------------------------------------------------
  // Refs
  // ------------------------------------------------------------------
  const composerEditorRef = useRef<ComposerPromptEditorHandle>(null);
  const composerFormRef = useRef<HTMLFormElement>(null);
  const composerSurfaceRef = useRef<HTMLDivElement>(null);
  const providerInputRejectedRef = useRef(false);

  const leaveFullComposer = useCallback(() => {
    setFullComposerAt((current) =>
      current?.state === "on" ? { ...current, state: "leaving" } : current,
    );
  }, []);
  useEffect(() => {
    if (fullComposer !== "leaving") return;
    const timer = window.setTimeout(() => setFullComposerAt(null), FULL_COMPOSER_MS);
    return () => window.clearTimeout(timer);
  }, [fullComposer]);
  // Its height is measured, not guessed: the chat column, and what stands with
  // the composer in it, decide how tall it is. Both are watched, so a smaller
  // window, or a banner or strip arriving or leaving in the stack, refits it.
  useLayoutEffect(() => {
    if (fullComposer !== "on") return;
    const form = composerFormRef.current;
    const editor = form?.querySelector<HTMLElement>('[data-testid="composer-editor"]');
    const overlay = form?.closest<HTMLElement>('[data-chat-composer-overlay="true"]');
    const column = overlay?.parentElement;
    const stack = overlay?.firstElementChild;
    if (!form || !editor || !overlay || !column || !(stack instanceof HTMLElement)) return;
    const fit = () => {
      const height = fullComposerHeight({
        column: column.getBoundingClientRect(),
        stack: stack.getBoundingClientRect(),
        editorHeight: editor.getBoundingClientRect().height,
        centred: overlay.dataset.chatComposerHero === "true",
      });
      form.style.setProperty("--composer-full-height", `${height}px`);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(column);
    observer.observe(stack);
    return () => observer.disconnect();
  }, [fullComposer]);
  const composerSelectLockRef = useRef(false);
  const composerMenuOpenRef = useRef(false);
  const composerMenuItemsRef = useRef<ComposerCommandItem[]>([]);
  const activeComposerMenuItemRef = useRef<ComposerCommandItem | null>(null);
  const composerBlurFrameRef = useRef<number | null>(null);
  const mobileComposerExpandFrameRef = useRef<number | null>(null);
  const mobileComposerExpandReleaseFrameRef = useRef<number | null>(null);
  const mobileComposerExpandInFlightRef = useRef(false);
  const stashPulseKeyRef = useRef(0);
  const stashPulseTimeoutRef = useRef<number | null>(null);
  /**
   * Snapshots currently being encoded, keyed by target+prompt+image ids.
   * Keyed rather than boolean so a genuinely different prompt (or a different
   * thread) can still be stashed while an earlier encode is running.
   */
  const stashInFlightRef = useRef<Set<string>>(new Set());
  // A send asked for while the Mate cannot take it, or while its pictures are still read, prepared
  // or uploaded, waits with its draft (`composerHeldSends`) and goes from here once it can.
  const heldSend = useHeldSend(composerDraftTarget);
  useComposerShown(composerDraftTarget);
  const readingPictures = usePicturesBeingRead(composerDraftTarget);

  const isComposerApprovalState = activePendingApproval !== null;
  const questionsWait = pendingUserInputs.length > 0;
  const answering = activePendingProgress !== null;
  const openQuestion = !activePendingProgress?.activeQuestion
    ? "none"
    : activePendingProgress.activeQuestion.allowCustomAnswer === false
      ? "choice-only"
      : "own-words";
  const composerWaits = useMemo<ComposerWaits>(
    () => ({
      approval: isComposerApprovalState,
      questions: questionsWait,
      answering,
      openQuestion,
    }),
    [isComposerApprovalState, questionsWait, answering, openQuestion],
  );

  // The draft's own words were written with an attachment in or out of them: the caret follows it
  // where the editor shows them, and stays where it is in an answer.
  const onAttachmentPlaced = (_prompt: string, nextCursor: number) => {
    if (editorHolds(composerWaits) !== "draft") return;
    setComposerCursor(nextCursor);
    setComposerTrigger(null);
    window.requestAnimationFrame(() => {
      composerEditorRef.current?.focusAt(nextCursor);
    });
  };

  // Pictures sit in the text where they were pasted.
  const composerPictures = useComposerPictures({
    draftTarget: composerDraftTarget,
    environmentId,
    images: composerImages,
    uploadsByImageId,
    editorRef: composerEditorRef,
    draftWords,
    promptRef,
    onPromptWritten: onAttachmentPlaced,
    refusal: (shared) =>
      attachmentRefusal(composerWaits, shared) === "question-waits"
        ? "Attach pictures after answering pending questions."
        : null,
    onError: (message) => setThreadError(activeThreadId, message),
  });

  // Files that are not pictures sit in the text the same way, as chips.
  const composerFileList = useComposerFiles({
    draftTarget: composerDraftTarget,
    environmentId,
    files: composerFiles,
    uploadsByImageId,
    editorRef: composerEditorRef,
    draftWords,
    promptRef,
    onPromptWritten: onAttachmentPlaced,
    refusal: (shared) =>
      attachmentRefusal(composerWaits, shared) === "question-waits"
        ? "Attach files after answering pending questions."
        : null,
    onError: (message) => setThreadError(activeThreadId, message),
  });

  // ------------------------------------------------------------------
  // Derived: composer send state
  // ------------------------------------------------------------------
  // What the canvas points at never makes the message sendable alone: it goes with words.
  const sendableTerminalContextCount = useMemo(
    () => contextsSendableAlone(composerTerminalContexts).length,
    [composerTerminalContexts],
  );
  const hasSendableContent = composerHasSendableContent({
    hasWords: promptHasSendableWords,
    imageCount: composerImages.length + composerFiles.length,
    sendableTerminalContextCount,
    elementContextCount: composerReviewComments.length,
  });
  // ------------------------------------------------------------------
  // Derived: composer trigger / menu
  // ------------------------------------------------------------------
  const composerTriggerKind = composerTrigger?.kind ?? null;
  // A crewmate `@` (the lead's chat) offers files after the crewmates, so it
  // searches them as a file `@` does.
  const isPathTrigger = composerTriggerKind === "path" || composerTriggerKind === "crewmate";
  useMatePeersReadAgain(environmentId, isPathTrigger, composerDraftTarget);
  const pathTriggerQuery = isPathTrigger ? (composerTrigger?.query ?? "") : "";
  const workspaceEntries = useComposerPathSearch({
    environmentId,
    cwd: isPathTrigger ? gitCwd : null,
    query: isPathTrigger ? pathTriggerQuery : null,
  });
  const dataMentions = useZeropsDataMentions(
    environmentId,
    isPathTrigger ? pathTriggerQuery : null,
  );
  // The Mate's designs, screens and components.
  const designMention = useDesignMentions(environmentId, isPathTrigger ? pathTriggerQuery : null);
  const dataCatalogEntries = useDatabaseCatalog(environmentId).entries;
  const readDataMention = useDatabaseMentionRead(environmentId);
  // `/compact` is offered where the command is all the draft says: read of the words only while
  // a command is being typed.
  const slashCommandStandsAlone = useComposerDraftStore((store) => {
    if (composerTrigger?.kind !== "slash-command") return false;
    const words = composerDraftWords(store, composerDraftTarget);
    return commandStandsAlone(words, {
      start: composerTrigger.rangeStart,
      end: composerTrigger.rangeEnd,
    });
  });
  const compactSlashCommandAvailable = compactCommandOffered({
    standsAlone: slashCommandStandsAlone,
    compactUnavailable: compactDisabled,
    load: {
      pictures: composerImages.length,
      files: composerFiles.length,
      keptAttachments: composerDraft.persistedAttachments.length,
      terminalContexts: composerTerminalContexts.length,
      reviewComments: composerReviewComments.length,
    },
  });

  const mcpCommandOffered = props.onMcpCommand !== undefined;
  const boardTaskReading = props.boardTask === "reading";
  // Whether a task may be put is the Mate's to say: until it has, the chip's room is held.
  const modeRoomHeld = boardTaskReading || (props.threadDetailLoading && props.boardTask === null);
  const boardTask = props.boardTask === "reading" ? null : (props.boardTask ?? null);
  const boardOffered = boardTask !== null;
  const { mode: composerMode, held: taskHeld } = composerStanding({
    chose: chosenMode,
    offered: boardOffered,
    reading: modeRoomHeld,
    answers: activePendingProgress !== null,
  });
  // A held task keeps its title and its press where they stand, the press waiting.
  const drawnMode = taskHeld ? chosenMode : composerMode;
  const [taskChoice, setTaskChoice] = useState<ComposerTaskChoice>(ANY_MATE_NORMAL);
  const [taskRefusal, setTaskRefusal] = useState<string | null>(null);
  // The card a manual put is recorded and sent under: one per task, so a second press or a Try
  // again after a lost answer is the same put and HQ makes one task.
  const [taskCard, setTaskCard] = useState(() => randomUUID());
  // The task that card made before the last press, with the words that press held: they stay, and
  // once changed they are another task, under a new card.
  const [madeBefore, setMadeBefore] = useState<{
    readonly appId: string;
    readonly taskId: string;
    readonly title: string;
    readonly prompt: string;
  } | null>(null);
  const madeWordsStand = useDraftStillReads(composerDraftTarget, madeBefore?.prompt);
  const alreadyMade = madeWordsStand && madeBefore?.title === taskTitle ? madeBefore : null;
  const openReview = useOpenReview();
  const taskWrites = useManualTaskPut(boardTask?.appId ?? null, taskCard);
  const taskPut = taskWrites.put;
  // What stops a manual put, or what became of the last press: said over the toolbar.
  const manualPutTrouble =
    taskRefusal ??
    (taskPut.kind === "failed"
      ? taskPut.words
      : taskPut.kind === "unresolved"
        ? "It may be on the board already. Put on board again: it makes no second task."
        : null);
  const leaveTaskMode = useCallback(
    (reason: "chat" | "auto" | "put") => {
      const next = taskModeExit(taskTitle, reason);
      setComposerMode(next.mode);
      setTaskChoice(next.choice);
      setTaskTitle(next.title);
      setTaskRefusal(null);
      setMadeBefore(null);
    },
    [setTaskTitle, taskTitle],
  );
  // A manual task's put: its title and the text as the brief, with the text's pictures, from this
  // conversation, and no Mate turn. Put, the composer is empty and back in Chat; its trace card
  // stands in the conversation from HQ's Board.
  const picturesWait = composerPictures.blockReason;
  const putManualTask = useCallback(async () => {
    if (boardTask === null || !taskWrites.ready || activeThreadId === null) return;
    if (taskPut.kind === "working" || alreadyMade !== null) return;
    const draft = promptRef.current;
    const images = composerImagesRef.current;
    const put = taskWrites.check({
      title: taskTitle,
      draft,
      pictures: images,
      from: {
        mateProjectId: boardTask.mateProjectId,
        conversationId: activeThreadId,
        ...putAtItem(promptHistoryMessages),
      },
      choice: taskChoice,
      waits: picturesWait,
      besidePictures:
        composerFiles.length + composerTerminalContexts.length + composerReviewComments.length,
    });
    if (put.kind === "blocked") {
      setTaskRefusal(put.reason);
      return;
    }
    setTaskRefusal(null);
    setMadeBefore(null);
    const made = await taskWrites.send(
      put.request,
      images.map((image) => image.file),
    );
    setTaskCard((card) => cardAfterPut(card, made, randomUUID));
    if (made === null) return;
    if (!made.made) {
      setMadeBefore({
        appId: boardTask.appId,
        taskId: made.taskId,
        title: taskTitle,
        prompt: draft,
      });
      return;
    }
    const current = getComposerDraft(composerDraftTarget);
    if (
      !draftStands(
        { title: taskTitle, prompt: draft, images },
        current && { title: taskTitleRef.current, prompt: current.prompt, images: current.images },
      )
    ) {
      setTaskRefusal(
        "The task is on the Board without what you changed since. Put on board makes another one.",
      );
      return;
    }
    clearComposerDraftPromptAndImages(composerDraftTarget);
    promptRef.current = "";
    setComposerCursor(0);
    resetComposerTrigger(null);
    leaveTaskMode("put");
  }, [
    activeThreadId,
    alreadyMade,
    boardTask,
    clearComposerDraftPromptAndImages,
    composerDraftTarget,
    composerFiles.length,
    composerImagesRef,
    composerReviewComments.length,
    composerTerminalContexts.length,
    getComposerDraft,
    leaveTaskMode,
    picturesWait,
    promptHistoryMessages,
    promptRef,
    resetComposerTrigger,
    taskChoice,
    taskPut.kind,
    taskTitle,
    taskWrites,
  ]);
  const composerMenuItems = useComposerMenuItems({
    composerTrigger,
    mentionCrewmates,
    mentionMates,
    workspaceEntries,
    dataMentions,
    designMentions: designMention.mentions,
    mcpCommandOffered,
    boardCommandOffered: boardOffered,
    selectedProviderSkills,
    showSkillsInSlashMenu: settings.showSkillsInSlashMenu,
    selectedProviderSlashCommands,
    selectedProvider,
    compactSlashCommandAvailable,
  });

  const composerMenuOpen = Boolean(composerTrigger);
  const workspaceScan = useWorkspaceSnapshotRefresh({
    environmentId,
    gitCwd,
    menuOpen: composerMenuOpen,
    conversationIn: props.conversationIn,
    selectedProviderEntry,
    selectedProviderStatus,
  });
  // The suggestion list's id, apart for every composer on the page: the editor points a screen
  // reader at the option the keys are on by it.
  const composerSuggestionListId = `${useId()}-suggestions`;
  const composerMenuSearchKey = composerTrigger
    ? `${composerTrigger.kind}:${composerTrigger.query.trim().toLowerCase()}`
    : null;
  const {
    highlightedItemId: composerHighlightedItemId,
    setHighlightedItemId: setComposerHighlightedItemId,
    highlightedSearchKey: composerHighlightedSearchKey,
    setHighlightedSearchKey: setComposerHighlightedSearchKey,
  } = useComposerMenuHighlight({
    menuOpen: composerMenuOpen,
    items: composerMenuItems,
    searchKey: composerMenuSearchKey,
  });
  const activeComposerMenuItem = useMemo(() => {
    const activeItemId = resolveComposerMenuActiveItemId({
      items: composerMenuItems,
      highlightedItemId: composerHighlightedItemId,
      currentSearchKey: composerMenuSearchKey,
      highlightedSearchKey: composerHighlightedSearchKey,
    });
    return composerMenuItems.find((item) => item.id === activeItemId) ?? null;
  }, [
    composerHighlightedItemId,
    composerHighlightedSearchKey,
    composerMenuItems,
    composerMenuSearchKey,
  ]);

  composerMenuOpenRef.current = composerMenuOpen;
  composerMenuItemsRef.current = composerMenuItems;
  activeComposerMenuItemRef.current = activeComposerMenuItem;

  const nonPersistedComposerImageIdSet = useMemo(
    () => new Set(nonPersistedComposerImageIds),
    [nonPersistedComposerImageIds],
  );
  const composerPictureChips = useMemo(
    () =>
      composerPictures.chips.map((chip) => ({
        ...chip,
        unsaved: nonPersistedComposerImageIdSet.has(chip.id),
      })),
    [composerPictures.chips, nonPersistedComposerImageIdSet],
  );

  // What the editor holds: nothing under an approval, the answer under a question, the draft's
  // words otherwise — read by the editor as they change, from where they are kept.
  const editorContent = editorHolds(composerWaits);
  const editorWordsInPlaceOfDraft =
    editorContent === "nothing"
      ? ""
      : editorContent === "answer" && activePendingProgress !== null
        ? activePendingProgress.customAnswer
        : null;
  const editorWords = useMemo<ComposerEditorWords>(
    () => ({
      subscribe: (onChange) => {
        const offDraft = useComposerDraftStore.subscribe(onChange);
        const offCaret = composerCaret.subscribe(onChange);
        return () => {
          offDraft();
          offCaret();
        };
      },
      value: () => editorWordsInPlaceOfDraft ?? readComposerDraftWords(composerDraftTarget),
      cursor: composerCaret.read,
    }),
    [composerCaret, composerDraftTarget, editorWordsInPlaceOfDraft],
  );
  const composerSuggestionsVisible = composerMenuOpen && !isComposerApprovalState;
  const activePendingUserInput = pendingUserInputs[0] ?? null;
  const isChoiceOnlyPendingQuestion = composerWaits.openQuestion === "choice-only";
  const fieldCarriesDraft = promptFieldCarriesDraft(composerWaits);
  // The ask the Mate's turn stopped on stands at the composer's top, one at a time. Everything else
  // that waits on the person is answered on its card; the indicator over the composer counts it.
  const turnAsk = composerTurnAsk(composerWaits);
  // The turn's ask closes the tasks drawer and the shoulder tabs while it waits.
  const composerAsks = turnAsk !== null;
  const askFace = <ComposerAskFace environmentId={environmentId} />;
  const askName = useComposerAskName(environmentId);
  const showCollapsedMobilePromptRow =
    isComposerCollapsedMobile && !isComposerApprovalState && pendingUserInputs.length === 0;
  // The folded composer says the draft's words in the editor's place: read only while it is folded.
  const collapsedPromptWords = useComposerDraftStore((store) =>
    showCollapsedMobilePromptRow
      ? draftOnOneLine(composerDraftWords(store, composerDraftTarget))
      : "",
  );

  const composerFooterHasWideActions = activePendingProgress !== null;
  const composerFooterActionLayoutKey = useMemo(() => {
    if (activePendingProgress) {
      return `pending:${activePendingProgress.questionIndex}:${activePendingProgress.isLastQuestion}:${activePendingIsResponding}`;
    }
    if (phase === "running") {
      return "running";
    }
    return `idle:${hasSendableContent}:${isSendBusy}`;
  }, [activePendingIsResponding, activePendingProgress, hasSendableContent, isSendBusy, phase]);

  const isComposerMenuLoading =
    composerTriggerKind === "path" && pathTriggerQuery.length > 0 && workspaceEntries.isPending;
  const composerMenuWorkspaceScan = workspaceMenuScan({
    triggerKind: composerTriggerKind,
    instanceId: selectedProviderEntry?.instanceId,
    cwd: gitCwd,
    snapshot: workspaceScan.snapshot,
  });
  const composerMenuEmptyState = useMemo(() => {
    if (composerTriggerKind === "skill") {
      return "No skills found. Try / to browse provider commands.";
    }
    if (composerTriggerKind !== "path") return "No matching command.";
    // `@` also names the person's other Mates here: the empty line says so.
    return mentionMates !== undefined && mentionMates.length > 0
      ? "No Mate, file or folder by that name."
      : "No matching files or folders.";
  }, [composerTriggerKind, mentionMates]);

  // ------------------------------------------------------------------
  // Provider traits UI
  // ------------------------------------------------------------------
  const setPromptFromTraits = useCallback(
    (rewrite: (prompt: string) => string) => {
      const nextPrompt = rewrite(readComposerDraftWords(composerDraftTarget));
      if (nextPrompt === promptRef.current) {
        scheduleComposerFocus();
        return;
      }
      promptRef.current = nextPrompt;
      setComposerDraftPrompt(composerDraftTarget, nextPrompt);
      const nextCursor = collapseExpandedComposerCursor(nextPrompt, nextPrompt.length);
      setComposerCursor(nextCursor);
      setComposerTrigger(detectTrigger(nextPrompt, nextPrompt.length));
      scheduleComposerFocus();
    },
    [
      setComposerCursor,
      detectTrigger,
      composerDraftTarget,
      promptRef,
      scheduleComposerFocus,
      setComposerDraftPrompt,
      setComposerTrigger,
    ],
  );

  // The model's traits, read and written by the one control (C4): its label
  // says the effort, its menu holds every choice. A draft or a thread holds
  // them; with neither, the menu offers the access alone.
  const composerTraitsInput: ComposerTraitsInput | null =
    routeKind === "server" || (routeKind === "draft" && draftId)
      ? {
          provider: selectedProvider,
          instanceId: selectedInstanceId,
          ...(routeKind === "server" ? { threadRef: routeThreadRef } : {}),
          ...(routeKind === "draft" && draftId ? { draftId } : {}),
          model: selectedModel,
          models: selectedProviderModels,
          modelOptions: selectedComposerModelOptions,
          prompt: effortWords,
          onPromptChange: setPromptFromTraits,
        }
      : null;
  const composerTraits = getTraitsSectionVisibility({
    provider: selectedProvider,
    models: selectedProviderModels,
    model: selectedModel,
    prompt: effortWords,
    modelOptions: selectedComposerModelOptions,
  });
  // The access lives in the one control's menu, which opens only where the
  // control stands: with the provider's setup in its place, the access keeps a
  // control of its own. A catalog still read is a beat before the menu opens,
  // not a place of its own: the toolbar keeps the one look it will have
  // (pass 30), where a "Full access" control stood for that beat and went.
  // An agent that needs a sign-in has no effort or access to choose yet: neither its menu's
  // choices nor a control of its own.
  const signInFirst = zeropsSignInRequired || mateSignsIn;
  const accessInToolbar =
    !signInFirst &&
    showsAccessControl(runtimeMode, {
      modelMenuOpens: !(showProviderUnavailable && !zeropsSignInRequired),
    });
  const pendingPrimaryAction = useMemo(
    () =>
      activePendingProgress
        ? {
            questionIndex: activePendingProgress.questionIndex,
            isLastQuestion: activePendingProgress.isLastQuestion,
            canAdvance: activePendingProgress.canAdvance,
            isResponding: activePendingIsResponding,
            isComplete: Boolean(activePendingResolvedAnswers),
          }
        : null,
    [activePendingIsResponding, activePendingProgress, activePendingResolvedAnswers],
  );
  const away = sendAway({
    environmentUnavailable,
    projectMissing: projectSelectionRequired,
    provider: providerState,
  });
  // Send takes the press while what is away is on its way back, and holds it.
  const sendsAway = pressWaits && away !== "project" ? null : away;
  const collapsedComposerPrimaryActionDisabled =
    phase === "running" ||
    !hasSendableContent ||
    sendHeld({
      busy: isSendBusy,
      blocked: isSendDisabled && !pressWaits,
      connecting: false,
      unavailable: sendsAway !== null,
    });
  const showMobilePendingAnswerActions =
    isMobileViewport && !isComposerCollapsedMobile && pendingPrimaryAction !== null;

  // ------------------------------------------------------------------
  // Prompt helpers
  // ------------------------------------------------------------------
  const setPrompt = useCallback(
    (nextPrompt: string) => {
      setComposerDraftPrompt(composerDraftTarget, nextPrompt);
    },
    [composerDraftTarget, setComposerDraftPrompt],
  );

  const removeComposerTerminalContextFromDraft = useCallback(
    (contextId: string) => {
      if (composerTerminalContexts.some((context) => context.id === contextId && context.pointed)) {
        removeComposerDraftTerminalContext(composerDraftTarget, contextId);
        return;
      }
      const contextIndex = wordContexts.findIndex((context) => context.id === contextId);
      if (contextIndex < 0) return;
      const removal = removeInlineTerminalContextPlaceholder(promptRef.current, contextIndex);
      promptRef.current = removal.prompt;
      setPrompt(removal.prompt);
      removeComposerDraftTerminalContext(composerDraftTarget, contextId);
      const nextCursor = collapseExpandedComposerCursor(removal.prompt, removal.cursor);
      setComposerCursor(nextCursor);
      setComposerTrigger(detectTrigger(removal.prompt, removal.cursor));
    },
    [
      setComposerCursor,
      detectTrigger,
      composerDraftTarget,
      composerTerminalContexts,
      promptRef,
      removeComposerDraftTerminalContext,
      setPrompt,
    ],
  );

  // ------------------------------------------------------------------
  // Sync refs back to parent
  // ------------------------------------------------------------------
  // The draft's words as they change, whoever wrote them: the parent's copy follows, and the caret
  // stays inside them. Followed here, not read, so the words changing draws nothing of the composer.
  const followedWordsRef = useRef<string | null>(null);
  useEffect(() => {
    const follow = (words: string) => {
      if (words === followedWordsRef.current) return;
      followedWordsRef.current = words;
      promptRef.current = words;
      composerCaret.set(clampCollapsedComposerCursor(words, composerCaret.read()));
    };
    follow(readComposerDraftWords(composerDraftTarget));
    return watchComposerDraftWords(composerDraftTarget, follow);
  }, [composerCaret, composerDraftTarget, promptRef]);

  // An error of the words is read again as they change: watched only while one shows.
  useEffect(() => {
    if (composerSubmissionError === null) return;
    const recheck = (words: string) => {
      const nextError = getComposerPromptLengthValidationMessage(words);
      if (nextError !== composerSubmissionError) {
        setComposerSubmissionError(nextError);
      }
    };
    recheck(readComposerDraftWords(composerDraftTarget));
    return watchComposerDraftWords(composerDraftTarget, recheck);
  }, [composerDraftTarget, composerSubmissionError]);

  useSyncStateOnChange(providerInputSubmissionError, setProviderInputSubmissionError, null, [
    composerReviewComments,
    composerTerminalContexts,
    selectedModel,
    selectedPromptEffort,
    selectedProvider,
  ]);
  // The words changing takes the agent's refusal back too: watched only while it shows.
  useComposerDraftWordsChange(composerDraftTarget, providerInputSubmissionError !== null, () =>
    setProviderInputSubmissionError(null),
  );

  useEffect(() => {
    composerImagesRef.current = composerImages;
  }, [composerImages, composerImagesRef]);

  useEffect(() => {
    composerTerminalContextsRef.current = composerTerminalContexts;
  }, [composerTerminalContexts, composerTerminalContextsRef]);

  // The draft as the box stood ahead of its conversation's words: what is typed into an empty one
  // goes on into the answer of a question that comes with them, and stays in sight.
  const draftAheadRef = useRef<string | null>(null);
  useEffect(() => {
    draftAheadRef.current = props.threadDetailLoading ? draftWords() : null;
    // Read once a conversation, as its box stands.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeThreadId]);

  const lastSyncedPendingInputRef = useRef<{
    requestId: string | null;
    questionId: string | null;
  } | null>(null);

  // While a question is answered the editor holds the answer, and the draft's words changing
  // behind it hands the parent's copy back to the answer: read only then.
  const draftWordsBehindAnswer = useComposerDraftStore((store) =>
    typeof activePendingProgress?.customAnswer === "string"
      ? composerDraftWords(store, composerDraftTarget)
      : null,
  );
  useEffect(() => {
    const nextCustomAnswer = activePendingProgress?.customAnswer;
    if (typeof nextCustomAnswer !== "string") {
      // The question is gone and the editor shows the thread draft again. The
      // ref still holds the last answer text, and Send reads the ref. Place
      // the caret at the end so the next keystroke appends.
      if (lastSyncedPendingInputRef.current !== null) {
        const words = readComposerDraftWords(composerDraftTarget);
        promptRef.current = words;
        const { cursor, trigger } = composerStateAtPromptEnd(words);
        setComposerCursor(cursor);
        resetComposerTrigger(trigger);
      }
      lastSyncedPendingInputRef.current = null;
      return;
    }

    const nextRequestId = activePendingUserInput?.requestId ?? null;
    const nextQuestionId = activePendingProgress?.activeQuestion?.id ?? null;
    const questionChanged =
      lastSyncedPendingInputRef.current?.requestId !== nextRequestId ||
      lastSyncedPendingInputRef.current?.questionId !== nextQuestionId;
    const textChangedExternally = promptRef.current !== nextCustomAnswer;
    const question = activePendingProgress?.activeQuestion;
    if (questionChanged && draftAheadRef.current === "" && nextCustomAnswer === "") {
      const words = draftWords();
      draftAheadRef.current = null;
      if (words.trim() !== "" && question && question.allowCustomAnswer !== false) {
        setPrompt("");
        onChangeActivePendingUserInputCustomAnswer(
          question.id,
          words,
          words.length,
          words.length,
          false,
        );
        return;
      }
    }

    lastSyncedPendingInputRef.current = {
      requestId: nextRequestId,
      questionId: nextQuestionId,
    };

    if (!questionChanged && !textChangedExternally) {
      return;
    }

    promptRef.current = nextCustomAnswer;
    const { cursor, trigger } = composerStateAtPromptEnd(nextCustomAnswer);
    setComposerCursor(cursor);
    resetComposerTrigger(trigger);
    setComposerHighlightedItemId(null);
  }, [
    activePendingProgress?.customAnswer,
    activePendingProgress?.activeQuestion,
    activePendingUserInput?.requestId,
    composerDraftTarget,
    draftWordsBehindAnswer,
    onChangeActivePendingUserInputCustomAnswer,
    setPrompt,
    promptRef,
    resetComposerTrigger,
    setComposerCursor,
  ]);

  // ------------------------------------------------------------------
  // Reset compositor state on thread/draft change
  // ------------------------------------------------------------------
  useEffect(() => {
    setComposerHighlightedItemId(null);
    setComposerSubmissionError(null);
    setProviderInputSubmissionError(null);
    setComposerCursor(collapseExpandedComposerCursor(promptRef.current, promptRef.current.length));
    resetComposerTrigger(detectTrigger(promptRef.current, promptRef.current.length));
    setIsDragOverComposer(false);
  }, [detectTrigger, draftId, activeThreadId, promptRef, resetComposerTrigger, setComposerCursor]);

  // ------------------------------------------------------------------
  // Footer compact layout observation
  // ------------------------------------------------------------------
  useLayoutEffect(() => {
    const composerForm = composerFormRef.current;
    if (!composerForm) return;
    // Only wide actions shorten to fit. Without them nothing is measured: reading the form's width
    // here laid the page out in the middle of the first key typed (Send coming on changes the key
    // below), and the frame laid it out again.
    if (!composerFooterHasWideActions) {
      setIsComposerPrimaryActionsCompact(false);
      return;
    }
    const measurePrimaryActionsCompactness = () =>
      shouldUseCompactComposerPrimaryActions(composerForm.clientWidth, {
        hasWideActions: composerFooterHasWideActions,
      });

    setIsComposerPrimaryActionsCompact(measurePrimaryActionsCompactness());
    if (typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => {
      const nextCompact = measurePrimaryActionsCompactness();
      setIsComposerPrimaryActionsCompact((previous) =>
        previous === nextCompact ? previous : nextCompact,
      );
    });

    observer.observe(composerForm);
    return () => {
      observer.disconnect();
    };
  }, [activeThreadId, composerFooterActionLayoutKey, composerFooterHasWideActions]);

  // ------------------------------------------------------------------
  // Image persist effect
  // ------------------------------------------------------------------
  useEffect(() => {
    if (composerImages.length === 0) {
      clearComposerDraftPersistedAttachments(composerDraftTarget);
      return;
    }
    let cancelled = false;
    // In the draft's order, and only files not read before are read.
    void persistableImageAttachments(
      composerImages,
      getComposerDraft(composerDraftTarget)?.persistedAttachments ?? [],
      readComposerFileDataUrl,
    ).then((attachments) => {
      if (!cancelled) syncComposerDraftPersistedAttachments(composerDraftTarget, attachments);
    });
    return () => {
      cancelled = true;
    };
  }, [
    composerDraftTarget,
    clearComposerDraftPersistedAttachments,
    composerImages,
    getComposerDraft,
    syncComposerDraftPersistedAttachments,
  ]);

  // ------------------------------------------------------------------
  // Callbacks: prompt change
  // ------------------------------------------------------------------
  const [readCheat] = useState(writtenCheat);
  const onPromptChange = useCallback(
    (
      nextPrompt: string,
      nextCursor: number,
      expandedCursor: number,
      cursorAdjacentToMention: boolean,
      terminalContextIds: string[],
      pictureIds: string[],
      fileIds: string[] = [],
    ) => {
      // Under an approval the editor stands empty over the draft: what it says is not the draft's.
      if (editorContent === "nothing") return;
      if (activePendingProgress?.activeQuestion && pendingUserInputs.length > 0) {
        if (activePendingProgress.activeQuestion.allowCustomAnswer === false) return;
        const { id: questionId } = activePendingProgress.activeQuestion;
        const cheat = readCheat(activePendingProgress.customAnswer, nextPrompt);
        if (cheat !== null) {
          setComposerCursor(0);
          setComposerTrigger(null);
          onChangeActivePendingUserInputCustomAnswer(questionId, "", 0, 0, false);
          openDoom(cheat);
          return;
        }
        setComposerCursor(nextCursor);
        setComposerTrigger(
          cursorAdjacentToMention ? null : detectTrigger(nextPrompt, expandedCursor),
        );
        onChangeActivePendingUserInputCustomAnswer(
          questionId,
          nextPrompt,
          nextCursor,
          expandedCursor,
          cursorAdjacentToMention,
        );
        return;
      }
      // The draft's pictures follow the text; a place whose picture is gone leaves it.
      const picturesHealed = composerPictures.sync(pictureIds, nextPrompt);
      // So do its files, each matched to its own place.
      const filesHealed = composerFileList.sync(fileIds, picturesHealed ?? nextPrompt);
      const healedPrompt = filesHealed ?? picturesHealed;
      if (healedPrompt !== null) {
        promptRef.current = healedPrompt;
        setPrompt(healedPrompt);
        return;
      }
      const cheat = readCheat(promptRef.current, nextPrompt);
      if (cheat !== null) {
        promptRef.current = "";
        setPrompt("");
        setComposerCursor(0);
        setComposerTrigger(null);
        openDoom(cheat);
        return;
      }
      if (nextPrompt !== promptRef.current) onWriting();
      promptRef.current = nextPrompt;
      setPrompt(nextPrompt);
      // Any edit ends browsing, even one later undone by hand: typing a
      // character and deleting it leaves the text equal to the recall, and
      // ArrowDown must move the caret then, not clear the composer.
      if (promptHistoryPositionRef.current?.recalled !== nextPrompt) {
        promptHistoryPositionRef.current = null;
      }
      if (!terminalContextIdListsEqual(wordContexts, terminalContextIds)) {
        setComposerDraftTerminalContexts(composerDraftTarget, [
          ...syncTerminalContextsByIds(wordContexts, terminalContextIds),
          ...(pointedContext === undefined ? [] : [pointedContext]),
        ]);
      }
      setComposerCursor(nextCursor);
      setComposerTrigger(
        cursorAdjacentToMention ? null : detectTrigger(nextPrompt, expandedCursor),
      );
    },
    [
      setComposerCursor,
      detectTrigger,
      editorContent,
      activePendingProgress?.activeQuestion,
      activePendingProgress?.customAnswer,
      pendingUserInputs.length,
      onChangeActivePendingUserInputCustomAnswer,
      promptRef,
      setPrompt,
      setComposerTrigger,
      composerDraftTarget,
      composerFileList,
      composerPictures,
      composerTerminalContexts,
      setComposerDraftTerminalContexts,
      onWriting,
      readCheat,
    ],
  );

  // ------------------------------------------------------------------
  // Callbacks: prompt replacement / menu
  // ------------------------------------------------------------------
  const applyPromptReplacement = useCallback(
    (
      rangeStart: number,
      rangeEnd: number,
      replacement: string,
      options?: { expectedText?: string; focusEditorAfterReplace?: boolean },
    ): boolean => {
      if (
        activePendingUserInput &&
        activePendingProgress?.activeQuestion?.allowCustomAnswer === false
      ) {
        return false;
      }
      const currentText = promptRef.current;
      const safeStart = Math.max(0, Math.min(currentText.length, rangeStart));
      const safeEnd = Math.max(safeStart, Math.min(currentText.length, rangeEnd));
      if (
        options?.expectedText !== undefined &&
        currentText.slice(safeStart, safeEnd) !== options.expectedText
      ) {
        return false;
      }
      const next = replaceTextRange(promptRef.current, rangeStart, rangeEnd, replacement);
      const nextCursor = collapseExpandedComposerCursor(next.text, next.cursor);
      const nextExpandedCursor = expandCollapsedComposerCursor(next.text, nextCursor);
      promptRef.current = next.text;
      const activePendingQuestion = activePendingProgress?.activeQuestion;
      if (activePendingQuestion && activePendingUserInput) {
        onChangeActivePendingUserInputCustomAnswer(
          activePendingQuestion.id,
          next.text,
          nextCursor,
          nextExpandedCursor,
          false,
        );
      } else {
        setPrompt(next.text);
      }
      setComposerCursor(nextCursor);
      setComposerTrigger(detectTrigger(next.text, nextExpandedCursor));
      if (options?.focusEditorAfterReplace !== false) {
        window.requestAnimationFrame(() => {
          composerEditorRef.current?.focusAt(nextCursor);
        });
      }
      return true;
    },
    [
      setComposerCursor,
      detectTrigger,
      activePendingProgress?.activeQuestion,
      activePendingUserInput,
      onChangeActivePendingUserInputCustomAnswer,
      promptRef,
      setPrompt,
      setComposerTrigger,
    ],
  );

  const readComposerSnapshot = useCallback((): ComposerEditorSnapshot => {
    const editorSnapshot = composerEditorRef.current?.readSnapshot();
    if (editorSnapshot) {
      return editorSnapshot;
    }
    return {
      value: promptRef.current,
      cursor: composerCaret.read(),
      expandedCursor: expandCollapsedComposerCursor(promptRef.current, composerCaret.read()),
      terminalContextIds: wordContexts.map((context) => context.id),
      pictureIds: composerImages.map((image) => image.id),
      fileIds: composerFiles.map((file) => file.id),
    };
  }, [composerCaret, composerFiles, composerImages, composerTerminalContexts, promptRef]);

  // A key the key button put in the vault: its `$NAME` at the caret, which the editor draws as the
  // key (`ComposerVaultKeysContext`) and the Mate reads with the vault's note on it.
  const vaultKeys = useComposerVaultKeys(environmentId);
  const insertVaultKey = useCallback(
    (key: string) => {
      const { value, expandedCursor } = readComposerSnapshot();
      const before = value[expandedCursor - 1];
      const lead = before === undefined || /\s/.test(before) ? "" : " ";
      return applyPromptReplacement(expandedCursor, expandedCursor, `${lead}$${key} `);
    },
    [applyPromptReplacement, readComposerSnapshot],
  );

  const [openedByCall, setOpenedByCall] = useState(false);
  /** The phone's folded box shows the words a call put in it, without the keyboard. */
  const openForCall = () => {
    if (!isComposerCollapsedMobile) return;
    setIsComposerFocused(true);
    setOpenedByCall(true);
  };
  // The call loads for the Mate's own person, with a key or before one, and for nobody else. One
  // begun stays through its end, whatever goes under it. A crewmate's chat has none.
  const callable = useMayCall(environmentId);
  const [callLoaded, setCallLoaded] = useState(callable);
  if (callable && !callLoaded) setCallLoaded(true);
  const callDrawn = callLoaded && crewmateModel === undefined;
  const [callEntry, setCallEntry] = useState<HTMLElement | null>(null);
  const callEntryPlace = callDrawn ? <span ref={setCallEntry} className="contents" /> : null;
  const callProps = {
    environmentId,
    threadRef: routeThreadRef,
    target: composerDraftTarget,
    open: !composerInputClosed("editor", {
      connecting: false,
      projectMissing: projectSelectionRequired,
      waits: composerWaits,
    }),
    lane: props.callLane ?? null,
    entry: callEntry,
    thumb: isComposerCollapsedMobile,
    names: [
      ...(mentionCrewmates ?? []).map(({ handle }) => handle),
      ...(mentionMates ?? []).map(({ name }) => name),
    ],
    taken: composerMode !== "chat" || taskHeld,
    settings: pressSettings,
    onStop: onInterrupt,
    onAnswer: props.onAnswerFromCall ?? (async () => false),
    onWritten: openForCall,
    onSent: () => {
      if (!openedByCall) return;
      setOpenedByCall(false);
      setIsComposerFocused(false);
    },
  };
  // Open on a phone, the box folds at a touch beside it. A focus leaving it says so by its blur;
  // a box that holds none says nothing: opened to show a call's words, or its focus gone with
  // the press that held it (a page's cross, a file's, a menu that closed onto nothing).
  useEffect(() => {
    if (!isMobileViewport || !isComposerFocused) return;
    const fold = (event: PointerEvent) => {
      setOpenedByCall(false);
      const target = event.target;
      const form = composerFormRef.current;
      const inBox = (node: Node) =>
        (form?.contains(node) ?? false) || (composerSurfaceRef.current?.contains(node) ?? false);
      if (target instanceof Node && inBox(target)) return;
      if (target instanceof Element && isInsideComposerFloatingLayer(target)) return;
      if (document.activeElement !== null && inBox(document.activeElement)) return;
      setIsComposerFocused(false);
    };
    window.addEventListener("pointerdown", fold, { capture: true });
    return () => window.removeEventListener("pointerdown", fold, { capture: true });
  }, [isComposerFocused, isMobileViewport]);

  /**
   * Attaches a context at the caret: the same inline-placeholder insertion the
   * Data panel and the terminal selection both go through, so the chip lands
   * where the user is typing and materializes into its mention on send.
   */
  const attachContextAtCursor = useCallback(
    (selection: TerminalContextSelection) => {
      if (!activeThread || isChoiceOnlyPendingQuestion) return;
      const at = insertionPoint(draftWords(), composerEditorRef.current);
      const insertion = insertInlineTerminalContextPlaceholder(at.prompt, at.cursor);
      const nextCollapsedCursor = collapseExpandedComposerCursor(
        insertion.prompt,
        insertion.cursor,
      );
      const inserted = insertComposerDraftTerminalContext(
        composerDraftTarget,
        insertion.prompt,
        {
          id: randomUUID(),
          threadId: activeThread.id,
          createdAt: new Date().toISOString(),
          ...selection,
        },
        insertion.contextIndex,
      );
      if (!inserted) return;
      promptRef.current = insertion.prompt;
      if (editorHolds(composerWaits) !== "draft") return;
      setComposerCursor(nextCollapsedCursor);
      setComposerTrigger(detectTrigger(insertion.prompt, insertion.cursor));
      window.requestAnimationFrame(() => {
        composerEditorRef.current?.focusAt(nextCollapsedCursor);
      });
    },
    [
      detectTrigger,
      activeThread,
      composerDraftTarget,
      composerWaits,
      draftWords,
      insertComposerDraftTerminalContext,
      isChoiceOnlyPendingQuestion,
      promptRef,
    ],
  );

  // A selection on the canvas waits here until the person turns to the box (`turnToBox`); what it
  // put in on that turn is taken back when they turn away without a word.
  const pendingDesignRef = useRef<TerminalContextSelection | null>(null);
  const joinedOnTurnRef = useRef(false);
  /** What the canvas points at, as the message's attachment: after the words' chips, none in them. */
  const joinPointed = useCallback(
    (selection: TerminalContextSelection): boolean => {
      if (!activeThread) return false;
      return insertComposerDraftTerminalContext(
        composerDraftTarget,
        promptRef.current,
        {
          id: randomUUID(),
          threadId: activeThread.id,
          createdAt: new Date().toISOString(),
          ...selection,
          pointed: true,
        },
        composerTerminalContextsRef.current.length,
      );
    },
    [
      activeThread,
      composerDraftTarget,
      composerTerminalContextsRef,
      insertComposerDraftTerminalContext,
      promptRef,
    ],
  );
  const pointDesign = useCallback(
    (
      selection: TerminalContextSelection | null,
      options?: { focus?: boolean; held?: boolean; pending?: boolean },
    ) => {
      if (!activeThread || isChoiceOnlyPendingQuestion) return;
      if (options?.pending) pendingDesignRef.current = selection;
      else {
        pendingDesignRef.current = null;
        joinedOnTurnRef.current = false;
      }
      const contexts = composerTerminalContextsRef.current;
      const standing = contexts.find((context) => context.pointed === true);
      if (selection === null) {
        if (standing !== undefined)
          removeComposerDraftTerminalContext(composerDraftTarget, standing.id);
      } else if (standing !== undefined) {
        setComposerDraftTerminalContexts(
          composerDraftTarget,
          contexts.map((context) =>
            context === standing ? { ...standing, ...selection, pointed: true } : context,
          ),
        );
      } else if (!options?.held && !options?.pending) {
        joinPointed(selection);
      }
      if (options?.focus && editorHolds(composerWaits) === "draft") {
        window.requestAnimationFrame(() => composerEditorRef.current?.focusAtEnd());
      }
    },
    [
      activeThread,
      composerDraftTarget,
      composerTerminalContextsRef,
      composerWaits,
      isChoiceOnlyPendingQuestion,
      joinPointed,
      removeComposerDraftTerminalContext,
      setComposerDraftTerminalContexts,
    ],
  );

  /** The person turns to the box: what the canvas points at joins the message now. */
  const turnToBox = useCallback(() => {
    const selection = pendingDesignRef.current;
    if (selection === null) return;
    if (composerTerminalContextsRef.current.some((context) => context.pointed === true)) return;
    if (joinPointed(selection)) joinedOnTurnRef.current = true;
  }, [composerTerminalContextsRef, joinPointed]);
  /**
   * The person takes it off: it stays off until they point at something else on the canvas, so
   * their next turn to the box does not join it again.
   */
  const takeOffPointed = useCallback(() => {
    pendingDesignRef.current = null;
    joinedOnTurnRef.current = false;
    const standing = composerTerminalContextsRef.current.find(
      (context) => context.pointed === true,
    );
    if (standing !== undefined)
      removeComposerDraftTerminalContext(composerDraftTarget, standing.id);
  }, [composerDraftTarget, composerTerminalContextsRef, removeComposerDraftTerminalContext]);
  /** Turned away from the box without a word: what joined on the turn leaves again. */
  const turnAwayFromBox = useCallback(() => {
    if (!joinedOnTurnRef.current) return;
    joinedOnTurnRef.current = false;
    if (stripInlineTerminalContextPlaceholders(promptRef.current).trim() !== "") return;
    const joined = composerTerminalContextsRef.current.find((context) => context.pointed === true);
    if (joined !== undefined) removeComposerDraftTerminalContext(composerDraftTarget, joined.id);
  }, [
    composerDraftTarget,
    composerTerminalContextsRef,
    promptRef,
    removeComposerDraftTerminalContext,
  ]);

  // A turn to the box belongs to its conversation: gone to another one, a Mate's or its own, what
  // the canvas pointed at does not go along, and what joined on the turn without a word leaves the
  // draft it joined.
  const leaveBox = useEffectEvent((target: typeof composerDraftTarget) => {
    pendingDesignRef.current = null;
    if (!joinedOnTurnRef.current) return;
    joinedOnTurnRef.current = false;
    const draft = getComposerDraft(target);
    if (draft === null || stripInlineTerminalContextPlaceholders(draft.prompt).trim() !== "")
      return;
    const joined = draft.terminalContexts.find((context) => context.pointed === true);
    if (joined !== undefined) removeComposerDraftTerminalContext(target, joined.id);
  });
  useEffect(() => {
    const target = composerDraftTarget;
    return () => leaveBox(target);
    // One conversation of one Mate is one turn, however its draft is named meanwhile.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [environmentId, activeThreadId]);

  /**
   * The typed `@words` between `rangeStart` and `rangeEnd` become a context's chip where they
   * stand, the caret after it: a data mention's and a design's alike.
   */
  const placeMentionContext = useCallback(
    (selection: TerminalContextSelection, rangeStart: number, rangeEnd: number) => {
      if (!activeThread) return;
      const insertion = replaceMentionWithInlineContextPlaceholder(
        promptRef.current,
        rangeStart,
        rangeEnd,
      );
      const inserted = insertComposerDraftTerminalContext(
        composerDraftTarget,
        insertion.prompt,
        {
          id: randomUUID(),
          threadId: activeThread.id,
          createdAt: new Date().toISOString(),
          ...selection,
        },
        insertion.contextIndex,
      );
      if (!inserted) return;
      promptRef.current = insertion.prompt;
      const nextCollapsedCursor = collapseExpandedComposerCursor(
        insertion.prompt,
        insertion.cursor,
      );
      setComposerCursor(nextCollapsedCursor);
      setComposerTrigger(null);
      window.requestAnimationFrame(() => {
        composerEditorRef.current?.focusAt(nextCollapsedCursor);
      });
    },
    [
      activeThread,
      composerDraftTarget,
      insertComposerDraftTerminalContext,
      promptRef,
      setComposerCursor,
    ],
  );

  /**
   * Resolves a picked mention's schema, then swaps the typed `@db` text for
   * its chip in ONE mutation over `promptRef` — never by reading the editor
   * back after a separate removal, which races the editor and leaves the
   * literal mention in the prompt beside its own chip.
   *
   * The schema is resolved first so a failed lookup leaves what the user
   * typed exactly as it is.
   */
  const attachDataMentionContext = useCallback(
    async (entry: DataMentionEntry, rangeStart: number, rangeEnd: number, typedText: string) => {
      if (!activeThread || isChoiceOnlyPendingQuestion) return;
      const described = await (async () => {
        if (entry.kind === "service") {
          return describeServiceContext(entry, dataCatalogEntries);
        }
        return readDataMention(entry);
      })();
      if (described === undefined) return;
      // The user may have kept typing while the schema was in flight; only
      // replace the range if it still holds exactly what they picked from.
      if (promptRef.current.slice(rangeStart, rangeEnd) !== typedText) return;
      placeMentionContext(
        {
          kind: "data",
          token: entry.token,
          terminalId: `data:${described.label}`,
          terminalLabel: described.label,
          lineStart: 1,
          lineEnd: described.text.split("\n").length,
          text: described.text,
        },
        rangeStart,
        rangeEnd,
      );
    },
    [
      activeThread,
      readDataMention,
      dataCatalogEntries,
      environmentId,
      isChoiceOnlyPendingQuestion,
      placeMentionContext,
      promptRef,
    ],
  );

  /**
   * A design, screen or component picked from `@` is the composer's one design chip, the same as
   * pointing at it on the canvas: the typed `@words` become it where they stand, or, with a design
   * chip standing, they go and that chip says the pick.
   */
  const { guide: designGuide } = designMention;
  const attachDesignMention = useCallback(
    (mention: DesignMention, rangeStart: number, rangeEnd: number, typedText: string) => {
      if (!activeThread || isChoiceOnlyPendingQuestion) return;
      if (promptRef.current.slice(rangeStart, rangeEnd) !== typedText) return;
      const selection = pointingContext(mentionPointed(mention), designGuide);
      // One design chip a draft: a pick with one standing changes that chip.
      if (composerTerminalContextsRef.current.some((context) => context.kind === "design")) {
        const applied = applyPromptReplacement(rangeStart, rangeEnd, "", {
          expectedText: typedText,
        });
        if (applied) pointDesign(selection, { focus: true });
        return;
      }
      placeMentionContext(selection, rangeStart, rangeEnd);
    },
    [
      activeThread,
      applyPromptReplacement,
      composerTerminalContextsRef,
      designGuide,
      isChoiceOnlyPendingQuestion,
      placeMentionContext,
      pointDesign,
      promptRef,
    ],
  );

  const resolveActiveComposerTrigger = useCallback((): {
    snapshot: { value: string; cursor: number; expandedCursor: number };
    trigger: ComposerTrigger | null;
  } => {
    const snapshot = readComposerSnapshot();
    return {
      snapshot,
      trigger: resolveComposerTrigger(detectTrigger(snapshot.value, snapshot.expandedCursor)),
    };
  }, [detectTrigger, readComposerSnapshot, resolveComposerTrigger]);

  const { onUsageLimitsCommand, onMcpCommand } = props;
  const onSelectComposerItem = useCallback(
    (item: ComposerCommandItem) => {
      if (composerSelectLockRef.current) return;
      composerSelectLockRef.current = true;
      window.requestAnimationFrame(() => {
        composerSelectLockRef.current = false;
      });
      const { snapshot, trigger } = resolveActiveComposerTrigger();
      if (!trigger) return;
      // Listed for why it cannot be asked; Enter on it writes nothing.
      if (item.type === "mate" && item.blocked) return;
      if (item.type === "crewmate" || item.type === "mate") {
        const replacement = `${item.type === "mate" ? mateMentionText(item.name) : `@${item.handle}`} `;
        const replacementRangeEnd = extendReplacementRangeForTrailingSpace(
          snapshot.value,
          trigger.rangeEnd,
          replacement,
        );
        const applied = applyPromptReplacement(
          trigger.rangeStart,
          replacementRangeEnd,
          replacement,
          { expectedText: snapshot.value.slice(trigger.rangeStart, replacementRangeEnd) },
        );
        if (applied) {
          setComposerHighlightedItemId(null);
        }
        return;
      }
      if (item.type === "path") {
        if (!isPathSuggestionCurrent(item.searchTarget, trigger, environmentId, gitCwd)) return;
        const replacement = `${serializeComposerFileLink(item.path)} `;
        const replacementRangeEnd = extendReplacementRangeForTrailingSpace(
          snapshot.value,
          trigger.rangeEnd,
          replacement,
        );
        const applied = applyPromptReplacement(
          trigger.rangeStart,
          replacementRangeEnd,
          replacement,
          { expectedText: snapshot.value.slice(trigger.rangeStart, replacementRangeEnd) },
        );
        if (applied) {
          setComposerHighlightedItemId(null);
        }
        return;
      }
      if (item.type === "design") {
        setComposerHighlightedItemId(null);
        attachDesignMention(
          item.mention,
          trigger.rangeStart,
          trigger.rangeEnd,
          snapshot.value.slice(trigger.rangeStart, trigger.rangeEnd),
        );
        return;
      }
      if (item.type === "data") {
        setComposerHighlightedItemId(null);
        void attachDataMentionContext(
          item.entry,
          trigger.rangeStart,
          trigger.rangeEnd,
          snapshot.value.slice(trigger.rangeStart, trigger.rangeEnd),
        );
        return;
      }
      if (item.type === "slash-command") {
        if (item.command === "model") {
          const applied = applyPromptReplacement(trigger.rangeStart, trigger.rangeEnd, "", {
            expectedText: snapshot.value.slice(trigger.rangeStart, trigger.rangeEnd),
            focusEditorAfterReplace: false,
          });
          if (applied) {
            setComposerHighlightedItemId(null);
            setIsComposerModelPickerOpen(true);
          }
          return;
        }
        if (item.command === "board") {
          // Its words follow it: the send asks the agent to propose them for the Board.
          const applied = applyPromptReplacement(trigger.rangeStart, trigger.rangeEnd, "/board ", {
            expectedText: snapshot.value.slice(trigger.rangeStart, trigger.rangeEnd),
          });
          if (applied) setComposerHighlightedItemId(null);
          return;
        }
        if (item.command === "mcp") {
          const applied = applyPromptReplacement(trigger.rangeStart, trigger.rangeEnd, "", {
            expectedText: snapshot.value.slice(trigger.rangeStart, trigger.rangeEnd),
            focusEditorAfterReplace: false,
          });
          if (applied) {
            setComposerHighlightedItemId(null);
            onMcpCommand?.();
          }
          return;
        }
        return;
      }
      if (item.type === "provider-slash-command") {
        if (item.command.name === USAGE_LIMITS_COMMAND.name && onUsageLimitsCommand) {
          const applied = applyPromptReplacement(trigger.rangeStart, trigger.rangeEnd, "", {
            expectedText: snapshot.value.slice(trigger.rangeStart, trigger.rangeEnd),
            focusEditorAfterReplace: false,
          });
          if (applied) {
            setComposerHighlightedItemId(null);
            onUsageLimitsCommand();
          }
          return;
        }
        const replacement = `/${item.command.name} `;
        const replacementRangeEnd = extendReplacementRangeForTrailingSpace(
          snapshot.value,
          trigger.rangeEnd,
          replacement,
        );
        const applied = applyPromptReplacement(
          trigger.rangeStart,
          replacementRangeEnd,
          replacement,
          { expectedText: snapshot.value.slice(trigger.rangeStart, replacementRangeEnd) },
        );
        if (applied) {
          setComposerHighlightedItemId(null);
        }
        return;
      }
      if (item.type === "skill") {
        const replacement = `$${item.skill.name} `;
        const replacementRangeEnd = extendReplacementRangeForTrailingSpace(
          snapshot.value,
          trigger.rangeEnd,
          replacement,
        );
        const applied = applyPromptReplacement(
          trigger.rangeStart,
          replacementRangeEnd,
          replacement,
          { expectedText: snapshot.value.slice(trigger.rangeStart, replacementRangeEnd) },
        );
        if (applied) {
          setComposerHighlightedItemId(null);
        }
        return;
      }
    },
    [
      applyPromptReplacement,
      attachDataMentionContext,
      attachDesignMention,
      environmentId,
      gitCwd,
      onUsageLimitsCommand,
      onMcpCommand,
      resolveActiveComposerTrigger,
    ],
  );

  const onComposerMenuItemHighlighted = useCallback(
    (itemId: string | null) => {
      setComposerHighlightedItemId(itemId);
      setComposerHighlightedSearchKey(composerMenuSearchKey);
    },
    [composerMenuSearchKey],
  );

  const nudgeComposerMenuHighlight = useCallback(
    (key: "ArrowDown" | "ArrowUp") => {
      if (composerMenuItems.length === 0) return;
      const highlightedIndex = composerMenuItems.findIndex(
        (item) => item.id === composerHighlightedItemId,
      );
      const normalizedIndex =
        highlightedIndex >= 0 ? highlightedIndex : key === "ArrowDown" ? -1 : 0;
      const offset = key === "ArrowDown" ? 1 : -1;
      const nextIndex =
        (normalizedIndex + offset + composerMenuItems.length) % composerMenuItems.length;
      const nextItem = composerMenuItems[nextIndex];
      setComposerHighlightedItemId(nextItem?.id ?? null);
    },
    [composerHighlightedItemId, composerMenuItems],
  );

  const blurMobileComposerAfterSend = useCallback(() => {
    if (!isMobileViewport) return;
    if (composerBlurFrameRef.current !== null) {
      window.cancelAnimationFrame(composerBlurFrameRef.current);
      composerBlurFrameRef.current = null;
    }
    const activeElement = document.activeElement;
    if (activeElement instanceof HTMLElement) {
      activeElement.blur();
    }
    setIsComposerFocused(false);
  }, [isMobileViewport]);

  const shouldBlurMobileComposerOnSubmit = useCallback(() => {
    if (!isMobileViewport) return false;
    if (
      isSendBusy ||
      isSendDisabled ||
      noProviderAvailable ||
      environmentUnavailable ||
      phase === "running"
    ) {
      return false;
    }
    if (activePendingProgress) {
      return activePendingProgress.isLastQuestion && Boolean(activePendingResolvedAnswers);
    }
    return hasSendableContent;
  }, [
    activePendingProgress,
    activePendingResolvedAnswers,
    hasSendableContent,
    environmentUnavailable,
    isMobileViewport,
    isSendBusy,
    isSendDisabled,
    noProviderAvailable,
    phase,
  ]);

  const submitComposer = useCallback(
    (event?: { preventDefault: () => void }, intent: ComposerSubmissionIntent = "foreground") => {
      // A send while a pasted image is still being read would strand that
      // image: the turn snapshot wouldn't include it, and it would surface
      // in the *next* draft instead. Only oversized images hit this — small
      // files clear the pending counter within a microtask.
      const ownCommand =
        (onUsageLimitsCommand !== undefined && isUsageLimitsCommand(promptRef.current)) ||
        isStandaloneMcpCommand(promptRef.current);
      const refusal = sendRefusal({
        waits: pressWaits && !ownCommand,
        providerPicked: !noProviderAvailable,
        sendBlocked: isSendDisabled,
        compressing:
          wordsComingBack ||
          // An answer takes no pictures: those being read go into the draft behind it.
          (activePendingProgress === null && picturesBeingRead(composerDraftTarget)),
      });
      if (refusal !== null) {
        event?.preventDefault();
        // Pictures on their way are no reason to press Send again: the send waits for them. Send
        // over a failed upload tries it again and waits for it, unless another try cannot mend it.
        const waitsOnUploads =
          (refusal === "waits" || !noProviderAvailable) &&
          attachmentBlockReason !== null &&
          !pictureFailed &&
          (refusal === "waits" || sendDisabledReason === attachmentBlockReason) &&
          (!attachmentUploadFailed ||
            retryFailedAttachmentUploads({
              environmentId,
              images: composerImages,
              files: composerFiles,
            }));
        const waitsOnPictures = refusal === "compressing" || waitsOnUploads;
        if (refusal === "waits") {
          const goes =
            hasSendableContent && !pictureFailed && (!attachmentUploadFailed || waitsOnUploads);
          if (activeThreadId !== null && goes)
            holdSend(composerDraftTarget, { intent, settingsKey: null });
        } else if (activeThreadId !== null && waitsOnPictures) {
          holdSend(composerDraftTarget, {
            intent,
            settingsKey: sendSettingsKey,
            settings: pressSettings,
          });
        }
        return;
      }
      const submission = submitComposerDraft({
        prompt: promptRef.current,
        submissionTarget: activePendingProgress ? "pending-user-input" : "provider-turn",
        event,
        onSend: (sendEvent) => {
          // ChatView reports its final composed-input preflight through the
          // composer handle before its first asynchronous send step.
          providerInputRejectedRef.current = false;
          onSend(sendEvent, intent);
          return !providerInputRejectedRef.current;
        },
      });
      setComposerSubmissionError(submission.validationMessage);
      if (!submission.didDispatch) return;
      leaveFullComposer();
      if (shouldBlurMobileComposerOnSubmit()) {
        blurMobileComposerAfterSend();
      }
    },
    [
      activeThreadId,
      activePendingProgress,
      attachmentBlockReason,
      attachmentUploadFailed,
      blurMobileComposerAfterSend,
      composerDraftTarget,
      composerFiles,
      composerImages,
      environmentId,
      hasSendableContent,
      isSendDisabled,
      leaveFullComposer,
      noProviderAvailable,
      onSend,
      onUsageLimitsCommand,
      pictureFailed,
      pressSettings,
      pressWaits,
      promptRef,
      sendDisabledReason,
      sendSettingsKey,
      shouldBlurMobileComposerOnSubmit,
      wordsComingBack,
    ],
  );
  const heldStep =
    heldSend === null
      ? null
      : heldSendStep({
          held: heldSend,
          answering: activePendingProgress !== null,
          uploadFailed: attachmentUploadFailed || pictureFailed,
          pressWaits,
          attachmentsWait: wordsComingBack || readingPictures || attachmentBlockReason !== null,
          settingsKey: sendSettingsKey,
          blocked: noProviderAvailable || isSendDisabled,
        });
  // Releases a held send in the render where what it waited for is there.
  useEffect(() => {
    if (heldStep === null || heldStep === "wait") return;
    const held = takeHeldSend(composerDraftTarget);
    if (held === null || heldStep === "take-back") return;
    // After the composer's later effects have synced its draft refs to this render.
    queueMicrotask(() => submitComposer(undefined, held.intent));
  }, [composerDraftTarget, heldStep, submitComposer]);
  const compactThreadContext = useCallback(() => {
    // The compact buttons don't read whether pictures are still being read, so they render enabled
    // during a paste; toast instead of silently ignoring the click.
    const refusal = compactRefusal({
      compactDisabled,
      providerPicked: !noProviderAvailable,
      waits: composerWaits,
      running: phase === "running",
      sendBusy: isSendBusy,
      connecting: false,
      threadOpen: Boolean(activeThreadId),
      compressing: wordsComingBack || picturesBeingRead(composerDraftTarget),
    });
    if (refusal !== null) {
      if (refusal === "compressing") {
        noticeDoor.add({
          type: "info",
          title: "Still compressing a pasted image.",
          description: "Compact again once its thumbnail appears.",
        });
      }
      return;
    }

    onCompactContext();
  }, [
    activeThreadId,
    compactDisabled,
    composerWaits,
    isSendBusy,
    noProviderAvailable,
    onCompactContext,
    phase,
    wordsComingBack,
  ]);
  const expandMobileComposer = useCallback(() => {
    if (composerBlurFrameRef.current !== null) {
      window.cancelAnimationFrame(composerBlurFrameRef.current);
      composerBlurFrameRef.current = null;
    }
    if (mobileComposerExpandFrameRef.current !== null) {
      window.cancelAnimationFrame(mobileComposerExpandFrameRef.current);
    }
    if (mobileComposerExpandReleaseFrameRef.current !== null) {
      window.cancelAnimationFrame(mobileComposerExpandReleaseFrameRef.current);
    }
    mobileComposerExpandInFlightRef.current = true;
    setIsComposerFocused(true);
    mobileComposerExpandFrameRef.current = window.requestAnimationFrame(() => {
      mobileComposerExpandFrameRef.current = null;
      composerEditorRef.current?.focusAtEnd();
      mobileComposerExpandReleaseFrameRef.current = window.requestAnimationFrame(() => {
        mobileComposerExpandReleaseFrameRef.current = null;
        mobileComposerExpandInFlightRef.current = false;
      });
    });
  }, []);
  // An iPhone brings its keyboard only for a focus made within the press itself, so the box is
  // drawn open and takes the caret before the press ends.
  const pressFoldedComposer = useCallback(() => {
    flushSync(expandMobileComposer);
    composerEditorRef.current?.focusAtEnd();
  }, [expandMobileComposer]);

  // ------------------------------------------------------------------
  // Prompt history (ArrowUp / ArrowDown)
  // ------------------------------------------------------------------
  // Entries are built on the keypress, not per render: the timeline changes
  // on every streamed delta and ArrowUp is rare.
  const promptHistoryMessagesRef = useRef(promptHistoryMessages);
  promptHistoryMessagesRef.current = promptHistoryMessages;

  // The composer persists across threads. A recall from thread A must not
  // be treated as active in thread B, where the text-match fallback could
  // otherwise turn B's own draft into a browsing position.
  const promptHistoryTargetKey = composerTargetKey(composerDraftTarget);
  useEffect(() => {
    promptHistoryPositionRef.current = null;
  }, [promptHistoryTargetKey]);

  const replacePromptFromHistory = useCallback(
    (nextPrompt: string) => {
      promptRef.current = nextPrompt;
      setComposerDraftPrompt(composerDraftTarget, nextPrompt);
      setComposerCursor(collapseExpandedComposerCursor(nextPrompt, nextPrompt.length));
      setComposerTrigger(null);
      setComposerHighlightedItemId(null);
    },
    [composerDraftTarget, promptRef, setComposerCursor, setComposerDraftPrompt, setComposerTrigger],
  );

  const navigatePromptHistory = useCallback(
    (direction: "backward" | "forward", event: KeyboardEvent): boolean => {
      if (event.shiftKey || event.altKey || event.metaKey || event.ctrlKey || event.isComposing) {
        return false;
      }
      if (isComposerApprovalState || pendingUserInputs.length > 0) return false;
      // A composer holding an image or review comment is not empty.
      // Recalling text into it would send the old prompt with the new
      // context, which is never what ArrowUp meant.
      if (composerImages.length > 0 || composerReviewComments.length > 0) {
        return false;
      }
      // A typed draft with no active recall can never step, so skip the
      // layout read and the entry build for that common case.
      if (promptHistoryPositionRef.current === null && promptRef.current.length > 0) {
        return false;
      }
      const editor = composerEditorRef.current;
      if (!editor?.isCaretOnVisualEdge(direction === "backward" ? "start" : "end")) {
        return false;
      }
      const step = stepComposerPromptHistory({
        direction,
        entries: buildComposerPromptHistoryEntries(promptHistoryMessagesRef.current),
        position: promptHistoryPositionRef.current,
        currentPrompt: promptRef.current,
      });
      if (!step) return false;
      promptHistoryPositionRef.current = step.position;
      replacePromptFromHistory(step.prompt);
      return true;
    },
    [
      composerImages.length,
      composerReviewComments.length,
      isComposerApprovalState,
      pendingUserInputs.length,
      promptRef,
      replacePromptFromHistory,
    ],
  );

  // ------------------------------------------------------------------
  // Callbacks: command key
  // ------------------------------------------------------------------
  const onComposerCommandKey = (
    key: "ArrowDown" | "ArrowUp" | "Enter" | "Tab" | "Escape",
    event: KeyboardEvent,
  ) => {
    if (key === "Tab" && event.shiftKey) return false;
    const { trigger } = resolveActiveComposerTrigger();
    const menuIsActive = composerMenuOpenRef.current || trigger !== null;
    if (key === "Escape") {
      if (event.isComposing || event.keyCode === 229) return false;
      // Esc takes back a send that waits; the words and pictures stay.
      if (!menuIsActive && heldSend !== null) {
        takeHeldSend(composerDraftTarget);
        return true;
      }
      // Then it clears the composer's aim at a Draft; the words stay.
      if (!menuIsActive && getComposerAim(composerDraftTarget) !== undefined) {
        clearComposerAim(composerDraftTarget);
        return true;
      }
      if (!menuIsActive) {
        // A menu closes first; then Esc takes a full-screen composer back.
        if (fullComposer !== "on") return false;
        leaveFullComposer();
        return true;
      }
      dismissComposerTrigger(trigger);
      composerMenuOpenRef.current = false;
      return true;
    }
    if (menuIsActive) {
      const currentItems = composerMenuItemsRef.current;
      const selectedItem = activeComposerMenuItemRef.current ?? currentItems[0];
      if (key === "ArrowDown" && currentItems.length > 0) {
        nudgeComposerMenuHighlight("ArrowDown");
        return true;
      }
      if (key === "ArrowUp" && currentItems.length > 0) {
        nudgeComposerMenuHighlight("ArrowUp");
        return true;
      }
      if ((key === "Enter" || key === "Tab") && selectedItem) {
        onSelectComposerItem(selectedItem);
        return true;
      }
    }
    if (key === "ArrowUp" || key === "ArrowDown") {
      return navigatePromptHistory(key === "ArrowUp" ? "backward" : "forward", event);
    }
    const submissionIntent =
      key === "Enter"
        ? composerSubmissionIntentForEnter({
            isMobileViewport,
            shiftKey: event.shiftKey,
            modifierKey: event.metaKey || event.ctrlKey,
            isDraftThread: routeKind === "draft",
            sendShortcut: settings.sendShortcut,
            prompt: promptRef.current,
          })
        : null;
    if (submissionIntent) {
      submitInMode(undefined, submissionIntent);
      return true;
    }
    return false;
  };

  // ------------------------------------------------------------------
  // Prompt stash (⌘S)
  // ------------------------------------------------------------------
  // One global queue. Stashed prompts carry only text + images so they can be
  // restored into any thread or provider — stash, switch, restore is the
  // whole point.
  const stashQueue = usePromptStashStore((state) => state.entries);
  const { restoreStashEntry, deleteStashEntry, stashCurrentPrompt } = useComposerStash({
    addComposerDraftImages,
    clearComposerDraftPromptAndImages,
    composerDraftTarget,
    composerEditorRef,
    composerImagesRef,
    draftWords,
    promptRef,
    setComposerCursor,
    setComposerDraftPrompt,
    setComposerTrigger,
    setIsStashMenuOpen,
    setStashPulse,
    stashInFlightRef,
    stashPulseKeyRef,
    stashPulseTimeoutRef,
  });

  const toggleStashMenu = useCallback(() => {
    setIsStashMenuOpen((open) => !open);
  }, []);
  const toggleInlineStashMenu = useCallback(() => {
    if (isComposerCollapsedMobile) {
      expandMobileComposer();
      setIsStashMenuOpen(true);
      return;
    }
    toggleStashMenu();
  }, [expandMobileComposer, isComposerCollapsedMobile, toggleStashMenu]);
  const toggleTasksDrawer = useCallback(() => {
    setIsTasksDrawerOpen((open) => !open);
  }, []);
  const activeTasksTurnId = activeThread?.latestTurn?.turnId ?? null;
  const tasksDismissedForActiveTurn =
    activeTasksTurnId !== null && dismissedTasksTurnId === activeTasksTurnId;
  const visibleTasksProgress = tasksDismissedForActiveTurn ? null : activeTasksProgress;
  const visibleTaskSteps = tasksDismissedForActiveTurn ? null : activeTaskSteps;
  // An ask closes the tasks drawer and hides the shoulder tabs while it waits, as the drawer did.
  const hasBlockingComposerTopDrawer = composerAsks;
  const dismissTasks = useCallback(() => {
    if (activeTasksTurnId !== null) {
      setDismissedTasksTurnId(activeTasksTurnId);
    }
    setIsTasksDrawerOpen(false);
  }, [activeTasksTurnId]);
  const showInlineStashBadge =
    stashQueue.length > 0 &&
    !isComposerApprovalState &&
    (props.externalDrawerAttached ||
      composerAsks ||
      isTasksDrawerOpen ||
      isComposerCollapsedMobile);
  const inlineStashBadge = showInlineStashBadge ? (
    <ComposerStashBadge
      count={stashQueue.length}
      menuOpen={isStashMenuOpen}
      placement="inline"
      pulseKey={stashPulse.key}
      pulsing={stashPulse.active}
      onToggleMenu={toggleInlineStashMenu}
    />
  ) : null;
  const showInlineTasksBadge =
    visibleTasksProgress !== null &&
    visibleTaskSteps !== null &&
    !isTasksDrawerOpen &&
    !hasBlockingComposerTopDrawer &&
    (props.externalDrawerAttached || isComposerCollapsedMobile);
  const inlineTasksBadge = showInlineTasksBadge ? (
    <ComposerTasksBadge
      expanded={false}
      onDismiss={dismissTasks}
      onToggle={toggleTasksDrawer}
      placement="inline"
      progress={visibleTasksProgress}
      steps={visibleTaskSteps}
    />
  ) : null;
  const showShoulderTabs =
    !props.externalDrawerAttached &&
    !composerAsks &&
    !isTasksDrawerOpen &&
    !isComposerCollapsedMobile;
  const hasShoulderTab =
    showShoulderTabs &&
    (stashQueue.length > 0 ||
      (visibleTasksProgress !== null &&
        visibleTaskSteps !== null &&
        visibleTasksProgress.totalSteps > 0));
  useSyncStateOnChange(
    isTasksDrawerOpen,
    setIsTasksDrawerOpen,
    isTasksDrawerOpen && visibleTasksProgress !== null && visibleTaskSteps !== null,
    [visibleTaskSteps, visibleTasksProgress],
  );
  useSyncStateOnChange(
    isTasksDrawerOpen,
    setIsTasksDrawerOpen,
    isTasksDrawerOpen && !hasBlockingComposerTopDrawer,
    [hasBlockingComposerTopDrawer],
  );
  useSyncStateOnChange(isTasksDrawerOpen, setIsTasksDrawerOpen, false, [activeThreadId]);

  // Close the stash menu whenever the trigger-driven command menu opens so
  // the two popovers never stack in the same layer, and when the user
  // resumes typing (the menu is a transient picker, not a panel).
  useSyncStateOnChange(isStashMenuOpen, setIsStashMenuOpen, isStashMenuOpen && !composerMenuOpen, [
    composerMenuOpen,
  ]);
  useComposerDraftWordsChange(composerDraftTarget, isStashMenuOpen, () =>
    setIsStashMenuOpen(false),
  );

  useEffect(() => {
    const handler = (event: globalThis.KeyboardEvent) => {
      const command = resolveShortcutCommand(event, keybindings, {
        context: {
          terminalFocus: getTerminalFocusOwner() !== null,
          terminalOpen,
          modelPickerOpen: isComposerModelPickerOpen,
        },
      });
      if (command !== "composer.stash") return;
      // Always claim the shortcut so the browser save dialog never opens,
      // even when the composer is in a state that can't stash.
      event.preventDefault();
      event.stopPropagation();
      // A held ⌘S stashes once: its repeats would open and close the menu over the empty composer.
      if (event.repeat || isCommandPaletteOpen()) {
        return;
      }
      if (!isComposerStashKey(event.target, composerFormRef.current)) return;
      if (pendingUserInputs.length > 0 && !isComposerApprovalState) {
        setIsStashMenuOpen((open) => !open);
        return;
      }
      if (isComposerApprovalState || projectSelectionRequired || activePendingProgress !== null) {
        return;
      }
      void stashCurrentPrompt();
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [
    activePendingProgress,
    isComposerApprovalState,
    isComposerModelPickerOpen,
    keybindings,
    pendingUserInputs.length,
    projectSelectionRequired,
    stashCurrentPrompt,
    terminalOpen,
  ]);

  // ------------------------------------------------------------------
  // Callbacks: images
  // ------------------------------------------------------------------
  const addComposerImages = async (files: File[], options?: ComposerPictureOptions) => {
    if (!activeThreadId || files.length === 0) return;
    // Captured before the awaits below: the user may switch threads while a
    // picture is read. It still lands in this thread's draft (the pictures
    // hook keeps each picture's own draft), and a send there must wait for it.
    const target = composerDraftTarget;
    const pictureCount = () =>
      useComposerDraftStore.getState().getComposerDraft(target)?.images.length ?? 0;
    const before = pictureCount();
    const readsDone = beginPictureReads(target, files.length);
    try {
      await composerPictures.add(files, options);
    } finally {
      // A picture that could not be read is none to wait for: the send stays with the person.
      if (pictureCount() - before < files.length) takeHeldSend(target);
      readsDone();
    }
  };

  // ------------------------------------------------------------------
  // Callbacks: paste / drag
  // ------------------------------------------------------------------
  /**
   * Pasted or dropped files: a picture Claude can look at goes to the
   * pictures, anything else to the files, and what cannot go says why.
   */
  const addComposerAttachments = (
    files: ReadonlyArray<File>,
    options?: ComposerPictureOptions,
  ): Promise<void> => {
    if (!activeThreadId || files.length === 0) return Promise.resolve();
    // More of them are a change of the person's: a send waiting on earlier ones is taken back.
    takeHeldSend(composerDraftTarget);
    const pictures: File[] = [];
    const others: File[] = [];
    for (const file of files) {
      const route = composerAttachmentRoute(file);
      if (route.kind === "picture") pictures.push(file);
      else if (route.kind === "file") others.push(file);
      else setThreadError(activeThreadId, route.message);
    }
    // Files land at once; pictures are read first, and land after them.
    composerFileList.add(others, options?.shared);
    return addComposerImages(pictures, options);
  };

  /**
   * Files pasted or picked with the paperclip: an open question that takes an answer of its own
   * words takes them with it, otherwise the message does.
   */
  const attachComposerFiles = (files: File[]) => {
    switch (attachmentDestination(composerWaits)) {
      case "answer":
        void props.questionAttachments?.add(files);
        return;
      case "message":
        void addComposerAttachments(files);
        return;
      case "nowhere":
        return;
    }
  };

  const onComposerPaste = (event: React.ClipboardEvent<HTMLElement>) => {
    if (pastedPictureNotReady(event.clipboardData)) {
      event.preventDefault();
      setThreadError(activeThreadId, PICTURE_NOT_READY);
      return;
    }
    const files = Array.from(event.clipboardData.files);
    if (files.length === 0) return;
    const paste = composerPaste({
      files,
      plainText: event.clipboardData.getData("text/plain"),
      html: event.clipboardData.getData("text/html"),
    });
    if (!paste.pasteText) {
      event.preventDefault();
      event.stopPropagation();
    }
    if (paste.attach.length > 0) attachComposerFiles([...paste.attach]);
  };

  const composerFilePickerRef = useRef<HTMLInputElement>(null);
  const composerFilePickingRef = useRef(false);
  const onComposerFilePicking = useCallback((open: boolean) => {
    composerFilePickingRef.current = open;
  }, []);

  const insertComposerTextAtEnd = (
    text: string,
    options?: { ensureLeadingBoundary?: boolean },
  ): boolean => {
    if (
      text.length === 0 ||
      insertionRefused({
        connecting: false,
        projectMissing: projectSelectionRequired,
        waits: composerWaits,
      })
    ) {
      return false;
    }
    const prompt = promptRef.current;
    const needsLeadingSpace =
      (options?.ensureLeadingBoundary ?? false) && prompt.length > 0 && !/\s$/.test(prompt);
    return applyPromptReplacement(
      prompt.length,
      prompt.length,
      needsLeadingSpace ? ` ${text}` : text,
    );
  };

  // File-tree drags land as mentions. Handled in the capture phase so the
  // editor never sees the drop; the load-bearing rules (native stop, "move"
  // effect, no eager focus) live in makeComposerMentionDragHandlers.
  const composerMentionDragHandlers = makeComposerMentionDragHandlers({
    insertMentionAtEnd: (text) => insertComposerTextAtEnd(text, { ensureLeadingBoundary: true }),
    setDragActive: setIsDragOverComposer,
    onInsertRejected: () => {
      noticeDoor.add({
        type: "error",
        title: "Unable to add to chat",
        description: "The composer is busy; try again once it is ready.",
      });
    },
  });

  const onComposerMentionDragLeaveCapture = (event: React.DragEvent<HTMLFormElement>) => {
    if (!dataTransferHasComposerMention(event.dataTransfer.types)) return;
    event.stopPropagation();
    const nextTarget = event.relatedTarget;
    if (nextTarget instanceof Node && event.currentTarget.contains(nextTarget)) return;
    setIsDragOverComposer(false);
  };

  // A cancelled drag (Escape) can end without a dragleave on the hovered
  // target, which would leave the drop highlight stuck. dragend always fires
  // on the in-page drag source and bubbles to window, so it is the reset of
  // last resort while the highlight is up.
  useEffect(() => {
    if (!isDragOverComposer) return;
    const onWindowDragEnd = () => {
      setIsDragOverComposer(false);
    };
    window.addEventListener("dragend", onWindowDragEnd);
    return () => window.removeEventListener("dragend", onWindowDragEnd);
  }, [isDragOverComposer]);
  const handleInterruptPrimaryAction = useCallback(() => {
    void onInterrupt();
  }, [onInterrupt]);
  // Send by the composer's mode: Chat sends; a task Moss writes goes as `/board <words>`, the
  // same send `/board` makes, and the composer is back in Chat; a manual task is put through HQ.
  // A task held while the right to put it is read goes nowhere: its words stay.
  const submitInMode = useCallback(
    (event?: { preventDefault: () => void }, intent?: ComposerSubmissionIntent) => {
      if (taskHeld) {
        event?.preventDefault();
        return;
      }
      if (composerMode === "manual") {
        event?.preventDefault();
        void putManualTask();
        return;
      }
      if (composerMode === "auto") {
        const draft = promptRef.current;
        if (boardCommandWords(draft) === null)
          applyPromptReplacement(0, draft.length, withBoardCommand(draft), {
            expectedText: draft,
            focusEditorAfterReplace: false,
          });
        leaveTaskMode("auto");
      }
      submitComposer(event, intent);
    },
    [
      applyPromptReplacement,
      composerMode,
      leaveTaskMode,
      promptRef,
      putManualTask,
      submitComposer,
      taskHeld,
    ],
  );
  const scheduleComposerCollapseCheck = useCallback(() => {
    const folds = (focusWithin: boolean) =>
      composerFoldsOnBlur({
        phone: isMobileViewport,
        opening: mobileComposerExpandInFlightRef.current,
        picking: composerFilePickingRef.current,
        focusWithin,
      });
    if (!folds(false)) {
      return;
    }
    if (composerBlurFrameRef.current !== null) {
      window.cancelAnimationFrame(composerBlurFrameRef.current);
    }
    composerBlurFrameRef.current = window.requestAnimationFrame(() => {
      composerBlurFrameRef.current = null;
      const composerSurface = composerSurfaceRef.current;
      const composerForm = composerFormRef.current;
      const activeElement = document.activeElement;
      const focusWithin =
        (activeElement instanceof Element && isInsideComposerFloatingLayer(activeElement)) ||
        (activeElement instanceof Node &&
          ((composerSurface?.contains(activeElement) ?? false) ||
            (composerForm?.contains(activeElement) ?? false)));
      if (folds(focusWithin)) setIsComposerFocused(false);
    });
  }, [isMobileViewport]);

  useEffect(() => {
    return () => {
      if (composerBlurFrameRef.current !== null) {
        window.cancelAnimationFrame(composerBlurFrameRef.current);
      }
      if (mobileComposerExpandFrameRef.current !== null) {
        window.cancelAnimationFrame(mobileComposerExpandFrameRef.current);
      }
      if (mobileComposerExpandReleaseFrameRef.current !== null) {
        window.cancelAnimationFrame(mobileComposerExpandReleaseFrameRef.current);
      }
    };
  }, []);

  // Files shared to the app for this Mate land in its message as dropped ones do, and behind a
  // question too: the draft keeps them.
  useGivenFiles(environmentId, activeThreadId, (files) => {
    expandMobileComposer();
    void addComposerAttachments(files, { shared: true });
  });

  // ------------------------------------------------------------------
  // Imperative handle
  // ------------------------------------------------------------------
  useImperativeHandle(
    composerRef,
    () => ({
      focusAtEnd: () => {
        const editor = composerEditorRef.current;
        // Focusing reports what the editor holds. Words put in by this same press reach it with
        // the next render: the caret waits for them, or the old words would be saved over them.
        if (editor?.readSnapshot().value === promptRef.current) editor.focusAtEnd();
        else window.requestAnimationFrame(() => composerEditorRef.current?.focusAtEnd());
      },
      // As a press on the folded box does.
      unfold: () => {
        if (isComposerCollapsedMobile) expandMobileComposer();
      },
      focusAt: (cursor: number) => {
        composerEditorRef.current?.focusAt(cursor);
      },
      focusAsk: () => {
        composerFormRef.current?.querySelector<HTMLElement>("[data-chat-composer-asks]")?.focus();
      },
      // No focus here: what lands takes the caret on the next frame, once the
      // editor has caught up. Focused now, the editor writes its text from
      // before the drop back over the files that just landed.
      addDroppedFiles: addComposerAttachments,
      insertTextAtEnd: insertComposerTextAtEnd,
      openModelPicker: () => {
        setIsComposerModelPickerOpen(true);
      },
      toggleModelPicker: () => {
        setIsComposerModelPickerOpen((open) => !open);
      },
      openControl: (command) => {
        if (composerBlurFrameRef.current !== null) {
          window.cancelAnimationFrame(composerBlurFrameRef.current);
          composerBlurFrameRef.current = null;
        }
        flushSync(() => {
          setIsComposerFocused(true);
        });
        const shell = composerFormRef.current?.closest('[data-slot="composer-shell"]');
        const trigger = Array.from(
          shell?.querySelectorAll<HTMLButtonElement>(
            `button[data-composer-shortcut~="${command}"]:not(:disabled)`,
          ) ?? [],
        ).find(
          (element) =>
            !element.closest("[inert]") && element.checkVisibility({ visibilityProperty: true }),
        );
        if (!trigger) return;
        trigger.focus({ preventScroll: true });
        // The model's menu, opened for its effort or its access, starts on that control.
        const start =
          command === "composer.effort" ? "effort" : command === "composer.mode" ? "access" : null;
        if (start !== null && trigger.hasAttribute("data-chat-provider-model-picker"))
          flushSync(() => setComposerModelPickerStart(start));
        trigger.click();
      },
      selectAll: () => composerEditorRef.current?.selectAll(),
      isModelPickerOpen: () => isComposerModelPickerOpen,
      readSnapshot: () => {
        return readComposerSnapshot();
      },
      resetCursorState: (options?: {
        cursor?: number;
        prompt?: string;
        detectTrigger?: boolean;
      }) => {
        const promptForState = options?.prompt ?? promptRef.current;
        const cursor = clampCollapsedComposerCursor(promptForState, options?.cursor ?? 0);
        setComposerHighlightedItemId(null);
        setComposerCursor(cursor);
        resetComposerTrigger(
          options?.detectTrigger
            ? detectTrigger(promptForState, expandCollapsedComposerCursor(promptForState, cursor))
            : null,
        );
      },
      addTerminalContext: attachContextAtCursor,
      pointDesign,
      getSendContext: () => ({
        prompt: promptRef.current,
        images: composerImagesRef.current,
        files: getComposerDraft(composerDraftTarget)?.files ?? [],
        terminalContexts: composerTerminalContextsRef.current,
        reviewComments: composerReviewComments,
        selectedPromptEffort,
        selectedModelOptionsForDispatch,
        selectedModelSelection,
        providerAvailable: providerSendable,
        selectedProvider,
        selectedModel,
        selectedProviderModels,
      }),
      reportProviderInputValidation: (validationMessage) => {
        providerInputRejectedRef.current = validationMessage !== null;
        setProviderInputSubmissionError(validationMessage);
      },
    }),
    [
      detectTrigger,
      activeThread,
      addComposerImages,
      expandMobileComposer,
      isComposerCollapsedMobile,
      composerDraftTarget,
      composerTerminalContexts,
      insertComposerDraftTerminalContext,
      pointDesign,
      promptRef,
      composerImagesRef,
      composerTerminalContextsRef,
      composerReviewComments,
      composerWaits,
      isChoiceOnlyPendingQuestion,
      projectSelectionRequired,
      applyPromptReplacement,
      isComposerModelPickerOpen,
      readComposerSnapshot,
      resetComposerTrigger,
      setComposerTrigger,
      selectedModel,
      selectedModelOptionsForDispatch,
      selectedModelSelection,
      providerSendable,
      selectedPromptEffort,
      selectedProvider,
      selectedProviderModels,
    ],
  );

  const promptFieldWords = (
    {
      approval: "Resolve this approval request to continue",
      "choose-option": "Choose an option above",
      "own-answer": "Or write your own answer…",
      "choose-project": "Choose a project above to start a thread",
      "sign-in": SIGN_IN_WORDS.needs,
      "enable-provider": "Enable a provider in Settings to send a message",
      idle:
        drawPlaceholder !== undefined &&
        pointedContext !== undefined &&
        newDesignOf(pointedContext.text) !== null
          ? drawPlaceholder
          : idlePlaceholder,
      connected: connectedPlaceholder,
    } satisfies Record<PromptFieldSays, string>
  )[
    promptFieldSays({
      waits: composerWaits,
      projectMissing: projectSelectionRequired,
      signInRequired: zeropsSignInRequired,
      providerUnavailable: showProviderUnavailable,
      disconnected: phase === "disconnected",
    })
  ];

  const showChatActions = drawnMode === "chat" || phase === "running";
  const compaction = useMemo(() => {
    if (!compactCommandAvailable && resumeCompaction === null) return null;
    return {
      hint: resumeCompaction,
      onCompact: compactThreadContext,
      unavailable:
        compactDisabledReason ??
        (noProviderAvailable || isSendBusy ? "Compacting is unavailable right now" : null),
    };
  }, [
    compactCommandAvailable,
    compactDisabledReason,
    compactThreadContext,
    isSendBusy,
    noProviderAvailable,
    resumeCompaction,
  ]);
  // The same control stays beside Send when the phone folds its toolbar away.
  const contextMeter = activeContextWindow ? (
    <ContextWindowMeter
      compact={isMobileViewport || isComposerPrimaryActionsCompact}
      usage={activeContextWindow}
      autoCompactSetting={props.activeThreadShell?.crew ? "crew.yaml → members → context" : null}
      onOpenAutoCompactSetting={
        !props.activeThreadShell?.crew && threadDriver === "claudeAgent" && runsOn !== null
          ? () => onOpenProviderSetup(runsOn)
          : null
      }
      compactsBetweenTurns={!props.activeThreadShell?.crew && threadDriver === "claudeAgent"}
      modelDisplayName={activeThreadModelDisplayName}
      compaction={compaction}
      onStartFresh={onStartFresh}
    />
  ) : reserveContextWindowMeter ? (
    <ContextWindowMeterPlaceholder compact={isMobileViewport || isComposerPrimaryActionsCompact} />
  ) : null;
  const approvalActions =
    activePendingApproval === null ? null : (
      <>
        {resumeCompaction ? contextMeter : null}
        <ComposerPendingApprovalActions
          requestId={activePendingApproval.requestId}
          isResponding={respondingRequestIds.includes(activePendingApproval.requestId)}
          options={activePendingApproval.options}
          onRespondToApproval={onRespondToApproval}
          onStop={
            phase === "running" && stopHeld == null ? handleInterruptPrimaryAction : undefined
          }
        />
      </>
    );
  const askPanel =
    turnAsk === "approval" && activePendingApproval !== null ? (
      <ComposerPendingApprovalPanel
        approval={activePendingApproval}
        pendingCount={pendingApprovals.length}
        face={askFace}
        actions={approvalActions}
      />
    ) : turnAsk === "question" ? (
      <ComposerPendingUserInputPanel
        pendingUserInputs={pendingUserInputs}
        respondingRequestIds={respondingRequestIds}
        answers={activePendingDraftAnswers}
        questionIndex={activePendingQuestionIndex}
        onToggleOption={onSelectActivePendingUserInputOption}
        onAdvance={onAdvanceActivePendingUserInput}
        onDismiss={onDismissActivePendingUserInput}
        face={askFace}
        who={askName}
      />
    ) : null;
  const phonePendingAnswerActions = (
    <ComposerPrimaryActions
      compact
      pendingAction={pendingPrimaryAction}
      isRunning={false}
      followUp={settings.followUps}
      isSendBusy={isSendBusy}
      sendDisabledReason={sendDisabledReason}
      away={away}
      unavailableAgentName={unavailableAgentName}
      hasSendableContent={false}
      preserveComposerFocusOnPointerDown
      onPreviousPendingQuestion={onPreviousActivePendingUserInputQuestion}
      onInterrupt={handleInterruptPrimaryAction}
    />
  );
  // Stop and Send as they stand: in the toolbar, and in the folded composer while work runs.
  const primaryActions = (
    <ComposerPrimaryActions
      compact={isComposerPrimaryActionsCompact}
      pendingAction={pendingPrimaryAction}
      isRunning={phase === "running"}
      followUp={settings.followUps}
      backgroundWork={phase === "running" ? null : backgroundWork}
      stopping={stopping ?? false}
      stopHeld={stopHeld ?? null}
      isSendBusy={isSendBusy || heldSend !== null}
      sendDisabledReason={pressWaits ? null : sendDisabledReason}
      sendHint={pressWaits ? "Goes to the Mate as soon as it can" : sendHint}
      away={sendsAway}
      unavailableAgentName={unavailableAgentName}
      hasSendableContent={hasSendableContent}
      preserveComposerFocusOnPointerDown={isMobileViewport}
      onPreviousPendingQuestion={onPreviousActivePendingUserInputQuestion}
      onInterrupt={handleInterruptPrimaryAction}
    />
  );
  // In the toolbar, and on a phone beside the answer's own actions, where the toolbar is not shown.
  const addButton = (
    <ComposerAddButton
      disabled={composerInputClosed("paperclip", {
        connecting: false,
        projectMissing: projectSelectionRequired,
        waits: composerWaits,
      })}
      pickerRef={composerFilePickerRef}
      onFiles={attachComposerFiles}
      environmentId={environmentId}
      onPicking={onComposerFilePicking}
      onVaultKey={insertVaultKey}
    />
  );
  // The turn's ask in the composer's top. Folded on a phone, the composer is the ask and nothing
  // under it: a question keeps the one line that opens the field for an answer of one's own.
  const askTop =
    turnAsk === null ? null : turnAsk === "question" ? (
      <>
        {askPanel}
        <ComposerQuestionAttachments questionAttachments={props.questionAttachments} />
        {isComposerCollapsedMobile ? (
          <ComposerFoldedAnswerRow
            customAnswer={activePendingProgress?.customAnswer}
            multiSelect={activePendingProgress?.activeQuestion?.multiSelect}
            onExpand={pressFoldedComposer}
            tasksBadge={inlineTasksBadge}
            stashBadge={inlineStashBadge}
            actions={phonePendingAnswerActions}
          />
        ) : null}
      </>
    ) : (
      askPanel
    );

  // An ask standing when the conversation is read is placed with it; one that comes while it is
  // shown, read without one, arrives (`ComposerAskArrival`).
  const [askAbsent, setAskAbsent] = useState({ in: activeThreadId, seen: false });
  if (askAbsent.in !== activeThreadId) setAskAbsent({ in: activeThreadId, seen: false });
  else if (!askAbsent.seen && askTop === null && !props.threadDetailLoading)
    setAskAbsent({ in: activeThreadId, seen: true });
  const askArrives = askAbsent.in === activeThreadId && askAbsent.seen;

  // Render
  // ------------------------------------------------------------------
  return (
    <>
      <form
        ref={composerFormRef}
        onSubmit={submitInMode}
        onFocusCapture={(event) => {
          const activeElement = event.target;
          if (
            isComposerCollapsedMobile &&
            activeElement instanceof HTMLElement &&
            (activeElement.closest('[data-chat-composer-collapsed-controls="true"]') ||
              isInsideComposerFloatingLayer(activeElement))
          ) {
            return;
          }
          if (composerBlurFrameRef.current !== null) {
            window.cancelAnimationFrame(composerBlurFrameRef.current);
            composerBlurFrameRef.current = null;
          }
          // Back in the composer, the picker is closed even where it said no `cancel`.
          composerFilePickingRef.current = false;
          setIsComposerFocused(true);
          turnToBox();
        }}
        onBlurCapture={() => {
          scheduleComposerCollapseCheck();
          // Gone from the box altogether (not from one of its own controls to another).
          window.requestAnimationFrame(() => {
            const form = composerFormRef.current;
            const active = document.activeElement;
            if (form === null || (active instanceof Node && form.contains(active))) return;
            if (active instanceof Element && isInsideComposerFloatingLayer(active)) return;
            turnAwayFromBox();
          });
        }}
        onDragEnterCapture={composerMentionDragHandlers.onDragEnter}
        onDragOverCapture={composerMentionDragHandlers.onDragOver}
        onDragLeaveCapture={onComposerMentionDragLeaveCapture}
        onDropCapture={composerMentionDragHandlers.onDrop}
        className={cn("mx-auto w-full min-w-0 max-w-3xl", hasShoulderTab && "pt-7")}
        data-chat-composer-form="true"
        data-composer-full={fullComposer === "off" ? undefined : fullComposer}
      >
        {isTasksDrawerOpen &&
        !hasBlockingComposerTopDrawer &&
        visibleTasksProgress &&
        visibleTaskSteps ? (
          <ComposerTasksDrawer
            onDismiss={dismissTasks}
            onCollapse={toggleTasksDrawer}
            progress={visibleTasksProgress}
            steps={visibleTaskSteps}
          />
        ) : null}
        <div className="relative">
          {showShoulderTabs && visibleTasksProgress && visibleTaskSteps ? (
            <ComposerTasksBadge
              expanded={false}
              hasTrailingShoulder={stashQueue.length > 0}
              onDismiss={dismissTasks}
              onToggle={toggleTasksDrawer}
              progress={visibleTasksProgress}
              steps={visibleTaskSteps}
            />
          ) : null}
          {showShoulderTabs ? (
            <ComposerStashBadge
              count={stashQueue.length}
              menuOpen={isStashMenuOpen}
              pulseKey={stashPulse.key}
              pulsing={stashPulse.active}
              onToggleMenu={toggleStashMenu}
            />
          ) : null}
          <div
            data-chat-composer-main-surface="true"
            // No colour transition: its surface is painted here or by the
            // shell's layer as a drawer comes and goes, and a fade between
            // the two showed the page through the composer for 200 ms.
            className={cn(
              "group relative z-10 rounded-sheet p-px",
              composerProviderState.composerFrameClassName,
            )}
          >
            {callDrawn ? (
              <CatchBoundary getResetKey={() => environmentId} errorComponent={NoCall}>
                <Suspense fallback={null}>
                  <CallOnBox {...callProps} />
                </Suspense>
              </CatchBoundary>
            ) : null}
            <div
              ref={composerSurfaceRef}
              data-chat-composer-surface="true"
              data-chat-composer-mobile-collapsed={isComposerCollapsedMobile ? "true" : "false"}
              // The shell draws the composer's ground and edge; a file held over it lights it.
              data-dropping={isDragOverComposer ? "" : undefined}
              className={cn(
                "rounded-sheet transition-[background-color] duration-200 data-dropping:bg-accent/45 data-dropping:ring-1 data-dropping:ring-primary/70",
                projectSelectionRequired ? "opacity-75" : null,
                composerProviderState.composerSurfaceClassName,
              )}
            >
              {askTop === null ? null : (
                // Answering in the folded composer leaves it folded.
                <div data-chat-composer-collapsed-controls={isComposerCollapsedMobile}>
                  <ComposerAskArrival arrives={askArrives}>{askTop}</ComposerAskArrival>
                </div>
              )}
              {showCollapsedMobilePromptRow ? (
                <ComposerFoldedPromptRow
                  words={collapsedPromptWords}
                  placeholder={promptFieldWords}
                  aim={isComposerApprovalState ? undefined : composerDraft.aim}
                  availability={agentAvailability}
                  onExpand={pressFoldedComposer}
                  tasksBadge={inlineTasksBadge}
                  stashBadge={inlineStashBadge}
                  call={
                    // Beside a badge the call waits in the opened box.
                    inlineTasksBadge === null && inlineStashBadge === null ? callEntryPlace : null
                  }
                  contextMeter={contextMeter}
                  workActions={
                    foldedComposerEnd({
                      chat: showChatActions,
                      running: phase === "running",
                      backgroundWork: backgroundWork !== null,
                      sending: isSendBusy || heldSend !== null,
                    }) === "work"
                      ? primaryActions
                      : null
                  }
                  sendDisabled={collapsedComposerPrimaryActionDisabled}
                  onSend={submitInMode}
                />
              ) : null}

              <div
                ref={setComposerMenuAnchor}
                className={cn(
                  "relative px-3 pb-2 sm:px-4",
                  "pt-3.5 sm:pt-4",
                  isComposerApprovalState && "pb-3 sm:pb-4",
                  isComposerCollapsedMobile && "hidden",
                )}
              >
                {isStashMenuOpen && !composerMenuOpen && !isComposerApprovalState && (
                  <ComposerCommandMenuLayer anchor={composerMenuAnchor} canOverflowTop>
                    <ComposerStashMenu
                      entries={stashQueue}
                      composerFormRef={composerFormRef}
                      onRestore={restoreStashEntry}
                      onDelete={deleteStashEntry}
                      onClose={() => setIsStashMenuOpen(false)}
                    />
                  </ComposerCommandMenuLayer>
                )}

                <div role="status" aria-atomic="true" className="sr-only">
                  {composerSuggestionsVisible && composerMenuItems.length === 0
                    ? composerMenuWorkspaceScan !== undefined
                      ? workspaceMenuNote(composerMenuWorkspaceScan)
                      : isComposerMenuLoading
                        ? "Searching workspace files..."
                        : composerMenuEmptyState
                    : ""}
                </div>
                {composerSuggestionsVisible && (
                  <ComposerCommandMenuLayer anchor={composerMenuAnchor}>
                    <ComposerCommandMenu
                      listId={composerSuggestionListId}
                      items={composerMenuItems}
                      resolvedTheme={resolvedTheme}
                      isLoading={isComposerMenuLoading}
                      workspaceScan={composerMenuWorkspaceScan}
                      triggerKind={composerTriggerKind}
                      emptyStateText={composerMenuEmptyState}
                      activeItemId={activeComposerMenuItem?.id ?? null}
                      onHighlightedItemChange={onComposerMenuItemHighlighted}
                      onSelect={onSelectComposerItem}
                    />
                  </ComposerCommandMenuLayer>
                )}

                {!isComposerCollapsedMobile &&
                  !isComposerApprovalState &&
                  pendingUserInputs.length === 0 &&
                  composerReviewComments.length > 0 && (
                    <ComposerPendingReviewComments
                      comments={composerReviewComments}
                      onRemove={(commentId) =>
                        removeComposerDraftReviewComment(composerDraftTarget, commentId)
                      }
                      className="mb-3"
                    />
                  )}

                {isComposerCollapsedMobile || isComposerApprovalState ? null : (
                  <ComposerAim
                    draft={composerDraft.aim}
                    onClear={() => clearComposerAim(composerDraftTarget)}
                  />
                )}

                {pointedContext === undefined ||
                isComposerCollapsedMobile ||
                isComposerApprovalState ? null : (
                  <div className="mb-3" data-composer-pointed="">
                    <PointedThing
                      body={pointedContext.text}
                      environmentId={environmentId}
                      label={pointedContext.terminalLabel}
                      onRemove={takeOffPointed}
                    />
                  </div>
                )}

                {drawnMode === "manual" ? (
                  <Text render={<div />} variant="headline">
                    <Textarea
                      aria-label="Title"
                      autoComplete="off"
                      data-chat-composer-task-title=""
                      disabled={taskPut.kind === "working"}
                      maxLength={taskWrites.titleMax}
                      onChange={(event) => {
                        setTaskRefusal(null);
                        // A title is one line: a pasted line break is a space.
                        setTaskTitle(event.target.value.replace(/\s*[\r\n]+\s*/g, " "));
                      }}
                      onKeyDown={(event) => {
                        // Enter in the title goes on to the text.
                        if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                        event.preventDefault();
                        composerEditorRef.current?.focusAtEnd();
                      }}
                      placeholder="Title"
                      rows={1}
                      size="title"
                      value={taskTitle}
                    />
                  </Text>
                ) : null}
                <div className="relative">
                  <ComposerVaultKeysContext value={vaultKeys}>
                    <ComposerEditorOnWords
                      ariaLabel="Message"
                      suggestionListId={composerSuggestionListId}
                      activeSuggestionId={
                        composerSuggestionsVisible &&
                        composerMenuItems.length > 0 &&
                        activeComposerMenuItem
                          ? composerSuggestionOptionId(
                              composerSuggestionListId,
                              activeComposerMenuItem.id,
                            )
                          : undefined
                      }
                      editorRef={composerEditorRef}
                      words={editorWords}
                      terminalContexts={fieldCarriesDraft ? wordContexts : []}
                      skills={selectedProviderSkills}
                      crewmates={editorMentionChips}
                      pictures={fieldCarriesDraft ? composerPictureChips : NO_PICTURES}
                      onOpenPicture={composerPictures.open}
                      onRemovePicture={composerPictures.remove}
                      onRetryPicture={composerPictures.retry}
                      onPastePictures={fieldCarriesDraft ? composerPictures.paste : undefined}
                      files={fieldCarriesDraft ? composerFileList.chips : NO_FILES}
                      onRemoveFile={composerFileList.remove}
                      onRetryFile={composerFileList.retry}
                      {...(showMobilePendingAnswerActions ? { className: "max-sm:pb-11" } : {})}
                      onRemoveTerminalContext={removeComposerTerminalContextFromDraft}
                      onChange={onPromptChange}
                      onCommandKeyDown={onComposerCommandKey}
                      onPaste={onComposerPaste}
                      placeholder={
                        composerMode === "auto" && boardTask !== null
                          ? `What you want, in your words. ${boardTask.mateName} writes the task.`
                          : drawnMode === "manual"
                            ? "Exactly what should be done"
                            : promptFieldWords
                      }
                      disabled={composerInputClosed("editor", {
                        connecting: false,
                        projectMissing: projectSelectionRequired,
                        waits: composerWaits,
                      })}
                    />
                  </ComposerVaultKeysContext>
                  {isMobileViewport || isComposerApprovalState ? null : (
                    <ComposerFullScreenToggle
                      fullComposer={fullComposer}
                      onToggle={() => {
                        if (fullComposer === "on") leaveFullComposer();
                        else setFullComposerAt({ threadId: activeThreadId, state: "on" });
                      }}
                    />
                  )}
                  {composerPictures.view}
                  {showMobilePendingAnswerActions ? (
                    <div
                      data-chat-composer-mobile-pending-actions="true"
                      className="absolute bottom-0 right-0 flex items-center justify-end gap-1"
                    >
                      {inlineTasksBadge}
                      {inlineStashBadge}
                      {addButton}
                      {callEntryPlace}
                      {phonePendingAnswerActions}
                    </div>
                  ) : null}
                </div>
              </div>

              <ComposerPromptLengthValidation
                message={providerInputSubmissionError ?? composerSubmissionError}
              />
              {taskHeld ? (
                <Text
                  className="mx-3 mb-2 sm:mx-4"
                  render={<p />}
                  role="status"
                  variant="description"
                >
                  {CHECKING_ACCESS}{" "}
                  <InlineButton onClick={() => leaveTaskMode("chat")}>Back to Chat</InlineButton>
                </Text>
              ) : composerMode === "manual" && alreadyMade !== null ? (
                <Text
                  className="mx-3 mb-2 sm:mx-4"
                  render={<p />}
                  role="status"
                  variant="description"
                >
                  {alreadyWords("task", true)}{" "}
                  <InlineButton
                    onClick={() =>
                      openReview({
                        kind: "task",
                        groupId: alreadyMade.appId,
                        taskId: alreadyMade.taskId,
                      })
                    }
                  >
                    Open task
                  </InlineButton>
                </Text>
              ) : composerMode === "manual" && manualPutTrouble !== null ? (
                <Failure
                  className="mx-3 mb-2 sm:mx-4"
                  cause={manualPutTrouble}
                  role="alert"
                  size="line"
                />
              ) : null}
              {/* What stops the agent taking a message is the composer's own to say (S6): the
                  model control's dot names it, and this line says why sending waits. Where the
                  Mate's admission holds the send, its own notice says why, once. */}
              {providerSendBlockReason === null ||
              zeropsSendBlockReason !== null ||
              providerInputSubmissionError !== null ||
              composerSubmissionError !== null ||
              isComposerCollapsedMobile ? null : (
                <Text
                  className="px-3 pb-2 sm:px-4"
                  render={<p />}
                  variant="note"
                  data-chat-composer-blocked=""
                >
                  {providerSendBlockReason}
                </Text>
              )}

              {/* Bottom toolbar */}
              {isComposerCollapsedMobile || isComposerApprovalState ? null : (
                <div
                  data-chat-composer-footer="true"
                  className={cn(
                    // The toolbar (C4): one quiet control at the text's edge, the
                    // send at the right, 6 over and 12 around, 8 between. A size container: in a
                    // 360 conversation the context meter keeps its pie and drops its words.
                    "@container flex min-w-0 flex-nowrap items-center justify-between gap-2 overflow-visible pt-1.5 pe-3 pb-3 ps-3.5",
                    showMobilePendingAnswerActions && "hidden sm:flex",
                  )}
                >
                  <div
                    className={cn(
                      "-m-1 -ms-3.5 flex min-w-0 flex-1 items-center gap-2 overflow-x-auto p-1 ps-3.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
                      // On a phone the model controls give the mode chip and actions the full row.
                      boardOffered && "max-sm:hidden",
                    )}
                  >
                    {crewRunsOn !== undefined ? (
                      <CrewRunsOnControl
                        runsOn={crewRunsOn}
                        onEdit={crewRunsOn.onEdit}
                        availability={agentAvailability}
                      />
                    ) : showProviderUnavailable && !zeropsSignInRequired && unavailableAgent ? (
                      <UnavailableAgentControl
                        availability={unavailableAgent}
                        onOpenSetup={
                          providerSetupInstanceId
                            ? () => onOpenProviderSetup(providerSetupInstanceId)
                            : null
                        }
                      />
                    ) : showProviderUnavailable && !zeropsSignInRequired ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={!providerSetupInstanceId}
                        onClick={() => {
                          if (providerSetupInstanceId) {
                            onOpenProviderSetup(providerSetupInstanceId);
                          }
                        }}
                        data-chat-provider-unavailable="true"
                        className="shrink-0"
                      >
                        <CircleAlertIcon />
                        {providerSetupInstanceId
                          ? "Open provider settings"
                          : "No provider available"}
                      </Button>
                    ) : automatedMate ? (
                      // An automated Mate runs on the organization's key: nothing to pick.
                      <Text
                        className="min-w-0"
                        truncate
                        variant="remark"
                        data-chat-composer-runs-on="true"
                      >
                        {automatedRunsOnLine(
                          activeThreadModelSelection?.model ??
                            selectedModelForPickerWithCustomFallback,
                        )}
                      </Text>
                    ) : (
                      <ProviderModelPicker
                        composer={{
                          traits: {
                            descriptors: composerTraits.descriptors,
                            ultrathinkPromptControlled: composerTraits.ultrathinkPromptControlled,
                          },
                          choices: signInFirst ? null : (
                            <ComposerModelChoices
                              accessInToolbar={accessInToolbar}
                              traits={composerTraitsInput}
                              runtimeMode={runtimeMode}
                              onRuntimeModeChange={handleRuntimeModeChange}
                            />
                          ),
                          shortcuts: accessInToolbar
                            ? "composer.effort"
                            : "composer.effort composer.mode",
                        }}
                        disabled={modelPending}
                        catalogPending={modelPending}
                        rememberAs={composerThreadControlKey(scopedThreadKey(routeThreadRef))}
                        activeInstanceId={
                          modelPending
                            ? (activeThreadModelSelection?.instanceId ?? selectedInstanceId)
                            : selectedInstanceId
                        }
                        model={
                          modelPending
                            ? (activeThreadModelSelection?.model ??
                              selectedModelForPickerWithCustomFallback)
                            : selectedModelForPickerWithCustomFallback
                        }
                        runsOn={runsOn}
                        instanceEntries={providerInstanceEntries}
                        keybindings={keybindings}
                        modelOptionsByInstance={modelOptionsByInstance}
                        {...(zeropsSignInRequired
                          ? { triggerLabelOverride: SIGN_IN_WORDS.press }
                          : {})}
                        agentPanels={agentPanels}
                        startOn={composerModelPickerStart}
                        terminalOpen={terminalOpen}
                        open={isComposerModelPickerOpen}
                        {...(composerProviderState.modelPickerIconClassName
                          ? {
                              activeProviderIconClassName:
                                composerProviderState.modelPickerIconClassName,
                            }
                          : {})}
                        onOpenChange={(open) => {
                          setIsComposerModelPickerOpen(open);
                          if (!open) setComposerModelPickerStart("models");
                        }}
                        getModelDisabledReason={getModelDisabledReason}
                        onInstanceModelChange={onProviderModelSelect}
                        agentStatus={agentStatus}
                      />
                    )}

                    {crewRunsOn === undefined && accessInToolbar ? (
                      <ComposerAccessControl
                        runtimeMode={runtimeMode}
                        onRuntimeModeChange={handleRuntimeModeChange}
                      />
                    ) : null}
                  </div>

                  {/* Right side: send / stop button */}
                  <div
                    data-chat-composer-actions="right"
                    data-chat-composer-primary-actions-compact={
                      isComposerPrimaryActionsCompact ? "true" : "false"
                    }
                    className={cn(
                      "flex shrink-0 flex-nowrap items-center justify-end gap-2",
                      // The mode chip gives up its words before a button leaves the box.
                      boardOffered && "max-sm:min-w-0 max-sm:flex-1",
                    )}
                  >
                    {showMobilePendingAnswerActions ? null : addButton}
                    {modeRoomHeld && activePendingProgress === null ? <ComposerModeRoom /> : null}
                    {boardTask === null || activePendingProgress !== null ? null : (
                      <>
                        <ComposerModeChip
                          choice={taskChoice}
                          disabled={taskPut.kind === "working"}
                          mateName={boardTask.mateName}
                          mode={composerMode}
                          onChoice={setTaskChoice}
                          onMode={(mode) => {
                            setTaskRefusal(null);
                            if (mode === "chat") leaveTaskMode("chat");
                            else setComposerMode(mode);
                          }}
                          takers={boardTask.takers}
                        />
                        <span aria-hidden="true" className="flex-1 sm:hidden" />
                      </>
                    )}
                    {showMobilePendingAnswerActions ? null : inlineTasksBadge}
                    {showMobilePendingAnswerActions ? null : inlineStashBadge}
                    {showMobilePendingAnswerActions ? null : callEntryPlace}
                    {showChatActions || resumeCompaction ? contextMeter : null}
                    {drawnMode === "chat" ||
                    (composerMode === "manual" && alreadyMade !== null) ? null : (
                      <Button
                        data-chat-composer-put={drawnMode}
                        disabled={
                          taskHeld ||
                          !hasSendableContent ||
                          taskPut.kind === "working" ||
                          (composerMode === "manual"
                            ? !taskWrites.ready || taskTitle.trim() === "" || picturesWait !== null
                            : isSendBusy || heldSend !== null)
                        }
                        // The caret stays where it was in the text.
                        onPointerDown={(event) => event.preventDefault()}
                        size="sm"
                        type="submit"
                        variant="primary"
                      >
                        {NEED_WORDS.putOnBoard}
                      </Button>
                    )}
                    {showChatActions ? primaryActions : null}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </form>
      {zeropsSignInDialog.dialog}
    </>
  );
});
