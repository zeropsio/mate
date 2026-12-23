import { expect, it } from "vite-plus/test";

import { EMPTY_MANIFEST, placeScreens, readManifest, SCREEN_GAP, writeManifest } from "./format.ts";

// witness: packages/shared/src/design/format.ts | if (key in known) { → if (true) {
it("DSG-MANIFEST: design.json reads what it can and leaves the rest at its default, and a write keeps the keys it does not know", () => {
  const before = `{"theme": "mine", "places": {"home.html": {"x": 10, "y": 20}, "bad.html": {"x": "1"}}, "slides": ["home.html", 3], "notes": [{"text": "no id"}]}`;
  const read = readManifest(before);
  expect(read).toEqual({
    ...EMPTY_MANIFEST,
    places: { "home.html": { x: 10, y: 20 } },
    slides: ["home.html"],
  });
  expect(JSON.parse(writeManifest(before, { ...read, name: "Shop", slides: [] }))).toEqual({
    theme: "mine",
    places: { "home.html": { x: 10, y: 20 } },
    name: "Shop",
  });
  expect(readManifest("{ not json")).toEqual(EMPTY_MANIFEST);
});

// witness: packages/shared/src/design/format.ts | const shownHeight = (file: string, box: Box) => Math.max(heights.get(file) ?? 0, box.height); → const shownHeight = (file: string, box: Box) => box.height;
it("DSG-PLACES: A screen stands at its own place, else where it was already shown, else in its row: each row under the lowest thing above as the screens show, left edges aligned, in its order, a phone screen after its desktop one, a screen without a row yet in the last row; breaks: a page taller than its file says lies under the row below it", () => {
  const head = (width: number) => ({ title: "", width, height: null });
  const places = placeScreens({
    screens: [
      { file: "a.html", head: head(1440) },
      { file: "b.html", head: head(390) },
      { file: "c-phone.html", head: head(390) },
      { file: "d.html", head: head(800) },
      { file: "c.html", head: head(1440) },
      { file: "e.html", head: head(800) },
    ],
    manifest: {
      ...EMPTY_MANIFEST,
      places: { "a.html": { x: 0, y: 100 } },
      rows: {
        "c-phone.html": { at: 5, n: 0 },
        "c.html": { at: 5, n: 1 },
        "d.html": { at: 9, n: 0 },
      },
    },
    held: new Map([
      ["a.html", { x: 999, y: 999 }],
      ["b.html", { x: 1600, y: 0 }],
    ]),
    // a shows 1800 tall, twice what its file says.
    heights: new Map([["a.html", 1800]]),
  });
  const first = 100 + 1800 + SCREEN_GAP * 2;
  const second = first + 900 + SCREEN_GAP * 2;
  expect([...places].map(([file, box]) => [file, box.x, box.y])).toEqual([
    ["a.html", 0, 100],
    ["b.html", 1600, 0],
    ["c-phone.html", 1440 + SCREEN_GAP, first],
    ["d.html", 0, second],
    ["c.html", 0, first],
    ["e.html", 800 + SCREEN_GAP, second],
  ]);
});
