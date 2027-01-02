import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import * as Schema from "effect/Schema";
import {
  DEFAULT_MODEL,
  OrchestrationDispatchCommandError,
  type EnvironmentId,
  type MessageId,
  type ModelSelection,
  type RuntimeMode,
  type ScopedThreadRef,
  type ThreadId,
} from "@t3tools/contracts";
import { turnMessageKey, type AgentRefusalSource } from "@t3tools/client-runtime/data";
import type {
  EngineSendWaiting,
  EngineWordsBack,
} from "@t3tools/client-runtime/data/projections/mate";
import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { wasBootstrapThreadDeleted } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  settlePromise,
  squashAtomCommandFailure,
  type AtomCommandResult,
} from "@t3tools/client-runtime/state/runtime";
import {
  submitCodexFeedback,
  type CodexFeedbackSubmission,
} from "@t3tools/client-runtime/state/threads";
import { createModelSelection } from "@t3tools/shared/model";
import {
  collapseExpandedComposerCursor,
  type ComposerSubmissionIntent,
} from "../../composer-logic";
import {
  beginBackgroundDraftSubmissionByRef,
  clearBackgroundDraftSubmissionByRef,
  finalizePromotedDraftThreadByRef,
  markPromotedDraftThreadByRef,
  persistableImageAttachments,
  useComposerDraftStore,
  type ComposerImageAttachment,
  type ComposerSendIds,
  type ComposerThreadTarget,
} from "../../composerDraftStore";
import type { DraftId } from "../../composerDraftId";
import {
  composerAdmits,
  tellSendOutcome,
  useComposerSendRequests,
} from "../../hooks/useComposerSendRequests";
import type { useNewThreadHandler } from "../../hooks/useHandleNewThread";
import {
  awaitAttachmentUploads,
  getUploadedAttachments,
  releaseAttachmentUploads,
  startAttachmentUpload,
  startFileUpload,
} from "../../lib/attachmentUploadQueue";
import { optimisticFileAttachments } from "../../lib/composerFiles";
import { optimisticPictureAttachments } from "../../lib/composerPictures";
import type { createConversationSendFlights } from "../../lib/conversationSendFlights";
import type { TerminalContextDraft } from "../../lib/terminalContext";
import { newCommandId, newMessageId, newThreadId } from "../../lib/utils";
import {
  beginQueuedSend,
  drainGenerationOf,
  queuedSendAttemptIds,
  settleQueuedSend,
  useQueuedMessageStore,
  type QueuedComposerMessage,
} from "../../queuedMessageStore";
import { openMessageBox, restoreQueuedMessages } from "../../zerops/restoreQueued";
import { beginCrewSending } from "./crewSending";
import { leftSendSettings, type PressSettings } from "./leftSend.logic";
import { landAim, settleFailedSend } from "./savedSendRecovery";
import { threadEnvironment } from "../../state/threads";
import {
  DEFAULT_INTERACTION_MODE,
  type ChatMessage,
  type Project,
  type SessionPhase,
  type Thread,
  type ThreadShell,
} from "../../types";
import { useMateCommand, useWhileMateHeld } from "../../zerops/accountEnvironments";
import { captureAccountLifetime } from "../../zerops/accountLifetime";
import { crewCommands } from "../../zerops/crew/crewCommands";
import { crewSendFailure } from "../../zerops/crew/useCrewCommand";
import { useSendTurnReceipts } from "../../zerops/sentAsk";
import { useSendBack } from "../../zerops/sendBack";
import { stayedTitle, tellSendStayed } from "../../zerops/sendStayed";
import {
  UNCONFIRMED_SEND_AFTER_MS,
  buildExpiredTerminalContextToastCopy,
  cloneComposerImageForRetry,
  createLocalDispatchSnapshot,
  queuedSendOutcome,
  queuedSendStays,
  revokeUserMessagePreviewUrls,
  sendStepAfterUploads,
  turnSendAsk,
  type QueuedSendFailure,
} from "../ChatView.logic";
import type { useLocalDispatchState } from "../useLocalDispatchState";
import type { ChatComposerHandle } from "./ChatComposer";
import { readComposerFileDataUrl } from "./usePersistedDraftImages";
import {
  composerSendIds,
  heldByQuestion,
  opensConversation,
  savedSendOf,
  sendRoute,
  sendTitle,
  type SendRoute,
} from "./conversationSend.logic";
import { failureWords } from "@t3tools/shared/failureWords";
import { noticeDoor } from "~/lib/notices";
import { useWordsBackReading } from "../../composerWordsBack";

/**
 * A turn was accepted; it waits in the conversation and goes again by itself, its asker told then;
 * or the asker gets the reason the composer declined.
 */
type ComposerSendEnd = "sent" | "goes-again" | { readonly declined: string };
const declined = (why: string): ComposerSendEnd => ({ declined: why });
const LOCAL_COMMAND = "The composer ran it as its own command.";
const UPLOAD_UNFINISHED = "An attachment did not finish uploading.";
const SEND_INTERRUPTED = "It was interrupted before it went out.";
const SEND_FAILED = "Failed to send message.";
const isDispatchCommandError = Schema.is(OrchestrationDispatchCommandError);

type TurnContext = {
  readonly notes: ReadonlyArray<string>;
  readonly vaultChanges: NonNullable<QueuedComposerMessage["vaultChanges"]>;
};

type NextTurnSettings = {
  threadId: ThreadId;
  createdAt: string;
  modelSelection?: ModelSelection;
  branch?: string;
  runtimeMode: RuntimeMode;
};

