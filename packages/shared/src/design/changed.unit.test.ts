import { expect, it } from "vite-plus/test";

import { changeWords } from "./changed.ts";

const page = (heading: string, ...lines: ReadonlyArray<string>) =>
  `<title>Invite</title>\n<body>\n  <h1 class="text-4xl">${heading}</h1>\n${lines.map((line) => `  <p>${line}</p>\n`).join("")}</body>\n`;
const theme = (sun: string, ink: string) =>
  `@theme {\n  --color-sun: ${sun};\n  --color-ink: ${ink};\n}\n`;

// witness: packages/shared/src/design/changed.ts | if (from.has(node.parent!)) changed.added.push(node.label); → changed.added.push(node.label);
it("DSG-CHANGEWORDS: What two states of a design differ in is said in a few words: the one sentence written, what was added or deleted, whose look, the order, how many colours, and which screen moved only where nothing else differs; breaks: a person opens the rows of the history one by one to find a sentence", () => {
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
      was.replace("text-4xl", "text-4xl left-[12px]").replace("<p>", '<p class="left-[3px]">'),
      was.replace("<title>Invite</title>", "<title>Settings</title>"),
    ].map(said),
  ).toEqual([
    "“Dress very warm”",
    "2 texts",
    "Map added",
    "Dress warm deleted",
    "Order",
    "Type of Spring party",
    "Moved 2 layers",
    "Renamed to “Settings”",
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
    "Invite moved",
  );
});

// witness: packages/shared/src/design/changed.ts | const written = now.filter(({ id }) => !before.has(id)); → const written = now;
it("DSG-NOTEWORDS: What two states differ in on the canvas itself is said by its words: the note or the answer written, how many were deleted, the design's new name, the screen that moved; breaks: ten rows of the history read Notes", () => {
  const note = (id: string, text: string, ...answers: ReadonlyArray<string>) => ({
    id,
    text,
    by: "Ana",
    at: "2026-12-23T10:00:00Z",
    x: 0,
    y: 0,
    replies: answers.map((answer) => ({ by: "Ben", at: "2026-12-23T10:05:00Z", text: answer })),
  });
  const said = (was: object, now: object) =>
    changeWords(
      new Map([["design.json", JSON.stringify(was)]]),
      new Map([["design.json", JSON.stringify(now)]]),
      ["design.json"],
      { "invite.html": "Invitation" },
    );
  const [price, door] = [note("a", "Is this the right price?"), note("b", "Finding the door")];
  const place = (x: number) => ({ places: { "invite.html": { x, y: 0 } } });
  expect([
    said({ notes: [price] }, { notes: [price, door] }),
    said({ notes: [price] }, { notes: [note("a", "Is this the right price?", "It is.")] }),
    said({ notes: [price, door] }, { notes: [price] }),
    said({ notes: [], name: "Party" }, { notes: [], name: "Winter party" }),
    said(place(0), place(900)),
  ]).toEqual([
    "Note “Finding the door”",
    "Answer “It is.”",
    "Note deleted",
    "Renamed “Winter party”",
    "Invitation moved",
  ]);
});

// witness: packages/shared/src/design/changed.ts | else photos.add(photo); → else pictures++;
it("DSG-PHOTOWORDS: One Done of the photo editor is said as one act, the photo edited, however many of its squares and states it wrote, and the page's picture pointed at its new state is not said again; a picture put in beside it is still counted; breaks: a row of the history reads Picture of Hero and 16 pictures for one edit of one photo", () => {
  const hero = (src: string) =>
    `<title>Home</title>\n<body>\n  <img data-label="Hero" src="${src}">\n</body>\n`;
  const tiles = Array.from(
    { length: 15 },
    (_, i) => `assets/egret-2mp.photo/t-${String(i).padStart(16, "0")}.png`,
  );
  const flat = "assets/egret-2mp.photo/egret-2mp-1.webp";
  const done = (more: ReadonlyArray<string>) =>
    changeWords(
      new Map([["home.html", hero("assets/egret-2mp.png")]]),
      new Map([["home.html", hero(flat)]]),
      ["home.html", ...tiles, flat, ...more],
    );
  expect(done([])).toBe("Egret 2mp edited in the photo editor");
  expect(done(["assets/fern.png"])).toBe("1 picture and Egret 2mp edited in the photo editor");
});
