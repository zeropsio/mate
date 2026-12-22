/** A conversation's message box as a call uses it: its draft, and the send every message goes by. */
import { MessageId } from "@t3tools/contracts";

import { type ComposerThreadTarget, useComposerDraftStore } from "~/composerDraftStore";
import { sendOutcomeOf } from "~/hooks/useComposerSendRequests";
import { newCommandId } from "~/lib/utils";

import type { CallBox } from "./callHands";

export function callBoxOf(target: ComposerThreadTarget, stop: () => Promise<boolean>): CallBox {
  const drafts = () => useComposerDraftStore.getState();
  return {
    stop,
    read: () => drafts().getComposerDraft(target)?.prompt ?? "",
    write: (text) => drafts().setPrompt(target, text),
    send: (text, id) => {
      const messageId = MessageId.make(id);
      const outcome = sendOutcomeOf(messageId);
      const ids = { commandId: newCommandId(), messageId, fromCall: true as const };
      return drafts().requestSend(target, text, ids) ? outcome : null;
    },
  };
}
