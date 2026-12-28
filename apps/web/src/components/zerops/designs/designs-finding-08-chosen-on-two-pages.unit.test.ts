import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { agentWritesWhole, designMates, type DesignMate } from "@t3tools/client-runtime/data/fixtures";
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

const start = () => {
  const { juno, mira } = two({
    [HOME]: page("Home", "<h1>Title</h1>", "<p>Before</p>"),
    [SHOP]: page("Shop", "<h2>First</h2>", "<p>Second</p>"),
    [PART]: `<title>Buy</title>\n<body><button>Buy</button></body>\n`,
  });
  return { ana: canvas(juno).store, ben: canvas(mira).store };
};

it("04a second page: a colour given to two chosen things goes to those two after Ben put a line before the one on the second page", async () => {
  const { ana, ben } = start();
  ana.getState().select({ kind: "nodes", screen: HOME, nodes: [nodeOf(ana, HOME, "Title")], also: [{ screen: SHOP, nodes: [nodeOf(ana, SHOP, "First")] }] });
  insertFirst(ben, SHOP, "<h2>New</h2>");
  await settled();
  expect(textOf(ana, SHOP)).toContain("New");
  ana.getState().edit(HOME, red([nodeOf(ana, HOME, "Title")]));
  await settled();
  expect({ home: reds(ana, HOME), shop: reds(ana, SHOP), ben: reds(ben, SHOP), notice: ana.getState().notice?.text ?? null }).toEqual({ home: ["Title"], shop: ["First"], ben: ["First"], notice: null });
});
it("04a2 second page, undo gives it back whole", async () => {
  const { ana, ben } = start();
  ana.getState().select({ kind: "nodes", screen: HOME, nodes: [nodeOf(ana, HOME, "Title")], also: [{ screen: SHOP, nodes: [nodeOf(ana, SHOP, "First")] }] });
  insertFirst(ben, SHOP, "<h2>New</h2>");
  await settled();
  ana.getState().edit(HOME, red([nodeOf(ana, HOME, "Title")]));
  await settled();
  ana.getState().undoChange();
  await settled();
  expect([reds(ana, HOME), reds(ana, SHOP), reds(ben, SHOP)]).toEqual([[], [], []]);
});
it("04b back from a component: what was chosen before is chosen again, not the line Ben put before it", async () => {
  const { ana, ben } = start();
  ana.getState().select({ kind: "nodes", screen: SHOP, nodes: [nodeOf(ana, SHOP, "First")] });
  ana.getState().openPart(PART);
  insertFirst(ben, SHOP, "<h2>New</h2>");
  await settled();
  ana.getState().closePart(PART);
  const back = ana.getState().selection;
  expect(back.kind === "nodes" ? back.nodes.map((node) => wordsOf(ana, SHOP, node)) : back.kind).toEqual(["First"]);
});
it("04c unrelated undo: taking back a change of another page leaves the choice on the same line", async () => {
  const { ana, ben } = start();
  ana.getState().select({ kind: "nodes", screen: SHOP, nodes: [nodeOf(ana, SHOP, "First")] });
  // A variable changed, the choice left as it is (the Variables page writes the theme file).
  ana.getState().changeDesign({ files: [{ file: "theme.css", apply: () => "@theme {\n  --color-brand: #112233;\n}\n", refused: "no" }] });
  await settled();
  insertFirst(ben, SHOP, "<h2>New</h2>");
  await settled();
  const held = ana.getState().selection;
  expect(held.kind === "nodes" ? held.nodes.map((node) => wordsOf(ana, SHOP, node)) : held.kind).toEqual(["First"]);
  ana.getState().undoChange();
  await settled();
  const back = ana.getState().selection;
  expect(back.kind === "nodes" ? back.nodes.map((node) => wordsOf(ana, SHOP, node)) : back.kind).toEqual(["First"]);
});
it("04c2 undo of a change of both pages: the second page's choice is the same line", async () => {
  const { ana, ben } = start();
  ana.getState().select({ kind: "nodes", screen: HOME, nodes: [nodeOf(ana, HOME, "Title")], also: [{ screen: SHOP, nodes: [nodeOf(ana, SHOP, "First")] }] });
  ana.getState().edit(HOME, red([nodeOf(ana, HOME, "Title")]));
  await settled();
  insertFirst(ben, SHOP, "<h2>New</h2>");
  await settled();
  ana.getState().undoChange();
  await settled();
  const back = ana.getState().selection;
  expect(back.kind === "nodes" ? (back.also ?? []).flatMap((one) => one.nodes.map((node) => wordsOf(ana, SHOP, node))) : back.kind).toEqual(["First"]);
});
it("04d chosen directly: the choice stays on the line and the colour goes to it", async () => {
  const { ana, ben } = start();
  ana.getState().select({ kind: "nodes", screen: SHOP, nodes: [nodeOf(ana, SHOP, "First")] });
  insertFirst(ben, SHOP, "<h2>New</h2>");
  await settled();
  const held = ana.getState().selection;
  if (held.kind !== "nodes") throw new Error(held.kind);
  ana.getState().edit(SHOP, red(held.nodes));
  await settled();
  expect([reds(ana, SHOP), reds(ben, SHOP)]).toEqual([["First"], ["First"]]);
});
it("04e own act: a line Ana puts in on the second page herself keeps the second page's choice on its line", async () => {
  const { ana } = start();
  const both = { kind: "nodes" as const, screen: HOME, nodes: [nodeOf(ana, HOME, "Title")], also: [{ screen: SHOP, nodes: [nodeOf(ana, SHOP, "First")] }] };
  ana.getState().select(both);
  ana.getState().edit(HOME, red(both.nodes));
  await settled();
  ana.getState().undoChange();
  await settled();
  const back = ana.getState().selection;
  expect(back.kind === "nodes" ? (back.also ?? []).flatMap((one) => one.nodes.map((node) => wordsOf(ana, SHOP, node))) : back.kind).toEqual(["First"]);
});

