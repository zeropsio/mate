/**
 * Lists and counts are put into words here, and nowhere else: a prose list ("a, b and c"), the
 * word a count takes ("1 file", "2 files") and a count with its noun. A surface that picks its own
 * plural or joins its own list fails the lint t3code/list-words-owner, which reads the shape: a
 * string ternary on a count of 1, Intl.ListFormat or PluralRules, a join on " and " or " or ".
 */

/** Joins words as a prose list without an Oxford comma. */
export function listWords(words: ReadonlyArray<string>, joiner: "and" | "or" = "and"): string {
  if (words.length <= 1) return words[0] ?? "";
  return `${words.slice(0, -1).join(", ")} ${joiner} ${words.at(-1)!}`;
}

/** The word a count takes: `one` for exactly 1, `many` for any other count (0 files, 2 files). */
export function oneOrMany(count: number, one: string, many: string): string {
  return count === 1 ? one : many;
}

/** A count with its noun: "1 file", "3 files", "0 copies". */
export function countWords(count: number, one: string, many: string = `${one}s`): string {
  return `${String(count)} ${oneOrMany(count, one, many)}`;
}
