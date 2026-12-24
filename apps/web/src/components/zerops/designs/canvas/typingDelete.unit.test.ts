import { expect, it } from "vite-plus/test";

import { mateNamedFiles } from "@t3tools/client-runtime/data/fixtures";
import type { WordRun } from "@t3tools/shared/design/model";
import { readScreen } from "@t3tools/shared/design/tree";

import { createDesignSession } from "../designSession";
import type { DesignSource } from "../source";

const HOME = "home.html";

// witness: apps/web/src/components/zerops/designs/designSession.ts | ? (change.typing !== undefined && last.typing === change.typing) || → ? false ||
it("CNV-TYPINGDELETE: Words typed on, a bold word typed away and words typed on again are one change: one ⌘Z gives the sentence back as it was, its bold word in it; breaks: the undo takes back only the words after the bold word went", () => {
  const page = `<title>Home</title>\n<body>\n  <p>Hello <strong>bold</strong> world</p>\n</body>\n`;
  const told = mateNamedFiles();
  const source: DesignSource = {
    path: "app/design/invite",
    state: "live",
    files: new Map([[HOME, told(HOME, page)]]),
    assets: new Map(),
    mayEdit: true,
    order: { seat: "juno", clock: 0 },
    hands: [],
    write: () => new Promise(() => {}),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  };
  const store = createDesignSession(source);
  store.getState().sync(source);
  const nodes = [...readScreen(page).nodes.values()];
  const line = nodes.find((node) => node.tag === "p")!.id;
  const bold = nodes.find((node) => node.tag === "strong")!.id;
  const type = (runs: ReadonlyArray<WordRun>) =>
    store.getState().changeDesign({
      screen: { file: HOME, edits: [{ kind: "words", node: line, runs }] },
      typing: 1,
    });
  type(["Hello there ", { node: bold, runs: ["bold"] }, " world"]);
  type(["Hello there world"]);
  type(["Hello there world!"]);
  expect(store.getState().files.get(HOME)!.text).toContain("<p>Hello there world!</p>");
  store.getState().undoChange();
  expect(store.getState().files.get(HOME)!.text).toBe(page);
});
