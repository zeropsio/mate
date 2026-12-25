// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { designMates } from "@t3tools/client-runtime/data/fixtures";
import { readScreen } from "@t3tools/shared/design/tree";

import { createDesignSession, DesignSessionContext, type FramePort } from "../designSession";
import type { FromFrame } from "../frame/protocol";
import { TextEditor } from "./TextEditor";

const HOME = "home.html";
const page = (words: string) => `<title>Home</title>\n<body>\n  <p>${words}</p>\n</body>\n`;
type Typed = Extract<FromFrame, { readonly kind: "typed" | "key" }>;

// witness: apps/web/src/components/zerops/designs/canvas/TextEditor.tsx |         const drawn = port.drawn(message.laid, typing); →         const drawn = null;
it("CNV-FIELDOPENS: Ana opens a line while her frame still draws the page before the word Ben just put in it, and types: both people's words stand; breaks: her field reads his word as one she took out, and her save deletes it for everybody", async () => {
  const mate = designMates({ [HOME]: page("Ben's Our menu") }, ["juno"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  }).get("juno")!;
  const store = createDesignSession({
    path: "app/design/shop",
    state: "live",
    files: mate.files(),
    assets: new Map(),
    mayEdit: true,
    hands: [],
    order: { seat: mate.seat, clock: mate.clock() },
    write: mate.write,
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const line = [...readScreen(page("Our menu")).nodes.values()].find((one) => one.tag === "p")!.id;
  let say: (message: Typed) => void = () => undefined;
  let taken: string | null = null;
  const port: FramePort = {
    post: (message) => {
      if (message.kind === "text-take") taken = message.html;
    },
    hit: () => Promise.resolve([]),
    looks: () => Promise.resolve([]),
    page: () => Promise.resolve(null),
    still: () => Promise.resolve(null),
    focus: () => undefined,
    typing: (listener) => {
      say = listener;
      return () => undefined;
    },
    drawn: () => ({ text: page("Our menu"), node: line }),
  };
  store.getState().registerFrame(HOME, port);
  store.getState().setEditingText({ screen: HOME, node: line });
  const root = createRoot(document.createElement("div"));
  await act(async () =>
    root.render(
      createElement(DesignSessionContext.Provider, { value: store }, createElement(TextEditor)),
    ),
  );
  // The frame says what it holds as the writing begins, takes the page in, and Ana types.
  say({ kind: "typed", laid: 0, html: "Our menu", seq: 1, caret: 8 });
  if (taken !== null) say({ kind: "typed", laid: 0, html: taken, seq: 2, took: true });
  say({ kind: "typed", laid: 0, html: `${taken ?? "Our menu"} soup`, seq: 3, done: "key" });
  expect(store.getState().files.get(HOME)?.text).toContain("<p>Ben's Our menu soup</p>");
  await act(async () => root.unmount());
});
