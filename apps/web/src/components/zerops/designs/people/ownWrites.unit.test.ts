import { expect, it } from "vite-plus/test";

import { readScreen } from "@t3tools/shared/design/tree";

import { ownWrites } from "./ownWrites";
import { wordsAfterOwn, wordsTakenOver } from "./wordsKept";

const HOME = "home.html";
const file = (text: string | null) => new Map([[HOME, text]]);

// witness: apps/web/src/components/zerops/designs/people/ownWrites.ts | ? "behind" : "own"; → ? "theirs" : "own";
it("PPL-OWNWRITE: What a canvas wrote is its person's own whenever the Mate tells it back, before the answer or after later writes of theirs; a text it never sent is somebody else's, and so is an old one of its own put back over it; breaks: a person alone is told that someone changed their words", () => {
  const early = ownWrites();
  early.send(file("copy"));
  expect(early.told(HOME, "copy")).toBe("own");

  const quick = ownWrites();
  for (const text of ["one", "two", "three"]) {
    quick.send(file(text));
    quick.answered("written");
  }
  expect(quick.told(HOME, "one")).toBe("behind");
  expect(quick.told(HOME, "three")).toBe("own");

  const met = ownWrites();
  met.send(file("mine"));
  met.answered("written");
  expect(met.told(HOME, "hers")).toBe("theirs");
  expect(met.told(HOME, "mine")).toBe("theirs");

  const refused = ownWrites();
  refused.send(file("mine"));
  refused.answered("conflict");
  expect(refused.told(HOME, "mine")).toBe("theirs");

  const gone = ownWrites();
  gone.send(file(null));
  gone.answered("written");
  expect(gone.told(HOME, null)).toBe("own");
});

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

// witness: apps/web/src/components/zerops/designs/people/ownWrites.ts | by === "project" ? -1 : → by === "server" ? -1 :
it("PPL-NOTECHO: A text another Mate or the project's history wrote is somebody else's even where the person once wrote the same, while a late echo of the person's own write stays theirs; breaks: a canvas stands on a design its Mate's file no longer holds until a reload", () => {
  const sent = () => {
    const own = ownWrites();
    for (const text of ["with the rectangle", "undone"]) {
      own.send(file(text));
      own.answered("written");
    }
    return own;
  };
  expect(sent().told(HOME, "with the rectangle", "project")).toBe("theirs");
  const late = sent();
  expect(late.told(HOME, "with the rectangle", "person")).toBe("behind");
  expect(late.told(HOME, "undone", "person")).toBe("own");
});
