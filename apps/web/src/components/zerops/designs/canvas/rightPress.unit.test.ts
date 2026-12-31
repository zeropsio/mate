import { expect, it } from "vite-plus/test";

import { createDesignSession } from "../designSession";
import type { DesignSource } from "../source";
import { rightPressActs } from "./rightPress";

const HOME = "home.html";

/** Juno's page: a photo saved in the design, and a picture from an address outside it. */
function page() {
  const source: DesignSource = {
    path: "app/design/shop",
    state: "live",
    files: new Map([
      [
        HOME,
        {
          file: HOME,
          text: `<body><img src="assets/cake.jpg"><img src="https://pictures.example/cake.jpg"></body>`,
          revision: "r0",
        },
      ],
    ]),
    assets: new Map([
      ["assets/cake.jpg", { file: "assets/cake.jpg", revision: "a1", url: "/assets/cake.jpg" }],
    ]),
    mayEdit: true,
    order: { seat: "juno", clock: 0 },
    hands: [],
    write: () => Promise.reject(new Error("nothing is written here")),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  };
  const store = createDesignSession(source);
  store.getState().sync(source);
  return store;
}

// witness: apps/web/src/components/zerops/designs/canvas/rightPress.ts |   "picture-photo", →   "zoom-selection",
it("CNV-PHOTO-FIRST: A right press on a photo saved in the design leads with Edit photo, as that picture's own act, and Edit photo stands nowhere under More; a picture from an address outside the design is offered no Edit photo at all; breaks: Edit photo waits near the end of More, where nobody finds it", () => {
  const store = page();
  const pictures = [...store.getState().tree(HOME)!.nodes.values()].filter(
    (node) => node.tag === "img",
  );
  const ids = (selected: string) => {
    store.getState().select({ kind: "nodes", screen: HOME, nodes: [selected] });
    const { first, more } = rightPressActs(store.getState(), {});
    return { first: first.map((act) => act.id), more: more.flat().map((act) => act.id) };
  };
  const photo = ids(pictures[0]!.id);
  expect(photo.first[0]).toBe("picture-photo");
  expect(photo.more).not.toContain("picture-photo");
  const outside = ids(pictures[1]!.id);
  expect([...outside.first, ...outside.more]).not.toContain("picture-photo");
});
