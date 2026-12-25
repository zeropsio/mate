import { expect, it } from "vite-plus/test";

import { createDesignSession } from "../designSession";
import type { DesignSource } from "../source";

// witness: apps/web/src/components/zerops/designs/designSession.ts |             if (!next) return refused(); →             if (!next) return null;
it("CNV-REFUSED-SAID: A press the page cannot take (what it acts on is gone from the page meanwhile) changes nothing and is said to the person; breaks: ⌘G or a move does nothing and nobody is told", () => {
  const text = `<!doctype html>\n<html>\n<head><title>Home</title></head>\n<body>\n  <h1>Home</h1>\n</body>\n</html>\n`;
  const source: DesignSource = {
    path: "app/design/shop",
    state: "live",
    files: new Map([["home.html", { file: "home.html", text, revision: "r0" }]]),
    assets: new Map(),
    mayEdit: true,
    order: { seat: "juno", clock: 0 },
    hands: [],
    write: () => Promise.reject(new Error("nothing is written here")),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  };
  const store = createDesignSession(source);
  store.getState().sync(source);
  const said = store.getState().notice;

  const applied = store
    .getState()
    .edit("home.html", { kind: "wrap", nodes: ["gone-a", "gone-b"], style: {} });

  expect(applied).toBeNull();
  expect(store.getState().files.get("home.html")?.text).toBe(text);
  expect(store.getState().notice).not.toBe(said);
  expect(store.getState().notice?.text).toBeTruthy();
});