it("04f her own Mate's agent writes a line before the one on the second page", async () => {
  const { juno } = two({ [HOME]: page("Home", "<h1>Title</h1>"), [SHOP]: page("Shop", "<h2>First</h2>", "<p>Second</p>") });
  const ana = canvas(juno).store;
  ana.getState().select({ kind: "nodes", screen: HOME, nodes: [nodeOf(ana, HOME, "Title")], also: [{ screen: SHOP, nodes: [nodeOf(ana, SHOP, "First")] }] });
  void agentWritesWhole(juno, SHOP, (text) => text.replace("<h2>First", "<h2>New</h2>\n  <h2>First"));
  await settled();
  ana.getState().edit(HOME, red([nodeOf(ana, HOME, "Title")]));
  await settled();
  expect({ home: reds(ana, HOME), shop: reds(ana, SHOP) }).toEqual({ home: ["Title"], shop: ["First"] });
});
it("04g alone: a component opened from a line, a line put before it by her own hand while the card is open, the card closed", async () => {
  const { ana } = start();
  ana.getState().select({ kind: "nodes", screen: SHOP, nodes: [nodeOf(ana, SHOP, "First")] });
  ana.getState().openPart(PART);
  insertFirst(ana, SHOP, "<h2>New</h2>");
  await settled();
  ana.getState().closePart(PART);
  const back = ana.getState().selection;
  expect(back.kind === "nodes" ? back.nodes.map((node) => wordsOf(ana, SHOP, node)) : back.kind).toEqual(["First"]);
});
it("04h the line on the second page deleted by Ben: her colour goes to nobody else's line there", async () => {
  const { ana, ben } = start();
  ana.getState().select({ kind: "nodes", screen: HOME, nodes: [nodeOf(ana, HOME, "Title")], also: [{ screen: SHOP, nodes: [nodeOf(ana, SHOP, "First")] }] });
  ben.getState().changeDesign({ screen: { file: SHOP, edits: [{ kind: "remove", nodes: [nodeOf(ben, SHOP, "First")] }] } });
  await settled();
  ana.getState().edit(HOME, red([nodeOf(ana, HOME, "Title")]));
  await settled();
  expect(reds(ana, SHOP)).toEqual([]);
});
