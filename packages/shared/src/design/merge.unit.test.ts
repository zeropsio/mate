import { expect, it } from "vite-plus/test";

import { mergePage } from "./merge.ts";

const card = (name: string, words: string, look = "card p-4") =>
  `    <article class="${look}"><h2>${name}</h2><p>${words}</p></article>\n`;
const page = (cards: string, heading = "Good morning") =>
  `<!doctype html>\n<title>Home</title>\n<body>\n  <h1>${heading}</h1>\n  <section>\n${cards}  </section>\n</body>\n`;
const base = page(card("One", "First") + card("Two", "Second") + card("Three", "Third"));

// witness: packages/shared/src/design/merge.ts | const leadOurs = oursMoved && !theirsMoved; → const leadOurs = theirsMoved && !oursMoved;
it("DSG-MERGEPAGE: Two people's changes to one screen both stand, element by element: one moves a card while the other writes in it, one changes its look while the other adds a card; breaks: the second save puts the first person's card back where it was, or takes its words away", () => {
  const ours = page(
    card("Three", "Third") + card("One", "First", "card p-8") + card("Two", "Second"),
  );
  const theirs = page(
    card("One", "First") + card("Two", "Second") + card("Three", "The third") + card("Four", "New"),
  );
  expect(mergePage(base, ours, theirs)).toEqual({
    text: page(
      card("Three", "The third") +
        card("Four", "New") +
        card("One", "First", "card p-8") +
        card("Two", "Second"),
    ),
    clashes: [],
  });
});

// witness: packages/shared/src/design/merge.ts | (other) => → (other) => other === name &&
it("DSG-MERGECLASH: Where two people wrote the same words or set the same look of one element, the saved one stands and the clash names the element, and the rest of both stays; breaks: a person's words are gone from a screen and nothing says so", () => {
  const ours = page(
    card("One", "First", "card p-8") + card("Two", "Mine") + card("Three", "Third"),
    "Hello",
  );
  const theirs = page(
    card("One", "First", "card p-2") + card("Two", "Second") + card("Three", "Third"),
    "Welcome",
  );
  expect(mergePage(base, ours, theirs)).toEqual({
    text: page(
      card("One", "First", "card p-2") + card("Two", "Mine") + card("Three", "Third"),
      "Welcome",
    ),
    clashes: [
      { label: "Welcome", tag: "h1", of: "words" },
      { label: "One", tag: "article", of: "look" },
    ],
  });
});
