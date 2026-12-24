import { expect, it } from "vite-plus/test";

import { mateNamedFiles } from "@t3tools/client-runtime/data/fixtures";
import { readScreen } from "@t3tools/shared/design/tree";

import { createDesignSession } from "../designSession";
import type { DesignSource } from "../source";

const HOME = "home.html";
const PAGE = `<title>Shop</title>\n<body>\n  <div data-name="Buy row">Price: <b>9</b> <button>Buy</button></div>\n</body>\n`;

// witness: packages/shared/src/design/edit.ts | if (gap.trim() === "") return []; → return [];
it("CNV-UNGROUPWORDS: Ungrouping a box that holds loose words beside its elements keeps the words, each run its own element in its place, and undo brings the box and its words back exactly; breaks: an agent's price row loses its words when a person ungroups it", () => {
  const told = mateNamedFiles();
  const source: DesignSource = {
    path: "app/design/shop",
    state: "live",
    files: new Map([[HOME, told(HOME, PAGE)]]),
    assets: new Map(),
    mayEdit: true,
    order: { seat: "juno", clock: 0 },
    hands: [],
    // Its Mate is never reached here: what is shown is the canvas's own fold.
    write: () => new Promise(() => {}),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  };
  const store = createDesignSession(source);
  store.getState().sync(source);
  const row = [...readScreen(PAGE).nodes.values()].find((node) => node.tag === "div")!.id;

  store.getState().edit(HOME, { kind: "unwrap", node: row });
  const shown = readScreen(store.getState().files.get(HOME)!.text);
  const body = shown.nodes.get(shown.body)!;
  expect(
    body.children.map((child) => {
      const node = shown.nodes.get(child)!;
      return [node.tag, node.text ?? ""];
    }),
  ).toEqual([
    ["span", "Price:"],
    ["b", "9"],
    ["button", "Buy"],
  ]);
  store.getState().undoChange();
  expect(store.getState().files.get(HOME)?.text).toBe(PAGE);
});
