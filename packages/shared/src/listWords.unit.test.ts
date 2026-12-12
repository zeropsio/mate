import { expect, it } from "vite-plus/test";
import { countWords, listWords, oneOrMany } from "./listWords.ts";

// witness: packages/shared/src/listWords.ts | if (words.length <= 1) return words[0] ?? ""; → if (words.length <= 2) return words.join("");
it('SH-LIST: Words read as an empty, single or comma-separated prose list joined by "and" by default or "or" when asked', () => {
  expect([
    listWords([]),
    listWords(["a"]),
    listWords(["a", "b"]),
    listWords(["a", "b", "c"]),
    listWords(["a", "b", "c"], "or"),
  ]).toEqual(["", "a", "a and b", "a, b and c", "a, b or c"]);
});

// witness: packages/shared/src/listWords.ts | return count === 1 ? one : many; → return count <= 1 ? one : many;
it("SH-COUNT: A count takes its singular only at exactly one, and a count with its noun reads its number first", () => {
  expect([
    oneOrMany(0, "file", "files"),
    oneOrMany(1, "file", "files"),
    oneOrMany(2, "file", "files"),
    countWords(1, "copy", "copies"),
    countWords(3, "copy", "copies"),
    countWords(2, "change"),
  ]).toEqual(["files", "file", "files", "1 copy", "3 copies", "2 changes"]);
});
