/**
 * What goes to a conversation nobody looks at: a message its Mate never answered, again
 * (`LeftQueuedSend`), and one send whose person left its conversation before the composer could make it, on its way from the
 * app's layout: the draft goes as the composer would have sent it (`sendRoute`, `savedSendOf`), and
 * a refusal puts the words back and says why (`settleFailedSend`). `leftSendStep` decides.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  agentAdmission,
  isZeropsInstanceRunnable,
  resolveZeropsProviderAvailability,
} from "@t3tools/client-runtime/data";
import {
  parseScopedThreadKey,
  scopedThreadKey,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { turnMessageKey } from "@t3tools/client-runtime/data";
import { mateRow } from "@t3tools/client-runtime/data/projections/mate";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { failureWords } from "@t3tools/shared/failureWords";
import { createModelSelection } from "@t3tools/shared/model";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef } from "react";

import { DraftId } from "../../composerDraftId";
import {
  deriveEffectiveComposerModelState,
  markPromotedDraftThreadByRef,
  persistableImageAttachments,
  resolveComposerDraftKey,
  useComposerDraftStore,
  type ComposerSendIds,
  type ComposerThreadDraftState,
  type ComposerThreadTarget,
} from "../../composerDraftStore";
import { takeHeldSend, usePicturesBeingRead, type HeldSend } from "../../composerHeldSends";
import { sentIn, useWordsBackReading } from "../../composerWordsBack";
import { useEnvironmentSettings } from "../../hooks/useSettings";
import {
  attachmentUploadKeys,
  getUploadedAttachments,
  releaseAttachmentUploads,
  startAttachmentUpload,
  startFileUpload,
  useAttachmentUploadStore,
} from "../../lib/attachmentUploadQueue";
import { attachmentUploadBlockReason } from "../../lib/attachmentUploadState";
import { tellSendOutcome } from "../../hooks/useComposerSendRequests";
import {
  cloneComposerImageForRetry,
  createLocalDispatchSnapshot,
  queuedSendAwaitsServer,
  queuedSendOutcome,
  queuedSendStays,
  resolveComposerProviderSelection,
} from "../ChatView.logic";
import { pictureCopyGoes, picturesBlockReason, picturesFailed } from "../../lib/composerPictures";
import { noticeDoor } from "../../lib/notices";
import { newCommandId, newMessageId } from "../../lib/utils";
import {
  beginQueuedSend,
  queuedSendAttemptIds,
  settleQueuedSend,
  useQueuedMessageStore,
  type QueuedComposerMessage,
} from "../../queuedMessageStore";
import {
  applyProviderInstanceSettings,
  deriveProviderInstanceEntries,
  NO_PROVIDER_MODEL_SELECTION,
  sortProviderInstanceEntries,
} from "../../providerInstances";
import { derivePhase } from "../../session-logic";
import { useProject, useServerConfigs, useThread } from "../../state/entities";
import { useEnvironmentQuery } from "../../state/query";
import { usePreparedConnection } from "../../state/session";
import { environmentShell } from "../../state/shell";
import { threadEnvironment } from "../../state/threads";
import { buildThreadRouteParams } from "../../threadRoutes";
import { automatedMateEntries } from "../../zerops/automatedMate.logic";
import { useMateCommand, useWhileMateHeld } from "../../zerops/accountEnvironments";
import { useAccountOrgId, useProjection } from "../../zerops/accountData";
import { captureAccountLifetime } from "../../zerops/accountLifetime";
import { crewCommands } from "../../zerops/crew/crewCommands";
import { crewSendFailure } from "../../zerops/crew/useCrewCommand";
import { mateMentionNotes, useMentionableMates } from "../../zerops/mateMentions";
import { NO_MATE_ROW } from "../../zerops/mateRowFallback";
import { useSendTurnReceipts } from "../../zerops/sentAsk";
import { useSendBack } from "../../zerops/sendBack";
import { stayedTitle, tellSendStayed } from "../../zerops/sendStayed";
import { useMateSignIn } from "../../zerops/useMateSignIn";
import { useMateStandUp } from "../../zerops/useMateStandUp";
import { useMateWrite } from "../../zerops/useMateWrite";
import { useSecondsNowMs } from "../../zerops/useNowMs";
import { useZeropsMate } from "../../zerops/useZeropsMates";
import { useZeropsAgentAuth } from "../../zerops/useZeropsFeeds";
import { getComposerPromptInjectionState, getComposerProviderState } from "./composerProviderState";
import { beginCrewSending } from "./crewSending";
import { readComposerFileDataUrl } from "./usePersistedDraftImages";
import {
  composerSendIds,
  conversationStillRead,
  heldByQuestion,
  queuedSentBy,
  savedSendOf,
  sendRoute,
  type SendRoute,
} from "./conversationSend.logic";
import {
  LEFT_SEND_WHY,
  leftQueuedStep,
  leftQueuedTurn,
  leftSendComposer,
  leftSendSettings,
  leftSendStep,
  newConversationHere,
  type PressSettings,
} from "./leftSend.logic";
import { landAim, letGoOfSent, settleFailedSend } from "./savedSendRecovery";
import { useConversationAccess } from "./useConversationAccess";

interface LeftSendProps {
  /** The key its draft stands under: its conversation's, or a new conversation's own. */
  readonly draftKey: string;
  readonly held: HeldSend;
}

