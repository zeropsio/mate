import { expect, it } from "vite-plus/test";

import { designMates, type DesignMate } from "@t3tools/client-runtime/data/fixtures";
import { readScreen } from "@t3tools/shared/design/tree";

import { createDesignSession, type DesignSessionStore } from "../designSession";
import type { DesignSource } from "../source";

const HOME = "home.html";
const SHOP = "shop.html";
const PART = "parts/buy-button.html";
const page = (title: string, ...lines: ReadonlyArray<string>) =>
  `<title>${title}</title>\n<body>\n${lines.map((line) => `  ${line}\n`).join("")}</body>\n`;

/** One person's canvas at a Mate; `away` loses and regains its link to it. */
function canvas(mate: DesignMate) {
  let lost = false;
  const source = (): DesignSource => ({
    path: "app/design/shop",
    state: lost ? "away" : "live",
    files: mate.files(),
    assets: new Map(),
    mayEdit: true,
    hands: [],
    order: { seat: mate.seat, clock: mate.clock() },
    write: (edits) =>
      lost
        ? Promise.resolve({ kind: "failed", message: "Not reachable.", again: true })
        : mate.write(edits),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const store = createDesignSession(source());
  store.getState().sync(source());
  mate.listen(() => {
    if (!lost) store.getState().sync(source());
  });
  return {
    store,
    away: (now: boolean) => {
      lost = now;
      store.getState().sync(source());
    },
  };
}
const start = (files: Readonly<Record<string, string>>) => {
  const mates = designMates(files, ["juno", "mira"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  });
  return { ana: canvas(mates.get("juno")!), ben: canvas(mates.get("mira")!).store };
};
const settled = async () => {
  for (let turn = 0; turn < 600; turn += 1) await Promise.resolve();
};
const textOf = (store: DesignSessionStore, file: string) =>
  store.getState().files.get(file)?.text ?? "";
const nodeOf = (store: DesignSessionStore, file: string, words: string) =>
  [...readScreen(textOf(store, file)).nodes.values()].find((node) => node.text === words)!.id;
const wordsOf = (store: DesignSessionStore, file: string, node: string) =>
  readScreen(textOf(store, file)).nodes.get(node)?.text ?? null;
/** Ben puts a line first on a page. */
const lineFirst = (ben: DesignSessionStore, file: string) =>
  ben.getState().changeDesign({
    screen: {
      file,
      edits: [
        {
          kind: "insert",
          parent: readScreen(textOf(ben, file)).body,
          index: 0,
          html: "<h2>New</h2>",
        },
      ],
    },
  });
/** The words of what is chosen, page by page. */
const chosenWords = (store: DesignSessionStore) => {
  const chosen = store.getState().selection;
  if (chosen.kind !== "nodes") return chosen.kind;
  return [{ screen: chosen.screen, nodes: chosen.nodes }, ...(chosen.also ?? [])].map((one) => [
    one.screen,
    one.nodes.map((node) => wordsOf(store, one.screen, node)),
  ]);
};
const PAGES = {
  [HOME]: page("Home", "<h1>Title</h1>"),
  [SHOP]: page("Shop", "<h2>First</h2>", "<p>Second</p>"),
  [PART]: `<title>Buy</title>\n<body><button>Buy</button></body>\n`,
};
const bothChosen = (ana: DesignSessionStore) =>
  ana.getState().select({
    kind: "nodes",
    screen: HOME,
    nodes: [nodeOf(ana, HOME, "Title")],
    also: [{ screen: SHOP, nodes: [nodeOf(ana, SHOP, "First")] }],
  });

// witness: apps/web/src/components/zerops/designs/designSession.ts |       ...(selection.also ?? []), →       ...[],
it("CNV-CHOSENALSO: Ana has a heading chosen on one page and a line on another, and Ben puts a line before hers on the second page: her choice there stays on her line; breaks: what she does to the chosen goes to the line Ben put in", async () => {
  const { ana, ben } = start(PAGES);
  bothChosen(ana.store);
  lineFirst(ben, SHOP);
  await settled();
  expect(chosenWords(ana.store)).toEqual([
    [HOME, ["Title"]],
    [SHOP, ["First"]],
  ]);
});

// witness: apps/web/src/components/zerops/designs/designSession.ts |             ? followChoice(from.selection, from.files, state.files) →             ? from.selection
it("CNV-CHOSENBACK: Ana opens a component from a page where a line is chosen, Ben puts a line before hers meanwhile, and she closes the component: her line is chosen again; breaks: the line Ben put in is chosen", async () => {
  const { ana, ben } = start(PAGES);
  ana.store
    .getState()
    .select({ kind: "nodes", screen: SHOP, nodes: [nodeOf(ana.store, SHOP, "First")] });
  ana.store.getState().openPart(PART);
  lineFirst(ben, SHOP);
  await settled();
  ana.store.getState().closePart(PART);
  expect(chosenWords(ana.store)).toEqual([[SHOP, ["First"]]]);
});

// witness: apps/web/src/components/zerops/designs/designSession.ts |       return followChoice(chosen, on, files); →       return chosen;
it("CNV-CHOSENUNDO: Ana colours a heading and a line on two pages chosen together, Ben puts a line before hers, and she takes her colour back: the same heading and line are chosen; breaks: the line Ben put in is chosen in place of hers", async () => {
  const { ana, ben } = start(PAGES);
  bothChosen(ana.store);
  ana.store
    .getState()
    .edit(HOME, [
      { kind: "style", nodes: [nodeOf(ana.store, HOME, "Title")], set: { color: "#ff0000" } },
    ]);
  await settled();
  lineFirst(ben, SHOP);
  await settled();
  ana.store.getState().undoChange();
  await settled();
  expect(chosenWords(ana.store)).toEqual([
    [HOME, ["Title"]],
    [SHOP, ["First"]],
  ]);
});

// witness: apps/web/src/components/zerops/designs/designSession.ts |       if (before !== undefined && samePage(before, after)) return [page]; →       if (before !== undefined && before.text === after.text) return [page];
it("CNV-CHOSENSAMEBYTES: Ana has the first of two alike lines chosen, her Mate away, while Ben deletes it and puts one alike where it stood: back, nothing is chosen; breaks: Ben's new line is chosen, the page's bytes being the same", async () => {
  const { ana, ben } = start({ [HOME]: page("Home", "<p>Same</p>", "<p>Same</p>") });
  const lines = (store: DesignSessionStore) =>
    [...readScreen(textOf(store, HOME)).nodes.values()].filter((one) => one.tag === "p");
  const before = textOf(ana.store, HOME);
  ana.store.getState().select({ kind: "nodes", screen: HOME, nodes: [lines(ana.store)[0]!.id] });
  ana.away(true);
  ben.getState().changeDesign({
    screen: { file: HOME, edits: [{ kind: "remove", nodes: [lines(ben)[0]!.id] }] },
  });
  ben.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [
        {
          kind: "insert",
          parent: readScreen(textOf(ben, HOME)).body,
          index: 0,
          html: "<p>Same</p>",
        },
      ],
    },
  });
  await settled();
  ana.away(false);
  await settled();
  expect([textOf(ana.store, HOME) === before, chosenWords(ana.store)]).toEqual([true, "none"]);
});
