// A mark left after folding (the voicing of が, decomposed) is part of its letter's word.
const WORD_PART = /[\p{L}\p{M}\p{N}]/u;
// The combining accents of Latin, Greek and Cyrillic; other scripts' marks are often their vowels.
const ACCENT = /[\u0300-\u036f]/g;
const ASCII = /^\p{ASCII}*$/u;

/**
 * The text as search compares it: lower case, accents and compatibility forms dropped, so `uvod`
 * finds `Úvod` and a typed `úvod` the plain `Uvod`. Each character folds on its own, so `from[i]`
 * and `to[i]` say which characters of the text the folded code unit `i` came from: a highlight lands
 * on the letters that were found, written precomposed or decomposed, and a character that folds to
 * two (`ﬁ`) or to none (a lone combining accent) moves no other.
 */
function foldWithPlaces(text: string): {
  readonly folded: string;
  readonly from: ReadonlyArray<number>;
  readonly to: ReadonlyArray<number>;
} {
  let folded = "";
  const from: Array<number> = [];
  const to: Array<number> = [];
  let at = 0;
  for (const character of text) {
    const end = at + character.length;
    const part = foldCharacter(character);
    folded += part;
    for (let unit = 0; unit < part.length; unit += 1) {
      from.push(at);
      to.push(end);
    }
    at = end;
  }
  return { folded, from, to };
}

function foldCharacter(character: string): string {
  if (character <= "\x7f") return character.toLocaleLowerCase();
  // Decomposed, the accents go. A Hangul syllable decomposes into its letters, so one typed half
  // way finds it, and its highlight covers the whole syllable. A final sigma is a sigma: folded
  // alone, `Σ` cannot know it ends a word.
  return character
    .toLocaleLowerCase()
    .normalize("NFKD")
    .replace(ACCENT, "")
    .toLocaleLowerCase()
    .replace("ς", "σ");
}

/** The text as search compares it; see `foldWithPlaces`. */
export function foldForSearch(text: string): string {
  return ASCII.test(text) ? text.toLocaleLowerCase() : foldWithPlaces(text).folded;
}

/** Where the query stands in the text from `from` on, at the start of a word; -1 for nowhere. */
function wordStartAt(text: string, query: string, from = 0): number {
  if (query.length === 0) return from;
  for (let at = text.indexOf(query, from); at !== -1; at = text.indexOf(query, at + 1)) {
    const before = text.slice(0, at).at(-1);
    if (before === undefined || !WORD_PART.test(before) || !WORD_PART.test(query.charAt(0)))
      return at;
  }
  return -1;
}

/** Whether a word of the text starts with what was typed, in any case and with or without accents. */
export function wordStarts(text: string, query: string): boolean {
  return wordStartAt(foldForSearch(text), foldForSearch(query)) !== -1;
}

/** Every place in the text where a word starts with what was typed, in the text's own positions. */
export function wordStartRanges(
  text: string,
  query: string,
): ReadonlyArray<{ readonly start: number; readonly end: number }> {
  const { folded, from, to } = foldWithPlaces(text);
  const q = foldForSearch(query);
  if (q.length === 0) return [];
  const ranges: Array<{ start: number; end: number }> = [];
  for (let at = wordStartAt(folded, q); at !== -1; at = wordStartAt(folded, q, at + q.length)) {
    const start = from[at]!;
    // A character that folds to several (`…`) is marked once, by its first match.
    if (start < (ranges.at(-1)?.end ?? 0)) continue;
    let end = to[at + q.length - 1]!;
    // The accents written after the last letter found, which fold to nothing, are its own.
    for (let next = text.codePointAt(end); next !== undefined; next = text.codePointAt(end)) {
      const character = String.fromCodePoint(next);
      if (foldCharacter(character) !== "") break;
      end += character.length;
    }
    ranges.push({ start, end });
  }
  return ranges;
}
