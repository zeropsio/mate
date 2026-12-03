import type { MessageAbout, ScopedThreadRef } from "@t3tools/contracts";

import { useComposerDraftStore, type ComposerSendIds } from "../composerDraftStore";
import { newCommandId, newMessageId } from "../lib/utils";

/** Prepare a request in the draft or send it when the person has already decided. */
export function askInComposer(
  threadRef: ScopedThreadRef,
  ask: string,
  send: boolean,
  ids: ComposerSendIds | undefined,
  about: MessageAbout | undefined,
): void {
  const drafts = useComposerDraftStore.getState();
  if (send) {
    drafts.requestSend(threadRef, ask, {
      ...(ids ?? { commandId: newCommandId(), messageId: newMessageId() }),
      fromPanel: true,
      ...(about === undefined ? {} : { about }),
    });
    return;
  }
  if (about !== undefined) drafts.setAbout(threadRef, about);
  if (ask !== "") {
    const prompt = drafts.getComposerDraft(threadRef)?.prompt ?? "";
    const kept = prompt.trimEnd();
    if (kept === "") drafts.setPrompt(threadRef, ask);
    else if (!kept.endsWith(ask.trimEnd())) drafts.setPrompt(threadRef, `${kept}\n\n${ask}`);
  }
  if (about !== undefined) drafts.requestFocus(threadRef);
}
