import { expect, it } from "vite-plus/test";

import { mateNamedFiles } from "@t3tools/client-runtime/data/fixtures";
import { applyEdit } from "@t3tools/shared/design/edit";
import { looseThingOf } from "@t3tools/shared/design/loose";
import { readScreen } from "@t3tools/shared/design/tree";

import { createDesignSession } from "../designSession";
import { newScreenAt } from "./screenCopies";
import type { DesignSource } from "../source";

const RECT = "rectangle.html";
const rectangle = `<!doctype html>\n<title>Rectangle</title>\n<meta name="viewport" content="width=120, height=80" />\n<body>\n  <div class="absolute left-0 top-0 h-[80px] w-[120px] bg-brand" data-name="Rectangle"></div>\n</body>\n`;
const manifest = JSON.stringify({ places: { [RECT]: { x: 400, y: 300 } } });

// witness: apps/web/src/components/zerops/designs/canvas/loosePages.ts | const moved = own.x !== 0 || own.y !== 0; → const moved = false;
it("CNV-LOOSE: A loose thing nudged, resized or copied stays one thing: its page moves and sizes with it, a copy stands loose on a page of its own, and one undo takes each back whole; breaks: a box drawn on the ground and pulled is cut away by its page, leaving an empty paper", () => {
  const told = mateNamedFiles();
  const files = new Map([
    ["design.json", told("design.json", manifest)],
    [RECT, told(RECT, rectangle)],
  ]);
  const source: DesignSource = {
    path: "app/design/fernwood",
    state: "live",
    files,
    assets: new Map(),
    mayEdit: true,
    order: { seat: "juno", clock: 0 },
    hands: [],
    write: () => new Promise(() => {}),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  };
  const store = createDesignSession(source);
  store.getState().sync(source);
  const thing = () => {
    const tree = readScreen(store.getState().files.get(RECT)!.text);
    return { tree, node: looseThingOf(tree, null) };
  };
  const place = (file: string) => {
    const box = store.getState().places.get(file);
    return box && { x: box.x, y: box.y };
  };

  // Nudged 30 right and 20 down: the page goes there, the thing stays at its corner.
  store
    .getState()
    .edit(RECT, { kind: "style", nodes: [thing().node!], set: { left: "30px", top: "20px" } });
  expect(thing().node).not.toBe(null);
  expect(place(RECT)).toEqual({ x: 430, y: 320 });

  // Made wider: its page is as wide.
  store.getState().edit(RECT, { kind: "style", nodes: [thing().node!], set: { width: "200px" } });
  expect(thing().node).not.toBe(null);
  expect(thing().tree.head.width).toBe(200);

  // Copied and the copy moved on: a page of its own beside, chosen; the first stays whole.
  const before = new Set(store.getState().files.keys());
  const duplicate = { kind: "duplicate" as const, nodes: [thing().node!] };
  const copied = applyEdit(store.getState().files.get(RECT)!.text, duplicate, null)!.selection;
  store
    .getState()
    .edit(RECT, [duplicate, { kind: "style", nodes: copied, set: { left: "240px" } }]);
  const made = [...store.getState().files.keys()].filter((file) => !before.has(file));
  expect(made).toHaveLength(1);
  const copy = readScreen(store.getState().files.get(made[0]!)!.text);
  expect(looseThingOf(copy, null)).not.toBe(null);
  expect(place(made[0]!)).toEqual({ x: 670, y: 320 });
  expect(thing().node).not.toBe(null);
  expect(store.getState().selection).toMatchObject({ kind: "nodes", screen: made[0] });

  // One undo each: the copy goes, then the width, then the place.
  store.getState().undoChange();
  expect(store.getState().files.has(made[0]!)).toBe(false);
  store.getState().undoChange();
  expect(thing().tree.head.width).toBe(120);
  store.getState().undoChange();
  expect(place(RECT)).toEqual({ x: 400, y: 300 });
  expect(store.getState().files.get(RECT)!.text).toBe(rectangle);
});

const TEXT = "text.html";
const looseText = `<!doctype html>\n<title>Text</title>\n<meta name="viewport" content="width=40, height=24" />\n<body>\n  <p class="absolute left-0 top-0 w-max">Hello Mira</p>\n</body>\n`;

// witness: apps/web/src/components/zerops/designs/designSession.ts | return width === tree.head.width && height === tree.head.height ? null : { width, height }; → return null;
it("CNV-LOOSETEXT: A text made on the empty ground is a loose thing whose page is as large as its words are drawn, written once she leaves them, never while she writes; breaks: the words typed on the ground stand cut off by a page one word wide", () => {
  const told = mateNamedFiles();
  const source: DesignSource = {
    path: "app/design/fernwood",
    state: "live",
    files: new Map([
      ["design.json", told("design.json", JSON.stringify({ places: { [TEXT]: { x: 0, y: 0 } } }))],
      [TEXT, told(TEXT, looseText)],
    ]),
    assets: new Map(),
    mayEdit: true,
    order: { seat: "juno", clock: 0 },
    hands: [],
    write: () => new Promise(() => {}),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  };
  const store = createDesignSession(source);
  store.getState().sync(source);
  const head = () => readScreen(store.getState().files.get(TEXT)!.text).head;
  const node = looseThingOf(readScreen(looseText), null)!;
  expect(node).not.toBe(null);
  const drawn = { [node]: { x: 0, y: 0, width: 195.6, height: 24 } };

  store.getState().setEditingText({ screen: TEXT, node });
  store.getState().setBoxes(TEXT, drawn);
  expect(head().width).toBe(40);

  store.getState().setEditingText(null);
  expect(head()).toMatchObject({ width: 196, height: 24 });
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | set({ selection: thingsChosen(get().files, selection), editingText: null }); → set({ selection, editingText: null });
it("CNV-LOOSE-CHOSEN: A thing drawn on the empty ground is chosen as the thing, never as its page, right after it is drawn and again after an undo and a redo; breaks: a rectangle just drawn shows the page's panel and no handles, so it cannot be coloured or sized", () => {
  const told = mateNamedFiles();
  const source: DesignSource = {
    path: "app/design/fernwood",
    state: "live",
    files: new Map([["design.json", told("design.json", "{}")]]),
    assets: new Map(),
    mayEdit: true,
    order: { seat: "juno", clock: 0 },
    hands: [],
    write: () => new Promise(() => {}),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  };
  const store = createDesignSession(source);
  store.getState().sync(source);
  const body = rectangle.slice(rectangle.indexOf("<div"), rectangle.indexOf("</div>") + 6);
  const file = newScreenAt(
    store,
    { x: 400, y: 300, width: 120, height: 80 },
    { title: "Rectangle", body },
  )!;
  const thing = () => looseThingOf(readScreen(store.getState().files.get(file)!.text), null);
  expect(store.getState().selection).toEqual({ kind: "nodes", screen: file, nodes: [thing()] });

  store.getState().undoChange();
  store.getState().redoChange();
  expect(store.getState().selection).toMatchObject({ kind: "nodes", nodes: [thing()] });
});
