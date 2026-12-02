import { expect, it } from "vite-plus/test";

import { revealStep } from "./askReveal.logic";

// witness: apps/web/src/components/ask/askReveal.logic.ts |   if (input.asked === null || input.asked.from !== input.earlier.from) →   if (input.asked === null)
it("AK24: A press to show an ask whose card stands in turns the conversation has not read reads them back a page at a time until a row holds the card, then shows it; with every turn read and no row holding it, the card is gone, and a page asked for that came back with nothing earlier was not read; breaks: the press reads one page and stops, so an ask forty turns back is never reached", () => {
  const earlier = (from: string, loading = false) => ({ from, loading });
  expect([
    revealStep({ index: -1, earlier: earlier("run 60"), asked: null }),
    revealStep({
      index: -1,
      earlier: earlier("run 60", true),
      asked: { from: "run 60", seenLoading: true },
    }),
    revealStep({
      index: -1,
      earlier: earlier("run 45"),
      asked: { from: "run 60", seenLoading: true },
    }),
    revealStep({
      index: 7,
      earlier: earlier("run 29"),
      asked: { from: "run 45", seenLoading: true },
    }),
    revealStep({ index: -1, earlier: null, asked: { from: "run 2", seenLoading: true } }),
    revealStep({
      index: -1,
      earlier: earlier("run 45"),
      asked: { from: "run 45", seenLoading: true },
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
