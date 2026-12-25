import { expect, it } from "vite-plus/test";

import { designMates } from "@t3tools/client-runtime/data/fixtures";
import type { NodeId } from "@t3tools/shared/design/model";
import { readScreen } from "@t3tools/shared/design/tree";

import { createDesignSession, screenBox, type FramePort } from "../designSession";
import type { HitNode, NodeLook } from "../frame/protocol";
import { pageLandings } from "./landing";

const HOME = "home.html";
/** Home stands away from the canvas's corner: a page's pixels are not the canvas's. */
const MANIFEST = `{\n  "name": "Shop",\n  "places": { "home.html": { "x": 200, "y": 100 } }\n}\n`;
const PAGE = `<title>Home</title>\n<body class="flex flex-col">\n  <h1>Hello</h1>\n  <section class="flex">\n    <p>One</p>\n  </section>\n</body>\n`;

/** What the Mate does next, run when the case says. */
function clock() {
  const tasks: Array<() => void> = [];
  return {
    later: (then: () => void) => void tasks.push(then),
    settle: async () => {
      for (let turn = 0; turn < 40 || tasks.length > 0; turn += 1) {
        tasks.shift()?.();
        await Promise.resolve();
      }
    },
  };
}

/** A look as a frame measures it: `display` decides how what lands is laid out. */
const lookOf = (node: NodeId, display: string, y = 0): NodeLook => ({
  node,
  box: { x: 0, y, width: 1440, height: 40 },
  parentLayout: "column",
  position: "static",
  style: { display, "flex-direction": "column" },
  declared: {},
  ground: null,
  parent: {
    box: { x: 0, y: 0, width: 1440, height: 800 },
    display: "flex",
    flexDirection: "column",
    alignItems: "normal",
    position: "static",
    filter: "none",
  },
});

/**
 * Ana's canvas on Home at Juno, and the agent's beside it, its page's frame as the case sets it:
 * what lies under a point (`chain`) and how its elements look (`look`), each answered when
 * `answer` lets it; an element the frame has no look of goes unanswered, as one gone does.
 */
function canvas() {
  const time = clock();
  const juno = designMates({ "design.json": MANIFEST, [HOME]: PAGE }, ["juno"], {
    later: time.later,
    lateMs: () => 1,
    twice: () => false,
  }).get("juno")!;
  const open = () => {
    const store = createDesignSession({
      path: "app/design/shop",
      state: "live",
      mayEdit: true,
      hands: [],
      files: juno.files(),
      assets: new Map(),
      order: { seat: juno.seat, clock: juno.clock() },
      write: (edits) => juno.write(edits),
      putAsset: () => Promise.reject(new Error("no pictures here")),
    });
    juno.listen(() =>
      store.getState().sync({
        path: "app/design/shop",
        state: "live",
        mayEdit: true,
        hands: [],
        files: juno.files(),
        assets: new Map(),
        order: { seat: juno.seat, clock: juno.clock() },
        write: (edits) => juno.write(edits),
        putAsset: () => Promise.reject(new Error("no pictures here")),
      }),
    );
    return store;
  };
  const ana = open();
  const agent = open();
  const frame = {
    chain: (): ReadonlyArray<HitNode> => [],
    look: (_node: NodeId): NodeLook | null => null,
    answer: (then: () => void) => then(),
  };
  const port: FramePort = {
    post: () => {},
    hit: () => new Promise((resolve) => frame.answer(() => resolve(frame.chain()))),
    looks: (nodes) =>
      new Promise((resolve) =>
        frame.answer(() => resolve(nodes.flatMap((node) => frame.look(node) ?? []))),
      ),
    page: () => Promise.resolve(null),
    focus: () => {},
    typing: () => () => {},
    drawn: () => null,
    still: () => Promise.resolve(null),
  };
  ana.getState().registerFrame(HOME, port);
  ana.getState().setHeight(HOME, 800);
  const tree = () => ana.getState().tree(HOME)!;
  const nodeOf = (tag: string) => [...tree().nodes.values()].find((node) => node.tag === tag)?.id;
  /** A point on Home, in the canvas's pixels, from one in the page's own. */
  const onHome = (x: number, y: number) => {
    const box = screenBox(ana.getState(), HOME)!;
    return { x: box.x + x, y: box.y + y };
  };
  return { time, ana, agent, frame, tree, nodeOf, onHome, landings: pageLandings(ana) };
}

