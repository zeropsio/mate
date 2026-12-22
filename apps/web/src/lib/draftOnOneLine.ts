/** A draft on the folded composer's one line: its words, or what it holds when it has none. */
import { countWords, listWords } from "@t3tools/shared/listWords";

import { INLINE_FILE_PLACEHOLDER, INLINE_PICTURE_PLACEHOLDER } from "./composerPictures";
import { INLINE_TERMINAL_CONTEXT_PLACEHOLDER } from "./terminalContext";

/** Every attachment is one character of the prompt; its chip is the editor's to draw, not a line's. */
const HELD = [
  [INLINE_PICTURE_PLACEHOLDER, "picture"],
  [INLINE_FILE_PLACEHOLDER, "file"],
  [INLINE_TERMINAL_CONTEXT_PLACEHOLDER, "selection"],
] as const;

export function draftOnOneLine(prompt: string): string {
  let words = prompt;
  const held: string[] = [];
  for (const [placeholder, noun] of HELD) {
    const pieces = words.split(placeholder);
    if (pieces.length > 1) held.push(countWords(pieces.length - 1, noun));
    words = pieces.join(" ");
  }
  return words.trim() || listWords(held);
}
