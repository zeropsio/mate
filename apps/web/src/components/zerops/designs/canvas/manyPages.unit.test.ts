import { expect, it } from "vite-plus/test";

import { createDesignSession } from "../designSession";

// witness: apps/web/src/components/zerops/designs/designSession.ts |         const tree = treeOfFile(file); →         const tree = treeOf(file.text);
it("CNV-MANYPAGES: Every page of a design of eighty is read once while it stands, however often the canvas asks all of them; breaks: scrolling over a design of more pages than the last texts kept reads every page anew at each turn of the wheel and falls to ten frames a second", () => {
  const pages = Array.from({ length: 80 }, (_, at) => `state-${String(at)}.html`);
  const store = createDesignSession({
    path: "app/design/tray",
    state: "live",
    files: new Map(pages.map((file) => [file, { file, revision: file, text: `<h1>${file}</h1>` }])),
    assets: new Map(),
    mayEdit: true,
    order: { seat: "juno", clock: 0 },
    hands: [],
    write: () => Promise.reject(new Error("nothing is saved here")),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const read = () => pages.map((file) => store.getState().tree(file));
  const first = read();
  expect(read().filter((tree, at) => tree !== first[at])).toEqual([]);
});
