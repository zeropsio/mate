import { expect, it } from "vite-plus/test";

import { revealStep } from "./askReveal.logic";

// witness: apps/web/src/components/ask/askReveal.logic.ts |   if (input.asked === null || input.asked.from !== input.earlier.from) →   if (input.asked === null)
it("AK24: A press to show an ask whose card stands in turns the conversation has not read reads them back a page at a time until a row holds the card, then shows it; with every turn read and no row holding it, the card is gone, and a page asked for that came back with nothing earlier was not read; breaks: the press reads one page and stops, so an ask forty turns back is never reached", () => {
  const earlier = (from: string, loading = false) => ({ from, loading });
  expect([
    revealStep({
      index: -1,
      earlier: earlier("run 60"),
      asked: null,
      elsewhere: false,
      known: false,
      reading: false,
    }),
    revealStep({
      index: -1,
      earlier: earlier("run 60", true),
      asked: { from: "run 60", seenLoading: true },
      elsewhere: false,
      known: false,
      reading: false,
    }),
    revealStep({
      index: -1,
      earlier: earlier("run 45"),
      asked: { from: "run 60", seenLoading: true },
      elsewhere: false,
      known: false,
      reading: false,
    }),
    revealStep({
      index: 7,
      earlier: earlier("run 29"),
      asked: { from: "run 45", seenLoading: true },
      elsewhere: false,
      known: false,
      reading: false,
    }),
    revealStep({
      index: -1,
      earlier: null,
      asked: { from: "run 2", seenLoading: true },
      elsewhere: false,
      known: false,
      reading: false,
    }),
    revealStep({
      index: -1,
      earlier: earlier("run 45"),
      asked: { from: "run 45", seenLoading: true },
      elsewhere: false,
      known: false,
      reading: false,
    }),
  ]).toEqual([
    { kind: "read-earlier" },
    { kind: "wait" },
    { kind: "read-earlier" },
    { kind: "show", index: 7 },
    { kind: "gone" },
    { kind: "unread" },
  ]);
});

// witness: apps/web/src/components/ask/askReveal.logic.ts |   if (input.elsewhere && !input.known) return nowhere; →   if (input.elsewhere) return nowhere;
it("AK39: A press to show a work's card the conversation is known to hold goes to its card however much of the conversation is read, reading its earlier turns back to it, and to the work's sheet only where none of its turns holds the card or nothing places the card in the conversation; breaks: the same row scrolls to its card one time and opens its sheet the next, by how much of the conversation happens to be read", () => {
  const earlier = { from: "run 60", loading: false };
  const work = { index: -1, asked: null, elsewhere: true, reading: false } as const;
  expect([
    revealStep({ ...work, earlier, known: true }),
    revealStep({ ...work, earlier: null, known: true }),
    revealStep({ ...work, earlier, known: false }),
    revealStep({ ...work, index: 4, earlier, known: false }),
  ]).toEqual([
    { kind: "read-earlier" },
    { kind: "elsewhere" },
    { kind: "elsewhere" },
    { kind: "show", index: 4 },
  ]);
});

// witness: apps/web/src/components/ask/askReveal.logic.ts |   if (input.reading) return { kind: "wait" }; →   if (input.reading && input.earlier !== null) return { kind: "wait" };
it("AK-READING: A press to show a work's card the conversation is known to hold waits while a change of the conversation's runs has a Work verdict HQ has not read, whatever is read of its turns, and shows the card once a row holds it; one nothing says the conversation holds goes to its sheet at once; breaks: a press from Needs you opens the Draft's sheet and its card pops into the conversation a moment later", () => {
  const work = { index: -1, asked: null, elsewhere: true, known: true, reading: true } as const;
  expect([
    revealStep({ ...work, earlier: { from: "run 60", loading: false } }),
    revealStep({ ...work, earlier: null }),
    revealStep({ ...work, earlier: null, index: 3 }),
    revealStep({ ...work, earlier: null, reading: false }),
    revealStep({ ...work, earlier: null, known: false }),
  ]).toEqual([
    { kind: "wait" },
    { kind: "wait" },
    { kind: "show", index: 3 },
    { kind: "elsewhere" },
    { kind: "elsewhere" },
  ]);
});
