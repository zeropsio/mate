import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import { designMates, type DesignMate } from "@t3tools/client-runtime/data/fixtures";
import { readScreen } from "@t3tools/shared/design/tree";

import { closeAccountLifetime, openAccountLifetime } from "~/zerops/accountLifetime";
import { accountUnsentSteps } from "~/zerops/designs/unsentSteps";

import { createDesignSession, type DesignSessionStore } from "../designSession";
import type { DesignSource } from "../source";

const HOME = "home.html";
const PAGE = `<title>Home</title>\n<body>\n  <h1 class="text-xl">Hello</h1>\n  <p>Spring</p>\n  <h2>Bestsellers</h2>\n  <p>Fig</p>\n</body>\n`;

/** The browser's storage, for the account the person is signed in to. */
const kept = new Map<string, string>();
const storage = {
  get length() {
    return kept.size;
  },
  key: (at: number) => [...kept.keys()][at] ?? null,
  getItem: (key: string) => kept.get(key) ?? null,
  setItem: (key: string, value: string) => void kept.set(key, value),
  removeItem: (key: string) => void kept.delete(key),
};
const original = Object.getOwnPropertyDescriptor(globalThis, "window");
beforeEach(() => {
  kept.clear();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: Object.assign(new EventTarget(), { localStorage: storage, CustomEvent }),
  });
  openAccountLifetime("ana");
});
afterEach(async () => {
  await closeAccountLifetime();
  if (original) Object.defineProperty(globalThis, "window", original);
  else Reflect.deleteProperty(globalThis, "window");
});

