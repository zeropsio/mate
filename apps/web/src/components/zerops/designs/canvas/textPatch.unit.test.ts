import { expect, it } from "vite-plus/test";

import { readScreen } from "@t3tools/shared/design/tree";

import { createDesignSession } from "../designSession";
import type { DesignSource } from "../source";
import { takeBackStep } from "./textPatch";

const HOME = "home.html";
const page = (...lines: ReadonlyArray<string>) =>
  `<title>Invite</title>\n<body>\n${lines.map((line) => `  ${line}\n`).join("")}</body>\n`;

// witness: packages/shared/src/design/steps.ts | const back = joinFile(file, after, before, now, "stand"); → const back = joinFile(file, after, before, now);
it("PPL-UNDOGONE: Taking back my change to a thing somebody deleted since finds no place, the thing stays deleted; their undo of the deletion brings it back once; breaks: an undo brings back what a colleague deleted, and their own undo then makes it twice", () => {
  const [red, blue] = ['<h1 class="text-red-500">Hi</h1>', '<h1 class="text-blue-500">Hi</h1>'];
  const deleted = page("<p>Come</p>");
  // Ana recoloured the heading; Ben deleted it after. Her undo leaves it deleted, and says so.
  expect(takeBackStep(HOME, deleted, page(red, "<p>Come</p>"), page(blue, "<p>Come</p>"))).toEqual({
    text: deleted,
    gone: [{ file: HOME, of: "words", label: "", removal: true }],
  });
  // Ben takes his deletion back: the heading is there once, as he deleted it.
  expect(takeBackStep(HOME, deleted, page(blue, "<p>Come</p>"), deleted)).toEqual({
    text: page(blue, "<p>Come</p>"),
    gone: [],
  });
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | show(files, { ...extra, ownTexts }, true); → show(files, { ...extra, ownTexts });
it("PPL-UNDOTYPING: My own undo taking away the line I am writing in ends the writing in silence; somebody else taking it away is said; breaks: my own undo is told to me as somebody else's deletion", () => {
  const source = (text: string): DesignSource => ({
    path: "app/design/invite",
    state: "live",
    files: new Map([[HOME, { file: HOME, text, revision: text }]]),
    assets: new Map(),
    mayEdit: true,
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
