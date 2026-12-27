import { expect, it } from "vite-plus/test";

import { readScreen } from "@t3tools/shared/design/tree";

import { groundOf, keepsPaper, pageTheme, schemeOfColour } from "./ground";

const COLOURS = `@theme {
  --color-ground: #faf8f3;
  --color-card: #ffffff;
}

[data-theme="dark"] {
  --color-ground: #121614;
  --color-card: #1a201d;
}
`;
/** The same colours, and the page's own ground set by the theme for the whole document. */
const GROUNDED = `${COLOURS}\nbody {\n  background: var(--color-ground);\n}\n`;

const page = (body: string) => {
  const text = `<title>Home</title>\n${body}\n`;
  return { tree: readScreen(text), text };
};

// witness: apps/web/src/components/zerops/designs/stage/ground.ts | const own = ownTheme(page) ?? shown; → const own = shown;
it("STG-PAGEGROUND: A page with no picture yet stands in the ground it will paint itself: its body's own colour, else the one its design's theme gives the document in the page's own theme, else white, whatever the app around it looks like; breaks: a new page standing black in the dark app until it draws", () => {
  expect({
    nothing: groundOf(page("<body>\n  <h1>Hi</h1>\n</body>"), pageTheme(COLOURS), "dark"),
    themed: groundOf(page("<body>\n  <h1>Hi</h1>\n</body>"), pageTheme(GROUNDED), null),
    themedDark: groundOf(page("<body>\n  <h1>Hi</h1>\n</body>"), pageTheme(GROUNDED), "dark"),
    ownTheme: groundOf(page('<body data-theme="dark">\n</body>'), pageTheme(GROUNDED), null),
    own: groundOf(page('<body class="bg-card">\n</body>'), pageTheme(GROUNDED), null),
  }).toEqual({
    nothing: "#ffffff",
    themed: "#faf8f3",
    themedDark: "#121614",
    ownTheme: "#121614",
    own: "#ffffff",
  });
});

// witness: apps/web/src/components/zerops/designs/stage/ground.ts | holdsWords && page !== ground; → holdsWords;
it("STG-LOOSEPAPER: A loose thing stands on no paper, but for words shown in another scheme than the canvas's ground as the viewer sees it, which keep their page's paper; a shape never has one; breaks: black words of a light design stand unreadable on a dark app's ground, or a circle wears a square of paper", () => {
  const cases: ReadonlyArray<readonly [boolean, "light" | "dark", "light" | "dark", boolean]> = [
    [true, "light", "dark", true],
    [true, "dark", "light", true],
    [true, "light", "light", false],
    [true, "dark", "dark", false],
    [false, "light", "dark", false],
    [false, "dark", "light", false],
  ];
  for (const [words, page, ground, paper] of cases)
    expect([words, page, ground, keepsPaper(words, page, ground)]).toEqual([
      words,
      page,
      ground,
      paper,
    ]);
  expect(
    ["#faf8f3", "#121614", "rgb(18 22 20)", "oklch(0.21 0.01 160)"].map(schemeOfColour),
  ).toEqual(["light", "dark", "dark", "dark"]);
});