// witness: apps/web/src/components/zerops/designs/canvas/landing.ts |     const { x, y } = inScreen(at.file, world); →     const { x, y } = world;
it("CNV-LANDSILENT: A box Ana draws on a page whose frame answers nothing lands all the same, free in the page's body exactly where she drew it; breaks: it is put where the canvas's point is, off by the page's place on the canvas", async () => {
  const { landings, tree, onHome } = canvas();
  const landing = await landings.landingAt(onHome(300, 200), "shape");
  expect(landing).toMatchObject({
    screen: HOME,
    parent: tree().body,
    free: { x: 300, y: 200 },
  });
});

// witness: apps/web/src/components/zerops/designs/canvas/landing.ts |     const found = first ?? (await askNow()); →     const found = first;
it("CNV-LANDCHANGED: The agent rewrites Home between Ana's press and her release, taking out the row she pressed in: her box takes its place in the page as it stands now, in its column, as the page answers when asked again; breaks: the place asked at the press is given up and the box stands free over the column", async () => {
  const { landings, frame, agent, time, tree, nodeOf, onHome } = canvas();
  const row = nodeOf("section")!;
  const body = tree().body;
  frame.chain = () => [{ node: row, box: { x: 0, y: 40, width: 1440, height: 40 } }];
  frame.look = (node) => (node === row ? lookOf(row, "flex") : null);
  const point = onHome(300, 60);
  // Pressed: the page says the row, as it stood then.
  await landings.landingAt(point, "shape");
  agent.getState().changeDesign({
    screen: { file: HOME, edits: [{ kind: "remove", nodes: [row] }] },
  });
  await time.settle();
  expect(nodeOf("section")).toBeUndefined();
  // Asked again, the page as it is now answers: nothing but its column under the point.
  frame.chain = () => [];
  frame.look = (node) => (node === body ? lookOf(body, "flex") : lookOf(node, "block", 0));
  const landing = await landings.landingAt(point, "shape");
  expect(landing).toMatchObject({ screen: HOME, parent: body });
  expect(landing?.free).toBeUndefined();
});

// witness: apps/web/src/components/zerops/designs/canvas/landing.ts |     const stands = found !== null && treeOf(file)?.nodes.has(found.parent) === true; →     const stands = found !== null;
it("CNV-LANDGONE: While Ana's page is asked where her box lands, the agent takes out the row under it, and the frame answers for the page as it was, naming that row: her box lands free in the body where she drew it; breaks: it is put into the row that is gone, nothing is made and the keys after it move what was chosen before", async () => {
  const { landings, frame, agent, time, tree, nodeOf, onHome } = canvas();
  const row = nodeOf("section")!;
  frame.chain = () => [{ node: row, box: { x: 0, y: 40, width: 1440, height: 40 } }];
  frame.look = (node) => (node === row ? lookOf(row, "flex") : null);
  const held: Array<() => void> = [];
  frame.answer = (then) => void held.push(then);
  const asking = landings.landingAt(onHome(300, 60), "shape");
  agent.getState().changeDesign({
    screen: { file: HOME, edits: [{ kind: "remove", nodes: [row] }] },
  });
  await time.settle();
  frame.answer = (then) => then();
  for (const then of held.splice(0)) then();
  const landing = await asking;
  expect(readScreen(agent.getState().files.get(HOME)!.text).nodes.has(row)).toBe(false);
  expect(landing).toMatchObject({ screen: HOME, parent: tree().body, free: { x: 300, y: 60 } });
});
