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

// witness: packages/shared/src/design/format.ts | const at = input.manifest.places[screen.file] ?? input.held.get(screen.file); → const at = input.held.get(screen.file) ?? input.manifest.places[screen.file];
it("DSG-PLACES: A screen stands at its own place, else where it was already shown, else after the placed ones in one row", () => {
  const head = (width: number) => ({ title: "", width, height: null });
  const places = placeScreens({
    screens: [
      { file: "a.html", head: head(1440) },
      { file: "b.html", head: head(390) },
      { file: "c.html", head: head(390) },
      { file: "d.html", head: head(800) },
    ],
    manifest: { ...EMPTY_MANIFEST, places: { "a.html": { x: 0, y: 100 } } },
    held: new Map([
      ["a.html", { x: 999, y: 999 }],
      ["b.html", { x: 1600, y: 0 }],
    ]),
  });
  expect([...places].map(([file, box]) => [file, box.x, box.y])).toEqual([
    ["a.html", 0, 100],
    ["b.html", 1600, 0],
    ["c.html", 1990 + SCREEN_GAP, 0],
    ["d.html", 1990 + SCREEN_GAP + 390 + SCREEN_GAP, 0],
  ]);
});
