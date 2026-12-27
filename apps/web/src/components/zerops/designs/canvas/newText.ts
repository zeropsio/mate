/** The words the Text tool makes a new text with: chosen as its field opens, so typing replaces them. */
export const NEW_TEXT = "Text";

/**
 * Whether a text the Text tool made for its field goes as the field is left, as in Figma: it holds
 * nothing, or nothing was ever typed in it (`wrote`). `made`: the words it was made with, undefined
 * for any other text. What was typed and saved on the way stays, however long ago.
 */
export const leftEmpty = (text: {
  readonly made: string | undefined;
  readonly wrote: boolean;
  readonly typed: string | null;
}): boolean =>
  text.made !== undefined &&
  text.typed !== null &&
  (text.typed.trim() === "" || (!text.wrote && text.typed === text.made));
