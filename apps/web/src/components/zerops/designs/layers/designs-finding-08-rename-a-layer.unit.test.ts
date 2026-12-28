import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { designMates, type DesignMate } from "@t3tools/client-runtime/data/fixtures";
import { readScreen, elementOrder } from "@t3tools/shared/design/tree";
import { closeAccountLifetime, openAccountLifetime } from "~/zerops/accountLifetime";
import { accountUnsentSteps } from "~/zerops/designs/unsentSteps";
import { createDesignSession, type DesignSessionStore } from "../designSession";
import type { DesignSource } from "../source";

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

import { layersOf, renameLayer } from "./layersState";
const three = page("Home", "<p>Same</p>", "<p>Same</p>", "<p>Same</p>");
const lines = (store: DesignSessionStore) => [...readScreen(textOf(store, HOME)).nodes.values()].filter((node) => node.tag === "p").map((node) => node.id);
const nodeOfKey = (store: DesignSessionStore, key: string) => layersOf(store).getState().identity(HOME)!.nodeOf.get(Number(key.slice(HOME.length + 1)))!;
const run = async (html: string, act: (ben: DesignSessionStore) => void) => {
  const { juno, mira } = two({ [HOME]: html });
  const ana = canvas(juno).store;
  const ben = canvas(mira).store;
  const layers = layersOf(ana);
  const second = lines(ana)[1]!;
  const id = idOf(ana, HOME, second);
  ana.getState().select({ kind: "nodes", screen: HOME, nodes: [second] });
  // F2 / the menu's Rename: this row's name is being typed.
  const key = layers.getState().keyOf(HOME, second);
  layers.getState().setRenaming(key);
  act(ben);
  await settled();
  const row = nodeOfKey(ana, key);
  const chosen = ana.getState().selection;
  renameLayer(ana, { screen: HOME, node: row, written: "" }, "Mine");
  await settled();
  const named = [...readScreen(textOf(ana, HOME)).nodes.values()].find((node) => node.attributes.get("data-name") === "Mine")!;
  return { was: id, row: idOf(ana, HOME, row), chosen: chosen.kind === "nodes" ? idOf(ana, HOME, chosen.nodes[0]!) : chosen.kind, named: idOf(ana, HOME, named.id) };
};
it("06 alike: Ana writes the name of the second of three alike lines, Ben deletes the first: her name goes to her line", async () => {
  const said = await run(three, (ben) => ben.getState().changeDesign({ screen: { file: HOME, edits: [{ kind: "remove", nodes: [lines(ben)[0]!] }] } }));
  expect(said).toEqual({ was: said.was, row: said.was, chosen: said.was, named: said.was });
});
it("06 other words: the same with three different lines", async () => {
  const said = await run(page("Home", "<p>One</p>", "<p>Two</p>", "<p>Three</p>"), (ben) => ben.getState().changeDesign({ screen: { file: HOME, edits: [{ kind: "remove", nodes: [lines(ben)[0]!] }] } }));
  expect(said).toEqual({ was: said.was, row: said.was, chosen: said.was, named: said.was });
});
it("06 a new alike line put first", async () => {
  const said = await run(three, (ben) => insertFirst(ben, HOME, "<p>Same</p>"));
  expect(said).toEqual({ was: said.was, row: said.was, chosen: said.was, named: said.was });
});
it("06 her own line deleted: her name goes nowhere", async () => {
  const { juno, mira } = two({ [HOME]: three });
  const ana = canvas(juno).store;
  const ben = canvas(mira).store;
  const key = layersOf(ana).getState().keyOf(HOME, lines(ana)[1]!);
  const id = idOf(ana, HOME, lines(ana)[1]!);
  layersOf(ana).getState().identity(HOME);
  ben.getState().changeDesign({ screen: { file: HOME, edits: [{ kind: "remove", nodes: [lines(ben)[1]!] }] } });
  await settled();
  const row = nodeOfKey(ana, key);
  expect({ was: id, rowNow: row === undefined ? "gone" : idOf(ana, HOME, row) }).toEqual({ was: id, rowNow: "gone" });
});
