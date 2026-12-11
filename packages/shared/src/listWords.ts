/** Joins words as a prose list without an Oxford comma. */
export function listWords(words: ReadonlyArray<string>, joiner: "and" | "or" = "and"): string {
  if (words.length <= 1) return words[0] ?? "";
  return `${words.slice(0, -1).join(", ")} ${joiner} ${words.at(-1)!}`;
}
