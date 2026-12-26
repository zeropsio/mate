import { expect, it } from "vite-plus/test";

import { createDesignSession } from "../designSession";
import type { DesignSource } from "../source";

const HOME = `<title>Home</title>\n<body>\n  <h1>Plants that stay</h1>\n</body>\n`;

const source: DesignSource = {
  path: "app/design/shop",
  state: "live",
  files: new Map(
    [
      {
        file: "design.json",
        text: JSON.stringify({ screens: { "home.html": { x: 0, y: 0, width: 390 } } }),
      },
      { file: "home.html", text: HOME },
    ].map((file) => [file.file, { ...file, revision: "r0" }]),
  ),
  assets: new Map(),
  mayEdit: true,
  order: { seat: "juno", clock: 0 },
  hands: [],
  write: () => Promise.reject(new Error("nothing is written here")),
  putAsset: () => Promise.reject(new Error("no pictures here")),
};

// witness: apps/web/src/components/zerops/designs/designSession.ts | edit === null || box === null || → true ||
it("CNV-ELEMENT-LIVE: A page far out, shown as its picture, comes live while a value of one of its elements is dragged (its fill, its text colour) and goes back to its picture when the drag lets go; breaks: a phone's page, narrow and tall, standing still at 16 % while its headline's colour is dragged", () => {
  const store = createDesignSession(source);
  store.getState().sync(source);
  store.getState().setView({ zoom: 0.16, x: 0, y: 0 });
  const edit = { kind: "style", nodes: ["0.1"], set: { color: "#2e8b57" } } as const;
  store.getState().preview("home.html", edit);
  const dragging = store.getState().previewing;
  store.getState().preview("home.html", null);
  expect({ dragging, letGo: store.getState().previewing }).toEqual({
    dragging: ["home.html"],
    letGo: [],
  });
});