export default function LeftSend({ draftKey, held }: LeftSendProps) {
  const target = parseScopedThreadKey(draftKey) ?? DraftId.make(draftKey);
  const draft = useComposerDraftStore((store) =>
    typeof target === "string" ? store.getDraftSession(target) : null,
  );
  const threadRef =
    typeof target === "string"
      ? draft && scopeThreadRef(draft.environmentId, draft.threadId)
      : target;
  const navigate = useNavigate();
  useEffect(() => {
    if (typeof target !== "string" || draft !== null || takeHeldSend(target) === null) return;
    tellSendStayed({
      title: "Your message is not sent",
      why: LEFT_SEND_WHY.late,
      open: () => void navigate({ to: "/draft/$draftId", params: { draftId: target } }),
    });
  }, [draft, navigate, target]);
  return threadRef === null ? null : (
    <LeftSendTo held={held} threadRef={threadRef} target={target} />
  );
}

/**
 * A conversation nobody looks at, read as its page reads it, so a message goes to it from here.
 */
function useLeftConversation(
  threadRef: ScopedThreadRef,
  press: PressSettings | undefined,
  heldDraft?: ComposerThreadDraftState | null,
) {
  const { environmentId, threadId } = threadRef;
  const mate = useZeropsMate(environmentId);
  const mateName = mate.kind === "mate" ? mate.mate.name : "the Mate";
  const write = useMateWrite(environmentId, threadId, mateName);
  const { shell, requests, contextFor, told } = write;
  const crew = shell?.crew ?? null;
  const name = crew === null ? mateName : (shell?.title ?? mateName);
  const config = useServerConfigs().get(environmentId);
  const settings = useEnvironmentSettings(environmentId);
  // Read while it is held here, as its page reads it: a Mate nobody looks at lists no projects.
  const environment = useEnvironmentQuery(environmentShell.stateAtom(environmentId)).data;
  const projectsRead = environment?.snapshot._tag === "Some";
  const threadsListed = useAtomValue(environmentShell.threadsListedAtom(environmentId));
  const listRead = environment?.status === "live" && threadsListed;
  const draft = useComposerDraftStore((store) => store.getDraftSessionByRef(threadRef));
  const stands = useThread(threadRef, { waitForShell: true });
  const projectId = stands?.projectId ?? draft?.projectId;
  const project = useProject(projectId === undefined ? null : { environmentId, projectId });
  // Where its attachments upload to, kept read as its page keeps it: an upload reads it once.
  usePreparedConnection(environmentId);
  const { access, readOnly } = useConversationAccess(environmentId, mate);
  // A Mate named with `@` that works on this application is told as this Mate's colleague on it.
  const orgId = useAccountOrgId();
  const row = useProjection(
    mateRow,
    orgId === null || mate.kind !== "mate" || mate.mate.projectId === undefined
      ? null
      : { orgId, projectId: mate.mate.projectId },
    NO_MATE_ROW,
  );
  const ownAppId = row.application?.id;
  const composer = draft && !shell && !press ? heldDraft : null;
  const agentAuth = useZeropsAgentAuth(composer ? environmentId : null);
  const mateSignIn = useMateSignIn(
    composer && mate.kind === "mate" ? mate.mate.projectId : undefined,
  );
  const { holdsComposer } = useMateStandUp({
    environmentId: composer ? environmentId : null,
    threadRef: null,
    messageCount: 0,
    runs: [],
    live: listRead,
  });
  const defaultModel = project?.defaultModelSelection ?? settings.defaultModelSelection;
  const fallback = useMemo(() => {
    if (!composer || !draft || !config) return undefined;
    const entries = automatedMateEntries(
      sortProviderInstanceEntries(
        applyProviderInstanceSettings(deriveProviderInstanceEntries(config.providers), settings),
      ),
      row.automated,
    );
    const availability = resolveZeropsProviderAvailability({
      entries,
      agentAuth,
      viewerSubject: access.viewerSubject,
    });
    const { selectedProviderEntry: entry } = resolveComposerProviderSelection({
      entries,
      candidateInstanceIds: [composer.activeProvider, defaultModel?.instanceId],
      threadDriver: null,
      zerops: {
        available: availability !== undefined,
        isAgentRunnable: (id) => isZeropsInstanceRunnable(availability, id),
      },
    });
    const runtimeMode = composer.runtimeMode ?? draft.runtimeMode;
    if (!entry)
      return {
        modelSelection: NO_PROVIDER_MODEL_SELECTION,
        runtimeMode,
        instanceId: defaultModel?.instanceId ?? composer.activeProvider ?? entries[0]?.instanceId,
      };
    const { instanceId, driverKind } = entry;
    const { selectedModel, modelOptions } = deriveEffectiveComposerModelState({
      draft: composer,
      providers: config.providers,
      selectedProvider: driverKind,
      selectedInstanceId: instanceId,
      threadStarted: false,
      threadModelSelection: defaultModel,
      projectModelSelection: defaultModel,
      settings,
    });
    const { modelOptionsForDispatch } = getComposerProviderState({
      provider: driverKind,
      model: selectedModel,
      models: entry.models,
      promptInjectionState: getComposerPromptInjectionState(composer.prompt),
      modelOptions: modelOptions?.[instanceId],
    });
    return {
      modelSelection: createModelSelection(instanceId, selectedModel, modelOptionsForDispatch),
      runtimeMode,
      instanceId,
    };
  }, [
    access.viewerSubject,
    agentAuth,
    composer,
    config,
    defaultModel,
    draft,
    row.automated,
    settings,
  ]);
  const admission =
    fallback && config
      ? agentAdmission({
          ...access,
          instanceId: fallback.instanceId,
          read: agentAuth,
          providers: config.providers,
          automated: row.automated,
          mateSignIn,
          standUpHolds: holdsComposer,
        })
      : undefined;
  const opens = useMemo(
    () =>
      newConversationHere({
        draft,
        press,
        fallback,
        sendWaits: admission?.sendWaits,
        listRead,
        listed: shell !== undefined,
      }) ?? undefined,
    [admission?.sendWaits, draft, fallback, listRead, press, shell],
  );
  const thread = stands ?? opens ?? null;
  const live = opens !== undefined || write.live;
  const mentionable = useMentionableMates(
    mate.kind === "mate" ? mate.mate.projectId : undefined,
    crew === null,
    environmentId,
  );
  const nowMs = useSecondsNowMs(true);
  const navigate = useNavigate();
  const receipts = useSendTurnReceipts();
  const whileHeld = useWhileMateHeld(environmentId);
  const startTurn = useMateCommand(threadEnvironment.startTurn, { reportFailure: false });
  const stays = (why: string, place: "composer" | "conversation" = "composer", unsure = false) =>
    tellSendStayed({
      title: stayedTitle(name, unsure),
      why,
      place,
      open: () => {
        // One its Mate does not have yet opens where it was begun.
        const key = resolveComposerDraftKey(useComposerDraftStore.getState(), threadRef);
        if (key !== null && parseScopedThreadKey(key) === null)
          return void navigate({ to: "/draft/$draftId", params: { draftId: DraftId.make(key) } });
        void navigate({
          to: "/$environmentId/$threadId",
          params: buildThreadRouteParams(threadRef),
        });
      },
    });
  const stillRead =
    !live ||
    thread === null ||
    (shell === undefined && opens === undefined) ||
    config === undefined ||
    conversationStillRead({ messagesLoading: false, projectKnown: project !== null, projectsRead });
  /** Where its composer would send `content`; null while something it needs is not read. */
  const routeOf = (
    content: Parameters<typeof leftSendComposer>[0],
    chosen: ReturnType<typeof leftSendSettings> | null,
    hasNonPromptContent: boolean,
    queuedMessage?: QueuedComposerMessage,
  ): SendRoute | null =>
    stillRead || chosen === null
      ? null
      : sendRoute({
          prompt: content.prompt,
          hasNonPromptContent,
          usageLimitsOffered: true,
          thread,
          crew: shell?.crew,
          project,
          composer: leftSendComposer(content, chosen.modelSelection, config.providers),
          queuedMessage,
          conversationBusy: false,
          pendingSend: false,
          environmentUnavailable: false,
          linkNoticeSpeaks: true,
          pendingQuestion: queuedMessage === undefined && requests.userInputs.length > 0,
          mateName: name,
          admission: admission ?? {
            canSend: !readOnly,
            sendBlockReason: LEFT_SEND_WHY["read-only"],
          },
          isServerThread: opens === undefined,
          phase: derivePhase(thread.session),
          followUps: settings.followUps,
          sentBy:
            queuedMessage === undefined
              ? "person"
              : queuedSentBy(queuedMessage, settings.followUps),
        });
  const mentionNotes = (text: string) => mateMentionNotes(text, mentionable, ownAppId);
  return {
    agentWaits: admission?.sendWaits === true,
    ...{ contextFor, live, mentionNotes, name, nowMs, opens, readOnly, receipts, requests },
    ...{ routeOf, shell, startTurn, stays, thread, told, whileHeld },
  };
}

