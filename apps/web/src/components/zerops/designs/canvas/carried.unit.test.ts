import { expect, it } from "vite-plus/test";

import { mateNamedFiles } from "@t3tools/client-runtime/data/fixtures";
import type { NodeId } from "@t3tools/shared/design/model";
import { readScreen } from "@t3tools/shared/design/tree";

import { createDesignSession, type FramePort } from "../designSession";
import type { DesignSource } from "../source";
import { actById, nudge, runAct } from "./canvasActs";
import { isWithin } from "./geometry";

const HOME = "home.html";
/** The acts waiting on one another (`inTurn`) and on the page's answers run their course. */
const turns = async () => {
  for (let turn = 0; turn < 40; turn += 1) await Promise.resolve();
};
const PAGE = `<title>Home</title>\n<body>\n  <ul class="flex flex-col">\n    <li><a class="grid grid-cols-[1fr_auto]"><div><h3>Puncture</h3><p>Same day</p></div><div>£14</div></a></li>\n    <li><a class="grid grid-cols-[1fr_auto]"><div><h3>Brakes</h3><p>Same day</p></div><div>£18</div></a></li>\n    <li><a class="grid grid-cols-[1fr_auto]"><div><h3>Gears</h3><p>Same day</p></div><div>£18</div></a></li>\n  </ul>\n</body>\n`;

/** The page's list as rows: each row's links, by their heading's words. */
const rowsOf = (text: string) => {
  const tree = readScreen(text);
  const nodes = [...tree.nodes.values()];
  const list = nodes.find((node) => node.tag === "ul")!;
  const heading = (link: NodeId) =>
    nodes.find((node) => node.tag === "h3" && isWithin(tree, node.id, link))?.text ?? "";
  return list.children.flatMap((id) => {
    const row = tree.nodes.get(id);
    return row?.tag === "li"
      ? [row.children.filter((child) => tree.nodes.get(child)?.tag === "a").map(heading)]
      : [];
  });
};

// witness: packages/shared/src/design/tree.ts |     if (parent.layer.folded !== "wrapper" || parent.children.length !== 1) break; →     if (parent.layer.folded !== "wrapper" || parent.children.length !== 2) break;
it("CNV-CARRIED: On a list whose rows only stand round a link, the link chosen and moved down by an arrow, copied with ⌘D and taken away with ⌫ takes its row each time: the page's rows stay whole, none empty, none with two links, and the link is chosen again; breaks: the link steps nowhere or into the next row, ⌘D puts a second link in its row, ⌫ leaves an empty row", async () => {
  const told = mateNamedFiles();
  const source: DesignSource = {
    path: "app/design/shop",
    state: "live",
    files: new Map([[HOME, told(HOME, PAGE)]]),
    assets: new Map(),
    mayEdit: true,
    order: { seat: "juno", clock: 0 },
    hands: [],
    write: () => new Promise(() => {}),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  };
  const store = createDesignSession(source);
  store.getState().sync(source);
  // The rows stand in a column, each in the flow of its parent.
  const frame: FramePort = {
    post: () => {},
    hit: () => Promise.resolve([]),
    looks: (nodes) =>
      Promise.resolve(
        nodes.map((node, at) => ({
          node,
          box: { x: 0, y: at * 40, width: 200, height: 40 },
          parentLayout: "column" as const,
          position: "static",
          style: {},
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
        })),
      ),
    page: () => Promise.resolve(null),
    focus: () => {},
    typing: () => () => {},
    drawn: () => null,
    still: () => Promise.resolve(null),
  };
  store.getState().registerFrame(HOME, frame);
  store.getState().setHeight(HOME, 800);
  const text = () => store.getState().files.get(HOME)!.text;
  const chooseLink = (words: string) => {
    const tree = readScreen(text());
    const title = [...tree.nodes.values()].find(
      (node) => node.tag === "h3" && node.text === words,
    )!;
    const link = [...tree.nodes.values()].find(
      (node) => node.tag === "a" && isWithin(tree, title.id, node.id),
    )!;
    store.getState().select({ kind: "nodes", screen: HOME, nodes: [link.id] });
  };
  const chosenTag = () => {
    const selection = store.getState().selection;
    return selection.kind === "nodes"
      ? readScreen(text()).nodes.get(selection.nodes[0]!)?.tag
      : null;
  };

  chooseLink("Puncture");
  await nudge(store, 0, 1, "hold:1");
  expect(rowsOf(text())).toEqual([["Brakes"], ["Puncture"], ["Gears"]]);
  expect(chosenTag()).toBe("a");

  chooseLink("Gears");
  runAct(store, actById("duplicate")!, {});
  await turns();
  expect(rowsOf(text())).toEqual([["Brakes"], ["Puncture"], ["Gears"], ["Gears"]]);
  expect(chosenTag()).toBe("a");

  chooseLink("Brakes");
  runAct(store, actById("delete")!, {});
  await turns();
  expect(rowsOf(text())).toEqual([["Puncture"], ["Gears"], ["Gears"]]);
});
