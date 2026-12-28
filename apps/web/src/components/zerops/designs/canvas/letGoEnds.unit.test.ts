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
  /** Her pull of the heading let go: its step made, the drag kept until its page is drawn. */
  const letGo = () => {
    store.getState().setDrag({
      kind: "move",
      screen: HOME,
      nodes: [h1],
      by: { x: 40, y: 0 },
      drop: null,
      guides: [],
    });
    store.getState().edit(HOME, [{ kind: "style", nodes: [h1], set: { left: "80px" } }]);
    return store.getState().files.get(HOME)!.text;
  };
  return { store, letGo, keep: () => store.getState().preview(HOME, null, true) };
}

// witness: apps/web/src/components/zerops/designs/designSession.ts |       if (frames.has(screen) && drawnText.get(screen) !== get().files.get(screen)?.text) return; →       if (frames.has(screen)) return;
it("CNV-LETGOENDS: A heading Ana pulled and let go stops being held once its page's frame has drawn the text that holds the move, whether the frame drew it before or after the let-go was recorded, or once that frame goes; then ⌘Z takes the move back; breaks: the frame drew the page before the let-go was recorded and never says it landed, the drag stays held for good and every ⌘Z is swallowed without a word", () => {
  // The frame draws the moved page before the let-go is recorded (its morph went unflagged).
  const early = canvas();
  const moved = early.letGo();
  early.store.getState().drew(HOME, moved);
  early.keep();
  expect(early.store.getState().drag).toBeNull();
  early.store.getState().undoChange();
  expect(early.store.getState().files.get(HOME)?.text).toBe(PAGE);

  // The let-go recorded first: held until the frame draws the page that holds the move.
  const late = canvas();
  const shown = late.letGo();
  late.keep();
  expect(late.store.getState().drag).not.toBeNull();
  late.store.getState().drew(HOME, shown);
  expect(late.store.getState().drag).toBeNull();

  // Its frame goes (replaced) before it drew anything: nothing is left to wait for.
  const gone = canvas();
  gone.letGo();
  gone.keep();
  gone.store.getState().registerFrame(HOME, null);
  expect(gone.store.getState().drag).toBeNull();
});
