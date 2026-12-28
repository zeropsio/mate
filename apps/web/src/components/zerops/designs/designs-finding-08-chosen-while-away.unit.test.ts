import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { designMates, type DesignMate } from "@t3tools/client-runtime/data/fixtures";
import { readScreen, elementOrder } from "@t3tools/shared/design/tree";
import { closeAccountLifetime, openAccountLifetime } from "~/zerops/accountLifetime";
import { accountUnsentSteps } from "~/zerops/designs/unsentSteps";
import { createDesignSession, type DesignSessionStore } from "./designSession";
import type { DesignSource } from "./source";

const HOME = "home.html";
const SHOP = "shop.html";
const PART = "parts/buy-button.html";
const page = (title: string, ...lines: ReadonlyArray<string>) =>
  `<title>${title}</title>\n<body>\n${lines.map((line) => `  ${line}\n`).join("")}</body>\n`;
const kept = new Map<string, string>();
const storage = {
  get length() { return kept.size; },
  key: (at: number) => [...kept.keys()][at] ?? null,
  getItem: (key: string) => kept.get(key) ?? null,
  setItem: (key: string, value: string) => void kept.set(key, value),
  removeItem: (key: string) => void kept.delete(key),
};
const original = Object.getOwnPropertyDescriptor(globalThis, "window");
beforeEach(() => {
  kept.clear();
  Object.defineProperty(globalThis, "window", { configurable: true, value: Object.assign(new EventTarget(), { localStorage: storage, CustomEvent }) });
  openAccountLifetime("ana");
});
afterEach(async () => {
  await closeAccountLifetime();
  if (original) Object.defineProperty(globalThis, "window", original);
  else Reflect.deleteProperty(globalThis, "window");
});
function canvas(mate: DesignMate, lost = false) {
  let away = lost;
  const source = (): DesignSource => ({
    path: "app/design/shop", state: away ? "away" : "live", files: mate.files(), assets: new Map(), mayEdit: true, hands: [],
    order: { seat: mate.seat, clock: mate.clock() }, unsent: accountUnsentSteps,
    write: (edits) => away ? Promise.resolve({ kind: "failed", message: "Not reachable.", again: true }) : mate.write(edits),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const store = createDesignSession(source());
  store.getState().sync(source());
  mate.listen(() => { if (!away) store.getState().sync(source()); });
  return { store, link: (now: boolean) => { away = now; store.getState().sync(source()); } };
}
const two = (files: Readonly<Record<string, string>>) => {
  const mates = designMates(files, ["juno", "mira"], { later: (then) => void Promise.resolve().then(then), lateMs: () => 1, twice: () => false });
  return { juno: mates.get("juno")!, mira: mates.get("mira")! };
};
const settled = async () => { for (let turn = 0; turn < 600; turn += 1) await Promise.resolve(); };
const textOf = (store: DesignSessionStore, file: string) => store.getState().files.get(file)?.text ?? "";
const nodeOf = (store: DesignSessionStore, file: string, words: string) =>
  [...readScreen(textOf(store, file)).nodes.values()].find((node) => node.text === words)!.id;
/** The words of a node name as the page stands now. */
const wordsOf = (store: DesignSessionStore, file: string, node: string) => readScreen(textOf(store, file)).nodes.get(node)?.text ?? null;
const idOf = (store: DesignSessionStore, file: string, node: string) => {
  const one = store.getState().files.get(file)!;
  return one.ids![elementOrder(readScreen(one.text)).indexOf(node)];
};
const insertFirst = (store: DesignSessionStore, file: string, html: string) =>
  store.getState().changeDesign({ screen: { file, edits: [{ kind: "insert", parent: readScreen(textOf(store, file)).body, index: 0, html }] } });
const red = (nodes: ReadonlyArray<string>) => [{ kind: "style" as const, nodes, set: { color: "#ff0000" } }];
/** Which lines of the page are red. */
const reds = (store: DesignSessionStore, file: string) =>
  [...readScreen(textOf(store, file)).nodes.values()].filter((node) => /ff0000/iu.test([...node.attributes.values()].join(" "))).map((node) => node.text);

const lines = (store: DesignSessionStore) => [...readScreen(textOf(store, HOME)).nodes.values()].filter((node) => node.tag === "p").map((node) => node.id);
/** Ana's link is lost; Ben deletes the first of the lines and puts one alike where `at` says; her link is back. */
const run = async (at: "first" | "last", lost = true) => {
  const { juno, mira } = two({ [HOME]: page("Home", "<p>Same</p>", "<p>Same</p>", "<p>Same</p>") });
  const ana = canvas(juno);
  const ben = canvas(mira).store;
  const chosen = lines(ana.store)[at === "first" ? 0 : 1]!;
  const id = idOf(ana.store, HOME, chosen);
  const before = textOf(ana.store, HOME);
  ana.store.getState().select({ kind: "nodes", screen: HOME, nodes: [chosen] });
  if (lost) ana.link(true);
  const field = () => {
    ana.store.getState().select({ kind: "nodes", screen: HOME, nodes: [chosen] });
  };
  field();
  ben.getState().changeDesign({ screen: { file: HOME, edits: [{ kind: "remove", nodes: [lines(ben)[0]!] }] } });
  ben.getState().changeDesign({ screen: { file: HOME, edits: [{ kind: "insert", parent: readScreen(textOf(ben, HOME)).body, index: at === "first" ? 0 : 2, html: "<p>Same</p>" }] } });
  await settled();
  if (lost) ana.link(false);
  await settled();
  const sel = ana.store.getState().selection;
  return { bytes: textOf(ana.store, HOME) === before, was: id, stands: ana.store.getState().files.get(HOME)!.ids!.includes(id!), chosen: sel.kind === "nodes" ? sel.nodes.map((node) => idOf(ana.store, HOME, node)) : sel.kind };
};
it("07 the chosen line deleted and one alike put there while away: nothing is chosen", async () => {
  const said = await run("first");
  expect(said).toEqual({ bytes: true, was: said.was, stands: false, chosen: "none" });
});
it("07 the line before the chosen deleted and one alike put last while away: the choice is on her line", async () => {
  const said = await run("last");
  expect(said).toEqual({ bytes: true, was: said.was, stands: true, chosen: [said.was] });
});
it("07 with the link standing: the two changes heard one after the other", async () => {
  const said = await run("last", false);
  expect(said).toEqual({ bytes: true, was: said.was, stands: true, chosen: [said.was] });
});
it("07 a field open in the deleted line while away: it says it is gone", async () => {
  const { juno, mira } = two({ [HOME]: page("Home", "<p>Same</p>", "<p>Same</p>") });
  const ana = canvas(juno);
  const ben = canvas(mira).store;
  ana.store.getState().setEditingText({ screen: HOME, node: lines(ana.store)[0]! });
  ana.link(true);
  ben.getState().changeDesign({ screen: { file: HOME, edits: [{ kind: "remove", nodes: [lines(ben)[0]!] }] } });
  insertFirst(ben, HOME, "<p>Same</p>");
  await settled();
  ana.link(false);
  await settled();
  expect(ana.store.getState().editingText?.gone ?? "still open").toBe("theirs");
});
