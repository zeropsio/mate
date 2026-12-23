import { expect, it } from "vite-plus/test";

import { drewSince, sittingWords } from "./designSitting.ts";

const NOW = Date.parse("2026-12-23T12:00:00Z");

// witness: packages/client-runtime/src/zerops/designSitting.ts | return names?.[page] ?? fileWords(page); → return fileWords(page);
it("ZV-SITTINGWORDS: A row of a design's history says what stands different after it, else its screens as they were called then, and one that brought a state back says of which row; breaks: a person looking for the state before a mistake reads twenty rows called by the same screen", () => {
  const at = (time: string) => `2026-12-23T${time}:00Z`;
  const home = { files: ["home.html"], names: { "home.html": "Home" } };
  const rows = [
    { ...home, at: at("11:58"), back: at("11:57") },
    { ...home, at: at("11:57"), back: at("11:50") },
    { ...home, at: at("11:56"), back: at("10:00") },
    {
      at: at("11:55"),
      files: ["brew.html", "design.json"],
      names: { "brew.html": "Brew it at home" },
    },
    {
      at: at("11:54"),
      files: ["a.html", "b.html", "c.html", "d.html"],
      names: { "a.html": "Home", "b.html": "Plans", "c.html": "Cart", "d.html": "Pay" },
    },
    { at: at("11:53"), files: ["parts/bean-card.html", "theme.css"] },
    { at: at("11:52"), files: ["design.json"] },
    { ...home, at: at("11:50"), what: "“Dress warm”" },
  ];
  expect(rows.map((row) => sittingWords(row, rows, NOW))).toEqual([
    // One that brought back a bring-back stands for the same state.
    "Brought back · “Dress warm”",
    "Brought back · “Dress warm”",
    // Of a row the history no longer reaches.
    "Brought back · as it was 2 hours ago",
    "Brew it at home",
    "Home, Plans and 2 more screens",
    "Bean card",
    "Places and notes",
    "“Dress warm”",
  ]);
});

// witness: packages/client-runtime/src/zerops/designSitting.ts | beside !== true && files.some((file) => designFileKind(file) !== "manifest"), → beside !== true,
it("ZV-DREWSINCE: Before a person brings an earlier state back they are told whose later work goes with it, each once, never their own, nor what does not stand anyway, nor a note, which stays; breaks: a person takes another's work away without knowing", () => {
  const person = (id: string, name: string) => ({ kind: "person" as const, id, name });
  const [ana, ben, mira] = [person("a", "Ana"), person("b", "Ben"), person("m", "Mira")];
  const sittings = [
    { id: "6", by: [mira], files: ["design.json"] },
    { id: "5", by: [ana, ben], files: ["home.html"] },
    { id: "4", by: [mira], files: ["home.html"], beside: true as const },
    { id: "3", by: [ben], files: ["home.html"] },
    { id: "2", by: [ana], files: ["home.html"] },
    { id: "1", by: [ben], files: ["home.html"] },
  ];
  expect(drewSince(sittings, "2", "a")).toEqual(["Ben"]);
  expect(drewSince(sittings, "2", "b")).toEqual(["Ana"]);
  expect(drewSince(sittings, "5", "a")).toEqual([]);
});
