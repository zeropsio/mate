import { expect, it } from "vite-plus/test";

import { mateNamedFiles } from "@t3tools/client-runtime/data/fixtures";
import { readScreen } from "@t3tools/shared/design/tree";

import { createDesignSession } from "../designSession";
import type { DesignSource } from "../source";

const HOME = "home.html";
const page = (...lines: ReadonlyArray<string>) =>
  `<title>Invite</title>\n<body>\n${lines.map((line) => `  ${line}\n`).join("")}</body>\n`;

// witness: apps/web/src/components/zerops/designs/designSession.ts | show(files, { ...(typeof extra === "function" ? extra(files) : extra), ownTexts }, true); → show(files, { ...(typeof extra === "function" ? extra(files) : extra), ownTexts });
it("CNV-UNDOTYPING: My own undo taking away the line I am writing in ends the writing in silence; somebody else taking it away is said; breaks: my own undo is told to me as somebody else's deletion", () => {
  const told = mateNamedFiles();
  const source = (text: string): DesignSource => ({
    path: "app/design/invite",
    state: "live",
    files: new Map([[HOME, told(HOME, text)]]),
    assets: new Map(),
    mayEdit: true,
    order: { seat: "juno", clock: 0 },
    hands: [],
    write: () => new Promise(() => {}),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const before = page("<p>Come</p>");
  const store = createDesignSession(source(before));
  store.getState().sync(source(before));
  store.getState().changeDesign({
    files: [
      {
        file: HOME,
        refused: "no",
        apply: (text) => text!.replace("<p>", "<h2>Hello finger</h2>\n  <p>"),
      },
    ],
  });
  const line = [...readScreen(store.getState().files.get(HOME)!.text).nodes.values()].find(
    (node) => node.tag === "h2",
  )!.id;
  store.getState().setEditingText({ screen: HOME, node: line });
  store.getState().undoChange();
  expect(store.getState().editingText?.gone).toBe("mine");

  const theirs = createDesignSession(source(page("<h2>Hello</h2>", "<p>Come</p>")));
  theirs.getState().sync(source(page("<h2>Hello</h2>", "<p>Come</p>")));
  const heading = [...readScreen(page("<h2>Hello</h2>", "<p>Come</p>")).nodes.values()].find(
    (node) => node.tag === "h2",
  )!.id;
  theirs.getState().setEditingText({ screen: HOME, node: heading });
  theirs.getState().sync(source(before));
  expect(theirs.getState().editingText?.gone).toBe("theirs");
});
