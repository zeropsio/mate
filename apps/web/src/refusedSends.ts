/**
 * A message its Mate refused while the composer holds other words: it stands as a held message of
 * its own, marked not sent, with everything it carried. Retry sends it under the id after its own,
 * the same from every tab; Cancel puts its words after the composer's. Until one of them it stands
 * on the Mate's own record and this browser's mark that it was sent from here (`sentIn`), so a
 * reload brings it back.
 *
 * @module refusedSends
 */
import type { EngineWordsBack } from "@t3tools/client-runtime/data/projections/mate";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { MessageId, type ScopedThreadRef } from "@t3tools/contracts";

import type { ComposerThreadTarget } from "./composerDraftStore";
import {
  aimBack,
  draftWordsBack,
  putWordsBack,
  readBack,
  sentIn,
  withBoardBack,
} from "./composerWordsBack";
import {
  NOT_SENT,
  settleQueuedSend,
  useQueuedMessageStore,
  type QueuedComposerMessage,
} from "./queuedMessageStore";

type RefusedMessage = QueuedComposerMessage & { readonly refused: EngineWordsBack };

const marksOf = (threadRef: ScopedThreadRef) =>
  sentIn(`${threadRef.environmentId}:${threadRef.threadId}`);

export function isRefused(message: QueuedComposerMessage): message is RefusedMessage {
  return message.refused !== undefined;
}

/** Holds the messages sent from here that their Mate refused, oldest first; returns them. */
export function holdRefused(
  threadRef: ScopedThreadRef,
  back: ReadonlyArray<EngineWordsBack>,
): ReadonlyArray<EngineWordsBack> {
  const marks = marksOf(threadRef);
  const refused = back.filter((item) => !item.withdrawn && marks.hold(item.messageId));
  const threadKey = scopedThreadKey(threadRef);
  for (const item of refused) {
    const { words, attachments } = draftWordsBack([item], { pictures: 0, files: 0 });
    const id = MessageId.make(item.messageId);
    useQueuedMessageStore.getState().holdAtFront(
      threadKey,
      {
        id,
        savedSend: id,
        refused: item,
        prompt: withBoardBack("", [item], words),
        images: [],
        files: [],
        terminalContexts: [],
        reviewComments: [],
        ...(item.about === undefined ? {} : { about: item.about }),
        ...(item.fromCall === true ? { fromCall: true as const } : {}),
        submissionIntent: "foreground",
        createdAt: new Date().toISOString(),
      },
      NOT_SENT,
    );
    readBack(attachments, {
      target: threadRef,
      targetKey: `held:${id}`,
      environmentId: threadRef.environmentId,
      held: { threadKey, id },
    });
  }
  return refused;
}

/**
 * Puts refused messages' words after the composer's, with what they carried; its words then. One
 * another tab sent again or put back is that tab's.
 */
export function giveBackRefused(
  threadRef: ScopedThreadRef,
  target: ComposerThreadTarget,
  messages: ReadonlyArray<RefusedMessage>,
): string {
  const ours = messages.filter(({ refused, images }) => {
    for (const image of images) URL.revokeObjectURL(image.previewUrl);
    return marksOf(threadRef).drop(refused.messageId);
  });
  const prompt = putWordsBack({
    target,
    environmentId: threadRef.environmentId,
    messages: ours.map(({ refused }) => refused),
  });
  aimBack(target, ours.at(-1)?.refused.about);
  return prompt;
}

/**
 * A Retry takes a refused message to send it, its attachments up; false when another tab sent it
 * or put it back meanwhile: this send is over then.
 */
export function takeRefused(threadRef: ScopedThreadRef, refused: EngineWordsBack): boolean {
  const ours = marksOf(threadRef).drop(refused.messageId);
  if (!ours) settleQueuedSend(scopedThreadKey(threadRef), null);
  return ours;
}

/** Lets go of the refused messages held here that another tab sent again or put back. */
export function letGoOfTakenRefusals(): () => void {
  return sentIn.onTakenElsewhere((taken) => {
    const { queuesByThreadKey, remove } = useQueuedMessageStore.getState();
    for (const [threadKey, held] of Object.entries(queuesByThreadKey))
      for (const { id, refused } of held)
        if (refused !== undefined && taken.includes(refused.messageId)) remove(threadKey, id);
  });
}
