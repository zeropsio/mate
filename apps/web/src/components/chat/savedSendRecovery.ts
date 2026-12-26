/**
 * Messages sent just before a reload: their words stand saved in the draft until their Mate's
 * stored answers say what became of each. One it took is done with. One it did not take goes back
 * to its person, never into other words: into the composer when it is alone and the composer is
 * empty, else as a message of its own that waits for them to send it.
 *
 * @module components/chat/savedSendRecovery
 */
import { useAtomValue } from "@effect/atom-react";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { mateEngineHostAtom, type SentMessageEnd } from "@t3tools/client-runtime/data";
import type { ScopedThreadRef } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Schedule from "effect/Schedule";
import { useEffect, useState } from "react";

import {
  composerDraftHasUserContent,
  useComposerDraftStore,
  type ComposerThreadDraftState,
} from "../../composerDraftStore";
import { aimBack, sentIn } from "../../composerWordsBack";
import {
  queuedMessageId,
  useQueuedMessageStore,
  useQueuedMessages,
  type QueuedComposerMessage,
} from "../../queuedMessageStore";

type SavedSend = NonNullable<ComposerThreadDraftState["pendingSends"]>[number];

/** Settles a conversation's saved messages, oldest first, by what became of each. */
export function settleRecoveredSends(
  threadRef: ScopedThreadRef,
  ended: ReadonlyArray<{ readonly send: SavedSend; readonly end: SentMessageEnd }>,
): void {
  const drafts = useComposerDraftStore.getState();
  const back = ended.filter(({ end }) => end !== "taken");
  for (const { send, end } of ended) {
    if (end !== "taken") continue;
    sentIn(`${threadRef.environmentId}:${threadRef.threadId}`).add(send.messageId);
    drafts.settleComposerSend(threadRef, send.messageId, "accepted");
  }
  const [only] = back;
  if (
    only !== undefined &&
    back.length === 1 &&
    !composerDraftHasUserContent(drafts.getComposerDraft(threadRef))
  ) {
    drafts.settleComposerSend(threadRef, only.send.messageId, "restore");
    aimBack(threadRef, only.send.about);
    return;
  }
  for (const { send } of back.toReversed()) {
    const { messageId, about, content } = send;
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
        submissionIntent: "foreground",
        createdAt: new Date().toISOString(),
      },
      undefined,
    );
  }
}

/**
 * Lets go of the messages held here that the conversation has under the id they would go by:
 * another tab sent them, or the Mate took the send it never answered.
 */
export function letGoOfSent(
  threadRef: ScopedThreadRef,
  held: ReadonlyArray<QueuedComposerMessage>,
  drawn: ReadonlyArray<{ readonly id: string }>,
): void {
  for (const message of held) {
    if (message.holdUntilUserAction !== true) continue;
    const goesAs = queuedMessageId(message);
    if (goesAs === undefined || !drawn.some(({ id }) => id === goesAs)) continue;
    useQueuedMessageStore.getState().remove(scopedThreadKey(threadRef), message.id);
    if (message.savedSend !== undefined)
      useComposerDraftStore.getState().settleComposerSend(threadRef, message.savedSend, "accepted");
  }
}

/**
 * Asks the Mate what became of the conversation's messages sent before this page, until it can say.
 * Returns the newest one it took. A message held here goes once the conversation has it.
 */
export function useSavedSendRecovery(
  threadRef: ScopedThreadRef,
  sends: ReadonlyArray<SavedSend> | undefined,
  drawn: ReadonlyArray<{ readonly id: string }> | undefined,
): string | null {
  const held = useQueuedMessages(scopedThreadKey(threadRef));
  useEffect(() => {
    if (drawn !== undefined) letGoOfSent(threadRef, held, drawn);
  }, [threadRef, held, drawn]);
  const [newestTaken, setNewestTaken] = useState<string | null>(null);
  const operations = useAtomValue(mateEngineHostAtom)?.operations;
  useEffect(() => {
    const recovering = sends?.filter(({ phase }) => phase === "recovering") ?? [];
    if (operations === undefined || recovering.length === 0) return;
    const { environmentId, threadId: conversationId } = threadRef;
    const asked = new AbortController();
    void Effect.runPromise(
      Effect.forEach(recovering, (send) =>
        operations
          .messageEnd({ environmentId, conversationId, messageId: send.messageId })
          .pipe(Effect.map((end) => ({ send, end }))),
      ).pipe(Effect.retry(Schedule.spaced("5 seconds"))),
      { signal: asked.signal },
    ).then(
      (ended) => {
        if (asked.signal.aborted) return;
        settleRecoveredSends(threadRef, ended);
        const taken = ended.findLast(({ end }) => end === "taken");
        if (taken !== undefined) setNewestTaken(taken.send.messageId);
      },
      () => undefined,
    );
    return () => asked.abort();
  }, [operations, sends, threadRef]);
  return newestTaken;
}