/** One canvas at `mate`, whose link is lost while `away` says so. */
function canvas(mate: DesignMate, lost = false) {
  let away = lost;
  const source = (): DesignSource => ({
    path: "app/design/shop",
    state: away ? "away" : "live",
    files: mate.files(),
    assets: new Map(),
    mayEdit: true,
    hands: [],
    order: { seat: mate.seat, clock: mate.clock() },
    unsent: accountUnsentSteps,
    write: (edits) =>
      away
        ? Promise.resolve({ kind: "failed", message: "Not reachable.", again: true })
        : mate.write(edits),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const store = createDesignSession(source());
  store.getState().sync(source());
  mate.listen(() => {
    if (!away) store.getState().sync(source());
  });
  return {
    store,
    link: (lost: boolean) => {
      away = lost;
      store.getState().sync(source());
    },
  };
}

const textOf = (store: DesignSessionStore) => store.getState().files.get(HOME)?.text ?? "";
const nodeOf = (store: DesignSessionStore, words: string) =>
  [...readScreen(textOf(store)).nodes.values()].find((node) => node.text === words)!.id;
/** Resolves once `holds` is true of what the Mate shows, asked at each change of it. */
const until = (mate: DesignMate, holds: (text: string) => boolean) =>
  new Promise<void>((done) => {
    const look = () => holds(mate.files().get(HOME)?.text ?? "") && done();
    mate.listen(look);
    look();
  });
/** Resolves once the canvas shows what its Mate shows. */
const alike = (store: DesignSessionStore, mate: DesignMate) =>
  new Promise<void>((done) => {
    const look = () => textOf(store) === mate.files().get(HOME)?.text && done();
    store.subscribe(look);
    look();
  });

// witness: apps/web/src/components/zerops/designs/designSession.ts | return ops.length === 0 ? [] : [{ step: { ...stamp, file, ops } }]; → return [];
it("PPL-TWOTABS: Ana's second tab, its link lost, writes words in a heading and deletes a line and brings it back, while her first tab moves that line; back, both tabs and her Mate show the words written, the line once, where the first tab moved it; breaks: the line comes twice, stays deleted, or goes back where it stood", async () => {
  const juno = designMates({ [HOME]: PAGE }, ["juno"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => true,
  }).get("juno")!;
  const first = canvas(juno);
  const second = canvas(juno);
  second.link(true);

  const tab = second.store.getState();
  tab.changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "text", node: nodeOf(second.store, "Bestsellers"), text: "Our bestsellers" }],
    },
  });
  tab.changeDesign({
    screen: { file: HOME, edits: [{ kind: "remove", nodes: [nodeOf(second.store, "Spring")] }] },
  });
  second.store.getState().undoChange();
  expect(textOf(second.store)).toContain("<p>Spring</p>");

  const body = readScreen(textOf(first.store)).body;
  first.store.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "move", nodes: [nodeOf(first.store, "Spring")], parent: body, index: 3 }],
    },
  });
  await until(juno, (text) => text.indexOf("Spring") > text.indexOf("Bestsellers"));

  second.link(false);
  await until(juno, (text) => text.includes("Our bestsellers"));
  await alike(second.store, juno);
  await alike(first.store, juno);
  const now = textOf(first.store);
  expect(now.match(/Spring/gu)).toHaveLength(1);
  expect(now.indexOf("Our bestsellers")).toBeLessThan(now.indexOf("Spring"));
  expect(now.indexOf("Spring")).toBeLessThan(now.indexOf("Fig"));
  expect(textOf(second.store)).toBe(now);
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | bySeat.set(step.seat, [...(bySeat.get(step.seat) ?? []), step]); → bySeat.set(step.seat, []);
it("PPL-RELOAD: Ana puts a box in and recolours the heading while her link is lost, and reloads before it is back; the new page shows both on what her Mate shows, sends them once it is back, and keeps nothing after her Mate holds them; breaks: a reload while away loses what was drawn", async () => {
  const juno = designMates({ [HOME]: PAGE }, ["juno"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  }).get("juno")!;
  const before = canvas(juno);
  before.link(true);
  const page = before.store.getState();
  page.changeDesign({
    screen: {
      file: HOME,
      edits: [
        {
          kind: "insert",
          parent: readScreen(textOf(before.store)).body,
          index: 0,
          html: `<div data-name="k1" class="h-8"></div>`,
        },
      ],
    },
  });
  page.changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "style", nodes: [nodeOf(before.store, "Hello")], set: { color: "#e11d48" } }],
    },
  });
  expect([...kept.keys()].some((key) => key.includes("design-steps"))).toBe(true);
  // The page goes; the new one opens while the link is still lost, then the link is back.
  before.store.getState().leave();
  const after = canvas(juno, true);
  await new Promise<void>((done) => {
    const look = () => textOf(after.store).includes(`data-name="k1"`) && done();
    after.store.subscribe(look);
    look();
  });
  expect(juno.files().get(HOME)?.text).not.toContain(`data-name="k1"`);
  after.link(false);
  await until(juno, (text) => text.includes(`data-name="k1"`) && text.includes("e11d48"));
  await alike(after.store, juno);
  expect(textOf(after.store).match(/data-name="k1"/gu)).toHaveLength(1);
  await new Promise<void>((done) => {
    const look = () => ![...kept.keys()].some((key) => key.includes("design-steps")) && done();
    after.store.subscribe(look);
    look();
  });
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | if (answer.again === true) sendAgain(); → pending = [];
it("PPL-UPDATING: A page Ben puts on the canvas while his Mate updates and refuses every write stays on the canvas and waits, and goes to the Mate once it takes writes again, with nothing for Ben to press; breaks: the page leaves the canvas with a Try again", async () => {
  const juno = designMates({ [HOME]: PAGE }, ["juno"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  }).get("juno")!;
  let updating = true;
  const source = (): DesignSource => ({
    path: "app/design/shop",
    state: "live",
    files: juno.files(),
    assets: new Map(),
    mayEdit: true,
    hands: [],
    order: { seat: juno.seat, clock: juno.clock() },
    unsent: accountUnsentSteps,
    write: (edits) =>
      updating
        ? Promise.resolve({
            kind: "failed",
            message: "Update ready; waiting for your work to finish. Try again after the update.",
          })
        : juno.write(edits),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const store = createDesignSession(source());
  store.getState().sync(source());
  const made = `<title>Plans</title>\n<body>\n  <h1>Plans</h1>\n</body>\n`;
  store.getState().createFile("plans.html", made);
  await new Promise<void>((done) => {
    const look = () => store.getState().heldForMate && done();
    store.subscribe(look);
    look();
  });
  expect(store.getState().files.get("plans.html")?.text).toBe(made);
  expect(store.getState().notice).toBeNull();

  // Updated: the Mate speaks again, and takes writes.
  updating = false;
  store.getState().sync(source());
  expect(store.getState().files.get("plans.html")?.text).toBe(made);
  await new Promise<void>((done) => {
    const look = () => juno.files().get("plans.html")?.text === made && done();
    juno.listen(look);
    look();
  });
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | if (unsentBefore !== null) remake(unsentBefore); → if (false) remake(unsentBefore);
it("PPL-OLDMATE: At a Mate that speaks no steps, what Ana draws is written as texts and taken by their answer; when that Mate updates under her open tab while her link is lost, what she drew meanwhile goes to it once as steps of its seat, beside what Ben changed meanwhile, and nothing she drew before goes twice; breaks: her last words are dropped as not kept, or come twice, or take Ben's change away", async () => {
  let files = new Map([[HOME, { file: HOME, text: PAGE, revision: "old0" }]]);
  let written = 0;
  let away = false;
  const old = (): DesignSource => ({
    path: "app/design/shop",
    state: away ? "away" : "live",
    files,
    assets: new Map(),
    mayEdit: true,
    hands: [],
    unsent: accountUnsentSteps,
    write: async (edits) => {
      if (away) return { kind: "failed", message: "Not reachable.", again: true };
      for (const edit of edits)
        if (edit.text !== null)
          files = new Map([
            [edit.file, { file: edit.file, text: edit.text, revision: `old${String(++written)}` }],
          ]);
      return { kind: "written", files: [...files.values()] };
    },
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const store = createDesignSession(old());
  store.getState().sync(old());
  store.getState().changeDesign({
    screen: { file: HOME, edits: [{ kind: "text", node: nodeOf(store, "Hello"), text: "Hi" }] },
  });
  await new Promise<void>((done) => {
    const look = () =>
      files.get(HOME)!.text.includes(">Hi<") && !store.getState().writing && done();
    store.subscribe(look);
    look();
  });
  expect([...kept.keys()].some((key) => key.includes("design-steps"))).toBe(false);

  away = true;
  store.getState().sync(old());
  store.getState().changeDesign({
    screen: { file: HOME, edits: [{ kind: "text", node: nodeOf(store, "Fig"), text: "Figs" }] },
  });

  // Updated: the Mate speaks steps now, and holds a change of Ben's made meanwhile.
  const juno = designMates(
    { [HOME]: files.get(HOME)!.text.replace("Bestsellers", "Best of spring") },
    ["juno"],
    { later: (then) => void Promise.resolve().then(then), lateMs: () => 1, twice: () => false },
  ).get("juno")!;
  const updated = (): DesignSource => ({
    ...old(),
    state: "live",
    files: juno.files(),
    order: { seat: juno.seat, clock: juno.clock() },
    write: juno.write,
  });
  juno.listen(() => store.getState().sync(updated()));
  store.getState().sync(updated());
  // Settled once the canvas shows what its Mate shows: the Mate took what was sent, or refused it.
  await alike(store, juno);
  const now = textOf(store);
  expect(now).toContain("Best of spring");
  expect(now.match(/>Hi</gu)).toHaveLength(1);
  expect(now.match(/Figs/gu)).toHaveLength(1);
});
