import { type ComposerThreadTarget, useComposerDraftStore } from "../../composerDraftStore";
import { carryDisplacedCustomAnswerIntoPrompt } from "../../pendingUserInput";

/** What was typed into a question that another answer took goes to its conversation's draft, never away. */
export function carryTypedAnswerToDraft(
  target: ComposerThreadTarget,
  typed: string | undefined,
): void {
  const drafts = useComposerDraftStore.getState();
  const prompt = drafts.getComposerDraft(target)?.prompt ?? "";
  const next = carryDisplacedCustomAnswerIntoPrompt(prompt, typed);
  if (next !== prompt) drafts.setPrompt(target, next);
}
