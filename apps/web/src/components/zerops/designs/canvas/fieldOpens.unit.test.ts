// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { designMates } from "@t3tools/client-runtime/data/fixtures";
import type { DesignText } from "@t3tools/shared/design/model";
import { idsOf } from "@t3tools/shared/design/ops";
import { readScreen } from "@t3tools/shared/design/tree";

import {
  createDesignSession,
  DesignSessionContext,
  type DesignSessionStore,
  type FramePort,
} from "../designSession";
import type { FromFrame, ToFrame } from "../frame/protocol";
import type { DesignSource } from "../source";
import { TextEditor } from "./TextEditor";

const HOME = "home.html";
const page = (words: string) => `<title>Home</title>\n<body>\n  <p>${words}</p>\n</body>\n`;
type Typed = Extract<FromFrame, { readonly kind: "typed" | "key" }>;
type Take = Extract<ToFrame, { readonly kind: "text-take" }>;

/**
 * A field open on the line of `store`'s page, its frame having drawn `drawn`: what the frame says
 * goes in by `say`, the takes the canvas sends it are in `takes`.
 */
async function fieldOn(store: DesignSessionStore, drawn: string) {
  const line = [...readScreen(drawn).nodes.values()].find((one) => one.tag === "p")!.id;
  let say: (message: Typed) => void = () => undefined;
  const takes: Array<Take> = [];
  const port: FramePort = {
    post: (message) => {
      if (message.kind === "text-take") takes.push(message);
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
    drawn: () => ({ text: drawn, node: line }),
  };
  store.getState().registerFrame(HOME, port);
  store.getState().setEditingText({ screen: HOME, node: line });
  const root = createRoot(document.createElement("div"));
  await act(async () =>
    root.render(
      createElement(DesignSessionContext.Provider, { value: store }, createElement(TextEditor)),
    ),
  );
  return {
    say: (message: Typed) => say(message),
    takes,
    done: () => act(async () => root.unmount()),
  };
}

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
  const { say, takes, done } = await fieldOn(store, page("Our menu"));
  // The frame says what it holds as the writing begins, takes the page in, and Ana types.
  say({ kind: "typed", laid: 0, html: "Our menu", seq: 1, caret: 8 });
  const taken = takes.at(-1)?.html ?? null;
  if (taken !== null) say({ kind: "typed", laid: 0, html: taken, seq: 2, took: true });
  say({ kind: "typed", laid: 0, html: `${taken ?? "Our menu"} soup`, seq: 3, done: "key" });
  expect(store.getState().files.get(HOME)?.text).toContain("<p>Ben's Our menu soup</p>");
  await done();
});

const told = (words: string, revision: string): DesignText => ({
  file: HOME,
  revision,
  text: page(words),
  ids: [...idsOf(page(words), "c0").values()],
});

/**
 * Ben's field open on Ana's new text while her letters, heard, already stand in it and her Mate
 * still tells "Text"; then her saved words come. What the canvas sends his frame meanwhile.
 */
async function herWordsUnderHisField(caret: number, anchor?: number) {
  let files = new Map([[HOME, told("Text", "r1")]]);
  const source = (): DesignSource => ({
    path: "app/design/shop",
    state: "live",
    files,
    assets: new Map(),
    mayEdit: true,
    hands: [],
    order: { seat: "mira", clock: 1 },
    write: () => new Promise(() => {}),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const store = createDesignSession(source());
  store.getState().sync(source());
  const { say, takes, done } = await fieldOn(store, page("Text"));
  // His frame's field shows her heard letters, his caret where he put it.
  say({
    kind: "typed",
    laid: 0,
    html: "Open at six",
    seq: 1,
    caret,
    ...(anchor === undefined ? {} : { anchor }),
  });
  // Her step comes: his Mate tells her words.
  files = new Map([[HOME, told("Open at six", "r2")]]);
  await act(async () => store.getState().sync(source()));
  // He types "Now " where his caret stood and leaves: his save stands on her words.
  const at = anchor === undefined ? caret : Math.min(caret, anchor);
  const typed = `${"Open at six".slice(0, at)}Now ${"Open at six".slice(Math.max(caret, anchor ?? caret))}`;
  say({ kind: "typed", laid: 0, html: typed, seq: 2, done: "key" });
  const words = [...readScreen(store.getState().files.get(HOME)!.text).nodes.values()].find(
    (one) => one.tag === "p",
  )?.text;
  await done();
  return {
    takes: takes.map(({ caret, anchor }) => ({
      caret,
      ...(anchor === undefined ? {} : { anchor }),
    })),
    words,
  };
}

// witness: apps/web/src/components/zerops/designs/canvas/TextEditor.tsx |     if (stand || fieldHolds(runsOf(element), tagOf, text, typing.node)) { →     if (stand) {
it("CNV-FIELDHOLDS: Her words saved under his open field that already shows them, heard, lay nothing into it: his caret stays where he put it, at the start, in the middle, or around a chosen word, and what he types there is saved there; breaks: his caret jumps to the end of her words as her step comes, and what he types next goes there", async () => {
  expect([
    await herWordsUnderHisField(0),
    await herWordsUnderHisField(8),
    await herWordsUnderHisField(11, 8),
  ]).toEqual([
    { takes: [], words: "Now Open at six" },
    { takes: [], words: "Open at Now six" },
    { takes: [], words: "Open at Now" },
  ]);
});
