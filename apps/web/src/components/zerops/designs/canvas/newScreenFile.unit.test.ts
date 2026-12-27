import { expect, it } from "vite-plus/test";

import { mateNamedFiles } from "@t3tools/client-runtime/data/fixtures";

import { createDesignSession } from "../designSession";
import { screenFile } from "../screenFiles";
import type { DesignSource } from "../source";

const HOME = "home.html";

// witness: apps/web/src/components/zerops/designs/designSession.ts | everNamed.has(candidate) || → false ||
it("CNV-NEWSCREENFILE: A page made, taken back and brought back keeps its file; made again after it was deleted it takes another, so an undo of an old change never lands in the new page; breaks: the new page takes the deleted one's file", () => {
  const told = mateNamedFiles();
  const source: DesignSource = {
    path: "app/design/invite",
    state: "live",
    files: new Map([[HOME, told(HOME, "<title>Home</title>\n<body>\n</body>\n")]]),
    assets: new Map(),
    mayEdit: true,
    order: { seat: "juno", clock: 0 },
    hands: [],
    write: () => new Promise(() => {}),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  };
  const store = createDesignSession(source);
  store.getState().sync(source);
  const page = screenFile({ title: "Rectangle", width: 100, height: 100, body: "" });
  const first = store.getState().newScreenFile("Rectangle");
  store.getState().createFile(first, page);
  store.getState().undoChange();
  expect(store.getState().files.has(first)).toBe(false);
  store.getState().redoChange();
  expect(store.getState().files.has(first)).toBe(true);
  store.getState().changeDesign({ files: [{ file: first, refused: "no", apply: () => null }] });
  expect(store.getState().files.has(first)).toBe(false);
  const again = store.getState().newScreenFile("Rectangle");
  expect(again).not.toBe(first);
  expect(again.startsWith(first.replace(/\.html$/u, ""))).toBe(true);
});
