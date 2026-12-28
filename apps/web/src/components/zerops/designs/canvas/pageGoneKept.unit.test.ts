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
import type { PageBeingWritten } from "@t3tools/client-runtime/data";

import type { DesignSource } from "../source";
import { TextEditor } from "./TextEditor";

const HOME = "home.html";
const PARTY = "party.html";
const page = (...lines: ReadonlyArray<string>) =>
  `<title>Party</title>\n<body>\n${lines.map((one) => `  <p>${one}</p>\n`).join("")}</body>\n`;
const turns = async () => {
  for (let turn = 0; turn < 80; turn += 1) await Promise.resolve();
};

/**
 * One person's canvas at a Mate, following what the Mate tells; `removedBy`: whose hand took a
 * file away, as the Mate says it.
 */
function canvas(
  mate: DesignMate,
  person: string,
  removedBy?: () => DesignSource["removedBy"],
  /** What its agent writes: the pages its calls are writing, and the files it wrote on disk. */
  agent?: {
    readonly writing: NonNullable<DesignSource["writing"]>;
    readonly wrote: () => ReadonlyMap<string, string>;
  },
) {
  const source = (): DesignSource => {
    const removed = removedBy?.();
    const files = new Map(mate.files());
    for (const [file, text] of agent?.wrote() ?? [])
      files.set(file, { file, text, revision: `agent-${text.length}` });
    return {
      path: "app/design/party",
      state: "live",
      files,
      ...(agent === undefined ? {} : { writing: agent.writing }),
      ...(removed === undefined ? {} : { removedBy: removed }),
      assets: new Map(),
      mayEdit: true,
      hands: [],
      order: { seat: mate.seat, clock: mate.clock() },
      write: mate.write,
      putAsset: () => Promise.reject(new Error("no pictures here")),
    };
  };
  const store = createDesignSession(source());
  store.getState().sync(source());
  store.getState().setPerson(person, person);
  mate.listen(() => store.getState().sync(source()));
  return Object.assign(store, { again: () => store.getState().sync(source()) });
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

// witness: apps/web/src/components/zerops/designs/designSession.ts |               who: latest.removedBy?.get(pageHeld)?.who ?? [], →               who: kept!.who,
it("CNV-PAGEHELDOPEN: Ana types in a line, Ben deletes her whole page, and she types on: the page stands in her window while she writes, the bar names Ben, and when she leaves the field all her words are offered back, those typed after the deletion too; breaks: the page and its field go at once and her words after the deletion are lost, or the bar names her for his deletion", async () => {
  const mates = designMates(
    { [HOME]: page("Home"), [PARTY]: page("Come", "Late") },
    ["juno", "mira"],
    {
      later: (then) => void Promise.resolve().then(then),
      lateMs: () => 1,
      twice: () => false,
    },
  );
  let removed: DesignSource["removedBy"];
  const ana = canvas(mates.get("juno")!, "Ana", () => removed);
  const ben = canvas(mates.get("mira")!, "Ben");
  const field = await fieldOn(ana, PARTY, "Come");
  field.type("Come at seven", 1);
  await act(async () => {
    removed = new Map([[PARTY, { who: [{ kind: "person", id: "ben", name: "Ben" }] }]]);
    ben.getState().removeFiles([PARTY]);
    await turns();
  });
  const held = ana.getState().files.has(PARTY);
  const said = ana.getState().notice?.text ?? null;
  field.type("Come at seven, bring a coat", 2);
  await field.leave();
  await act(turns);
  const gone = !ana.getState().files.has(PARTY);
  for (const offer of ana.getState().offers) ana.getState().answerOffer(offer.id, true);
  await act(turns);
  const words = [...ana.getState().files.values()].some((one) =>
    one.text.includes("Come at seven, bring a coat"),
  );
  expect([held, said, gone, words]).toEqual([
    true,
    "Ben deleted this page. What you write is kept.",
    true,
    true,
  ]);
});

// witness: apps/web/src/components/zerops/designs/designSession.ts |       state.editingText?.screen === file || →       false ||
it("CNV-PICTUREHELD: Ana types in a line, Ben deletes her page and an agent starts writing a page under its name: while she types, her page stands as she has it and no picture of the agent's covers it; the agent's page, once it lands, stands; breaks: the agent's growing page replaces the line under her field, and the words she types go nowhere", async () => {
  const mates = designMates(
    { [HOME]: page("Home"), [PARTY]: page("Come", "Late") },
    ["juno", "mira"],
    {
      later: (then) => void Promise.resolve().then(then),
      lateMs: () => 1,
      twice: () => false,
    },
  );
  let pages: ReadonlyMap<string, PageBeingWritten> = new Map();
  let wrote: ReadonlyMap<string, string> = new Map();
  const heard = new Set<() => void>();
  const ana = canvas(mates.get("juno")!, "Ana", undefined, {
    writing: {
      now: () => ({ told: true, pages }),
      hear: (listener) => {
        heard.add(listener);
        return () => heard.delete(listener);
      },
    },
    wrote: () => wrote,
  });
  const ben = canvas(mates.get("mira")!, "Ben");
  const field = await fieldOn(ana, PARTY, "Come");
  field.type("Come at seven", 1);
  await act(async () => {
    ben.getState().removeFiles([PARTY]);
    await turns();
  });
  const anew = `<title>Party</title>\n<body>\n  <h1>A new party</h1>\n  <p>Music</p>\n</body>\n`;
  await act(async () => {
    pages = new Map([
      [PARTY, { call: "c1", text: anew.slice(0, 50), whole: false, ended: null, place: null }],
    ]);
    for (const listener of heard) listener();
    await turns();
  });
  const underField = ana.getState().files.get(PARTY)?.text ?? "";
  const pictured = ana.getState().pictured.has(PARTY);
  await field.leave();
  await act(async () => {
    wrote = new Map([[PARTY, anew]]);
    pages = new Map([
      [PARTY, { call: "c1", text: anew, whole: true, ended: "written", place: null }],
    ]);
    ana.again();
    await turns();
  });
  expect([
    underField.includes("Come"),
    pictured,
    ana.getState().files.get(PARTY)?.text === anew,
  ]).toEqual([true, false, true]);
});

// witness: apps/web/src/components/zerops/designs/designSession.ts |               !sameMake(makeOf(kept.made), makeOf(told.get(field.screen)?.made))))) →               false)))
it("CNV-HELDANEW: Ana types in a line, Ben deletes her page and an agent makes a new page under its name while she still types: her page stands under her field until she leaves it, then the agent's page does; breaks: the agent's new page takes the place of the one she is typing in, mid-word", async () => {
  const mates = designMates(
    { [HOME]: page("Home"), [PARTY]: page("Come", "Late") },
    ["juno", "mira"],
    {
      later: (then) => void Promise.resolve().then(then),
      lateMs: () => 1,
      twice: () => false,
    },
  );
  let wrote: ReadonlyMap<string, string> = new Map();
  const ana = canvas(mates.get("juno")!, "Ana", undefined, {
    writing: { now: () => ({ told: true, pages: new Map() }), hear: () => () => {} },
    wrote: () => wrote,
  });
  const ben = canvas(mates.get("mira")!, "Ben");
  const field = await fieldOn(ana, PARTY, "Come");
  field.type("Come at seven", 1);
  await act(async () => {
    ben.getState().removeFiles([PARTY]);
    await turns();
  });
  const anew = `<title>Party</title>\n<body>\n  <h1>A new party</h1>\n</body>\n`;
  await act(async () => {
    wrote = new Map([[PARTY, anew]]);
    ana.again();
    await turns();
  });
  const typing = ana.getState().files.get(PARTY)?.text ?? "";
  await field.leave();
  await act(turns);
  expect([typing.includes("Come"), ana.getState().files.get(PARTY)?.text === anew]).toEqual([
    true,
    true,
  ]);
});