function LeftSendTo({
  held,
  target,
  threadRef,
}: {
  readonly held: HeldSend;
  readonly target: ComposerThreadTarget;
  readonly threadRef: ScopedThreadRef;
}) {
  const { environmentId } = threadRef;
  const draft = useComposerDraftStore((store) => store.getComposerDraft(target));
  const conversation = useLeftConversation(threadRef, held.settings, draft);
  const { contextFor, mentionNotes, nowMs, readOnly, receipts, requests } = conversation;
  const { agentWaits, opens, startTurn, stays, thread, whileHeld } = conversation;
  const sendBack = useSendBack();
  const images = draft?.images;
  const files = draft?.files;
  const uploads = useAttachmentUploadStore((store) => store.uploadsByImageId);
  const readingPictures = usePicturesBeingRead(target);
  const wordsComingBack = useWordsBackReading(target);
  const sendToCrew = useMateCommand(crewCommands.command, { reportFailure: false });

  useEffect(() => {
    for (const image of images ?? [])
      if (!image.picture || pictureCopyGoes(image.picture))
        startAttachmentUpload({ environmentId, image });
    for (const file of files ?? []) startFileUpload({ environmentId, file });
  }, [environmentId, files, images]);

  const uploadIds = [
    ...(images ?? []).flatMap(attachmentUploadKeys),
    ...(files ?? []).map((file) => file.id),
  ];
  const chosen = thread === null ? null : leftSendSettings(held.settings, thread);
  const route = draft === null ? null : conversation.routeOf(draft, chosen, uploadIds.length > 0);
  const readAt = useRef(held.at);
  const step = leftSendStep({
    readOnly,
    pictureFailed: picturesFailed(images ?? []),
    uploadFailed: uploadIds.some((id) => {
      const upload = uploads[id];
      return upload?.status === "failed" && upload.environmentId === environmentId;
    }),
    attachmentsWait:
      readingPictures ||
      wordsComingBack ||
      picturesBlockReason(images ?? []) !== null ||
      attachmentUploadBlockReason({
        imageIds: (images ?? []).flatMap(attachmentUploadKeys),
        fileIds: (files ?? []).map((file) => file.id),
        uploadsByImageId: uploads,
        environmentId,
      }) !== null,
    route,
    question: requests.userInputs.length > 0,
    unreadMs: nowMs - readAt.current,
    agentWaits,
  });

  const send = async (going: Extract<SendRoute, { kind: "turn" | "queue" | "crew" }>) => {
    const drafts = useComposerDraftStore.getState();
    const { message } = going;
    const accountStillOpen = captureAccountLifetime();
    const attachments = getUploadedAttachments({
      environmentId,
      images: message.images,
      files: message.files,
    });
    if (attachments === null || chosen === null || thread === null || draft === null)
      return stays(LEFT_SEND_WHY.upload);
    const savedPictures =
      message.images.length > 0
        ? await persistableImageAttachments(
            message.images,
            draft.persistedAttachments,
            readComposerFileDataUrl,
          )
        : [];
    if (!accountStillOpen()) return;
    const { ids } = composerSendIds({
      given: undefined as ComposerSendIds | undefined,
      aim: drafts.getComposerAim(target),
      mint: () => ({ commandId: newCommandId(), messageId: newMessageId() }),
    });
    const { about } = ids;
    const sendsBack = drafts.getComposerAimBack(target);
    const { messageId } = ids;
    const createdAt = new Date().toISOString();
    const crewSending =
      going.kind !== "crew"
        ? null
        : beginCrewSending(threadRef, {
            ...{ messageId, text: going.command.text, drawn: thread.messages },
            ...{ images: message.images, files: message.files },
          });
    drafts.clearComposerContent(
      target,
      savedSendOf(message, messageId, savedPictures, { about, sendsBack }),
      draft,
    );
    const releaseUploads = () => {
      releaseAttachmentUploads(message.images);
      releaseAttachmentUploads(message.files);
    };
    const own = () => ({
      id: messageId,
      savedSend: messageId,
      prompt: message.promptTyped,
      images: message.images.map(cloneComposerImageForRetry),
      files: message.files,
      terminalContexts: message.terminalContexts,
      reviewComments: message.reviewComments,
      ...(about === undefined ? {} : { about }),
      ...(sendsBack === undefined ? {} : { sendsBack }),
      submissionIntent: "foreground" as const,
      createdAt,
    });
    const back = (message: ReturnType<typeof own>, why: string, unsure = false) => {
      const stands = settleFailedSend({
        draft: threadRef,
        conversation: threadRef,
        message,
        reason: why,
        unanswered: unsure ? ids : undefined,
      });
      stays(why, stands === "composer" ? "composer" : "conversation", unsure);
    };

    if (going.kind === "crew") {
      const result = await sendToCrew({
        environmentId,
        input: { ...going.command, attachments, pressId: messageId },
      });
      if (result._tag === "Success") crewSending?.taken();
      crewSending?.end();
      if (result._tag === "Success") {
        drafts.settleComposerSend(threadRef, messageId, "accepted");
        return releaseUploads();
      }
      if (!accountStillOpen()) return;
      const { why, unsure } = crewSendFailure({
        interrupted: isAtomCommandInterrupted(result),
        cause: squashAtomCommandFailure(result),
      });
      return back(own(), why, unsure);
    }

    const context = contextFor(
      message.outgoingText,
      mentionNotes(message.outgoingText),
      message.forBoard,
    );
    const settings = held.settings ?? { picked: chosen, shown: chosen };
    const goes = leftQueuedTurn({
      message: { settings },
      ids,
      going,
      thread,
      opens,
      fresh: { agentNotes: context.notes, vaultChanges: context.vaultChanges },
      createdAt,
    });
    if (goes.sentAsk !== null) receipts?.requested(environmentId, goes.sentAsk);
    drafts.keyComposerSend(
      threadRef,
      messageId,
      turnMessageKey({ text: message.outgoingText, attachments, about }),
    );
    const result = await startTurn({
      environmentId,
      input: {
        ...goes.turn,
        message: { messageId, role: "user", text: message.outgoingText, attachments },
      },
    });
    if (result._tag === "Success") {
      if (!accountStillOpen()) return;
      if (opens !== undefined) markPromotedDraftThreadByRef(threadRef);
      releaseUploads();
      // Cancelled or refused later, its words come back in the conversation's composer.
      sentIn(scopedThreadKey(threadRef)).add(messageId);
      if ("value" in result)
        receipts?.accepted(
          environmentId,
          messageId,
          (result.value as { sequence: number }).sequence,
        );
      landAim(threadRef, { savedSend: messageId, about, sendsBack }, sendBack, target);
      drafts.settleRuntimeMode(threadRef, chosen.runtimeMode);
      context.told();
      return;
    }
    receipts?.failed(environmentId, messageId, true);
    if (!accountStillOpen()) return;
    const error = squashAtomCommandFailure(result);
    const interrupted = isAtomCommandInterrupted(result);
    const kept = { ...own(), agentNotes: context.notes, vaultChanges: context.vaultChanges };
    // Its answer never came: the Mate may have it, so it goes again under the same ids only, from
    // here (`LeftQueuedSend`) or its conversation (`queuedSendOutcome`).
    const failure = interrupted
      ? ({ kind: "interrupted" } as const)
      : ({ kind: "error", error } as const);
    if (queuedSendOutcome(failure, 0).action === "requeue") {
      useQueuedMessageStore.getState().requeueAtFront(scopedThreadKey(threadRef), {
        ...kept,
        sendIds: ids,
        settings,
      });
      return;
    }
    back(kept, failureWords(error, "Failed to send message."));
  };

  useEffect(() => {
    if (route !== null) readAt.current = Date.now();
    if (step === "wait" || takeHeldSend(target) === null) return;
    if (step !== "go") stays(step.back);
    else if (route?.kind === "turn" || route?.kind === "queue" || route?.kind === "crew")
      void whileHeld(() => send(route));
  });
  return null;
}

