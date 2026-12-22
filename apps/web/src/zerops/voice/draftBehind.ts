/**
 * Where dictated words go when the field they were said into is not there for them: another
 * conversation or question is open, or the page went elsewhere. One place takes them all, the
 * draft of the conversation they were said in, after whatever stands there. An answer to a question
 * goes there too, as a written one does when an option takes its place.
 */
import type { SpokenInsertion, VoiceDraft } from "@t3tools/client-runtime/voice-input";

import {
  type ComposerThreadTarget,
  readComposerDraftWords,
  useComposerDraftStore,
} from "~/composerDraftStore";

export interface DraftBehind {
  readonly read: () => VoiceDraft;
  readonly insert: (at: number, spoken: SpokenInsertion) => void;
}

/** `null` while the field the words were said into takes them itself. */
export function draftBehind(
  started: { readonly owner: string; readonly target: ComposerThreadTarget } | null,
  field: { readonly owner: string; readonly open: boolean; readonly drawn: boolean },
): DraftBehind | null {
  if (started === null) return null;
  if (field.drawn && field.open && field.owner === started.owner) return null;
  const { owner, target } = started;
  return {
    read: () => {
      const text = readComposerDraftWords(target);
      return { owner, text, cursor: text.length };
    },
    insert: (at, { insertion }) => {
      const text = readComposerDraftWords(target);
      useComposerDraftStore
        .getState()
        .setPrompt(target, text.slice(0, at) + insertion + text.slice(at));
    },
  };
}
