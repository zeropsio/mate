/**
 * Messages sent just before a reload: their words stand saved in the draft until their Mate's
 * stored answers say what became of each and any send-back has an answer. One it did not take goes back
 * to its person, never into other words: into the composer when it is alone and the composer is
 * empty, else as a message of its own that waits for them to send it.
 *
 * @module components/chat/savedSendRecovery
 */
import { useAtomValue } from "@effect/atom-react";
import { parseScopedThreadKey, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { mateEngineHostAtom, type SentMessageEnd } from "@t3tools/client-runtime/data";
import type { ScopedThreadRef } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Schedule from "effect/Schedule";
import { useEffect, useEffectEvent, useState } from "react";

import {
  composerDraftHasUserContent,
  useComposerDraftStore,
  type ChangeSendBack,
  type ComposerThreadDraftState,
  type ComposerThreadTarget,
} from "../../composerDraftStore";
import { sendEndWords, sentIn } from "../../composerWordsBack";
import { tellSendOutcome } from "../../hooks/useComposerSendRequests";
import { releaseAttachmentUploads } from "../../lib/attachmentUploadQueue";
import {
  queuedMessageId,
  useQueuedMessageStore,
  useQueuedMessages,
  type QueuedComposerMessage,
} from "../../queuedMessageStore";
import { CREW_SEND_UNSURE } from "../../zerops/crew/useCrewCommand";
import { aimAgain } from "../../zerops/restoreQueued";
import { useSendBack } from "../../zerops/sendBack";

type SavedSend = NonNullable<ComposerThreadDraftState["pendingSends"]>[number];

/** What a conversation says while its Mate is still asked about a message sent before a reload. */
export const checkingSendWords = (name: string | undefined): string =>
  `Checking whether ${name || "the Mate"} got your last message…`;

export const checksSend = (sends: ReadonlyArray<SavedSend> | undefined): boolean =>
  sends?.some(({ phase }) => phase === "recovering") === true;

/** Whether the conversation under this key still waits for that answer (`scopedThreadKey`). */
export function useChecksSend(threadKey: string | undefined): boolean {
  return useComposerDraftStore((store) => {
    const thread = threadKey === undefined ? null : parseScopedThreadKey(threadKey);
    return thread !== null && checksSend(store.getComposerDraft(thread)?.pendingSends);
  });
}

/**
 * Settles a conversation's saved messages, oldest first, by what became of each. One about a Draft
 * lands as it would have on the page that sent it, or comes back about it still. Returns why the
 * one put back into the composer did not go: a message of its own says it itself.
 */
export function settleRecoveredSends(
  threadRef: ScopedThreadRef,
  ended: ReadonlyArray<{ readonly send: SavedSend; readonly end: SentMessageEnd }>,
  sendBack: ReturnType<typeof useSendBack>,
  /** A crew's conversation: its engine took the words under an id of its own, so no answer about
   * this one says whether they arrived. */
  crew = false,
): string | undefined {
  const endWords = (end: SentMessageEnd) => (crew ? CREW_SEND_UNSURE : sendEndWords(end));
  const drafts = useComposerDraftStore.getState();
  const back = ended.filter(({ end }) => end !== "taken");
  for (const { send, end } of ended) {
    if (end !== "taken") continue;
    sentIn(`${threadRef.environmentId}:${threadRef.threadId}`).add(send.messageId);
    landAim(threadRef, { ...send, savedSend: send.messageId }, sendBack);
  }
  const [only] = back;
  if (
    only !== undefined &&
    back.length === 1 &&
    !composerDraftHasUserContent(drafts.getComposerDraft(threadRef))
  ) {
    drafts.settleComposerSend(threadRef, only.send.messageId, "restore");
    aimAgain(threadRef, only.send);
    return endWords(only.end);
  }
  for (const { send, end } of back.toReversed()) {
    const { messageId, content, about, sendsBack } = send;
    drafts.settleComposerSend(threadRef, messageId, "failed");
    useQueuedMessageStore.getState().holdAtFront(
      scopedThreadKey(threadRef),
      {
        id: messageId,
        savedSend: messageId,
        prompt: content.prompt,
        images: content.images,
        files: content.files,
        terminalContexts: content.terminalContexts,
        reviewComments: content.reviewComments,
        ...(about === undefined ? {} : { about }),
        ...(sendsBack === undefined ? {} : { sendsBack }),
        submissionIntent: "foreground",
        createdAt: new Date().toISOString(),
      },
      endWords(end),
    );
  }
  return undefined;
}

/**
 * A message its person just sent that did not go. Its words go back into the composer it left;
 * where the person has written something else there since, it waits as a message of its own at the
 * head of the queue of `conversation`, saying why, for them to send again or edit.
 */
export function settleFailedSend(input: {
  readonly draft: ComposerThreadTarget;
  readonly conversation: ScopedThreadRef;
  readonly message: QueuedComposerMessage & { readonly savedSend: SavedSend["messageId"] };
  readonly reason: string;
}): "composer" | "queue" {
  const { draft, conversation, message, reason } = input;
  const drafts = useComposerDraftStore.getState();
  if (!composerDraftHasUserContent(drafts.getComposerDraft(draft))) {
    drafts.settleComposerSend(draft, message.savedSend, "restore", message.images);
    return "composer";
  }
  drafts.settleComposerSend(draft, message.savedSend, "failed");
  useQueuedMessageStore.getState().holdAtFront(scopedThreadKey(conversation), message, reason);
  return "queue";
}

const landedAims = new WeakSet<object>();

/**
 * A message is out: its composer's aim is over, unless the person aimed it anew since, and the
 * change it asks for goes back to its Mate in HQ (Ask to change it), once for each aim.
 */
export function landAim(
  threadRef: ScopedThreadRef,
  sent: {
    readonly savedSend?: SavedSend["messageId"] | undefined;
    readonly about?: QueuedComposerMessage["about"] | undefined;
    readonly sendsBack?: ChangeSendBack | undefined;
  },
  sendBack: ReturnType<typeof useSendBack>,
  composer: ComposerThreadTarget = threadRef,
): void {
  const { about, savedSend } = sent;
  const drafts = useComposerDraftStore.getState();
  const accepted = () => {
    if (savedSend !== undefined) drafts.settleComposerSend(threadRef, savedSend, "accepted");
  };
  if (about === undefined) return accepted();
  const stands = drafts.getComposerAim(composer) === about;
  const sendsBack = sent.sendsBack ?? (stands ? drafts.getComposerAimBack(composer) : undefined);
  if (stands) drafts.clearComposerAim(composer);
  if (sendsBack === undefined) return accepted();
  if (landedAims.has(about)) return;
  landedAims.add(about);
  if (savedSend !== undefined) drafts.settleComposerSend(threadRef, savedSend, "sending-back");
  sendBack(sendsBack, accepted);
}

/**
 * Lets go of the messages waiting here that the conversation has under the id they would go by:
 * another tab sent them, or the Mate took the send it never answered. Sent once more, such a one
 * changes nothing on the Mate, and the message after it would wait for a change.
 */
export function letGoOfSent(
  threadRef: ScopedThreadRef,
  held: ReadonlyArray<QueuedComposerMessage>,
  drawn: ReadonlyArray<{ readonly id: string }>,
  sendBack: ReturnType<typeof useSendBack>,
): void {
  for (const message of held) {
    const goesAs = queuedMessageId(message);
    if (goesAs === undefined || !drawn.some(({ id }) => id === goesAs)) continue;
    useQueuedMessageStore.getState().remove(scopedThreadKey(threadRef), message.id);
    landAim(threadRef, message, sendBack);
    releaseAttachmentUploads(message.images);
    releaseAttachmentUploads(message.files ?? []);
    // Sent from this page: refused later, its words come back here.
    if (message.sendIds !== undefined) sentIn(scopedThreadKey(threadRef)).add(goesAs);
    tellSendOutcome(goesAs, { kind: "sent" });
  }
}

/**
 * Asks the Mate what became of the conversation's messages sent before this page, until it can say.
 * Returns the newest one it took, and why the one back in the composer did not go. A message held
 * here goes once the conversation has it.
 */
export function useSavedSendRecovery(
  threadRef: ScopedThreadRef,
  sends: ReadonlyArray<SavedSend> | undefined,
  drawn: ReadonlyArray<{ readonly id: string }> | undefined,
  crew: boolean,
): { readonly newestTaken: string | null; readonly back: { readonly why: string } | null } {
  const held = useQueuedMessages(scopedThreadKey(threadRef));
  const sendBack = useSendBack();
  useEffect(() => {
    if (drawn !== undefined) letGoOfSent(threadRef, held, drawn, sendBack);
  }, [threadRef, held, drawn, sendBack]);
  const [newestTaken, setNewestTaken] = useState<string | null>(null);
  const [back, setBack] = useState<{ readonly why: string } | null>(null);
  const operations = useAtomValue(mateEngineHostAtom)?.operations;
  // Whose conversation it is, as the page knows it once the Mate answered.
  const settle = useEffectEvent((ended: Parameters<typeof settleRecoveredSends>[1]) =>
    settleRecoveredSends(threadRef, ended, sendBack, crew),
  );
  useEffect(() => {
    const recovering = sends?.filter(({ phase }) => phase === "recovering") ?? [];
    if (operations === undefined || recovering.length === 0) return;
    const { environmentId, threadId: conversationId } = threadRef;
    const asked = new AbortController();
    void Effect.runPromise(
      Effect.forEach(recovering, (send) =>
        operations
          .messageEnd({
            ...{ environmentId, conversationId, messageId: send.messageId },
            messageKey: send.messageKey,
          })
          .pipe(Effect.map((end) => ({ send, end }))),
      ).pipe(Effect.retry(Schedule.spaced("5 seconds"))),
      { signal: asked.signal },
    ).then(
      (ended) => {
        if (asked.signal.aborted) return;
        const why = settle(ended);
        if (why !== undefined) setBack({ why });
        const taken = ended.findLast(({ end }) => end === "taken");
        if (taken !== undefined) setNewestTaken(taken.send.messageId);
      },
      () => undefined,
    );
    return () => asked.abort();
  }, [operations, sends, threadRef]);
  return { newestTaken, back };
}
