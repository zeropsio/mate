import { expect, it } from "vite-plus/test";

import { createDesignSession, type FramePort } from "../designSession";
import type { HitNode } from "../frame/protocol";

const HOME = "home.html";
const PAGE = `<title>Home</title>\n<body>\n  <div class="absolute top-10 left-10 size-20"></div>\n</body>\n`;

/** A page's frame that answers what lies under a point with `answer`: null where it went first. */
const frameOf = (answer: () => ReadonlyArray<HitNode> | null): FramePort => ({
  post: () => {},
  hit: () => Promise.resolve(answer()),
  looks: () => Promise.resolve([]),
  page: () => Promise.resolve(null),
  focus: () => {},
  typing: () => () => {},
  drawn: () => null,
  still: () => Promise.resolve(null),
});

// witness: apps/web/src/components/zerops/designs/designSession.ts |           if (chain !== null) return chain; →           return chain ?? [];
it("CNV-HITAGAIN: What a hand asks of a page is answered by a frame that answers: one that goes before it answers (the page put to rest as its picture, woken again) is asked again by the page's next frame, and a page that is not there answers nothing at all, never an empty place; breaks: a press on a box while its page's frame is remade chooses the whole page, and a paste after it lands at the page's end", async () => {
  const store = createDesignSession({
    path: "app/design/shop",
    state: "live",
    mayEdit: true,
    hands: [],
    files: new Map([[HOME, { file: HOME, revision: "r1", text: PAGE }]]),
    assets: new Map(),
    order: { seat: "juno", clock: 0 },
    write: () => Promise.resolve({ kind: "failed", message: "Not here." }),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const box: HitNode = { node: "n1", box: { x: 40, y: 40, width: 80, height: 80 } };
  // The frame standing as she presses goes before it answers; the page's next answers.
  const gone = frameOf(() => {
    store.getState().registerFrame(HOME, null);
    queueMicrotask(() => {
      store.getState().registerFrame(
        HOME,
        frameOf(() => [box]),
      );
      store.getState().setHeight(HOME, 800);
    });
    return null;
  });
  store.getState().registerFrame(HOME, gone);
  store.getState().setHeight(HOME, 800);
  expect(await store.getState().hitAt(HOME, { x: 60, y: 60 })).toEqual([box]);
  // A page the design does not hold is not there to ask.
  expect(await store.getState().hitAt("gone.html", { x: 60, y: 60 })).toBeNull();
});
