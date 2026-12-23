import { expect, it } from "vite-plus/test";

import { sittingWords } from "./designSitting.ts";

const NOW = Date.parse("2026-12-23T12:00:00Z");

// witness: packages/client-runtime/src/zerops/designSitting.ts | names?.[file] ?? fileWords(file) → fileWords(file)
it("ZV-SITTINGWORDS: A row of a design's history calls its screens as they were called then, says of when a state brought back is, and says places and notes where nothing else changed; breaks: a row names a screen by what stands in its file today", () => {
  const rows = [
    { files: ["brew.html", "design.json"], names: { "brew.html": "Brew it at home" } },
    {
      files: ["a.html", "b.html", "c.html", "d.html"],
      names: { "a.html": "Home", "b.html": "Plans", "c.html": "Cart", "d.html": "Pay" },
    },
    { files: ["parts/bean-card.html", "theme.css"] },
    { files: ["design.json"] },
    { files: ["home.html"], names: { "home.html": "Home" }, back: "2026-12-23T10:00:00Z" },
  ];
  expect(rows.map((row) => sittingWords(row, NOW))).toEqual([
    "Brew it at home",
    "Home, Plans and 2 more screens",
    "Bean card",
    "Places and notes",
    "Brought back · as it was 2 hours ago",
  ]);
});
