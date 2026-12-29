/**
 * What a tab had not sent yet, back in the message box of its conversation: after a Stop, a Cancel
 * or a send given up. The box may be open in this tab, where its editor is ahead of the stored
 * draft, or not, where the stored draft is all there is.
 *
 * @module components/chat/restoreQueued
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { PROVIDER_SEND_TURN_MAX_ATTACHMENTS, type ScopedThreadRef } from "@t3tools/contracts";
import type { RefObject } from "react";

import {
  useComposerDraftStore,
  type ComposerImageAttachment,
  type ComposerThreadTarget,
} from "../../composerDraftStore";
import { tellSendOutcome } from "../../hooks/useComposerSendRequests";
import { composerAttachmentCount } from "../../lib/composerFiles";
import { noticeDoor } from "../../lib/notices";
import type { TerminalContextDraft } from "../../lib/terminalContext";
import { useQueuedMessageStore, type QueuedComposerMessage } from "../../queuedMessageStore";
import { restoreQueuedToComposer } from "../ChatView.logic";

/** The message box of the conversation on screen: what its editor holds now, and how it is told. */
interface OpenMessageBox {
  readonly draft: ComposerThreadTarget;
  readonly prompt: RefObject<string>;
  readonly images: RefObject<ComposerImageAttachment[]>;
  readonly terminalContexts: RefObject<TerminalContextDraft[]>;
  /** Puts words the store already holds into the editor. */
  readonly show: (prompt: string) => void;
}

const openBoxes = new Map<string, OpenMessageBox>();

/** A conversation's message box came on screen; the answer takes it off again. */
export function openMessageBox(conversation: ScopedThreadRef, box: OpenMessageBox): () => void {
  const key = scopedThreadKey(conversation);
  openBoxes.set(key, box);
  return () => {
    if (openBoxes.get(key) === box) openBoxes.delete(key);
  };
}

/** Puts queued messages back into their conversation's box, no attachment dropped. */
export function restoreQueuedMessages(
  conversation: ScopedThreadRef,
  messages: ReadonlyArray<QueuedComposerMessage>,
  /** Where its words stand, for one whose page is a draft's. */
  into?: ComposerThreadTarget,
): void {
  if (messages.length === 0) return;
  const key = scopedThreadKey(conversation);
  const open = openBoxes.get(key);
  const target = into ?? open?.draft ?? conversation;
  const drafts = useComposerDraftStore.getState();
  // A queued request back in the composer never went: its asker hears so.
  for (const { sendIds, savedSend } of messages) {
    if (sendIds !== undefined)
      tellSendOutcome(sendIds.messageId, { kind: "waits", why: "It was stopped before it went." });
    if (savedSend !== undefined) drafts.settleComposerSend(conversation, savedSend, "accepted");
  }
  // The draft holds at most the per-turn cap of attachments. The pictures' overflow goes back into
  // the queue so nothing is lost, its places out of the text; the user can send the first batch and
  // the rest follows as a queued message.
  const draft = useComposerDraftStore.getState().getComposerDraft(target);
  const heldFiles = draft?.files ?? [];
  const heldImages = open?.images.current ?? draft?.images ?? [];
  const { prompt, images, overflow, files } = restoreQueuedToComposer({
    prompt: open?.prompt.current ?? draft?.prompt ?? "",
    imageCount: heldImages.length,
    fileCount: heldFiles.length,
    heldAttachments: composerAttachmentCount(heldImages, heldFiles),
    weigh: (image) => composerAttachmentCount([image], []),
    messages,
  });
  drafts.setPrompt(target, prompt);
  if (files.length > 0) {
    const all = [...heldFiles, ...files];
    drafts.syncFiles(
      target,
      all.map((file) => file.id),
      all,
    );
  }
  if (images.length > 0) drafts.addImages(target, images);
  if (overflow.length > 0) {
    useQueuedMessageStore.getState().enqueue(key, {
      prompt: "",
      images: overflow,
      terminalContexts: [],
      reviewComments: [],
      submissionIntent: "foreground",
      // Restoration is not a send. The user decides when the overflow goes.
      holdUntilUserAction: true,
      createdAt: new Date().toISOString(),
    });
    noticeDoor.add(
      noticeDoor.stacked({
        type: "info",
        title: "Some attachments stayed queued",
        description: `A message holds at most ${PROVIDER_SEND_TURN_MAX_ATTACHMENTS} attachments. Use Send now on the queued message when you want the rest to go.`,
      }),
    );
  }
  const terminalContexts = [
    ...(open?.terminalContexts.current ?? draft?.terminalContexts ?? []),
    ...messages.flatMap((message) => message.terminalContexts),
  ];
  drafts.setTerminalContexts(target, terminalContexts);
  drafts.setReviewComments(target, [
    ...(draft?.reviewComments ?? []),
    ...messages.flatMap((message) => message.reviewComments),
  ]);
  if (open === undefined) return;
  // The next send can precede the composer's effect that reads the restored draft.
  open.images.current = [...heldImages, ...images];
  open.terminalContexts.current = terminalContexts;
  open.show(prompt);
}

/**
 * Takes a conversation's messages this tab still holds out of its queue and back into its box: a
 * Stop calls the queue off too, so none of them begins a turn once the stopped one settles.
 */
export function giveBackQueued(conversation: ScopedThreadRef): void {
  restoreQueuedMessages(
    conversation,
    useQueuedMessageStore.getState().drain(scopedThreadKey(conversation)),
  );
}
