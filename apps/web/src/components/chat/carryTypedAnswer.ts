import { type ComposerThreadTarget, useComposerDraftStore } from "../../composerDraftStore";
import { carryDisplacedCustomAnswerIntoPrompt } from "../../pendingUserInput";

export function carryTypedAnswerToDraft(
  target: ComposerThreadTarget,
  ...typed: ReadonlyArray<string | undefined>
): void {
  const drafts = useComposerDraftStore.getState();
  const prompt = drafts.getComposerDraft(target)?.prompt ?? "";
  const next = typed.reduce<string>(carryDisplacedCustomAnswerIntoPrompt, prompt);
  if (next !== prompt) drafts.setPrompt(target, next);
}