interface ConversationSendInput {
  environmentId: EnvironmentId;
  routeThreadRef: ScopedThreadRef;
  routeThreadKey: string;
  activeThread: Thread | undefined;
  activeThreadKey: string | null;
  activeProject: Pick<Project, "id" | "environmentId" | "workspaceRoot"> | null;
  activeProjectDefaultModelSelection: ModelSelection | null | undefined;
  crew: ThreadShell["crew"];
  isServerThread: boolean;
  isLocalDraftThread: boolean;
  draftId: DraftId | null;
  phase: SessionPhase;
  followUps: "queue" | "steer";
  /** Whether a message sent now waits behind the run at work (`engineSendWaiting`). */
  sendWaiting: EngineSendWaiting;
  /** The conversation's messages whose words went back to their sender (`engineWordsBack`). */
  wordsBack: ReadonlyArray<EngineWordsBack>;
  runtimeMode: RuntimeMode;
  activeThreadBranch: string | null;
  admission: Parameters<typeof composerAdmits>[0];
  readOnlyNotice: string | null;
  pageMateName: string | undefined;
  pendingQuestion: boolean;
  /** The work itself waits on a question, not only the person's answer. */
  questionStopsWork: boolean;
  pendingSend: boolean;
  /** What a send needs of the conversation is still read (`conversationStillRead`). */
  conversationReading: boolean;
  activeEnvironmentUnavailable: boolean;
  linkNoticeSpeaks: boolean;
  compactDisabled: boolean;
  feedbackUploading: boolean;
  sendInFlight: boolean;
  sendFlights: ReturnType<typeof createConversationSendFlights>;
  composerRef: RefObject<ChatComposerHandle | null>;
  composerDraftTarget: ComposerThreadTarget;
  composerHasNonPromptContent: boolean;
  promptRef: RefObject<string>;
  composerImagesRef: RefObject<ComposerImageAttachment[]>;
  composerTerminalContextsRef: RefObject<TerminalContextDraft[]>;
  usageLimitsOffered: boolean;
  openUsageLimits: () => boolean;
  clearUsageLimitsFor: (threadKey: string) => void;
  openConversationTools: () => void;
  onAdvanceActivePendingUserInput: () => void;
  setThreadError: (id: ThreadId, error: string | null, source?: AgentRefusalSource) => void;
  setOptimisticUserMessages: Dispatch<SetStateAction<ChatMessage[]>>;
  setFeedbackSubmissionsByThreadKey: Dispatch<
    SetStateAction<Record<string, ReadonlyArray<CodexFeedbackSubmission>>>
  >;
  localDispatch: Pick<
    ReturnType<typeof useLocalDispatchState>,
    "beginLocalDispatch" | "resetLocalDispatch" | "isSendBusy"
  >;
  /** What the person changed (the agent or model, the mode), when the turn is to carry it. */
  persistThreadSettingsForNextTurn: (
    input: NextTurnSettings,
  ) => Promise<
    AtomCommandResult<
      Partial<Pick<NextTurnSettings, "modelSelection" | "runtimeMode">> | undefined,
      unknown
    >
  >;
  /** The notes a send carries, every one of them, a board put's among them (`turnNotes`). */
  turnContextFor: (text: string, forBoard: boolean) => TurnContext;
  onTurnContextTold: (
    notes: ReadonlyArray<string>,
    vaultChanges: TurnContext["vaultChanges"],
  ) => void;
  onTurnAccepted: (messageId: MessageId) => void;
  isShowingThisConversation: () => boolean;
  followSentMessage: (
    sentBy: "person" | "queue",
    anchor?: { thread: Thread; messageId: MessageId },
  ) => void;
  scrollToEnd: () => void;
  dockDraftHero: (submissionIntent: ComposerSubmissionIntent) => Promise<void> | undefined;
  undockDraftHero: () => void;
  handleNewThread: ReturnType<typeof useNewThreadHandler>;
  openThread: (threadRef: ScopedThreadRef) => void;
}

/** Puts words the store already holds into the open editor, the caret at their end. */
function showInBox(
  promptRef: ConversationSendInput["promptRef"],
  composerRef: ConversationSendInput["composerRef"],
  prompt: string,
  detectTrigger: boolean,
): void {
  promptRef.current = prompt;
  composerRef.current?.resetCursorState({
    cursor: collapseExpandedComposerCursor(prompt, prompt.length),
    prompt,
    detectTrigger,
  });
}

