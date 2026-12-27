import { expect, it } from "vite-plus/test";

import type { ScreenTree } from "@t3tools/shared/design/model";

import { lieOf, pickNode, placeAmongNow, resizeBox, withAlso } from "./geometry";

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

// witness: apps/web/src/components/zerops/designs/canvas/geometry.ts |     chain.find((node) => !selected.some((each) => isWithin(input.tree, each, node))) ?? →     chain.find((node) => node === chain[0]) ??
it("CNV-PRESS-BESIDE: With a word of one row chosen, a press on the next row takes that row, on the ground between them what holds them, and ⇧ never keeps a thing chosen together with what holds it; breaks: the press jumps out to the whole section, and with ⇧ the section and its own word are chosen at once and no arrow moves them", () => {
  const parents: Record<string, string | null> = {
    section: null,
    list: "section",
    brakes: "list",
    brakesName: "brakes",
    gears: "list",
    gearsName: "gears",
  };
  const tree = {
    nodes: new Map(Object.entries(parents).map(([id, parent]) => [id, { id, parent }])),
  } as unknown as ScreenTree;
  const press = (chain: string[], chosen: string) =>
    pickNode({
      chain,
      selection: { kind: "nodes", screen: "home.html", nodes: [chosen] },
      screen: "home.html",
      tree,
      mode: "outer",
    });
  expect(press(["section", "list", "gears", "gearsName"], "brakesName")).toBe("gears");
  expect(press(["section", "list"], "brakesName")).toBe("list");
  expect(withAlso(tree, ["brakesName"], "gears")).toEqual(["brakesName", "gears"]);
  expect(withAlso(tree, ["brakesName"], "section")).toEqual(["section"]);
  expect(withAlso(tree, ["list", "section"], "brakesName")).toEqual(["brakesName"]);
});

// witness: apps/web/src/components/zerops/designs/canvas/geometry.ts |     const words = chain.find((node) => { →     const words = chain.findLast((node) => {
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

// witness: apps/web/src/components/zerops/designs/canvas/geometry.ts | const flipX = start.width + dw < 0; → const flipX = false;
it("CNV-TURN-OVER: A box whose edge or corner is pulled past the opposite one turns over and goes on growing the other way from that edge, as in Figma; breaks: Ana pulls a card's right edge over its left and it stops as a sliver one pixel wide where she let go of nothing", () => {
  const card = { x: 100, y: 200, width: 180, height: 100 };
  // The right edge 240 to the left: 60 past the left edge.
  expect(resizeBox(card, "e", { x: -240, y: 0 }, false, false)).toEqual({
    x: 40,
    y: 200,
    width: 60,
    height: 100,
  });
  // The left edge 220 to the right: 40 past the right edge.
  expect(resizeBox(card, "w", { x: 220, y: 0 }, false, false)).toEqual({
    x: 280,
    y: 200,
    width: 40,
    height: 100,
  });
  // The bottom-right corner over the top-left one.
  expect(resizeBox(card, "se", { x: -200, y: -130 }, false, false)).toEqual({
    x: 80,
    y: 170,
    width: 20,
    height: 30,
  });
  // Short of the opposite edge nothing turns.
  expect(resizeBox(card, "e", { x: -80, y: 0 }, false, false)).toEqual({
    x: 100,
    y: 200,
    width: 100,
    height: 100,
  });
});

// witness: apps/web/src/components/zerops/designs/canvas/geometry.ts |     if (previous && children.includes(previous)) return children.indexOf(previous) + 1; →     if (previous && children.includes(previous)) return children.indexOf(previous);
it("CNV-DROP-NOW: A drop lands where its line last said, among the parent's children as they are when it is let go: before the sibling the line stood before, or where that one is gone, beside the nearest sibling still standing, the one after it first, then the one before; with the parent gone there is no place and the thing stays where it was; breaks: a paragraph let go under a line another person's change took away lands at the top of the column, or a line kept after a deleted card puts the paragraph before the card above it", () => {
  // Judged: before "card" among "heading", "card", "buttons"; an agent's note came in at the top.
  expect(placeAmongNow(["h", "card", "buttons"], 1, ["note", "h", "p", "card", "buttons"])).toBe(3);
  // The card was deleted: beside the nearest one standing, after the heading.
  expect(placeAmongNow(["h", null, "buttons"], 1, ["note", "h", "p", "buttons"])).toBe(2);
  // The heading went too: before the buttons.
  expect(placeAmongNow([null, null, "buttons"], 1, ["p", "buttons"])).toBe(1);
  // Judged last, the last one gone: after the one before it.
  expect(placeAmongNow(["h", "card"], 2, ["h", "p"])).toBe(1);
  expect(placeAmongNow(["h", "card", "buttons"], 1, null)).toBeNull();
});
