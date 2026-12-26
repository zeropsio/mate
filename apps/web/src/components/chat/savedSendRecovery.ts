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
import { sentIn } from "../../composerWordsBack";
import { newCommandId } from "../../lib/utils";
import { useQueuedMessageStore } from "../../queuedMessageStore";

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
    return;
  }
  for (const { send, end } of back.toReversed()) {
    const { messageId, content } = send;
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
        submissionIntent: "foreground",
        createdAt: new Date().toISOString(),
      },
      undefined,
      // Under its own ids the Mate takes it once; a refusal is remembered by them, so it goes anew.
      end === "never" ? { commandId: newCommandId(), messageId } : undefined,
    );
  }
}

/**
 * Asks the Mate about the conversation's messages sent before this page, until it can say.
 * Returns the newest one it took.
 */
export function useSavedSendRecovery(
  threadRef: ScopedThreadRef,
  sends: ReadonlyArray<SavedSend> | undefined,
): string | null {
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
