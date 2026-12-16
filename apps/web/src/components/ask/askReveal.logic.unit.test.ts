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
    }),
    revealStep({
      index: -1,
      earlier: earlier("run 60", true),
      asked: { from: "run 60", seenLoading: true },
      elsewhere: false,
      known: false,
    }),
    revealStep({
      index: -1,
      earlier: earlier("run 45"),
      asked: { from: "run 60", seenLoading: true },
      elsewhere: false,
      known: false,
    }),
    revealStep({
      index: 7,
      earlier: earlier("run 29"),
      asked: { from: "run 45", seenLoading: true },
      elsewhere: false,
      known: false,
    }),
    revealStep({
      index: -1,
      earlier: null,
      asked: { from: "run 2", seenLoading: true },
      elsewhere: false,
      known: false,
    }),
    revealStep({
      index: -1,
      earlier: earlier("run 45"),
      asked: { from: "run 45", seenLoading: true },
      elsewhere: false,
      known: false,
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
  const work = { index: -1, asked: null, elsewhere: true } as const;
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

// witness: apps/web/src/components/ask/askReveal.logic.ts | draft.holder === "elsewhere" → draft.holder !== "none"
it("AK-DRAFTPLACE: A press on a Draft goes to its card where a run of the conversation left it, waiting only while that Draft's own Work verdict is unread and opening its sheet where no row draws it; one no run of the conversation left waits for HQ's Work of it, then goes to another conversation HQ says holds its card, else, HQ naming none or this very one, to its sheet at once, and never reads the conversation's earlier turns; breaks: a press on a Draft whose card is in another conversation reads this one's whole history before its sheet opens, or a press opens the conversation the person is already in and nothing happens", () => {
  const press = {
    index: -1,
    earlier: { from: "run 60", loading: false },
    asked: null,
    elsewhere: true,
    known: false,
  } as const;
  const place = { left: true, unread: false, holder: "none" } as const;
  expect([
    revealStep({ ...press, index: 3, draft: place }),
    revealStep({ ...press, draft: { ...place, unread: true } }),
    revealStep({ ...press, draft: place }),
    revealStep({ ...press, draft: { ...place, left: false, holder: "reading" } }),
    revealStep({ ...press, draft: { ...place, left: false, holder: "elsewhere" } }),
    revealStep({ ...press, draft: { ...place, left: false, holder: "here" } }),
    revealStep({ ...press, draft: { ...place, left: false } }),
    revealStep({ ...press, earlier: null, draft: { ...place, left: false } }),
  ]).toEqual([
    { kind: "show", index: 3 },
    { kind: "wait" },
    { kind: "elsewhere" },
    { kind: "wait" },
    { kind: "conversation" },
    { kind: "elsewhere" },
    { kind: "elsewhere" },
    { kind: "elsewhere" },
  ]);
});
