/**
 * Words typed to a Mate in the jump box and not sent. The box alone holds them; when it goes away and
 * its person did not close it (a pressed notification, another organization, the Mate leaving the
 * menu), they wait in that Mate's own message, unsent, as a draft its row shows.
 *
 * @module zerops/boxWords
 */
import type { ScopedThreadRef } from "@t3tools/contracts";

import { useComposerDraftStore } from "~/composerDraftStore";
import { noticeDoor } from "~/lib/notices";
import { useHeldWords } from "./heldWords";

/** Words wait in their Mate's composer, under anything typed there. */
export function keepInComposer(threadRef: ScopedThreadRef, text: string): void {
  const drafts = useComposerDraftStore.getState();
  const typed = drafts.getComposerDraft(threadRef)?.prompt.trim() ?? "";
  if (typed === text || typed.endsWith(`\n\n${text}`)) return;
  drafts.setPrompt(threadRef, typed === "" ? text : `${typed}\n\n${text}`);
}

interface BoxWords {
  readonly projectId: string;
  readonly name: string;
  /** The Mate's conversation, while the menu says which. */
  readonly threadRef: ScopedThreadRef | null;
  readonly text: string;
}

let typed: BoxWords | null = null;

/** What the box holds now; `null` once it is closed or its words are sent or gone. */
export function setBoxWords(next: BoxWords | null): void {
  const last = next !== null && typed?.projectId === next.projectId ? typed.threadRef : null;
  typed = next === null ? null : { ...next, threadRef: next.threadRef ?? last };
}

/** The box goes away and its person did not close it. */
export function keepBoxWords(): void {
  const words = typed;
  typed = null;
  const text = words?.text.trim() ?? "";
  if (words === null || text === "") return;
  // Pressed Send already: `useHeldWordsSend` sees to them.
  const held = useHeldWords.getState().byProject[words.projectId];
  if (held?.text === text) return;
  if (words.threadRef !== null) return keepInComposer(words.threadRef, text);
  noticeDoor.add(
    noticeDoor.stacked({
      type: "error",
      title: `Not sent to ${words.name}`,
      description: `It has no conversation yet. You wrote: ${text}`,
      timeout: 0,
    }),
  );
}
