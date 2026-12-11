import { expect, it } from "vite-plus/test";
import { listWords } from "./listWords.ts";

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
