import type { MessageAbout, ScopedThreadRef } from "@t3tools/contracts";

import { useComposerDraftStore, type ComposerSendIds } from "../composerDraftStore";
import { newCommandId, newMessageId } from "../lib/utils";

/** Leave a change reference for the person, or send the request a page has already written. */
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
  if (about !== undefined) {
    drafts.setAbout(threadRef, about);
    drafts.requestFocus(threadRef);
  } else {
    const prompt = drafts.getComposerDraft(threadRef)?.prompt ?? "";
    const kept = prompt.trimEnd();
    if (kept === "") drafts.setPrompt(threadRef, ask);
    else if (!kept.endsWith(ask.trimEnd())) drafts.setPrompt(threadRef, `${kept}\n\n${ask}`);
  }
}
