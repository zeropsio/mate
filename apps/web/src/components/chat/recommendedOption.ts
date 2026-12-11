/** The Mate's advice on an option, before its label (Gemini) or after it (Claude). */
const MARK = /^\s*\(recommended\)\s*|\s*\(recommended\)\s*$/giu;

/**
 * An option's words and whether the Mate recommends it. The "(Recommended)" an agent writes on an
 * option is its advice, never the person's answer (2026-09-28: the mark stood in the person's own
 * bubble), so an answer is said by its words and a card draws the mark after them, wherever the
 * agent put it.
 */
export function recommendedOption(label: string): {
  readonly words: string;
  readonly recommended: boolean;
} {
  const words = label.replace(MARK, "").trim();
  return words.length === 0 || words === label.trim()
    ? { words: label, recommended: false }
    : { words, recommended: true };
}
