import { expect, it } from "vite-plus/test";

import { readScreen } from "@t3tools/shared/design/tree";

import { wordsAfterOwn, wordsTakenOver } from "./wordsKept";

// witness: apps/web/src/components/zerops/designs/people/wordsKept.ts | wordsTakenOver(readScreen(before.text), before.words, now, "").kept; → before.words;
it("PPL-OWNUNDO: Words a person took back themselves are no longer theirs to lose, and those they left are; breaks: the next change of anybody's is said to have changed words its person undid", () => {
  const page = (...lines: ReadonlyArray<string>) =>
    `<title>Home</title>\n<body>\n${lines.map((line) => `<p>${line}</p>`).join("\n")}\n</body>`;
  const start = page("Beans", "Plans");
  const typed = page("Beans from farms", "Plans for two");
  const first = { text: typed, words: wordsAfterOwn(undefined, start, typed) };
  // One of the two taken back again by the person.
  const undone = page("Beans from farms", "Plans");
  const words = wordsAfterOwn(first, typed, undone);
  const taken = (theirs: string) =>
    wordsTakenOver(readScreen(undone), words, readScreen(theirs), "Home").taken.map(
      ({ what }) => what,
    );
  expect(taken(page("Beans from farms", "Plans", "Cart"))).toEqual([]);
  expect(taken(page("Coffee", "Plans"))).toEqual(["Home's paragraph"]);
});
