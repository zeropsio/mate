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

// witness: packages/shared/src/design/merge.ts | if (firstText !== before) clash(side === T ? two : one, "words"); → if (false) clash(side === T ? two : one, "words");
it("DSG-MERGESETS: An instance's changes inside it (x-set) join by the name of what they change: two people's sets of different names both stay, one person's change to a set stands, and two changes to one name keep the second text's and tell the clash once; breaks: one person's changed title inside a card is lost to the other's changed price, or a card holds two sets for one title", () => {
  const set = (name: string, words: string) => `<x-set name="${name}">${words}</x-set>`;
  const screen = (sets: string) =>
    `<!doctype html>\n<title>Shop</title>\n<body>\n  <x-card tone="moss">${sets}</x-card>\n  <p>Below</p>\n</body>\n`;
  const plain = screen("");
  const one = screen(set("Title", "Ferns for shade"));
  const two = screen(set("Price", "€12"));
  // Different names, both added: both stay.
  expect(mergePage(plain, one, two)).toEqual({
    text: screen(set("Title", "Ferns for shade") + set("Price", "€12")),
    clashes: [],
  });
  // The same name, both added their own way: the second text's stands, told once.
  const clash = mergePage(plain, screen(set("Title", "Ferns")), screen(set("Title", "Mosses")));
  expect(clash?.text).toBe(screen(set("Title", "Mosses")));
  expect(clash?.clashes).toEqual([{ label: expect.any(String), tag: "x-set", of: "words" }]);
  // One changed a set the base had, the other another set: both stand.
  const had = screen(set("Title", "Ferns") + set("Price", "€10"));
  expect(
    mergePage(
      had,
      screen(set("Title", "Ferns for shade") + set("Price", "€10")),
      screen(set("Price", "€12") + set("Title", "Ferns")),
    )?.text,
  ).toBe(screen(set("Price", "€12") + set("Title", "Ferns for shade")));
});

// witness: packages/shared/src/design/merge.ts | if (!mine.has(key)) continue; → continue;
it("DSG-MERGEMOVES: Two parts of one page moved at once by two people both stand where they were put; one part both moved stands as the second has it and is named; breaks: a person's order is undone in front of them while the other's stands", () => {
  const section = (name: string) =>
    `  <section class="py-6">\n    <h2>${name}</h2>\n  </section>\n`;
  const invite = (...names: ReadonlyArray<string>) =>
    `<!doctype html>\n<title>Invite</title>\n<body>\n${names.map(section).join("")}</body>\n`;
  const was = invite("Hero", "Calendar", "Zine", "Visit");
  expect(
    mergePage(
      was,
      invite("Calendar", "Hero", "Zine", "Visit"),
      invite("Hero", "Calendar", "Visit", "Zine"),
    ),
  ).toEqual({ text: invite("Calendar", "Hero", "Visit", "Zine"), clashes: [] });
  expect(
    mergePage(
      was,
      invite("Calendar", "Zine", "Hero", "Visit"),
      invite("Calendar", "Zine", "Visit", "Hero"),
    ),
  ).toEqual({
    text: invite("Calendar", "Zine", "Visit", "Hero"),
    clashes: [{ label: "Hero", tag: "section", of: "place" }],
  });
});

// witness: packages/shared/src/design/merge.ts | const twin = isNew(key) ? added.indexOf(text.trim()) : -1; → const twin = keys.some((one) => texts.get(one)!.trim() === text.trim()) ? 0 : -1;
it("DSG-MERGECOPY: A card one person duplicates stays while another writes in the card beside it, two copies stay two, and only the very same new card put in by both stands once; breaks: a copy vanishes from its maker's screen as a colleague's change arrives, with no word", () => {
  const [one, two, three] = [
    card("One", "First"),
    card("Two", "Second"),
    card("Three", "Third"),
  ] as const;
  const written = card("Three", "The third");
  const both = (ours: string, theirs: string) => mergePage(base, page(ours), page(theirs))?.text;
  expect(both(one + two + two + three, one + two + written)).toBe(page(one + two + two + written));
  expect(both(one + two + written, one + two + two + three)).toBe(page(one + two + two + written));
  expect(both(one + two + two + two + three, one + two + written)).toBe(
    page(one + two + two + two + written),
  );
  const added = card("Four", "New");
  expect(both(one + two + three + added, one + two + written + added)).toBe(
    page(one + two + written + added),
  );
});
