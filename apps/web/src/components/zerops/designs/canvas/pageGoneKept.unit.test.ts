// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { designMates, type DesignMate } from "@t3tools/client-runtime/data/fixtures";
import { readScreen } from "@t3tools/shared/design/tree";

import {
  createDesignSession,
  DesignSessionContext,
  type DesignSessionStore,
  type FramePort,
} from "../designSession";
import type { FromFrame } from "../frame/protocol";
import type { DesignSource } from "../source";
import { TextEditor } from "./TextEditor";

const HOME = "home.html";
const PARTY = "party.html";
const page = (...lines: ReadonlyArray<string>) =>
  `<title>Party</title>\n<body>\n${lines.map((one) => `  <p>${one}</p>\n`).join("")}</body>\n`;
const turns = async () => {
  for (let turn = 0; turn < 80; turn += 1) await Promise.resolve();
};

/** One person's canvas at a Mate, following what the Mate tells. */
function canvas(mate: DesignMate, person: string) {
  const source = (): DesignSource => ({
    path: "app/design/party",
    state: "live",
    files: mate.files(),
    assets: new Map(),
    mayEdit: true,
    hands: [],
    order: { seat: mate.seat, clock: mate.clock() },
    write: mate.write,
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const store = createDesignSession(source());
  store.getState().sync(source());
  store.getState().setPerson(person, person);
  mate.listen(() => store.getState().sync(source()));
  return store;
}

/** Her field open on a line of a page, its frame saying what she types. */
async function fieldOn(store: DesignSessionStore, screen: string, words: string) {
  const text = store.getState().files.get(screen)!.text;
  const line = [...readScreen(text).nodes.values()].find((one) => one.text === words)!.id;
  let say: (message: Extract<FromFrame, { readonly kind: "typed" | "key" }>) => void = () => {};
  const port: FramePort = {
    post: () => {},
    hit: () => Promise.resolve([]),
    looks: () => Promise.resolve([]),
    page: () => Promise.resolve(null),
    still: () => Promise.resolve(null),
    focus: () => {},
    typing: (listener) => {
      say = listener;
      return () => {};
    },
    drawn: () => null,
  };
  store.getState().registerFrame(screen, port);
  store.getState().setEditingText({ screen, node: line });
  const root = createRoot(document.createElement("div"));
  await act(async () =>
    root.render(
      createElement(DesignSessionContext.Provider, { value: store }, createElement(TextEditor)),
    ),
  );
  return {
    type: (html: string, seq: number) =>
      say({ kind: "typed", laid: 0, html, seq, caret: html.length }),
    leave: () => act(async () => store.getState().setEditingText(null)),
  };
}

// witness: apps/web/src/components/zerops/designs/canvas/TextEditor.tsx |     change: { file: screen, theirs: pageGone ? "" : (both?.text ?? laid.text), mine: own }, →     change: { file: screen, theirs: both?.text ?? laid.text, mine: own },
it("CNV-PAGEGONEKEPT: Ana types in a line and Ben deletes her whole page before her words are saved: she is offered her words back, and the press brings the page back with them; breaks: the canvas says what she writes is kept, but nothing is offered and her words are gone", async () => {
  const mates = designMates(
    { [HOME]: page("Home"), [PARTY]: page("Come", "Late") },
    ["juno", "mira"],
    {
      later: (then) => void Promise.resolve().then(then),
      lateMs: () => 1,
      twice: () => false,
    },
  );
  const ana = canvas(mates.get("juno")!, "Ana");
  const ben = canvas(mates.get("mira")!, "Ben");
  const field = await fieldOn(ana, PARTY, "Come");
  field.type("Come", 1);
  field.type("Come at seven", 2);
  await act(async () => {
    ben.getState().removeFiles([PARTY]);
    await turns();
  });
  await field.leave();
  await act(turns);
  const offers = ana.getState().offers;
  for (const offer of offers) ana.getState().answerOffer(offer.id, true);
  await act(turns);
  const words = (store: DesignSessionStore) =>
    [...store.getState().files.values()].some((one) => one.text.includes("Come at seven"));
  expect([offers.length, words(ana)]).toEqual([1, true]);
});