export function useConversationSend(input: ConversationSendInput) {
  const {
    environmentId,
    routeThreadRef,
    routeThreadKey,
    activeThread,
    activeThreadKey,
    activeProjectDefaultModelSelection,
    isServerThread,
    isLocalDraftThread,
    draftId,
    runtimeMode,
    activeThreadBranch,
    sendFlights,
    composerRef,
    composerDraftTarget,
    promptRef,
    composerImagesRef,
    composerTerminalContextsRef,
    setThreadError,
    setOptimisticUserMessages,
    setFeedbackSubmissionsByThreadKey,
    persistThreadSettingsForNextTurn,
    turnContextFor,
    isShowingThisConversation,
    clearUsageLimitsFor,
    handleNewThread,
  } = input;
  const { beginLocalDispatch, resetLocalDispatch, isSendBusy } = input.localDispatch;
  const {
    setPrompt: setComposerDraftPrompt,
    clearComposerContent: clearComposerDraftContent,
    getDraftSession,
    setLogicalProjectDraftThreadId,
    getComposerAim,
    getComposerAimBack,
    renameComposerSend,
    keyComposerSend,
    settleComposerSend,
    settleRuntimeMode,
  } = useComposerDraftStore.getState();
  const sendBack = useSendBack();
  const draftNow = () => useComposerDraftStore.getState().getComposerDraft(composerDraftTarget);
  const showPrompt = (prompt: string, detectTrigger: boolean) =>
    showInBox(promptRef, composerRef, prompt, detectTrigger);
  // The command holds its Mate until it answers, even when the person opens another conversation.
  const whileMateHeld = useWhileMateHeld(environmentId);
  const startThreadTurn = useMateCommand(threadEnvironment.startTurn, { reportFailure: false });
  const sendCrewCommand = useMateCommand(crewCommands.command, { reportFailure: false });
  const uploadThreadFeedback = useMateCommand(threadEnvironment.uploadFeedback, {
    reportFailure: false,
  });
  const sendTurnReceipts = useSendTurnReceipts();
  // A message taken back was never said: what this browser sent is no longer the menu line's last
  // word (`sentAsk`).
  const wordsBack = input.wordsBack;
  useEffect(() => {
    for (const back of wordsBack)
      if (back.withdrawn) sendTurnReceipts?.withdrawn(environmentId, back.messageId);
  }, [environmentId, sendTurnReceipts, wordsBack]);
  const feedbackUploadsInFlightRef = useRef(new Set<string>());
  const [composerSendable, setComposerSendable] = useState(false);

  const onCompactContext = async () => {
    if (input.compactDisabled || !activeThread) {
      return;
    }
    const context = composerRef.current?.getSendContext();
    if (!context?.providerAvailable) return;

    // Compaction is a standalone command; the draft and its attachments stay local.
    const threadId = activeThread.id;
    const messageId = newMessageId();
    const createdAt = new Date().toISOString();
    const releaseSend = sendFlights.begin(routeThreadKey);
    if (releaseSend === null) return;
    try {
      beginLocalDispatch();
      setThreadError(threadId, null);
      setOptimisticUserMessages((messages) => [
        ...messages,
        {
          id: messageId,
          role: "user",
          text: "/compact",
          turnId: null,
          createdAt,
          updatedAt: createdAt,
          streaming: false,
        },
      ]);
      input.scrollToEnd();
      const settingsResult = await persistThreadSettingsForNextTurn({
        threadId,
        createdAt,
        modelSelection: context.selectedModelSelection,
        runtimeMode,
      });
      const result =
        settingsResult._tag === "Failure"
          ? settingsResult
          : await startThreadTurn({
              environmentId,
              input: {
                threadId,
                message: { messageId, role: "user", text: "/compact", attachments: [] },
                modelSelection: context.selectedModelSelection,
                runtimeMode,
                ...(settingsResult.value === undefined ? {} : { changed: settingsResult.value }),
                interactionMode: DEFAULT_INTERACTION_MODE,
                createdAt,
              },
            });
      if (result._tag === "Failure") {
        setOptimisticUserMessages((messages) =>
          messages.filter((message) => message.id !== messageId),
        );
        resetLocalDispatch();
        if (!isAtomCommandInterrupted(result)) {
          const error = squashAtomCommandFailure(result);
          setThreadError(threadId, failureWords(error, "Failed to compact context."));
        }
      }
    } finally {
      releaseSend();
    }
  };

  // The words a queued message was sent with stand saved until it lands or is taken back.
  const settleSavedSend = (
    savedSend: Parameters<typeof settleComposerSend>[1] | undefined,
    outcome: "accepted" | "failed",
  ) => {
    if (savedSend !== undefined) settleComposerSend(routeThreadRef, savedSend, outcome);
  };
  /** Whoever asked for a queued message hears that it stays with its person, and why. */
  const tellItStays = (ids: ComposerSendIds | undefined, why: string) => {
    if (ids !== undefined) tellSendOutcome(ids.messageId, { kind: "waits", why });
  };
  // This conversation's box is on screen: a Stop pressed anywhere gives its words back to it.
  useLayoutEffect(
    () =>
      openMessageBox(routeThreadRef, {
        draft: composerDraftTarget,
        prompt: promptRef,
        images: composerImagesRef,
        terminalContexts: composerTerminalContextsRef,
        show: (prompt) => showInBox(promptRef, composerRef, prompt, true),
      }),
    [
      composerDraftTarget,
      composerImagesRef,
      composerRef,
      composerTerminalContextsRef,
      promptRef,
      routeThreadRef,
    ],
  );
  const restoreQueuedMessagesToComposer = (messages: ReadonlyArray<QueuedComposerMessage>) =>
    restoreQueuedMessages(routeThreadRef, messages, composerDraftTarget);

  const clearVisibleComposerAfterSend = () => {
    if (!isShowingThisConversation()) return;
    showPrompt(draftNow()?.prompt ?? "", false);
  };

  const sendFeedback = async (
    route: Extract<SendRoute, { kind: "feedback" }>,
  ): Promise<ComposerSendEnd> => {
    feedbackUploadsInFlightRef.current.add(routeThreadKey);
    await submitCodexFeedback({
      submission: {
        id: newMessageId(),
        command: route.text,
        createdAt: new Date().toISOString(),
      },
      clearDraft: () => {
        clearComposerDraftContent(composerDraftTarget);
        clearVisibleComposerAfterSend();
      },
      onUpdate: (submission) => {
        setFeedbackSubmissionsByThreadKey((current) => {
          const existing = current[routeThreadKey] ?? [];
          const found = existing.some((entry) => entry.id === submission.id);
          return {
            ...current,
            [routeThreadKey]: found
              ? existing.map((entry) => (entry.id === submission.id ? submission : entry))
              : [...existing, submission],
          };
        });
      },
      upload: () =>
        uploadThreadFeedback({
          environmentId,
          input: {
            threadId: route.threadId,
            ...route.command,
          },
        }),
    }).finally(() => {
      feedbackUploadsInFlightRef.current.delete(routeThreadKey);
    });

    return declined("It went to Codex as feedback, not to the conversation.");
  };

  const refuseSend = (
    route: Extract<SendRoute, { kind: "refused" }>,
    composer: ChatComposerHandle | null,
    queuedMessage: QueuedComposerMessage | undefined,
  ): ComposerSendEnd => {
    const effect = route.effect;
    switch (effect?.kind) {
      case "warning":
        noticeDoor.add(
          noticeDoor.stacked({
            type: "warning",
            title: effect.title,
            description: effect.description,
          }),
        );
        break;
      case "advance-question":
        input.onAdvanceActivePendingUserInput();
        break;
      case "empty":
        if (effect.expiredTerminalContextCount > 0) {
          const toast = buildExpiredTerminalContextToastCopy(
            effect.expiredTerminalContextCount,
            "empty",
          );
          noticeDoor.add(noticeDoor.stacked({ type: "warning", ...toast }));
        }
        // An empty replay would block the queue on every boundary.
        if (queuedMessage && activeThreadKey) {
          useQueuedMessageStore.getState().remove(activeThreadKey, queuedMessage.id);
          settleSavedSend(queuedMessage.savedSend, "accepted");
        }
        break;
      case "thread-error":
        setThreadError(effect.threadId, route.why);
        break;
      case "provider-input":
        composer?.reportProviderInputValidation(route.why);
        // Cancel makes the failed replay editable without letting it retry at every boundary.
        if (queuedMessage && activeThreadKey) {
          const outcome = queuedSendOutcome({ kind: "too-long" }, 0);
          tellItStays(
            queuedMessage.sendIds,
            outcome.action === "hold" ? outcome.reason : route.why,
          );
          useQueuedMessageStore
            .getState()
            .holdAtFront(
              activeThreadKey,
              queuedMessage,
              outcome.action === "hold" ? outcome.reason : undefined,
            );
        }
        break;
    }
    return declined(route.why);
  };

  const onSend = async (
    e?: { preventDefault: () => void },
    submissionIntent: ComposerSubmissionIntent = "foreground",
    /** A queued message being sent now instead of the live composer draft. */
    queuedMessage?: QueuedComposerMessage,
    /** The ids a requested send carries, so clients making the same send make one command. */
    sendIds?: ComposerSendIds,
    /** The person's own send, or a queued message leaving by itself at a boundary. */
    sentBy: "person" | "queue" = "person",
  ): Promise<ComposerSendEnd> => {
    e?.preventDefault();
    const composer = composerRef.current;
    const route = sendRoute({
      prompt: promptRef.current,
      hasNonPromptContent: input.composerHasNonPromptContent,
      usageLimitsOffered: input.usageLimitsOffered,
      thread: input.activeThread,
      crew: input.crew,
      project: input.activeProject,
      composer: composer?.getSendContext(),
      queuedMessage,
      conversationBusy:
        isSendBusy ||
        input.conversationReading ||
        sendFlights.has(routeThreadKey) ||
        feedbackUploadsInFlightRef.current.has(routeThreadKey),
      pendingSend: input.pendingSend,
      environmentUnavailable: input.activeEnvironmentUnavailable,
      linkNoticeSpeaks: input.linkNoticeSpeaks,
      pendingQuestion: heldByQuestion(
        queuedMessage?.fromCall === true,
        input.pendingQuestion,
        input.questionStopsWork,
      ),
      mateName: input.pageMateName,
      admission: input.admission,
      isServerThread,
      phase: input.phase,
      followUps: input.followUps,
      sentBy,
    });
    switch (route.kind) {
      case "local-command":
        if (input.openUsageLimits()) {
          promptRef.current = "";
          setComposerDraftPrompt(composerDraftTarget, "");
          composerRef.current?.resetCursorState();
        }
        return declined(LOCAL_COMMAND);
      case "mcp":
        input.openConversationTools();
        promptRef.current = "";
        setComposerDraftPrompt(composerDraftTarget, "");
        composerRef.current?.resetCursorState();
        return declined(LOCAL_COMMAND);
      case "feedback":
        return sendFeedback(route);
      case "refused":
        return refuseSend(route, composer, queuedMessage);
      case "crew":
      case "queue":
      case "turn":
        composer?.reportProviderInputValidation(null);
        // Its person may leave while its pictures are read: the page's own hold on the Mate ends then.
        return whileMateHeld(() =>
          performSend(route, submissionIntent, queuedMessage, sendIds, sentBy),
        );
    }
  };

  const performSend = async (
    route: Extract<SendRoute, { kind: "queue" | "turn" | "crew" }>,
    submissionIntent: ComposerSubmissionIntent,
    queuedMessage: QueuedComposerMessage | undefined,
    sendIds: ComposerSendIds | undefined,
    sentBy: "person" | "queue",
  ): Promise<ComposerSendEnd> => {
    const {
      thread: activeThread,
      project: activeProject,
      promptTyped,
      trimmedPrompt: trimmed,
      forBoard,
      images: composerImagesSnapshot,
      files: composerFilesSnapshot,
      terminalContexts: composerTerminalContextsSnapshot,
      reviewComments: composerReviewCommentsSnapshot,
      expiredTerminalContextCount,
      outgoingText: outgoingMessageText,
      selectedModel: ctxSelectedModel,
    } = route.message;
    // One that goes again by itself goes with its own press's, not with what the composer shows now.
    const press: PressSettings = (sentBy === "queue" ? queuedMessage?.settings : undefined) ?? {
      picked: { modelSelection: route.message.modelSelection, runtimeMode: input.runtimeMode },
      shown: { modelSelection: activeThread.modelSelection, runtimeMode: activeThread.runtimeMode },
    };
    const { modelSelection: ctxSelectedModelSelection, runtimeMode } = leftSendSettings(
      press,
      activeThread,
    );
    const threadIdForSend = activeThread.id;
    // Every send knows its ids: one whose answer never came goes again with the same ones.
    const { ids, aimed } =
      queuedMessage === undefined
        ? composerSendIds({
            given: sendIds,
            aim: getComposerAim(routeThreadRef),
            mint: () => ({ commandId: newCommandId(), messageId: newMessageId() }),
          })
        : { ids: sendIds, aimed: undefined };
    const sendsBack = aimed === undefined ? undefined : getComposerAimBack(routeThreadRef);

    const accountStillOpen = captureAccountLifetime();
    const releaseSend = sendFlights.begin(routeThreadKey);
    if (releaseSend === null) return declined("Its conversation could not send yet.");
    const atPress = draftNow();
    let crewSending: ReturnType<typeof beginCrewSending> | undefined;
    try {
      // Every early return above leaves a queued message in the queue for a
      // later retry. From here on a failure hands it back held.
      if (queuedMessage) {
        // Marked in flight for both senders: the next message waits for this one.
        const taken = activeThreadKey ? beginQueuedSend(activeThreadKey, queuedMessage.id) : null;
        if (!taken) {
          return declined("It was already going out.");
        }
      }
      // Stop drains the queue. A queued send whose upload was still running at
      // that moment must not start a turn afterwards; it checks this before
      // dispatch and hands the message back to the composer instead.
      const drainGenerationAtTake = activeThreadKey ? drainGenerationOf(activeThreadKey) : 0;
      // A queued send always knows its ids: a retry after an interruption goes with the same ones.
      const attemptIds =
        queuedMessage === undefined
          ? ids
          : queuedSendAttemptIds({
              given: ids,
              message: queuedMessage,
              mint: () => ({ commandId: newCommandId(), messageId: newMessageId() }),
            });
      // A queued send that did not go goes back to the head of the queue: unheld
      // where it failed for a moment, for the drain to send again; held with its
      // reason where it was refused, which its bubble says — never the banner.
      // The messages behind it keep their order and wait; the composer is not
      // touched. The person retries from the bubble or edits with Cancel.
      const abortQueuedReplay = (
        failure: QueuedSendFailure,
        message: QueuedComposerMessage | undefined = queuedMessage,
      ) => {
        // Another account's page is open by now: none of these words are its own.
        if (!message || !activeThreadKey || !accountStillOpen()) return;
        settleQueuedSend(activeThreadKey, null);
        const store = useQueuedMessageStore.getState();
        // The crew's own resends are over by now: what is left unanswered is its person's to repeat.
        const outcome = queuedSendOutcome(failure, message.retries ?? 0, route.kind !== "crew");
        if (outcome.action === "drop") {
          store.remove(activeThreadKey, message.id);
          settleSavedSend(message.savedSend, "accepted");
          noticeDoor.add(noticeDoor.stacked({ type: "info", title: outcome.reason }));
        } else if (outcome.action === "requeue") {
          store.requeueAtFront(
            activeThreadKey,
            attemptIds === undefined
              ? message
              : { ...message, sendIds: attemptIds, settings: press },
          );
        } else {
          store.holdAtFront(
            activeThreadKey,
            { ...message, settings: press },
            outcome.reason,
            outcome.unanswered === true ? attemptIds : undefined,
            outcome.againInMs === undefined ? undefined : Date.now() + outcome.againInMs,
          );
          settleSavedSend(message.savedSend, "failed");
        }
        // Whoever asked for it hears that it stays; one that goes again is told once it went.
        const stays = queuedSendStays(outcome);
        if (stays !== null) tellItStays(attemptIds, stays);
      };
      /** A live send that failed: its words go where `settleFailedSend` says, and show there. */
      const takeBackLiveSend = (
        message: Parameters<typeof settleFailedSend>[0]["message"],
        reason: string,
        conversation = routeThreadRef,
        unsure = false,
      ) => {
        const stands = settleFailedSend({
          ...{ draft: routeThreadRef, conversation, message, reason },
          unanswered: unsure ? attemptIds : undefined,
        });
        // Its person went on before it was refused: said here alone, they would believe it went.
        if (!isShowingThisConversation())
          tellSendStayed({
            title: stayedTitle(input.pageMateName ?? "the Mate", unsure),
            why: reason,
            place: stands === "composer" ? "composer" : "conversation",
            open: () => input.openThread(conversation),
          });
        if (stands === "composer" && isShowingThisConversation()) {
          composerImagesRef.current = message.images;
          composerTerminalContextsRef.current = composerTerminalContextsSnapshot;
          showPrompt(promptTyped, true);
          // The words that did not go stand selected once they are back: Enter sends them again,
          // and what the person types replaces them, never joins them.
          requestAnimationFrame(() => composerRef.current?.selectAll());
        }
        return stands;
      };
      const messageIdForSend = attemptIds?.messageId ?? newMessageId();
      const showCrewSending = () => {
        if (route.kind !== "crew") return;
        crewSending = beginCrewSending(routeThreadRef, {
          messageId: messageIdForSend,
          text: route.command.text,
          images: composerImagesSnapshot,
          files: composerFilesSnapshot,
          drawn: activeThread.messages,
        });
      };
      // Out of the queue already: its bubble is gone while its files upload again.
      if (queuedMessage) showCrewSending();
      /** The composer's message as one of its own, to wait in the conversation. */
      const ownMessage = () => ({
        id: messageIdForSend,
        savedSend: messageIdForSend,
        prompt: promptTyped,
        images: composerImagesSnapshot.map(cloneComposerImageForRetry),
        files: composerFilesSnapshot,
        terminalContexts: composerTerminalContextsSnapshot,
        reviewComments: composerReviewCommentsSnapshot,
        ...(attemptIds?.about === undefined ? {} : { about: attemptIds.about }),
        ...(sendsBack === undefined ? {} : { sendsBack }),
        submissionIntent,
        createdAt: new Date().toISOString(),
      });
      /** The words leave the composer saved, so a refusal or a reload still has them. */
      const saveAndClearComposer = (
        savedPictures: Awaited<ReturnType<typeof storablePictures>>,
      ) => {
        clearComposerDraftContent(
          composerDraftTarget,
          savedSendOf(route.message, messageIdForSend, savedPictures, {
            about: attemptIds?.about,
            sendsBack,
          }),
          atPress ?? undefined,
        );
        clearVisibleComposerAfterSend();
      };
      const storablePictures = () =>
        !queuedMessage && composerImagesSnapshot.length > 0
          ? persistableImageAttachments(
              composerImagesSnapshot,
              draftNow()?.persistedAttachments ?? [],
              readComposerFileDataUrl,
            )
          : [];
      if (composerImagesSnapshot.length > 0 || composerFilesSnapshot.length > 0) {
        for (const image of composerImagesSnapshot) {
          startAttachmentUpload({ environmentId, image });
        }
        for (const file of composerFilesSnapshot) {
          startFileUpload({ environmentId, file });
        }
        await awaitAttachmentUploads([
          ...composerImagesSnapshot.map((image) => image.id),
          ...composerFilesSnapshot.map((file) => file.id),
        ]);
        const step = sendStepAfterUploads({
          uploaded: getUploadedAttachments({
            environmentId,
            images: composerImagesSnapshot,
            files: composerFilesSnapshot,
          }),
          queued: queuedMessage !== undefined,
        });
        if (step.action !== "send") {
          if (step.action === "abort-queued") abortQueuedReplay(step.failure);
          else setThreadError(threadIdForSend, step.message);
          return declined(step.action === "abort-queued" ? UPLOAD_UNFINISHED : step.message);
        }
      }
      if (
        queuedMessage &&
        activeThreadKey &&
        drainGenerationOf(activeThreadKey) !== drainGenerationAtTake
      ) {
        settleQueuedSend(activeThreadKey, null);
        restoreQueuedMessagesToComposer([queuedMessage]);
        return declined("Stop sent it back to the composer.");
      }

      const savedAs = queuedMessage?.savedSend;
      if (queuedMessage && savedAs !== undefined && savedAs !== messageIdForSend) {
        renameComposerSend(routeThreadRef, savedAs, messageIdForSend);
        queuedMessage = { ...queuedMessage, savedSend: messageIdForSend };
      }

      // A crewmate's chat never starts a turn of its own (`crewComposerSend.ts`):
      // the crew engine opens the task, admits the turn against the crewmate's
      // login and writes the message into this thread. So no title, no turn
      // settings — the crewmate's *Runs on* owns model and effort — and its row
      // here is one no message id reconciles (`crewSending.ts`).
      if (route.kind === "crew") {
        const crewAttachments = getUploadedAttachments({
          environmentId,
          images: composerImagesSnapshot,
          files: composerFilesSnapshot,
        });
        const step = sendStepAfterUploads({
          uploaded: crewAttachments,
          queued: queuedMessage !== undefined,
        });
        if (step.action !== "send") {
          if (step.action === "abort-queued") abortQueuedReplay(step.failure);
          else setThreadError(threadIdForSend, step.message);
          return declined(step.action === "abort-queued" ? UPLOAD_UNFINISHED : step.message);
        }
        setThreadError(threadIdForSend, null);
        if (!queuedMessage) {
          const savedPictures = await storablePictures();
          if (!accountStillOpen()) return declined(SEND_INTERRUPTED);
          showCrewSending();
          saveAndClearComposer(savedPictures);
        }
        input.followSentMessage(sentBy);
        const crewResult = await sendCrewCommand({
          environmentId,
          input: {
            ...route.command,
            attachments: crewAttachments ?? [],
            pressId: messageIdForSend,
          },
        });
        if (crewResult._tag === "Success") {
          crewSending?.taken();
          if (queuedMessage && activeThreadKey) settleQueuedSend(activeThreadKey, null);
          settleSavedSend(queuedMessage ? queuedMessage.savedSend : messageIdForSend, "accepted");
          releaseAttachmentUploads(composerImagesSnapshot);
          releaseAttachmentUploads(composerFilesSnapshot);
        } else {
          const interrupted = isAtomCommandInterrupted(crewResult);
          const { why: crewWhy, unsure } = crewSendFailure({
            interrupted,
            cause: squashAtomCommandFailure(crewResult),
          });
          if (queuedMessage) {
            abortQueuedReplay(
              interrupted
                ? { kind: "interrupted" }
                : { kind: "error", error: squashAtomCommandFailure(crewResult) },
            );
          } else if (
            accountStillOpen() &&
            takeBackLiveSend(ownMessage(), crewWhy, routeThreadRef, unsure) === "composer"
          )
            setThreadError(threadIdForSend, crewWhy);
          return declined(crewWhy);
        }
        if (attemptIds !== undefined) tellSendOutcome(attemptIds.messageId, { kind: "sent" });
        return "sent";
      }

      // Finish the same per-file reads the editor started before its image effect unmounts.
      const savedPictures = await storablePictures();
      const resolvedSubmissionIntent =
        submissionIntent === "background" && isLocalDraftThread ? "background" : "foreground";
      const dockStarted = input.dockDraftHero(resolvedSubmissionIntent);
      if (dockStarted !== undefined) await dockStarted;
      const messageCreatedAt = new Date().toISOString();
      if (!queuedMessage) {
        if (!accountStillOpen()) {
          return declined(SEND_INTERRUPTED);
        }
        saveAndClearComposer(savedPictures);
      }

      beginLocalDispatch({ submissionIntent: resolvedSubmissionIntent });

      const turnAttachmentsPromise = Promise.resolve().then(() => {
        const uploaded = getUploadedAttachments({
          environmentId,
          images: composerImagesSnapshot,
          files: composerFilesSnapshot,
        });
        if (uploaded === null) throw new Error(UPLOAD_UNFINISHED);
        return uploaded;
      });
      const optimisticAttachments = [
        ...optimisticFileAttachments(composerFilesSnapshot),
        ...optimisticPictureAttachments(composerImagesSnapshot),
      ];
      input.followSentMessage(sentBy, { thread: activeThread, messageId: messageIdForSend });
      setOptimisticUserMessages((existing) => [
        ...existing,
        {
          id: messageIdForSend,
          role: "user",
          text: outgoingMessageText,
          ...(optimisticAttachments.length > 0 ? { attachments: optimisticAttachments } : {}),
          ...(forBoard ? { forBoard: true as const } : {}),
          ...(attemptIds?.fromCall === true ? { fromCall: true as const } : {}),
          ...(attemptIds?.about === undefined ? {} : { about: attemptIds.about }),
          // Waiting behind the run at work, it says so from its first frame: its run is next.
          ...((
            route.kind === "queue"
              ? input.sendWaiting.queued
              : composerImagesSnapshot.length + composerFilesSnapshot.length > 0
                ? input.sendWaiting.withFiles
                : input.sendWaiting.plain
          )
            ? { queued: true as const }
            : {}),
          turnId: null,
          createdAt: messageCreatedAt,
          updatedAt: messageCreatedAt,
          streaming: false,
        },
      ]);
      setThreadError(threadIdForSend, null);
      if (expiredTerminalContextCount > 0) {
        const toastCopy = buildExpiredTerminalContextToastCopy(
          expiredTerminalContextCount,
          "omitted",
        );
        noticeDoor.add(
          noticeDoor.stacked({
            type: "warning",
            title: toastCopy.title,
            description: toastCopy.description,
          }),
        );
      }
      // The menu's row says what went until the conversation does (`sentAsk.ts`).
      const sentAsk = turnSendAsk({
        trimmedPrompt: trimmed,
        messageId: messageIdForSend,
        threadId: threadIdForSend,
        at: messageCreatedAt,
        fromPanel: attemptIds?.fromPanel === true,
      });
      if (sentAsk !== null) sendTurnReceipts?.requested(environmentId, sentAsk);
      const title = sendTitle(route.message);
      const threadCreateModelSelection = createModelSelection(
        ctxSelectedModelSelection.instanceId,
        ctxSelectedModel || activeProjectDefaultModelSelection?.model || DEFAULT_MODEL,
        ctxSelectedModelSelection.options,
      );

      // The failed send restores the draft or settles the queue it took the message from.
      const failTurn = (
        failure: Extract<AtomCommandResult<unknown, unknown>, { _tag: "Failure" }>,
        stage: "prepare" | "start",
      ): ComposerSendEnd => {
        const failureError = squashAtomCommandFailure(failure);
        const interrupted = isAtomCommandInterrupted(failure);
        const failureWhy = interrupted ? SEND_INTERRUPTED : failureWords(failureError, SEND_FAILED);
        sendTurnReceipts?.failed(environmentId, messageIdForSend, stage === "start");
        // A send whose answer never came may have reached the Mate: back in the composer it would
        // read as unsent, and the person's next press would land it twice. It waits in the
        // conversation and goes again by itself, with its own ids.
        const queuedFailure: QueuedSendFailure = interrupted
          ? { kind: "interrupted" }
          : { kind: "error", error: failureError };
        const goesAgain =
          !queuedMessage &&
          activeThreadKey !== null &&
          accountStillOpen() &&
          queuedSendOutcome(queuedFailure, 0).action === "requeue";
        // The message stands in the composer or in the queue from here, never also as one sent.
        setOptimisticUserMessages((existing) => {
          const removed = existing.filter((message) => message.id === messageIdForSend);
          for (const message of removed) {
            revokeUserMessagePreviewUrls(message);
          }
          return removed.length === 0
            ? existing
            : existing.filter((message) => message.id !== messageIdForSend);
        });
        // The optimistic row's preview URLs were just revoked, so the images
        // need fresh ones before the row can show them again.
        if (queuedMessage) {
          abortQueuedReplay(queuedFailure, {
            ...queuedMessage,
            images: queuedMessage.images.map(cloneComposerImageForRetry),
          });
        } else if (accountStillOpen()) {
          const { notes, vaultChanges } = turnContextFor(outgoingMessageText, forBoard);
          const message: Parameters<typeof settleFailedSend>[0]["message"] = {
            ...ownMessage(),
            agentNotes: notes,
            vaultChanges,
            ...(attemptIds?.fromCall === true ? { fromCall: true as const } : {}),
            submissionIntent: resolvedSubmissionIntent,
            createdAt: messageCreatedAt,
          };
          if (goesAgain) {
            abortQueuedReplay(queuedFailure, message);
          } else {
            const failedDraftSession =
              !interrupted &&
              isLocalDraftThread &&
              draftId &&
              wasBootstrapThreadDeleted(failureError)
                ? getDraftSession(draftId)
                : null;
            // The conversation this first message opened is gone: its draft goes on under a new one,
            // and the message with it.
            const nextThreadId =
              failedDraftSession?.threadId === threadIdForSend ? newThreadId() : threadIdForSend;
            const stands = takeBackLiveSend(message, failureWhy, {
              ...routeThreadRef,
              threadId: nextThreadId,
            });
            if (draftId && failedDraftSession && nextThreadId !== threadIdForSend) {
              setLogicalProjectDraftThreadId(
                failedDraftSession.logicalProjectKey,
                scopeProjectRef(failedDraftSession.environmentId, failedDraftSession.projectId),
                draftId,
                { threadId: nextThreadId, createdAt: new Date().toISOString() },
              );
            }
            // A waiting message's bubble says why it waits; signing the agent in is asked for above
            // the composer wherever the words stand.
            const agentAdmission = isDispatchCommandError(failureError)
              ? failureError.agentAdmission
              : undefined;
            if (!interrupted && (stands === "composer" || agentAdmission !== undefined))
              setThreadError(threadIdForSend, failureWhy, agentAdmission);
          }
        }
        input.undockDraftHero();
        resetLocalDispatch();
        return goesAgain ? "goes-again" : declined(failureWhy);
      };

      // Settings and attachments must both settle before dispatch.
      const settingsResult = isServerThread
        ? await persistThreadSettingsForNextTurn({
            threadId: threadIdForSend,
            createdAt: messageCreatedAt,
            ...(ctxSelectedModel ? { modelSelection: ctxSelectedModelSelection } : {}),
            runtimeMode,
          })
        : undefined;
      const turnAttachmentsResult = await settlePromise(() => turnAttachmentsPromise);
      if (settingsResult?._tag === "Failure") return failTurn(settingsResult, "prepare");
      if (turnAttachmentsResult._tag === "Failure")
        return failTurn(turnAttachmentsResult, "prepare");

      const bootstrap = isLocalDraftThread
        ? opensConversation(
            { ...activeThread, projectId: activeProject.id, branch: activeThreadBranch },
            { title, modelSelection: threadCreateModelSelection, runtimeMode },
          )
        : undefined;
      beginLocalDispatch();
      const backgroundThreadRef =
        resolvedSubmissionIntent === "background"
          ? scopeThreadRef(activeThread.environmentId, threadIdForSend)
          : null;
      if (backgroundThreadRef) {
        beginBackgroundDraftSubmissionByRef(backgroundThreadRef);
      }
      // A call's message begins in the queue, so nobody has read what it is told with yet.
      const sendContext =
        queuedMessage === undefined ||
        (queuedMessage.fromCall === true && queuedMessage.agentNotes === undefined)
          ? turnContextFor(outgoingMessageText, forBoard)
          : null;
      // Filled to the bound in one place, a Put on board's note first; nothing is added after.
      const turnAgentNotes =
        sendContext === null ? (queuedMessage?.agentNotes ?? []) : sendContext.notes;
      const toldVault =
        turnAgentNotes.length > 0
          ? sendContext === null
            ? (queuedMessage?.vaultChanges ?? [])
            : sendContext.vaultChanges
          : [];
      if (queuedMessage && activeThreadKey) {
        settleQueuedSend(activeThreadKey, createLocalDispatchSnapshot(activeThread));
      }
      // Past a minute without the Mate's answer the message says it has none yet, and the send
      // goes on waiting: it is never cut short or sent again under a new id.
      const markUnconfirmed = (unconfirmed: boolean) =>
        setOptimisticUserMessages((existing) =>
          existing.some(
            (message) =>
              message.id === messageIdForSend && (message.unconfirmed === true) !== unconfirmed,
          )
            ? existing.map((message) =>
                message.id !== messageIdForSend
                  ? message
                  : unconfirmed
                    ? { ...message, unconfirmed: true as const }
                    : { ...message, unconfirmed: undefined },
              )
            : existing,
        );
      const unconfirmedTimer = window.setTimeout(
        () => markUnconfirmed(true),
        UNCONFIRMED_SEND_AFTER_MS,
      );
      keyComposerSend(
        routeThreadRef,
        messageIdForSend,
        turnMessageKey({
          text: outgoingMessageText,
          attachments: turnAttachmentsResult.value,
          about: attemptIds?.about,
        }),
      );
      const startResult = await startThreadTurn({
        environmentId,
        input: {
          ...(attemptIds === undefined ? {} : { commandId: attemptIds.commandId }),
          threadId: threadIdForSend,
          message: {
            messageId: messageIdForSend,
            role: "user",
            text: outgoingMessageText,
            attachments: turnAttachmentsResult.value,
          },
          modelSelection: ctxSelectedModelSelection,
          titleSeed: title,
          // What the Mate has not been told, placed in front of the text for
          // the provider only: the stored message stays what was typed. A
          // slash command carries none.
          ...(turnAgentNotes.length > 0 ? { agentNotes: turnAgentNotes } : {}),
          runtimeMode,
          // What the person changed at submission goes with the message (`engineStartTurn`).
          ...(settingsResult?.value === undefined ? {} : { changed: settingsResult.value }),
          interactionMode: DEFAULT_INTERACTION_MODE,
          ...(bootstrap ? { bootstrap } : {}),
          // A page's ask never names the conversation (`ComposerSendIds.fromPanel`).
          ...(attemptIds?.fromPanel === true ? { fromPanel: true as const } : {}),
          ...(forBoard ? { forBoard: true as const } : {}),
          ...(attemptIds?.fromCall === true ? { fromCall: true as const } : {}),
          ...(attemptIds?.about === undefined ? {} : { about: attemptIds.about }),
          ...(attemptIds?.continues === undefined ? {} : { continues: attemptIds.continues }),
          ...(route.kind === "queue" ? { queued: true as const } : {}),
          createdAt: messageCreatedAt,
        },
      }).finally(() => window.clearTimeout(unconfirmedTimer));
      markUnconfirmed(false);
      if (startResult._tag === "Failure") {
        if (backgroundThreadRef) clearBackgroundDraftSubmissionByRef(backgroundThreadRef);
        return failTurn(startResult, "start");
      }

      // Gone with its turn: a send that failed went back to the composer still aimed.
      landAim(
        routeThreadRef,
        {
          savedSend: queuedMessage ? queuedMessage.savedSend : messageIdForSend,
          about: attemptIds?.about,
          sendsBack: queuedMessage === undefined ? sendsBack : queuedMessage.sendsBack,
        },
        sendBack,
      );
      // The conversation has the pick; its page, where it is open, lets go of it once it shows it.
      if (!isShowingThisConversation()) settleRuntimeMode(composerDraftTarget, runtimeMode);
      input.onTurnContextTold(turnAgentNotes, toldVault);
      // The turn is under way and will spend quota, so that thread's limits
      // snapshot is stale. Uploads may have outlasted a navigation, so only
      // the sending thread's panel clears.
      clearUsageLimitsFor(routeThreadKey);
      releaseAttachmentUploads(composerImagesSnapshot);
      releaseAttachmentUploads(composerFilesSnapshot);
      if (backgroundThreadRef) {
        markPromotedDraftThreadByRef(backgroundThreadRef);
        try {
          const nextDraft = await handleNewThread(
            scopeProjectRef(activeProject.environmentId, activeProject.id),
            { branch: activeThreadBranch, worktreePath: null },
          );
          if (nextDraft) {
            finalizePromotedDraftThreadByRef(backgroundThreadRef);
            noticeDoor.add(
              noticeDoor.stacked({
                type: "success",
                title: "Started in background",
                timeout: 5_000,
                actionProps: {
                  children: "Open",
                  onClick: () => input.openThread(backgroundThreadRef),
                },
              }),
            );
          } else {
            clearBackgroundDraftSubmissionByRef(backgroundThreadRef);
          }
        } catch (error) {
          clearBackgroundDraftSubmissionByRef(backgroundThreadRef);
          resetLocalDispatch();
          noticeDoor.add(
            noticeDoor.stacked({
              type: "warning",
              title: "Task started in the background",
              description:
                error instanceof Error
                  ? `Could not open a fresh composer: ${error.message}`
                  : "Could not open a fresh composer.",
            }),
          );
        }
      }

      // The head its conversation took it at: its row says it once it gets there (`sentAsk`).
      sendTurnReceipts?.accepted(environmentId, messageIdForSend, startResult.value.sequence);
      // A queued request's asker hears here, as its message leaves the queue with its turn.
      tellSendOutcome(messageIdForSend, { kind: "sent" });
      input.onTurnAccepted(messageIdForSend);
      return "sent";
    } finally {
      crewSending?.end();
      releaseSend();
    }
  };

  // A requested send waits for the mounted composer's readiness, and for the pictures and files
  // of words taken back while they are read: once one lands, the words it asked for are no
  // longer the draft's, so it is taken over, not sent with that draft's aim. The hook reads the
  // latest callback at dispatch, after the request's prompt has been written and rendered.
  const wordsComingBack = useWordsBackReading(composerDraftTarget);
  const requestedSendReady =
    composerSendable &&
    input.admission.canSend &&
    !input.sendInFlight &&
    !input.pendingSend &&
    !input.feedbackUploading &&
    !isSendBusy &&
    !input.conversationReading &&
    !input.activeEnvironmentUnavailable &&
    !input.pendingQuestion &&
    !wordsComingBack;
  useComposerSendRequests({
    target: activeThread === undefined ? null : composerDraftTarget,
    targetKey: activeThread === undefined ? null : routeThreadKey,
    admits: composerAdmits(input.admission, input.readOnlyNotice),
    ready: requestedSendReady,
    write: (prompt) => {
      promptRef.current = prompt;
      setComposerDraftPrompt(composerDraftTarget, prompt);
    },
    send: async (ids) => {
      if (
        !activeThread ||
        !requestedSendReady ||
        sendFlights.has(routeThreadKey) ||
        feedbackUploadsInFlightRef.current.has(routeThreadKey) ||
        composerRef.current?.getSendContext().providerAvailable !== true
      ) {
        return { kind: "not-ready" };
      }
      const end = await onSend(undefined, "foreground", undefined, ids);
      return typeof end === "string" ? { kind: end } : { kind: "waits", why: end.declined };
    },
  });
  return { onSend, onCompactContext, setComposerSendable, restoreQueuedMessagesToComposer };
}
