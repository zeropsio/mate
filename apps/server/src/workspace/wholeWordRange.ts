const WORD_CHARACTER = /[\p{Letter}\p{Mark}\p{Number}_]/u;

function codePointAt(line: string, index: number): string | undefined {
  const codePoint = line.codePointAt(index);
  return codePoint === undefined ? undefined : String.fromCodePoint(codePoint);
}

function codePointBefore(line: string, index: number): string | undefined {
  if (index <= 0) return undefined;
  const previousCodeUnit = line.charCodeAt(index - 1);
  const previousIndex =
    previousCodeUnit >= 0xdc00 && previousCodeUnit <= 0xdfff ? index - 2 : index - 1;
  return codePointAt(line, previousIndex);
}

/**
 * Whole-word filtering happens after the grep rather than by wrapping the
 * pattern in boundary regex: consuming boundaries such as `(?:^|\W)` swallow
 * the separator between adjacent matches and widen the reported ranges, and
 * `\b` cannot match punctuation-edged queries at all. Matching VS Code, a
 * match edge is a word boundary when it touches the line edge, the
 * neighbouring character is not a word character, or the match's own edge
 * character is not a word character.
 */
export function isWholeWordRange(
  line: string,
  range: { readonly start: number; readonly end: number },
): boolean {
  if (range.end <= range.start) return false;
  const isWord = (character: string | undefined) =>
    character !== undefined && WORD_CHARACTER.test(character);
  const leftIsBoundary =
    range.start === 0 ||
    !isWord(codePointBefore(line, range.start)) ||
    !isWord(codePointAt(line, range.start));
  const rightIsBoundary =
    range.end >= line.length ||
    !isWord(codePointAt(line, range.end)) ||
    !isWord(codePointBefore(line, range.end));
  return leftIsBoundary && rightIsBoundary;
}

/** What a whole-word search asks the index for, and how it finds the word in a returned line. */
export interface WholeWordPrefilter {
  // The regex the index searches with, which leaves out lines that hold the text only inside a
  // longer word, so those never use up a file's matches.
  readonly pattern: string;
  // Finds the text in a returned line; the index's own ranges for `pattern` are not used.
  readonly word: RegExp;
}

/**
 * A whole-word search for ASCII text whose ends are word characters (`user`, `user.id`, `a-a`)
 * asks the index for the text between ASCII word boundaries. The index reads a word holding `/`
 * or `{` beside the pattern's own `?` as a path filter, and `\` as its escape, so text holding
 * them, or any space or non-ASCII character, keeps the plain search and the word check alone.
 */
export function wholeWordPrefilter(
  query: string,
  caseSensitive: boolean,
): WholeWordPrefilter | undefined {
  if (!/^\w(?:[!-~]*\w)?$/.test(query) || /[\\/{]/.test(query)) return undefined;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return {
    // `-u` keeps `\b` and `i` to ASCII: plain search does not fold `ſ` or `K`, and any non-ASCII
    // neighbour stays a candidate.
    pattern: `(?${caseSensitive ? "" : "i"}-u)\\b${escaped}\\b`,
    // No `u` flag: with it, `i` would fold `ſ` and `K` onto ASCII letters.
    word: new RegExp(escaped, caseSensitive ? "g" : "gi"),
  };
}

/**
 * Each whole-word occurrence of `word` in `line`. A rejected hit is retried one character on, so
 * `a-a` still finds the whole word that overlaps it in `xa-a-a`.
 */
export function findWholeWordRanges(
  line: string,
  word: RegExp,
): Array<{ readonly start: number; readonly end: number }> {
  const ranges: Array<{ readonly start: number; readonly end: number }> = [];
  word.lastIndex = 0;
  for (let match = word.exec(line); match !== null; match = word.exec(line)) {
    const range = { start: match.index, end: match.index + match[0].length };
    if (isWholeWordRange(line, range)) ranges.push(range);
    else word.lastIndex = range.start + (codePointAt(line, range.start)?.length ?? 1);
  }
  return ranges;
}
