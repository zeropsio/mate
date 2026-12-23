import { expect, it } from "vite-plus/test";

import type { ScreenTree } from "@t3tools/shared/design/model";

import { lieOf, pickNode } from "./geometry";

// witness: apps/web/src/components/zerops/designs/canvas/geometry.ts |   const row = spread("x") > spread("y"); →   const row = false;
it("CNV-LIE: Things wrapped in a layout keep how they lie: side by side they become a row, one under another a column, with the room that stood between them as the gap; breaks: three links in a line turn into a column eight pixels apart, and the person sets direction and gap by hand each time", () => {
  const link = (x: number, y: number, width = 60) => ({ x, y, width, height: 20 });
  expect(lieOf([link(0, 0), link(84, 2), link(168, 0)])).toEqual({ direction: "row", gap: 24 });
  expect(lieOf([link(0, 96, 300), link(0, 0, 200), link(0, 40, 120)])).toEqual({
    direction: "column",
    gap: 20,
  });
  // Lying over each other they have no room between them, never less than none.
  expect(lieOf([link(0, 0), link(30, 0)])).toEqual({ direction: "row", gap: 0 });
  expect(lieOf([link(5, 5)])).toEqual({ direction: "column", gap: 0 });
});

// witness: apps/web/src/components/zerops/designs/canvas/geometry.ts |     return at === -1 ? null : (chain[at + 1] ?? null); →     return at === -1 ? null : (chain.at(-1) ?? null);
it("CNV-PRESS-IN: A second press on what is already selected goes exactly one level in, towards what is under the pointer, and a first press stays at the level the person is at; breaks: a card in a grid in a section is reached only by two double presses, or one press on a selected section jumps straight to a word", () => {
  const parents: Record<string, string | null> = {
    menu: null,
    grid: "menu",
    card: "grid",
    name: "card",
    other: "grid",
  };
  const tree = {
    nodes: new Map(
      Object.entries(parents).map(([id, parent]) => [id, { id, parent, typable: id === "name" }]),
    ),
  } as unknown as ScreenTree;
  const chain = ["menu", "grid", "card", "name"];
  const pick = (nodes: string[], mode: "outer" | "in") =>
    pickNode({
      chain,
      selection: { kind: "nodes", screen: "home.html", nodes },
      screen: "home.html",
      tree,
      mode,
    });
  expect(pick([], "outer")).toBe("menu");
  expect(pick(["menu"], "in")).toBe("grid");
  expect(pick(["grid"], "in")).toBe("card");
  expect(pick(["card"], "in")).toBe("name");
  expect(pick(["name"], "in")).toBeNull();
  // Beside a selected card a first press takes its neighbour's level, not the section.
  expect(pick(["other"], "outer")).toBe("card");
});

// witness: apps/web/src/components/zerops/designs/canvas/geometry.ts |     const words = chain.find((node) => input.tree.nodes.get(node)?.typable === true); →     const words = chain.findLast((node) => input.tree.nodes.get(node)?.typable === true);
it("CNV-PRESS-WORDS: A double press on words means the whole line they stand in, whichever word of it was pressed: its slanted word is part of it; breaks: pressing twice on the slanted word of a headline selects that word alone and the rest of the headline cannot be written", () => {
  const parents: Record<string, string | null> = {
    hero: null,
    headline: "hero",
    slanted: "headline",
  };
  const tree = {
    nodes: new Map(
      Object.entries(parents).map(([id, parent]) => [id, { id, parent, typable: id !== "hero" }]),
    ),
  } as unknown as ScreenTree;
  const pick = (nodes: string[]) =>
    pickNode({
      chain: ["hero", "headline", "slanted"],
      selection:
        nodes.length > 0 ? { kind: "nodes", screen: "home.html", nodes } : { kind: "none" },
      screen: "home.html",
      tree,
      mode: "deeper",
    });
  expect(pick([])).toBe("headline");
  expect(pick(["hero"])).toBe("headline");
});
