import { expect, it } from "vite-plus/test";

import { mateNamedFiles } from "@t3tools/client-runtime/data/fixtures";

import { createDesignSession } from "../designSession";
import type { DesignSource } from "../source";
import { pagesMoving } from "./pageMoves";

const page = (title: string) => `<title>${title}</title>\n<body>\n  <h1>${title}</h1>\n</body>\n`;

// witness: apps/web/src/components/zerops/designs/stage/pageMoves.ts |   if (hover) held.push(hover.screen); →   if (hover) held.push();
it("STG-PAGESMOVE: Only the page in hand moves, the one the pointer rests on or something in it chosen, every other page near the view standing still, unless the person lets pages move; breaks: the page under the pointer stands still, or every animated page on screen keeps moving and the canvas grows slow", () => {
  const told = mateNamedFiles();
  const source: DesignSource = {
    path: "app/design/brief",
    state: "live",
    files: new Map([
      ["brief.html", told("brief.html", page("Brief"))],
      ["phone.html", told("phone.html", page("Phone"))],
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
  expect([...pagesMoving(store.getState(), false)]).toEqual([]);

  store.getState().setHover({ screen: "brief.html", node: null, box: null });
  expect([...pagesMoving(store.getState(), false)]).toEqual(["brief.html"]);

  expect(new Set(pagesMoving(store.getState(), true))).toEqual(
    new Set(["brief.html", "phone.html"]),
  );
});
