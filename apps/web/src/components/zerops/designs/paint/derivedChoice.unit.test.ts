import { expect, it } from "vite-plus/test";

import { fixtureIds } from "@t3tools/client-runtime/data/fixtures";

import { createDesignSession } from "../designSession";
import type { DesignSource } from "../source";

const SHAPES = "shapes.html";
const PAGE = `<title>Shapes</title>\n<body>\n  <svg data-name="Ring" data-join="subtract"><path data-joined="" d=""></path></svg>\n</body>\n`;

// witness: apps/web/src/components/zerops/designs/designSession.ts | screen === undefined || applied === null || setsScreen || keepsChoice || history === false → screen === undefined || applied === null || setsScreen || keepsChoice
it("PNT-DERIVED: What the canvas derives by itself (a joined shape's outline drawn) chooses nothing, while the same edit made by a person chooses what it touched; breaks: a design brought in opens with a shape chosen and its card open", () => {
  const source: DesignSource = {
    path: "app/design/shapes",
    state: "live",
    files: new Map([
      [SHAPES, { file: SHAPES, text: PAGE, revision: "r0", ids: fixtureIds(SHAPES, PAGE, "r0") }],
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
  const path = [...store.getState().tree(SHAPES)!.nodes.values()].find((node) =>
    node.attributes.has("data-joined"),
  )!.id;
  const outline = (d: string) => ({
    file: SHAPES,
    edits: [{ kind: "attribute" as const, nodes: [path], name: "d", value: d }],
  });

  store.getState().changeDesign({ screen: outline("M0 0h1v1z"), history: false });
  expect(store.getState().selection.kind).toBe("none");

  store.getState().changeDesign({ screen: outline("M0 0h2v2z") });
  expect(store.getState().selection).toMatchObject({ kind: "nodes", nodes: [path] });
});
