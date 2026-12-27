/**
 * OpenAI takes at most 500 tokens in one text for the voice and refuses a longer one whole: the end of
 * a work would never be said. Its own count is not known on the page, so a text is measured from above.
 */
import { ASKED } from "./callWork";

/** What one text may hold by our measure: a tenth under what OpenAI takes. */
export const FITS = 450;
/** One refused all the same is told once more, this long. */
export const FITS_SHORTER = 225;
/** What its person has to do, at an answer's end, may take this much of what the answer has. */
const ASKED_PART = 0.45;

/**
 * Tokens per character, each kind of letter by its densest text measured over the fourteen languages
 * of a call: Czech, Slovak and Polish take a token for every 2.6 characters, English for every 4.
 */
const WEIGHTS: ReadonlyArray<readonly [RegExp, number]> = [
  [/[a-z]/iu, 0.34],
  [/[\t ]/u, 0.1],
  [/\d/u, 0.8],
  [/[\u00c0-\u024f]/u, 0.9],
  [/\p{Script=Cyrillic}/u, 0.55],
  // Another script, or a sign of its own.
  [/[\u{10000}-\u{10ffff}]/u, 3],
];
/** A key, a hash, an address's tail: no word stands in it. */
const NO_WORDS = /(?=[\w+/=-]*\d)[\w+/=-]{16,}/gu;
const NO_WORDS_WEIGHT = 0.75;

/** How many tokens a text takes, never fewer. */
export function tokensAtMost(text: string): number {
  let tokens = 0;
  const words = text.replace(NO_WORDS, (run) => {
    tokens += run.length * NO_WORDS_WEIGHT;
    return "";
  });
  for (const sign of words) tokens += WEIGHTS.find(([kind]) => kind.test(sign))?.[1] ?? 1;
  return Math.ceil(tokens);
}

/** As much of its beginning, or of its end, as fits, cut between words. */
function cut(text: string, most: number, end = false): string {
  if (tokensAtMost(text) <= most) return text;
  const signs = [...text];
  const part = (length: number) =>
    (end ? signs.slice(signs.length - length) : signs.slice(0, length)).join("");
  let [fits, over] = [0, signs.length];
  while (over - fits > 1) {
    const middle = Math.floor((fits + over) / 2);
    if (tokensAtMost(part(middle)) <= most) fits = middle;
    else over = middle;
  }
  const kept = part(fits);
  const whole = end ? kept.replace(/^\S*\s+/u, "") : kept.replace(/\s+\S*$/u, "");
  return whole.trim();
}

/** Shorter, and still with what its person has to do where that stands at its end. */
function shortened(quote: string, most: number, end: boolean): string {
  const asks = end ? undefined : [...quote.matchAll(ASKED)].at(-1)?.index;
  if (asks === undefined || asks === 0) return cut(quote, most, end);
  const asked = cut(quote.slice(asks), most * ASKED_PART);
  return `${cut(quote.slice(0, asks).trim(), most - tokensAtMost(asked) - 2)}\n\n${asked}`;
}

/** A text for the voice; `quote` is what in it gives way where the whole is too long. */
export interface Fitting {
  readonly text: string;
  readonly quote?: string;
  /** Of the quote its end matters. */
  readonly quoteEnd?: true;
}

/** The text within what one may hold: what stands around the quote tells what to do, and stays. */
export function fitted({ text, quote, quoteEnd }: Fitting, most: number): string {
  if (tokensAtMost(text) <= most) return text;
  const at = quote === undefined ? -1 : text.indexOf(quote);
  if (quote === undefined || at === -1) return cut(text, most);
  const [before, after] = [text.slice(0, at), text.slice(at + quote.length)];
  const room = most - tokensAtMost(before) - tokensAtMost(after);
  return cut(`${before}${shortened(quote, Math.max(0, room), quoteEnd === true)}${after}`, most);
}
