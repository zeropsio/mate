/**
 * A text whose words follow a word variable (`data-words`): which variable, the words it shows
 * under the themes chosen, and the theme those words come from. Pure: the inspector's row, the
 * layers and the inspector's head read the same answer.
 */
import { WORDS_ATTRIBUTE } from "@t3tools/shared/design/compose";
import type { DesignToken, ScreenNode } from "@t3tools/shared/design/model";
import { aliasOf, themedKey } from "@t3tools/shared/design/tokens";

export interface FollowedWords {
  /** The variable, with its dashes. */
  readonly name: string;
  /** The words shown, without the quotes that are the variable's CSS; null: the variable is gone. */
  readonly words: string | null;
  /** The theme the words shown come from (`dark`); null: the base. Changing them changes that one. */
  readonly theme: string | null;
}

export function followedWords(
  node: ScreenNode,
  tokens: ReadonlyArray<DesignToken>,
  chosen: Readonly<Record<string, string | null>>,
): FollowedWords | null {
  const said = node.attributes.get(WORDS_ATTRIBUTE);
  const name = said === undefined ? null : aliasOf(said);
  if (name === null) return null;
  const token = tokens.find((each) => each.name === name);
  if (token === undefined) return { name, words: null, theme: null };
  const theme = themedKey(token, chosen);
  const value = theme === null ? token.value : token.themes[theme]!;
  return { name, words: value.trim().replace(/^(["'])(.*)\1$/s, "$2"), theme };
}

/** Words as a word variable's value is written: a CSS string. */
export const wordsValue = (words: string): string =>
  `"${words.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
