/**
 * A conversation's message box as a call uses it: its draft, the send every message goes by, and
 * the messages that wait in the chat to go by it.
 */
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { type EnvironmentId, MessageId, type ThreadId } from "@t3tools/contracts";

import {
  type ComposerThreadTarget,
  saveComposerDrafts,
  useComposerDraftStore,
} from "~/composerDraftStore";
import { sendOutcomeOf } from "~/hooks/useComposerSendRequests";
import { newCommandId } from "~/lib/utils";
import { type QueuedComposerMessage, useQueuedMessageStore } from "~/queuedMessageStore";

import { type CallBox, sameWords } from "./callHands";

export function callBoxOf(
  target: ComposerThreadTarget,
  environmentId: EnvironmentId,
  threadId: ThreadId | undefined,
  own: Pick<CallBox, "stop" | "answer" | "taken"> & {
    /** The settings the box shows, which an order said now goes with (`leftSendSettings`). */
    readonly settings: () => QueuedComposerMessage["settings"];
  },
): CallBox {
  const drafts = () => useComposerDraftStore.getState();
  const queue = () => useQueuedMessageStore.getState();
  const key =
    threadId === undefined ? "" : scopedThreadKey(scopeThreadRef(environmentId, threadId));
  const waiting = () => queue().queuesByThreadKey[key] ?? [];
  /** A message refused loses the id it went under, never the one it stands under. */
  const standsAs = new Map<string, string>();
  const waitingAs = (id: string) =>
    waiting().find(
      (message) =>
        message.id === id || message.id === standsAs.get(id) || message.sendIds?.messageId === id,
    );
  const heldWith = (text: string) =>
    waiting().find(
      ({ fromCall, holdUntilUserAction, prompt }) =>
        fromCall === true && holdUntilUserAction === true && sameWords(prompt, text),
    );
  /** A message as a press on Send makes one: saved until it lands, about what the box is aimed at. */
  const pressed = (text: string, messageId: MessageId): Omit<QueuedComposerMessage, "id"> => {
    const content = {
      prompt: text,
      images: [],
      files: [],
      terminalContexts: [],
      reviewComments: [],
    };
    const box = threadId === undefined ? undefined : scopeThreadRef(environmentId, threadId);
    const about = box && drafts().getComposerAim(box);
    const sendsBack = box && drafts().getComposerAimBack(box);
    const aim = {
      ...(about === undefined ? {} : { about }),
      ...(sendsBack === undefined ? {} : { sendsBack }),
    };
    const settings = own.settings();
    drafts().saveComposerSend(target, {
      messageId,
      content: { ...content, persistedAttachments: [], nonPersistedImageIds: [] },
      ...aim,
    });
    return {
      ...content,
      submissionIntent: "foreground",
      fromCall: true,
      savedSend: messageId,
      ...aim,
      ...(settings === undefined ? {} : { settings }),
      createdAt: new Date().toISOString(),
    };
  };
  return {
    ...own,
    read: () => drafts().getComposerDraft(target)?.prompt ?? "",
    write: (text) => drafts().setPrompt(target, text),
    keep: (text) => {
      const held = (drafts().getComposerDraft(target)?.prompt ?? "").trimEnd();
      drafts().setPrompt(target, held === "" ? text : `${held}\n\n${text}`);
      saveComposerDrafts();
    },
    bare: () => {
      const draft = drafts().getComposerDraft(target);
      return (
        draft === null ||
        [
          draft.images,
          draft.files,
          draft.persistedAttachments,
          draft.terminalContexts,
          draft.reviewComments,
        ].every(({ length }) => length === 0)
      );
    },
    send: (text, id) => {
      const messageId = MessageId.make(id);
      const outcome = sendOutcomeOf(messageId);
      const ids = { commandId: newCommandId(), messageId, fromCall: true as const };
      return drafts().requestSend(target, text, ids) ? outcome : null;
    },
    sendPast: (text, id) => {
      // Said again, the one that stands there goes from its place, never a second beside it; where
      // the Mate gave no answer to it, under the ids it may have taken it by.
      const held = heldWith(text);
      const sendIds = held?.sendIds ?? {
        commandId: newCommandId(),
        messageId: MessageId.make(id),
        fromCall: true as const,
      };
      const outcome = sendOutcomeOf(sendIds.messageId);
      const going =
        held === undefined
          ? queue().enqueue(key, { ...pressed(text, sendIds.messageId), sendIds })
          : queue().release(key, held.id, sendIds);
      if (going !== null) standsAs.set(sendIds.messageId, going.id);
      return { id: sendIds.messageId, outcome };
    },
    holds: (text) => heldWith(text) !== undefined,
    waits: (id) => waitingAs(id) !== undefined,
    stuck: (id) => {
      const message = waitingAs(id);
      const ahead = waiting().slice(0, message === undefined ? 0 : waiting().indexOf(message));
      return ahead.some(({ holdUntilUserAction }) => holdUntilUserAction === true);
    },
  };
}
