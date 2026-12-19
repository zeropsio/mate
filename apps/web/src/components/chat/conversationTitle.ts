const TITLE_LENGTH = 50;

let graphemes: Intl.Segmenter | null | undefined;

/**
 * The characters a person sees. Made on first use, never as the module loads: a browser without
 * `Intl.Segmenter` (Firefox before 125) counts code points instead.
 */
function characters(text: string): string[] {
  graphemes ??=
    typeof Intl.Segmenter === "function"
      ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
      : null;
  return graphemes === null
    ? Array.from(text)
    : Array.from(graphemes.segment(text), ({ segment }) => segment);
}

/**
 * A new conversation's title: its first words, cut at 50 characters as a person counts them, so a
 * flag or a joined emoji at the cut stays whole.
 */
export function conversationTitle(seed: string): string {
  const trimmed = seed.trim();
  const shown = characters(trimmed);
  if (shown.length <= TITLE_LENGTH) return trimmed;
  return `${shown.slice(0, TITLE_LENGTH).join("").trimEnd()}...`;
}
