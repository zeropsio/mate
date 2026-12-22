/**
 * Where an attachment lands in a message being written. The words are the draft's own: the editor may
 * show a question's answer, stand empty under an approval, or not have drawn the draft's newest
 * words yet, and writing what it shows would lose them. It says only where the caret is, and only
 * while it shows those very words; otherwise the attachment goes to their end.
 */
import type { ComposerPromptEditorHandle } from "../ComposerPromptEditor";

export function insertionPoint(
  words: string,
  editor: Pick<ComposerPromptEditorHandle, "readSnapshot"> | null,
): { readonly prompt: string; readonly cursor: number } {
  const shown = editor?.readSnapshot();
  return { prompt: words, cursor: shown?.value === words ? shown.expandedCursor : words.length };
}
