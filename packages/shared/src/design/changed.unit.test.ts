import { expect, it } from "vite-plus/test";

import { changeWords } from "./changed.ts";

const page = (heading: string, ...lines: ReadonlyArray<string>) =>
  `<title>Invite</title>\n<body>\n  <h1 class="text-4xl">${heading}</h1>\n${lines.map((line) => `  <p>${line}</p>\n`).join("")}</body>\n`;
const theme = (sun: string, ink: string) =>
  `@theme {\n  --color-sun: ${sun};\n  --color-ink: ${ink};\n}\n`;

// witness: packages/shared/src/design/changed.ts | if (from.has(node.parent!)) changed.added.push(node.label); → changed.added.push(node.label);
it("DSG-CHANGEWORDS: What two states of a design differ in is said in a few words: the one sentence written, what was added or deleted, whose look, the order, how many colours, and places only where nothing else differs; breaks: a person opens the rows of the history one by one to find a sentence", () => {
  const was = page("Spring party", "Saturday", "Dress warm", "RSVP to Ana");
  const card = `<article><h2>Map</h2><p>By the river</p></article>`;
  const said = (now: string) =>
    changeWords(new Map([["invite.html", was]]), new Map([["invite.html", now]]), ["invite.html"]);
  expect(
    [
      page("Spring party", "Saturday", "Dress very warm", "RSVP to Ana"),
      page("Garden party", "Sunday", "Dress warm", "RSVP to Ana"),
      page("Spring party", "Saturday", "Dress warm", "RSVP to Ana").replace(
        "</body>",
        `${card}</body>`,
      ),
      page("Spring party", "Saturday", "RSVP to Ana"),
      page("Spring party", "Dress warm", "Saturday", "RSVP to Ana"),
      was.replace("text-4xl", "text-6xl"),
    ].map(said),
  ).toEqual([
    "“Dress very warm”",
    "2 texts",
    "Map added",
    "Dress warm deleted",
    "Order",
    "Look of Spring party",
  ]);
  const state = (
    sun: string,
    ink: string,
    x: number,
    more: Readonly<Record<string, string>> = {},
  ) =>
    new Map(
      Object.entries({
        "theme.css": theme(sun, ink),
        "design.json": JSON.stringify({ places: { "invite.html": { x, y: 0 } } }),
        ...more,
      }),
    );
  const files = ["design.json", "theme.css", "map.html"];
  expect(
    changeWords(
      state("gold", "black", 0),
      state("orange", "navy", 9, { "map.html": page("Map") }),
      files,
      { "map.html": "Map" },
    ),
  ).toBe("Map added and 2 colours");
  expect(changeWords(state("gold", "black", 0), state("gold", "black", 9), ["design.json"])).toBe(
    "Places",
  );
});
