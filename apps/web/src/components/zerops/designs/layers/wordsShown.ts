/**
 * The words a text shows when they are a variable's (`data-words`): what the layers and the
 * inspector's head call it, as the canvas draws it under the themes shown. null: it follows none,
 * and its name is the file's.
 */
import { WORDS_ATTRIBUTE } from "@t3tools/shared/design/compose";
import { THEME_FILE } from "@t3tools/shared/design/format";
import type { DesignToken, ScreenNode } from "@t3tools/shared/design/model";
import { readTokens } from "@t3tools/shared/design/tokens";

import type { DesignSessionState } from "../designSession";
import { followedWords } from "../inspector/wordsFollow.logic";

/** The theme file's variables as last read: asked for once per row, read once per text. */
let read: { readonly text: string; readonly tokens: ReadonlyArray<DesignToken> } | null = null;

export function wordsShown(state: DesignSessionState, node: ScreenNode): string | null {
  if (!node.attributes.has(WORDS_ATTRIBUTE)) return null;
  const text = state.files.get(THEME_FILE)?.text ?? "";
  if (read?.text !== text) read = { text, tokens: readTokens(text).tokens };
  return (
    followedWords(node, read.tokens, { theme: state.screenTheme, ...state.screenAxes })?.words ??
    null
  );
}
