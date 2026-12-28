import { expect, it } from "vite-plus/test";

import { designMates } from "@t3tools/client-runtime/data/fixtures";
import { readScreen } from "@t3tools/shared/design/tree";

import { createDesignSession, type FramePort } from "../designSession";

const HOME = "home.html";
const PAGE = `<title>Home</title>\n<body class="relative">\n  <h1 class="absolute left-10 top-10">Hello</h1>\n  <p>One</p>\n</body>\n`;

/** A frame that answers nothing: what the case needs is only that one stands for the page. */
const port: FramePort = {
  post: () => {},
  hit: () => Promise.resolve([]),
  looks: () => Promise.resolve([]),
  page: () => Promise.resolve(null),
  focus: () => {},
  typing: () => () => {},
  drawn: () => null,
  still: () => Promise.resolve(null),
};

/** Ana's canvas on Home, its frame up, her Mate answering when the case lets it. */
function canvas() {
  const tasks: Array<() => void> = [];
  const juno = designMates({ [HOME]: PAGE }, ["juno"], {
    later: (then) => void tasks.push(then),
    lateMs: () => 1,
    twice: () => false,
  }).get("juno")!;
  const source = () => ({
    path: "app/design/shop",
    state: "live" as const,
    mayEdit: true,
    hands: [],
    files: juno.files(),
    assets: new Map(),
    order: { seat: juno.seat, clock: juno.clock() },
    write: (edits: Parameters<typeof juno.write>[0]) => juno.write(edits),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const store = createDesignSession(source());
  store.getState().sync(source());
  juno.listen(() => store.getState().sync(source()));
  store.getState().registerFrame(HOME, port);
  store.getState().drew(HOME, store.getState().files.get(HOME)?.text);
  const h1 = [...readScreen(store.getState().files.get(HOME)!.text).nodes.values()].find(
    (node) => node.tag === "h1",
  )!.id;
  /**
   * Her pull of the heading let go, as the hands let go: the let-go recorded (the drag kept until
   * its page is drawn), then its step made. The text that holds it.
   */
  const letGo = () => {
    store.getState().setDrag({
      kind: "move",
      screen: HOME,
      nodes: [h1],
      by: { x: 40, y: 0 },
      drop: null,
      guides: [],
    });
    store.getState().preview(HOME, null, true);
    store.getState().edit(HOME, [{ kind: "style", nodes: [h1], set: { left: "80px" } }]);
    return store.getState().files.get(HOME)!.text;
  };
  return { store, letGo };
}

// witness: apps/web/src/components/zerops/designs/designSession.ts |         (stamped === letGo.stamped || drawnText.get(screen) !== get().files.get(screen)?.text) →         (drawnText.get(screen) !== get().files.get(screen)?.text)
it("CNV-LETGOENDS: A heading Ana pulled and let go stays held, so it never shows at its old place, until its page's frame has drawn the text that holds the move, however early the frame draws it, or until that frame goes; then ⌘Z takes the move back; breaks: the hold ends at the let-go, before its step is made, and the heading stands at its old place a frame or two; or the frame never says it landed and the drag stays held for good, every ⌘Z swallowed", () => {
  // Held from the let-go until the frame draws the page that holds the move.
  const one = canvas();
  const moved = one.letGo();
  expect(one.store.getState().drag).not.toBeNull();
  one.store.getState().drew(HOME, moved);
  expect(one.store.getState().drag).toBeNull();
  one.store.getState().undoChange();
  expect(one.store.getState().files.get(HOME)?.text).toBe(PAGE);

  // Its frame goes (replaced) before it drew anything: nothing is left to wait for.
  const gone = canvas();
  gone.letGo();
  gone.store.getState().registerFrame(HOME, null);
  expect(gone.store.getState().drag).toBeNull();
});