const NO_FILES: NonNullable<QueuedComposerMessage["files"]> = [];

interface LeftQueuedSendProps {
  readonly threadKey: string;
  readonly message: QueuedComposerMessage;
}

/**
 * One message its Mate never answered, whose person is elsewhere: it goes again by itself as it
 * said it would, under the ids it had, so a Mate that took it takes it once (`leftQueuedStep`).
 */
export function LeftQueuedSend({ threadKey, message }: LeftQueuedSendProps) {
  const threadRef = parseScopedThreadKey(threadKey);
  return threadRef === null ? null : (
    <LeftQueuedSendTo message={message} threadKey={threadKey} threadRef={threadRef} />
  );
}

function LeftQueuedSendTo({
  message,
  threadKey,
  threadRef,
}: LeftQueuedSendProps & { readonly threadRef: ScopedThreadRef }) {
  const { environmentId } = threadRef;
  const conversation = useLeftConversation(threadRef, message.settings);
  const { contextFor, live, mentionNotes, nowMs, opens, receipts, requests } = conversation;
  const { shell, startTurn, stays, thread, told, whileHeld } = conversation;
  const sendBack = useSendBack();
  const { images } = message;
  const files = message.files ?? NO_FILES;
  const uploads = useAttachmentUploadStore((store) => store.uploadsByImageId);
  const inFlight = useQueuedMessageStore((store) => store.queuedSendByThreadKey[threadKey]);
  // Before it goes: one its Mate has does not go again.
  useEffect(() => {
    if (thread !== null) letGoOfSent(threadRef, [message], thread.messages, sendBack);
  }, [message, sendBack, thread, threadRef]);
  useEffect(() => {
    // An upload asked for while its Mate is away would only fail.
    if (!live) return;
    for (const image of images) startAttachmentUpload({ environmentId, image });
    for (const file of files) startFileUpload({ environmentId, file });
  }, [environmentId, files, images, live]);

  const fileIds = files.map((file) => file.id);
  const imageIds = images.flatMap(attachmentUploadKeys);
  const chosen = thread === null ? null : leftSendSettings(message.settings, thread);
  const route = conversation.routeOf(
    { ...message, files },
    chosen,
    imageIds.length + fileIds.length > 0,
    message,
  );
  const asks =
    requests.approvals.length > 0 ||
    shell?.pendingAsk === "start" ||
    heldByQuestion(
      message.fromCall === true,
      requests.userInputs.length > 0,
      requests.userInputs.some(({ dismissible }) => !dismissible),
    );
  const step = leftQueuedStep({
    againAt: message.againAt,
    nowMs,
    blocked:
      asks ||
      queuedSendAwaitsServer({
        send: inFlight,
        thread,
        phase: derivePhase(thread?.session ?? null),
        pendingRequest: asks,
      }),
    uploadFailed: [...imageIds, ...fileIds].some((id) => {
      const upload = uploads[id];
      return upload?.status === "failed" && upload.environmentId === environmentId;
    }),
    attachmentsWait:
      attachmentUploadBlockReason({
        imageIds,
        fileIds,
        uploadsByImageId: uploads,
        environmentId,
      }) !== null,
    route,
  });

  const send = async (going: Extract<SendRoute, { kind: "turn" | "queue" }>) => {
    if (thread === null) return;
    const taken = beginQueuedSend(threadKey, message.id);
    if (taken === null) return;
    const accountStillOpen = captureAccountLifetime();
    const drafts = useComposerDraftStore.getState();
    const ids = queuedSendAttemptIds({
      given: undefined,
      message: taken,
      mint: () => ({ commandId: newCommandId(), messageId: newMessageId() }),
    });
    const { messageId } = ids;
    const didNotGo = (failure: Parameters<typeof queuedSendOutcome>[0]) => {
      if (!accountStillOpen()) return;
      settleQueuedSend(threadKey, null);
      const store = useQueuedMessageStore.getState();
      const outcome = queuedSendOutcome(failure, taken.retries ?? 0);
      if (outcome.action === "requeue") store.requeueAtFront(threadKey, { ...taken, sendIds: ids });
      else if (outcome.action === "hold") {
        store.holdAtFront(
          threadKey,
          taken,
          outcome.reason,
          outcome.unanswered === true ? ids : undefined,
          outcome.againInMs === undefined ? undefined : Date.now() + outcome.againInMs,
        );
        if (taken.savedSend !== undefined)
          drafts.settleComposerSend(threadRef, taken.savedSend, "failed");
      } else if (taken.savedSend !== undefined)
        drafts.settleComposerSend(threadRef, taken.savedSend, "accepted");
      const why = queuedSendStays(outcome);
      if (why === null) return;
      tellSendOutcome(messageId, { kind: "waits", why });
      if (outcome.action === "hold") stays(why, "conversation");
      else noticeDoor.add(noticeDoor.stacked({ type: "info", title: why }));
    };
    const attachments = getUploadedAttachments({ environmentId, images, files });
    if (attachments === null) return didNotGo({ kind: "upload-failed" });
    const words = going.message;
    // One said on a call begins in the queue: what it is told with is read as it goes.
    const context =
      taken.agentNotes === undefined
        ? contextFor(words.outgoingText, mentionNotes(words.outgoingText), words.forBoard)
        : null;
    const goes = leftQueuedTurn({
      ...{ message: taken, ids, going, thread, opens },
      fresh: context && { agentNotes: context.notes, vaultChanges: context.vaultChanges },
      createdAt: new Date().toISOString(),
    });
    if (goes.sentAsk !== null) receipts?.requested(environmentId, goes.sentAsk);
    settleQueuedSend(threadKey, createLocalDispatchSnapshot(thread));
    drafts.keyComposerSend(
      threadRef,
      messageId,
      turnMessageKey({ text: words.outgoingText, attachments, about: goes.turn.about }),
    );
    const result = await startTurn({
      environmentId,
      input: {
        ...goes.turn,
        message: { messageId, role: "user", text: words.outgoingText, attachments },
      },
    });
    if (result._tag !== "Success") {
      receipts?.failed(environmentId, messageId, true);
      return didNotGo(
        isAtomCommandInterrupted(result)
          ? { kind: "interrupted" }
          : { kind: "error", error: squashAtomCommandFailure(result) },
      );
    }
    if (!accountStillOpen()) return;
    // Its draft is this conversation now, and no new chat's.
    if (opens !== undefined) markPromotedDraftThreadByRef(threadRef);
    sentIn(threadKey).add(messageId);
    releaseAttachmentUploads(images);
    releaseAttachmentUploads(files);
    if ("value" in result)
      receipts?.accepted(environmentId, messageId, (result.value as { sequence: number }).sequence);
    landAim(threadRef, taken, sendBack);
    told(goes.told.notes, goes.told.vaultChanges);
    tellSendOutcome(messageId, { kind: "sent" });
  };

  useEffect(() => {
    if (step === "wait" || (route?.kind !== "turn" && route?.kind !== "queue")) return;
    void whileHeld(() => send(route));
  });
  return null;
}
