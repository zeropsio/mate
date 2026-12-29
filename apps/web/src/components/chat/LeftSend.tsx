/**
 * One send whose person left its conversation before the composer could make it, on its way from the
 * app's layout: the draft goes as the composer would have sent it (`sendRoute`, `savedSendOf`), and
 * a refusal puts the words back and says why (`settleFailedSend`). `leftSendStep` decides.
 */
import { parseScopedThreadKey, scopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { mateRow } from "@t3tools/client-runtime/data/projections/mate";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { failureWords } from "@t3tools/shared/failureWords";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import { DraftId } from "../../composerDraftId";
import {
  persistableImageAttachments,
  useComposerDraftStore,
  type ComposerSendIds,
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
import { cloneComposerImageForRetry, queuedSendOutcome, turnSendAsk } from "../ChatView.logic";
import { picturesBlockReason } from "../../lib/composerPictures";
import { newCommandId, newMessageId } from "../../lib/utils";
import { useQueuedMessageStore } from "../../queuedMessageStore";
import { derivePhase } from "../../session-logic";
import { useProject, useServerConfigs, useThread } from "../../state/entities";
import { useEnvironmentQuery } from "../../state/query";
import { usePreparedConnection } from "../../state/session";
import { environmentShell } from "../../state/shell";
import { threadEnvironment } from "../../state/threads";
import { buildThreadRouteParams } from "../../threadRoutes";
import { DEFAULT_INTERACTION_MODE } from "../../types";
import { useMateCommand, useWhileMateHeld } from "../../zerops/accountEnvironments";
import { useAccountOrgId, useProjection } from "../../zerops/accountData";
import { captureAccountLifetime } from "../../zerops/accountLifetime";
import { crewCommands } from "../../zerops/crew/crewCommands";
import { crewSendFailure } from "../../zerops/crew/useCrewCommand";
import { mateMentionNotes, useMentionableMates } from "../../zerops/mateMentions";
import { NO_MATE_ROW } from "../../zerops/mateRowFallback";
import { useSendTurnReceipts } from "../../zerops/sentAsk";
import { stayedTitle, tellSendStayed } from "../../zerops/sendStayed";
import { useMateReadOnly } from "../../zerops/useMateReadOnly";
import { useMateWrite } from "../../zerops/useMateWrite";
import { useSecondsNowMs } from "../../zerops/useNowMs";
import { useZeropsMate } from "../../zerops/useZeropsMates";
import { readComposerFileDataUrl } from "./ChatComposer";
import {
  composerSendIds,
  conversationStillRead,
  savedSendOf,
  sendRoute,
  sendTitle,
  type SendRoute,
} from "./conversationSend.logic";
import { LEFT_SEND_WHY, leftSendComposer, leftSendSettings, leftSendStep } from "./leftSend.logic";
import { settleFailedSend } from "./savedSendRecovery";

interface LeftSendProps {
  /** The key its draft stands under: its conversation's, or a new conversation's own. */
  readonly draftKey: string;
  readonly held: HeldSend;
}

export default function LeftSend({ draftKey, held }: LeftSendProps) {
  const threadRef = parseScopedThreadKey(draftKey);
  return threadRef === null ? (
    <NewConversationStays draftKey={draftKey} />
  ) : (
    <LeftSendTo held={held} threadRef={threadRef} />
  );
}

/** A conversation is made by its own page: its first words wait there. */
function NewConversationStays({ draftKey }: Pick<LeftSendProps, "draftKey">) {
  const navigate = useNavigate();
  useEffect(() => {
    const draftId = DraftId.make(draftKey);
    if (takeHeldSend(draftId) === null) return;
    tellSendStayed({
      title: "Your message is not sent",
      why: "A new conversation starts from its own page.",
      open: () => void navigate({ to: "/draft/$draftId", params: { draftId } }),
    });
  }, [draftKey, navigate]);
  return null;
}

function LeftSendTo({
  held,
  threadRef,
}: Pick<LeftSendProps, "held"> & { readonly threadRef: ScopedThreadRef }) {
  const { environmentId, threadId } = threadRef;
  const mate = useZeropsMate(environmentId);
  const mateName = mate.kind === "mate" ? mate.mate.name : "the Mate";
  const write = useMateWrite(environmentId, threadId, mateName);
  const { shell, live, requests, contextFor } = write;
  const crew = shell?.crew ?? null;
  const name = crew === null ? mateName : (shell?.title ?? mateName);
  const config = useServerConfigs().get(environmentId);
  const settings = useEnvironmentSettings(environmentId);
  // The conversation as its page reads it: its project stands in the Mate's list, not in its own copy.
  const thread = useThread(threadRef);
  const project = useProject(
    thread === null ? null : { environmentId, projectId: thread.projectId },
  );
  // Read while it is held here, as its page reads it: a Mate nobody looks at lists no projects.
  const projectsRead =
    useEnvironmentQuery(environmentShell.stateAtom(environmentId)).data?.snapshot._tag === "Some";
  // Where its attachments upload to, kept read as its page keeps it: an upload reads it once.
  usePreparedConnection(environmentId);
  const readOnly = useMateReadOnly(environmentId);
  // A Mate named with `@` that works on this application is told as this Mate's colleague on it.
  const orgId = useAccountOrgId();
  const ownAppId = useProjection(
    mateRow,
    orgId === null || mate.kind !== "mate" || mate.mate.projectId === undefined
      ? null
      : { orgId, projectId: mate.mate.projectId },
    NO_MATE_ROW,
  ).application?.id;
  const mentionable = useMentionableMates(
    mate.kind === "mate" ? mate.mate.projectId : undefined,
    crew === null,
    environmentId,
  );
  const draft = useComposerDraftStore((store) => store.getComposerDraft(threadRef));
  const images = draft?.images;
  const files = draft?.files;
  const uploads = useAttachmentUploadStore((store) => store.uploadsByImageId);
  const readingPictures = usePicturesBeingRead(threadRef);
  const wordsComingBack = useWordsBackReading(threadRef);
  const nowMs = useSecondsNowMs(true);
  const navigate = useNavigate();
  const receipts = useSendTurnReceipts();
  const whileHeld = useWhileMateHeld(environmentId);
  const startTurn = useMateCommand(threadEnvironment.startTurn, { reportFailure: false });
  const sendToCrew = useMateCommand(crewCommands.command, { reportFailure: false });
  const nameConversation = useMateCommand(threadEnvironment.updateMetadata, {
    reportFailure: false,
  });

  useEffect(() => {
    for (const image of images ?? [])
      if (!image.picture?.preparing) startAttachmentUpload({ environmentId, image });
    for (const file of files ?? []) startFileUpload({ environmentId, file });
  }, [environmentId, files, images]);

  const uploadIds = [
    ...(images ?? []).flatMap(attachmentUploadKeys),
    ...(files ?? []).map((file) => file.id),
  ];
  const chosen = thread === null ? null : leftSendSettings(held, thread);
  const route: SendRoute | null =
    !live ||
    thread === null ||
    shell === undefined ||
    config === undefined ||
    conversationStillRead({
      messagesLoading: false,
      projectKnown: project !== null,
      projectsRead,
    }) ||
    chosen === null ||
    draft === null
      ? null
      : sendRoute({
          prompt: draft.prompt,
          hasNonPromptContent: uploadIds.length > 0,
          usageLimitsOffered: true,
          thread,
          crew: shell.crew,
          project,
          composer: leftSendComposer(draft, chosen.modelSelection, config.providers),
          queuedMessage: undefined,
          conversationBusy: false,
          pendingSend: false,
          environmentUnavailable: false,
          linkNoticeSpeaks: true,
          pendingQuestion: requests.userInputs.length > 0,
          mateName: name,
          admission: { canSend: !readOnly, sendBlockReason: LEFT_SEND_WHY["read-only"] },
          isServerThread: true,
          phase: derivePhase(thread.session),
          followUps: settings.followUps,
          sentBy: "person",
        });
  const readAt = useRef(held.at);
  const step = leftSendStep({
    readOnly,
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
  });

  const stays = (why: string, place: "composer" | "conversation" = "composer", unsure = false) =>
    tellSendStayed({
      title: stayedTitle(name, unsure),
      why,
      place,
      open: () =>
        void navigate({
          to: "/$environmentId/$threadId",
          params: buildThreadRouteParams(threadRef),
        }),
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
    const { ids, aimed } = composerSendIds({
      given: undefined as ComposerSendIds | undefined,
      aim: drafts.getComposerAim(threadRef),
      mint: () => ({ commandId: newCommandId(), messageId: newMessageId() }),
    });
    const { about } = ids;
    const aimSent = drafts.getComposerAimSent(threadRef);
    const { messageId } = ids;
    const createdAt = new Date().toISOString();
    drafts.clearComposerContent(threadRef, savedSendOf(message, messageId, savedPictures), draft);
    const settleSent = () => {
      drafts.settleComposerSend(threadRef, messageId, "accepted");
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
      submissionIntent: "foreground" as const,
      createdAt,
    });
    const back = (message: ReturnType<typeof own>, why: string, unsure = false) => {
      const stands = settleFailedSend({
        draft: threadRef,
        conversation: threadRef,
        message,
        reason: why,
      });
      stays(why, stands === "composer" ? "composer" : "conversation", unsure);
    };

    if (going.kind === "crew") {
      const result = await sendToCrew({
        environmentId,
        input: { ...going.command, attachments },
      });
      if (result._tag === "Success") return settleSent();
      if (!accountStillOpen()) return;
      const { why, unsure } = crewSendFailure({
        interrupted: isAtomCommandInterrupted(result),
        cause: squashAtomCommandFailure(result),
      });
      return back(own(), why, unsure);
    }

    const sentAsk = turnSendAsk({
      trimmedPrompt: message.trimmedPrompt,
      messageId,
      threadId,
      at: createdAt,
    });
    if (sentAsk !== null) receipts?.requested(environmentId, sentAsk);
    const title = sendTitle(message);
    const context = contextFor(
      message.outgoingText,
      mateMentionNotes(message.outgoingText, mentionable, ownAppId),
      message.forBoard,
    );
    const modelChanged =
      JSON.stringify(chosen.modelSelection) !== JSON.stringify(thread.modelSelection);
    const changed = {
      ...(modelChanged ? { modelSelection: chosen.modelSelection } : {}),
      ...(chosen.runtimeMode === thread.runtimeMode ? {} : { runtimeMode: chosen.runtimeMode }),
    };
    const named = message.firstMessage
      ? await nameConversation({ environmentId, input: { threadId, title } })
      : undefined;
    const result =
      named?._tag === "Failure"
        ? named
        : await startTurn({
            environmentId,
            input: {
              commandId: ids.commandId,
              threadId,
              message: { messageId, role: "user", text: message.outgoingText, attachments },
              modelSelection: chosen.modelSelection,
              titleSeed: title,
              ...(context.notes.length > 0 ? { agentNotes: context.notes } : {}),
              runtimeMode: chosen.runtimeMode,
              ...(Object.keys(changed).length > 0 ? { changed } : {}),
              interactionMode: DEFAULT_INTERACTION_MODE,
              ...(message.forBoard ? { forBoard: true as const } : {}),
              ...(about === undefined ? {} : { about }),
              ...(going.kind === "queue" ? { queued: true as const } : {}),
              createdAt,
            },
          });
    if (result._tag === "Success") {
      settleSent();
      // Cancelled or refused later, its words come back in the conversation's composer.
      sentIn(scopedThreadKey(threadRef)).add(messageId);
      if (named !== result && "value" in result)
        receipts?.accepted(
          environmentId,
          messageId,
          (result.value as { sequence: number }).sequence,
        );
      if (aimed !== undefined) {
        drafts.clearComposerAim(threadRef);
        aimSent?.();
      }
      context.told();
      return;
    }
    receipts?.failed(environmentId, messageId, named?._tag !== "Failure");
    if (!accountStillOpen()) return;
    const error = squashAtomCommandFailure(result);
    const interrupted = isAtomCommandInterrupted(result);
    const kept = { ...own(), agentNotes: context.notes, vaultChanges: context.vaultChanges };
    // Its answer never came: the Mate may have it, so it goes again under the same ids only, from
    // its conversation (`queuedSendOutcome`).
    const failure = interrupted
      ? ({ kind: "interrupted" } as const)
      : ({ kind: "error", error } as const);
    if (queuedSendOutcome(failure, 0).action === "requeue") {
      useQueuedMessageStore
        .getState()
        .requeueAtFront(scopedThreadKey(threadRef), { ...kept, sendIds: ids });
      return stays("Its answer did not come.", "conversation");
    }
    back(kept, failureWords(error, "Failed to send message."));
  };

  useEffect(() => {
    if (route !== null) readAt.current = Date.now();
    if (step === "wait" || takeHeldSend(threadRef) === null) return;
    if (step !== "go") stays(step.back);
    else if (route?.kind === "turn" || route?.kind === "queue" || route?.kind === "crew")
      void whileHeld(() => send(route));
  });
  return null;
}
