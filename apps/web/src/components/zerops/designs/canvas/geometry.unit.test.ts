import { expect, it } from "vite-plus/test";

import type { ScreenTree } from "@t3tools/shared/design/model";

import {
  cornerHandleAt,
  cornerPull,
  lieOf,
  pickNode,
  placeAmongNow,
  resizeBox,
  roomOffsets,
  roundable,
  showsCorners,
  snappedRadius,
  turnAngle,
  withAlso,
} from "./geometry";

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

// witness: apps/web/src/components/zerops/designs/canvas/geometry.ts |   const radius = ((own.x - x) * inX + (own.y - y) * inY) / 2; →   const radius = ((at.x - x) * inX + (at.y - y) * inY) / 2;
it("CNV-CORNER-PULL: A corner's handle pulled in rounds the box by how far it went in, across and down alike, from none to half its shorter side, also on a box turned a quarter; breaks: a card turned on its side rounds the wrong way, or past its middle into a shape that is no box", () => {
  const card = { x: 0, y: 0, width: 200, height: 100 };
  expect(cornerPull(card, 0, "nw", { x: 20, y: 30 })).toBe(25);
  expect(cornerPull(card, 0, "se", { x: 180, y: 80 })).toBe(20);
  // Out past the corner it is square; in past the middle as round as it gets.
  expect(cornerPull(card, 0, "nw", { x: -10, y: -10 })).toBe(0);
  expect(cornerPull(card, 0, "nw", { x: 150, y: 90 })).toBe(50);
  // Turned 90°, its own top left corner stands at the page's top right: 20 in there is 20.
  expect(cornerPull(card, 90, "nw", { x: 130, y: -30 })).toBeCloseTo(20);
});

// witness: apps/web/src/components/zerops/designs/canvas/geometry.ts |   ].filter(({ off }) => off <= reach); →   ].filter(() => true);
it("CNV-CORNER-SNAP: A pulled radius catches the theme's radius nearest it, none or full where it comes within reach of one, and is otherwise whole pixels; breaks: every pull lands on the theme's last radius, or a corner meant square keeps a pixel of round", () => {
  const radii = [
    { name: "--radius-md", px: 6 },
    { name: "--radius-lg", px: 8 },
  ];
  expect(snappedRadius(7.3, radii, 50, 2)).toEqual({ kind: "token", px: 8, name: "--radius-lg" });
  expect(snappedRadius(1.5, radii, 50, 2)).toEqual({ kind: "length", px: 0 });
  expect(snappedRadius(49, radii, 50, 2)).toEqual({ kind: "full", px: 50 });
  expect(snappedRadius(20.4, radii, 50, 2)).toEqual({ kind: "length", px: 20 });
});

// witness: apps/web/src/components/zerops/designs/canvas/geometry.ts |     : Math.abs(free - quarter) <= TURN_CATCH →     : Math.abs(free - quarter) < 0
it("CNV-TURN-ANGLE: A turning handle pulled round a thing's middle turns it by the angle swept, clockwise, from the turn it had, in whole degrees within a half turn either way; ⇧ holds it to 15° and near a quarter turn it catches by itself; breaks: a card meant straight stands at 2°, or turning past a half turn runs away to 190°", () => {
  const middle = { x: 0, y: 0 };
  expect(turnAngle(middle, { x: 100, y: 0 }, { x: 0, y: 100 }, 0, false)).toBe(90);
  expect(turnAngle(middle, { x: 100, y: 0 }, { x: 100, y: 30 }, 10, false)).toBe(27);
  expect(turnAngle(middle, { x: 100, y: 0 }, { x: 100, y: 30 }, 10, true)).toBe(30);
  // 2.5° from straight catches; 3.5° does not.
  expect(turnAngle(middle, { x: 100, y: 0 }, { x: 100, y: 4.37 }, 0, false)).toBe(0);
  expect(turnAngle(middle, { x: 100, y: 0 }, { x: 100, y: 6.12 }, 0, false)).toBe(4);
  expect(turnAngle(middle, { x: 100, y: 0 }, { x: 100, y: 36.4 }, 170, false)).toBe(-170);
});

// witness: apps/web/src/components/zerops/designs/canvas/geometry.ts |   const into = Math.min(Math.max(radius, inset), Math.min(box.width, box.height) / 2); →   const into = Math.min(radius, Math.min(box.width, box.height) / 2);
it("CNV-CORNER-HANDLE: A corner's handle stands in from its corner as far as the corner is round, never nearer than its inset nor past the middle, and shows only where the box is large enough on screen that it stays a finger from the resize handles; breaks: on a square box the corner's handle sits on the resize handle and a pull to resize rounds it", () => {
  const card = { x: 0, y: 0, width: 200, height: 100 };
  expect(cornerHandleAt(card, "se", 0, 12)).toEqual({ x: 188, y: 88 });
  expect(cornerHandleAt(card, "se", 30, 12)).toEqual({ x: 170, y: 70 });
  expect(cornerHandleAt(card, "nw", 80, 12)).toEqual({ x: 50, y: 50 });
  expect(showsCorners({ x: 0, y: 0, width: 30, height: 30 }, 1)).toBe(false);
  expect(showsCorners({ x: 0, y: 0, width: 30, height: 30 }, 2)).toBe(false);
  expect(showsCorners({ x: 0, y: 0, width: 30, height: 30 }, 3)).toBe(true);
});

// witness: apps/web/src/components/zerops/designs/canvas/geometry.ts |   return painted || picture || border; →   return true;
it("CNV-ROUNDABLE: A box with a ground of its own, a border or a picture, and a picture or a field whatever its ground, can be rounded on the canvas; a line of words with no ground and a table's row or cell cannot; breaks: a headline shows four corner handles that round nothing anybody sees", () => {
  const none = {
    "background-color": "rgba(0, 0, 0, 0)",
    "background-image": "none",
    "border-top-width": "0px",
  };
  expect(roundable("div", { ...none, "background-color": "rgb(51, 102, 153)" })).toBe(true);
  expect(roundable("div", { ...none, "border-top-width": "1px" })).toBe(true);
  expect(roundable("section", { ...none, "background-image": "url(a.png)" })).toBe(true);
  expect(roundable("img", none)).toBe(true);
  expect(roundable("h1", none)).toBe(false);
  expect(roundable("td", { ...none, "background-color": "rgb(255, 255, 255)" })).toBe(false);
});

// witness: apps/web/src/components/zerops/designs/canvas/geometry.ts |   const slots = children.filter((slot) => !slot.free); →   const slots = children;
it("CNV-FREEROOM: Ben pulls the stamp that stands free over the opening's photo while Juno's write lands: nothing in the opening slides to close its room, since it never took any, nor does what stands free beside it; breaks: the header slides down the photo under his hand, and the stamp let go there is put into the header's row of links, its place gone", () => {
  const slots = [
    { node: "photo", box: { x: 0, y: 0, width: 1440, height: 580 }, free: true },
    { node: "header", box: { x: 0, y: 0, width: 1440, height: 76 }, free: false },
    { node: "headline", box: { x: 72, y: 132, width: 760, height: 230 }, free: true },
    { node: "stamp", box: { x: 640, y: 352, width: 136, height: 136 }, free: true },
  ];
  expect(roomOffsets(slots, new Set(["stamp"]), null, "column")).toEqual({});
});
