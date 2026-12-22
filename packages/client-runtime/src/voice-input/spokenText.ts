/**
 * Where dictated words go in a written text. The words land at the cursor, set apart from what
 * stands around them by the spaces a person would type, in any language that spaces its words.
 */

export interface SpokenInsertion {
  /** What to put at the cursor, its spaces included. */
  readonly insertion: string;
  /** The words alone, as offsets in the text that comes out. */
  readonly words: { readonly start: number; readonly end: number };
}

/** Text goes straight on after these. */
const OPENS = /[\s([{„«‚¿¡/@#]/u;
/** These stand straight after a word. */
const CLOSES = /[\s.,;:!?…)\]}“”»/]/u;
/** One sign for both ends of a quotation: which end it is shows on its other side. */
const QUOTE = /["'`]/u;
const SENTENCE_END = /[.!?…]$/u;

const opensAfter = (text: string, cursor: number): boolean => {
  const left = text[cursor - 1];
  if (left === undefined || OPENS.test(left)) return true;
  const beforeQuote = text[cursor - 2];
  return QUOTE.test(left) && (beforeQuote === undefined || OPENS.test(beforeQuote));
};

const closesBefore = (text: string, cursor: number): boolean => {
  const right = text[cursor];
  if (right === undefined || CLOSES.test(right)) return true;
  const afterQuote = text[cursor + 1];
  return QUOTE.test(right) && (afterQuote === undefined || CLOSES.test(afterQuote));
};

/** `undefined` when nothing was said. */
export function spokenInsertion(
  text: string,
  cursor: number,
  spoken: string,
): SpokenInsertion | undefined {
  let words = spoken.trim();
  if (words === "") return undefined;
  // The text's own full stop or comma ends the sentence once.
  if (SENTENCE_END.test(words) && /[.,;:!?…]/u.test(text[cursor] ?? ""))
    words = words.slice(0, -1).trimEnd();
  const before = opensAfter(text, cursor) ? "" : " ";
  const after = closesBefore(text, cursor) ? "" : " ";
  const start = cursor + before.length;
  return {
    insertion: `${before}${words}${after}`,
    words: { start, end: start + words.length },
  };
}
