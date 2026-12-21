const WORD_PART = /[\p{L}\p{N}]/u;

/** Where the query stands in the text from `from` on, at the start of a word; -1 for nowhere. */
export function wordStartAt(text: string, query: string, from = 0): number {
  if (query.length === 0) return from;
  for (let at = text.indexOf(query, from); at !== -1; at = text.indexOf(query, at + 1)) {
    const before = text.slice(0, at).at(-1);
    if (before === undefined || !WORD_PART.test(before) || !WORD_PART.test(query.charAt(0)))
      return at;
  }
  return -1;
}

/** Whether a word of the text starts with what was typed, in any case. */
export function wordStarts(text: string, query: string): boolean {
  return wordStartAt(text.toLocaleLowerCase(), query.toLocaleLowerCase()) !== -1;
}
