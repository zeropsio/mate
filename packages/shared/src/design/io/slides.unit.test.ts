import { expect, it } from "vite-plus/test";

import { deckOf, moveSlide, screenNotes, withScreenNotes } from "./slides.ts";

const SCREEN = `<!doctype html>\n<title>Plans</title>\n<meta name="viewport" content="width=1920, height=1080" />\n<body class="p-20">\n  <h1>Plans</h1>\n</body>\n`;

// witness: packages/shared/src/design/io/slides.ts | return `${text.slice(0, at)}${before}${line}\n${text.slice(at)}`; → return `${line}\n${text}`;
it("DIO-NOTES: A slide's speaker notes stand in its own head beside its viewport, lines and quotes kept, changed in place and taken out for none, and nothing else of the file changes", () => {
  const noted = withScreenNotes(SCREEN, 'Open with the "why".\nThen the numbers.');
  expect(noted).toBe(
    `<!doctype html>\n<title>Plans</title>\n<meta name="viewport" content="width=1920, height=1080" />\n<meta name="notes" content="Open with the &quot;why&quot;.\nThen the numbers." />\n<body class="p-20">\n  <h1>Plans</h1>\n</body>\n`,
  );
  expect(screenNotes(noted)).toBe('Open with the "why".\nThen the numbers.');
  expect(screenNotes(withScreenNotes(noted, "Shorter"))).toBe("Shorter");
  expect(withScreenNotes(noted, "  ")).toBe(SCREEN);
  expect(screenNotes(SCREEN)).toBe("");
});

// witness: packages/shared/src/design/io/slides.ts | const to = Math.max(0, Math.min(rest.length, gap > from ? gap - 1 : gap)); → const to = Math.max(0, Math.min(rest.length, gap));
it("DIO-SLIDEORDER: A slide dragged to a gap lands there whichever way it moves, and the deck is the named slides that are still screens, else every screen", () => {
  const slides = ["a.html", "b.html", "c.html", "d.html"];
  expect(moveSlide(slides, "a.html", 3)).toEqual(["b.html", "c.html", "a.html", "d.html"]);
  expect(moveSlide(slides, "d.html", 1)).toEqual(["a.html", "d.html", "b.html", "c.html"]);
  expect(moveSlide(slides, "b.html", 2)).toEqual(slides);
  expect(deckOf(["c.html", "gone.html", "a.html"], ["a.html", "b.html", "c.html"])).toEqual([
    "c.html",
    "a.html",
  ]);
  expect(deckOf([], ["a.html", "b.html"])).toEqual(["a.html", "b.html"]);
});
