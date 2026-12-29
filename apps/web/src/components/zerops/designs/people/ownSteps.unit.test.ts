import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import { designMates, type DesignMate } from "@t3tools/client-runtime/data/fixtures";
import { applyEdit } from "@t3tools/shared/design/edit";
import type { DesignText } from "@t3tools/shared/design/model";
import { editOps } from "@t3tools/shared/design/editOps";
import {
  fileNow,
  idsOf,
  meaningOf,
  undoOf,
  type Op,
  type OpStep,
} from "@t3tools/shared/design/ops";
import { elementOrder, readScreen } from "@t3tools/shared/design/tree";

import { closeAccountLifetime, openAccountLifetime } from "~/zerops/accountLifetime";
import { accountUnsentSteps } from "~/zerops/designs/unsentSteps";

import { createDesignSession, type DesignSessionStore } from "../designSession";
import {
  followAcross,
  foldFile,
  heardGoesAt,
  heardToDraw,
  joinedStep,
  runOn,
  stampKey,
  stepsToFold,
} from "../ownSteps";
import type { DesignSource } from "../source";
import { clashWords } from "./clashLines";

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
/** Resolves once no write of the canvas waits for its answer. */
const answered = (store: DesignSessionStore) =>
  new Promise<void>((done) => {
    const look = () => !store.getState().writing && done();
    store.subscribe(look);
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
      edits: [
        { kind: "words", node: nodeOf(second.store, "Bestsellers"), runs: ["Our bestsellers"] },
      ],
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

// witness: apps/web/src/components/zerops/designs/designSession.ts | const said = on?.holds; → const said = on?.holds && undefined;
it("PPL-HELDNOTAGAIN: Ana's answer to her recolour of the heading is lost after her Mate took it, and Ben's later recolour of it stands there: her canvas shows Ben's colour as soon as her Mate's page says it holds her step, never hers laid over it again; breaks: until her step goes again she sees her colour where everybody else sees Ben's", async () => {
  const juno = designMates({ [HOME]: PAGE }, ["juno"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  }).get("juno")!;
  // Her Mate takes her first step and its answer is lost on the way back.
  let lose = true;
  const lossy: DesignMate = {
    ...juno,
    write: async (edits) => {
      const answer = await juno.write(edits);
      if (!lose) return answer;
      lose = false;
      return { kind: "failed", message: "The answer was lost.", again: true };
    },
  };
  const ana = canvas(lossy);
  const ben = canvas(juno);
  ana.store.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "style", nodes: [nodeOf(ana.store, "Hello")], set: { color: "#e11d48" } }],
    },
  });
  await until(juno, (text) => text.includes("e11d48"));
  await answered(ana.store);
  ben.store.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "style", nodes: [nodeOf(ben.store, "Hello")], set: { color: "#2563eb" } }],
    },
  });
  await until(juno, (text) => text.includes("2563eb"));
  expect(textOf(ana.store)).toContain("2563eb");
  expect(textOf(ana.store)).not.toContain("e11d48");
  ana.store.getState().leave();
  ben.store.getState().leave();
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

// witness: apps/web/src/components/zerops/designs/ownSteps.ts | sent.has(stampKey(waiting.step)) → false
it("PPL-LOSTREPLY: Ana types Two and her Mate takes it, its answer lost on the way; she types on to Three before the link is back, and her Mate and her canvas both end on Three, one ⌘Z taking the whole typing back; breaks: the Mate knows the step it took, so what she typed on is gone from the canvas and from the Mate", async () => {
  const juno = designMates({ [HOME]: PAGE }, ["juno"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  }).get("juno")!;
  const before = juno.files();
  let lost = true;
  let heard = () => {};
  const failed = new Promise<void>((done) => (heard = done));
  const source = (): DesignSource => ({
    path: "app/design/shop",
    state: "live",
    // Nothing the Mate says after it took the step reaches the canvas while the link is lost.
    files: lost ? before : juno.files(),
    assets: new Map(),
    mayEdit: true,
    hands: [],
    order: { seat: juno.seat, clock: juno.clock() },
    unsent: accountUnsentSteps,
    write: async (edits) => {
      const answer = await juno.write(edits);
      if (!lost) return answer;
      heard();
      return { kind: "failed", message: "Not reachable." };
    },
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const store = createDesignSession(source());
  store.getState().sync(source());
  const heading = nodeOf(store, "Hello");
  const type = (words: string) =>
    store.getState().changeDesign({
      screen: { file: HOME, edits: [{ kind: "words", node: heading, runs: [words] }] },
      typing: 1,
    });
  type("Two");
  await failed;
  await answered(store);
  expect(juno.files().get(HOME)?.text).toContain(">Two<");
  lost = false;
  type("Three");
  await answered(store);
  expect(juno.files().get(HOME)?.text).toContain(">Three<");
  store.getState().sync(source());
  expect(textOf(store)).toContain(">Three<");
  store.getState().undoChange();
  await answered(store);
  expect(juno.files().get(HOME)?.text).toContain(">Hello<");
  expect(textOf(store)).toContain(">Hello<");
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

// witness: apps/web/src/components/zerops/designs/ownSteps.ts | const drop = [...was.drop, ...op.drop.filter((token) => !was.add.includes(token))]; → const drop = [...op.drop];
it("PPL-RUNTOKENS: A held arrow's presses joined into one step take away the place that stood before the run, written by the design's own name for a length, and write the place it ends on, so the saved page holds one place, and an undo gives the page back as it was; breaks: a box jumps back once the Mate answers, its first place kept beside the new one", () => {
  const PAGE = `<!doctype html><html><head><title>Home</title></head><body class="relative"><div class="absolute top-0 left-gutter size-10"></div></body></html>`;
  // A name only the design's theme gives a length: no Mate reads it as a place but by the run.
  const THEME = `@theme {\n  --spacing-gutter: 643px;\n}\n`;
  const ids = idsOf(PAGE, "c0");
  const box = [...readScreen(PAGE).nodes.values()].find((node) => node.tag === "div")!.id;
  let text = PAGE;
  let joined: ReadonlyArray<Op> = [];
  for (const left of ["653px", "663px", "673px"]) {
    const edit = { kind: "style" as const, nodes: [box], set: { left } };
    const ops = editOps(
      { text, ids },
      edit,
      { seat: "juno.a", clock: 1 },
      () => null,
      readScreen(text),
      THEME,
    );
    if ("apart" in ops) throw new Error("the page's ids are apart");
    joined = joined.length === 0 ? ops : (runOn(joined, ops) ?? ops);
    text = applyEdit(text, edit, THEME)!.text;
  }
  const step = { seat: "juno.a", clock: 1, file: HOME, ops: joined };
  const saved = fileNow(HOME, { text: PAGE, ids }, [step]).file!.text;
  const lefts = (page: string) =>
    (/class="([^"]*)"/u.exec(page.slice(page.indexOf("<div")))?.[1] ?? "")
      .split(" ")
      .filter((token) => token.startsWith("left-"));
  expect(lefts(saved)).toEqual(["left-[673px]"]);
  const back = undoOf(step, { steps: [step], ids }, 2);
  if ("refused" in back) throw new Error("the run's undo was refused");
  expect(fileNow(HOME, { text: PAGE, ids }, [step, back.step]).file!.text).toBe(PAGE);
});

// witness: apps/web/src/components/zerops/designs/ownSteps.ts | if (takesHeld) continue; → if (false) continue;
it("PPL-UNDOHELD: One undo takes back a press the Mate holds and two not yet sent; the canvas shows the box where it stood before all three at once; breaks: the undo is folded away with the unsent presses, and the box shows one press back until the Mate answers", () => {
  const PAGE = `<title>Home</title>\n<body class="relative">\n  <div class="absolute top-0 left-[643px] size-10"></div>\n</body>\n`;
  const ids = idsOf(PAGE, "c0");
  const box = [...readScreen(PAGE).nodes.values()].find((node) => node.tag === "div")!.id;
  /** A press as the canvas writes it, on the page as the presses before it left it. */
  let text = PAGE;
  const press = (clock: number, left: string) => {
    const edit = { kind: "style" as const, nodes: [box], set: { left } };
    const ops = editOps({ text, ids }, edit, { seat: "juno.a", clock }, () => null);
    if ("apart" in ops) throw new Error("the page's ids are apart");
    text = applyEdit(text, edit)!.text;
    return { seat: "juno.a", clock, file: HOME, ops };
  };
  const held = press(1, "653px");
  const base = fileNow(HOME, { text: PAGE, ids }, [held]).file!;
  const undo = {
    seat: "juno.a",
    clock: 4,
    file: HOME,
    ops: [3, 2, 1].map((clock) => ({ op: "undo" as const, of: { seat: "juno.a", clock } })),
  };
  expect(base.text).toContain("left-[653px]");
  const pending = [press(2, "663px"), press(3, "673px"), undo];
  const steps = stepsToFold(HOME, pending, new Map([[stampKey(held), held]]));
  expect(foldFile(HOME, base, steps)?.text).toContain("left-[643px]");
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | mine && (change.run !== undefined || change.typing !== undefined) ? own : undo.at(-1); → undo.at(-1);
it("PPL-RUNACROSS: Ana holds an arrow on a box while Ben's change to it is heard between her presses; one undo puts the box back where it stood before her first press, Ben's change standing, and one redo brings her whole run back; breaks: the undo takes back only the presses after Ben's change", async () => {
  const PAGE = `<title>Home</title>\n<body class="relative">\n  <div class="absolute top-0 left-[643px] size-10"></div>\n</body>\n`;
  const mates = designMates({ [HOME]: PAGE }, ["juno", "hearth"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  });
  const ana = canvas(mates.get("juno")!);
  const ben = canvas(mates.get("hearth")!);
  const boxOf = (store: DesignSessionStore) =>
    [...readScreen(textOf(store)).nodes.values()].find((node) => node.tag === "div")!.id;
  const press = (left: string) =>
    ana.store
      .getState()
      .edit(HOME, [{ kind: "style", nodes: [boxOf(ana.store)], set: { left } }], "nudge:box");
  const box = (store: DesignSessionStore) =>
    /<div class="([^"]*)"/u
      .exec(textOf(store))?.[1]
      ?.split(" ")
      .filter((t) => /^(left|top)-/u.test(t));

  press("653px");
  ben.store
    .getState()
    .edit(HOME, [{ kind: "style", nodes: [boxOf(ben.store)], set: { top: "50px" } }]);
  await new Promise<void>((done) => {
    const look = () => textOf(ana.store).includes("top-12.5") && done();
    ana.store.subscribe(look);
    look();
  });
  press("663px");
  press("673px");
  expect(box(ana.store)).toEqual(["top-12.5", "left-[673px]"]);

  ana.store.getState().undoChange();
  expect(box(ana.store)).toEqual(["top-12.5", "left-[643px]"]);
  ana.store.getState().redoChange();
  expect(box(ana.store)).toEqual(["top-12.5", "left-[673px]"]);
});

// witness: apps/web/src/components/zerops/designs/ownSteps.ts | !unsent.has(stampKey(stamp)) || sent.has(stampKey(stamp)) → !unsent.has(stampKey(stamp))
it("PPL-UNDOONWAY: A change on its way to the Mate and taken back before its answer shows the page as before it, even where the Mate's word of it came first and the page holds it already: a colour, a drawn box, a deletion and a held arrow alike; breaks: ⌘Z shows the old colour and a moment later the new one again, until the answer comes", () => {
  const PAGE = `<title>Home</title>\n<body class="relative">\n  <h2 class="text-[#111111]">Bestsellers</h2>\n  <div class="absolute top-0 left-[643px] size-10"></div>\n</body>\n`;
  const ids = idsOf(PAGE, "c0");
  const tree = readScreen(PAGE);
  const of = (tag: string) => [...tree.nodes.values()].find((node) => node.tag === tag)!.id;
  /** The edits' ops, one step each, on the page as the ones before left it. */
  const steps = (...edits: ReadonlyArray<Parameters<typeof applyEdit>[1]>) => {
    let text = PAGE;
    let made: ReadonlyArray<Op> = [];
    for (const edit of edits) {
      const ops = editOps({ text, ids }, edit, { seat: "juno.a", clock: 1 }, () => null);
      if ("apart" in ops) throw new Error("the page's ids are apart");
      made = made.length === 0 ? ops : (runOn(made, ops) ?? [...made, ...ops]);
      text = applyEdit(text, edit)!.text;
    }
    return { seat: "juno.a", clock: 1, file: HOME, ops: made };
  };
  const cases = [
    steps({ kind: "style", nodes: [of("h2")], set: { color: "#ff0000" } }),
    steps({ kind: "insert", parent: tree.body, index: 2, html: `<p class="text-sm">New</p>` }),
    steps({ kind: "remove", nodes: [of("h2")] }),
    steps(
      { kind: "style", nodes: [of("div")], set: { left: "653px" } },
      { kind: "style", nodes: [of("div")], set: { left: "663px" } },
    ),
  ];
  const shown = cases.map((sent) => {
    // The Mate's word of the change came before its answer: the page holds it already.
    const base = fileNow(HOME, { text: PAGE, ids }, [sent]).file!;
    const undo = {
      seat: "juno.a",
      clock: 2,
      file: HOME,
      ops: [{ op: "undo" as const, of: { seat: "juno.a", clock: 1 } }],
    };
    const folded = stepsToFold(HOME, [sent, undo], new Map(), new Set([stampKey(sent)]));
    return foldFile(HOME, base, folded)?.text;
  });
  /** A page as it looks: its classes in any order. */
  const look = (text: string | undefined) =>
    text?.replace(
      /class="([^"]*)"/gu,
      (_, list: string) => `class="${list.split(" ").toSorted().join(" ")}"`,
    );
  expect(shown.map(look)).toEqual(cases.map(() => look(PAGE)));
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | const was = confirmed.get(file); → const was = confirmed.get(file); if (was !== undefined && trees.has(now ?? "")) continue;
it("PPL-TOLDBACK: Ana sets a heading to Hi, then to Hey; Ben at another Mate, her own second tab, or her Mate's agent sets it back to Hi: her canvas shows Hi as her Mate does, and the words she then types stand on Hi; breaks: her canvas keeps showing Hey for good, and what she types there writes over the other's Hi", async () => {
  const words = (text: string) => /<h1[^>]*>(.*?)<\/h1>/u.exec(text)?.[1];
  const heading = (store: DesignSessionStore) =>
    [...readScreen(textOf(store)).nodes.values()].find((node) => node.tag === "h1")!.id;
  const type = (store: DesignSessionStore, text: string) =>
    store.getState().changeDesign({
      screen: { file: HOME, edits: [{ kind: "words", node: heading(store), runs: [text] }] },
    });
  for (const hand of ["Ben", "her second tab", "the agent"] as const) {
    const mates = designMates({ [HOME]: PAGE }, ["juno", "mira"], {
      later: (then) => void Promise.resolve().then(then),
      lateMs: () => 1,
      twice: () => false,
    });
    const juno = mates.get("juno")!;
    // The agent writes the page on the Mate's disk: told by no hand, at a new revision, named by
    // the Mate as it names every page.
    let agent: DesignText | null = null;
    const shown = () => (agent === null ? juno.files() : new Map(juno.files()).set(HOME, agent));
    const source = (): DesignSource => ({
      path: "app/design/shop",
      state: "live",
      files: shown(),
      assets: new Map(),
      mayEdit: true,
      hands: [],
      order: { seat: juno.seat, clock: juno.clock() },
      unsent: accountUnsentSteps,
      write: (edits) => juno.write(edits),
      putAsset: () => Promise.reject(new Error("no pictures here")),
    });
    const ana = createDesignSession(source());
    ana.getState().sync(source());
    juno.listen(() => ana.getState().sync(source()));
    type(ana, "Hi");
    await until(juno, (text) => words(text) === "Hi");
    const hi = { ...juno.files().get(HOME)!, revision: "agent" };
    type(ana, "Hey");
    await until(juno, (text) => words(text) === "Hey");
    // Her Mate's answer has come: nothing of hers is on its way when the other hand writes.
    await new Promise<void>((done) => {
      const look = () => !ana.getState().writing && done();
      ana.subscribe(look);
      look();
    });
    if (hand === "the agent") {
      agent = hi;
      ana.getState().sync(source());
    } else {
      const at = hand === "Ben" ? mates.get("mira")! : juno;
      await until(at, (text) => words(text) === "Hey");
      const other = canvas(at).store;
      type(other, "Hi");
      await until(juno, (text) => words(text) === "Hi");
    }
    expect(textOf(ana), hand).toBe(shown().get(HOME)?.text);
    expect(words(textOf(ana)), hand).toBe("Hi");
    type(ana, "Hi there");
    expect(words(textOf(ana)), hand).toBe("Hi there");
  }
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | const steps = toFoldOn(base, all, file, mayHold, true, theirs, back?.things); → const steps = toFoldOn(base, all.filter((step) => !everSent.has(stampKey(step))), file, mayHold, true, theirs, back?.things);
it("PPL-TOLDWHILESENT: Ana's recolour of a heading is on its way, its answer late, while her Mate tells Ben's words in that heading: her canvas shows his words with her colour on them, and so does everybody's once the answer comes; breaks: her colour goes from her canvas until the answer, or his words do", async () => {
  const mates = designMates({ [HOME]: PAGE }, ["juno", "mira"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  });
  const juno = mates.get("juno")!;
  let free = () => {};
  const held = new Promise<void>((done) => (free = done));
  const source = (): DesignSource => ({
    path: "app/design/shop",
    state: "live",
    files: juno.files(),
    assets: new Map(),
    mayEdit: true,
    hands: [],
    order: { seat: juno.seat, clock: juno.clock() },
    unsent: accountUnsentSteps,
    write: async (edits) => {
      await held;
      return juno.write(edits);
    },
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const ana = createDesignSession(source());
  ana.getState().sync(source());
  juno.listen(() => ana.getState().sync(source()));
  const ben = canvas(mates.get("mira")!).store;
  ana.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "style", nodes: [nodeOf(ana, "Hello")], set: { color: "#e11d48" } }],
    },
  });
  ben.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "words", node: nodeOf(ben, "Hello"), runs: ["Hello there"] }],
    },
  });
  await until(juno, (text) => text.includes("Hello there"));
  expect(juno.files().get(HOME)?.text).not.toContain("e11d48");
  expect(textOf(ana)).toContain("Hello there");
  expect(textOf(ana)).toContain("e11d48");
  free();
  await until(juno, (text) => text.includes("e11d48"));
  await alike(ana, juno);
});

// witness: apps/web/src/components/zerops/designs/designSession.ts |         if (others.every((step) => went(step) || passed(step) || named(step))) →         if (others.every((step) => went(step) || passed(step)))
it("PPL-NOTEXT: Ben copies a page and takes the copy back while his link is lost; Ana's canvas hears the copy over the room and loses the word of its undo; her Mate takes both together and shows no copy, naming its steps in design.json, and her canvas shows no copy either; breaks: the copy stands on her canvas for good, a page nobody else has", async () => {
  const mates = designMates({ [HOME]: PAGE, "design.json": "{}" }, ["juno", "mira"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  });
  const juno = mates.get("juno")!;
  const ana = canvas(juno).store;
  const ben = canvas(mates.get("mira")!);
  ana.getState().seatsHere(new Set(["ben"]));
  // The room carries his first word and loses the second.
  let words = 0;
  ben.store.getState().tellSteps((steps) => {
    words += 1;
    if (words === 1) ana.getState().hearSteps(steps, "ben");
  });
  ben.link(true);
  const copy = "page-copy.html";
  const place = JSON.stringify({ places: { [copy]: { x: 2000, y: 0 } } });
  ben.store.getState().changeDesign({
    files: [
      { file: copy, apply: (text) => (text === null ? PAGE : undefined), refused: "x" },
      { file: "design.json", apply: () => `${place}\n`, refused: "x" },
    ],
  });
  expect(ana.getState().files.has(copy)).toBe(true);
  ben.store.getState().undoChange();
  ben.link(false);
  await answered(ben.store);
  await new Promise<void>((done) => {
    const look = () =>
      (juno.files().get("design.json")?.holds ?? []).length > 0 &&
      !juno.files().has(copy) &&
      done();
    juno.listen(look);
    look();
  });
  expect(ana.getState().files.has(copy)).toBe(false);
});

// witness: apps/web/src/components/zerops/designs/ownSteps.ts |     for (const work of kept.values()) →     for (const work of [])
it("PPL-HELDWORK: Ben draws a box and Ana recolours it, both held by her Mate; then Ben takes his drawing back while his link is lost, his undo heard by her canvas alone: the box stands on her canvas with her colour, as every Mate keeps a thing somebody worked on since, and her undo of the colour is taken; breaks: her canvas drops the box with his heard undo, and her undo is refused, the box being no longer there", async () => {
  const mates = designMates({ [HOME]: PAGE }, ["juno", "mira"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  });
  const juno = mates.get("juno")!;
  const ana = canvas(juno).store;
  const ben = canvas(mates.get("mira")!);
  ana.getState().seatsHere(new Set(["ben"]));
  ben.store.getState().tellSteps((steps) => ana.getState().hearSteps(steps, "ben"));
  const body = readScreen(textOf(ben.store)).body;
  ben.store.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "insert", parent: body, index: 0, html: `<div>Box</div>` }],
    },
  });
  await answered(ben.store);
  await until(juno, (text) => text.includes(">Box<"));
  ana.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "style", nodes: [nodeOf(ana, "Box")], set: { color: "#e11d48" } }],
    },
  });
  await answered(ana);
  await until(juno, (text) => text.includes("e11d48"));
  ben.link(true);
  ben.store.getState().undoChange();
  expect(textOf(ana)).toContain(">Box<");
  expect(textOf(ana)).toContain("e11d48");
  ana.getState().undoChange();
  expect(ana.getState().redo).toHaveLength(1);
});

// witness: apps/web/src/components/zerops/designs/ownSteps.ts |       if (!gone.has(stampKey(undo)) || named.every((one) => gone.has(one))) continue; →       continue;
it("PPL-UNDOWHOLE: Ana draws a box and places it in one act, takes the act back with one undo, and goes on with another box, none of it held by her Mate yet: her canvas shows no box of the act, as her Mate will; breaks: the drawn box stands again at where it was drawn, its undo folded out with the placing it also took back", () => {
  const page = `<title>Home</title>\n<body class="relative">\n  <div class="absolute left-10">Other</div>\n</body>\n`;
  const ids = idsOf(page, "c0");
  const step = (clock: number, ops: ReadonlyArray<Op>): OpStep => ({
    seat: "ana",
    clock,
    file: HOME,
    ops,
  });
  const drawn = step(1, [
    {
      op: "insert",
      id: "s:ana:1:0",
      html: `<div class="absolute left-30.5 top-86">Box</div>`,
      parent: "body",
      after: null,
    },
  ]);
  const placed = step(2, [
    {
      op: "style",
      id: "s:ana:1:0",
      prop: "top",
      to: "618px",
      from: null,
      add: ["top-154.5"],
      drop: ["top-86"],
    },
  ]);
  const undo = step(3, [
    { op: "undo", of: { seat: "ana", clock: 2 } },
    { op: "undo", of: { seat: "ana", clock: 1 } },
  ]);
  const other = step(4, [
    {
      op: "style",
      id: ids.get(0)!,
      prop: "left",
      to: "80px",
      from: null,
      add: ["left-20"],
      drop: ["left-10"],
    },
  ]);
  const steps = stepsToFold(HOME, [drawn, placed, undo, other], new Map());
  const shown = foldFile(HOME, { text: page, ids }, steps)!;
  expect(shown.text).not.toContain(">Box<");
  expect(shown.text).toContain("left-20");
});

// witness: apps/web/src/components/zerops/designs/ownSteps.ts |           (other.seat === step.seat →           (other.seat !== step.seat
it("PPL-WORKEDON: Ben draws a box, Ana recolours it, and Ben takes his drawing back before either Mate answers: the box stands on both canvases with her colour, as every Mate keeps a thing somebody worked on since, and her undo of her colour is taken, the box going with it; breaks: both canvases drop the box with his undo and her undo is refused, the box being no longer there", () => {
  const mates = designMates({ [HOME]: PAGE }, ["juno", "mira"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
    silent: new Set(["juno", "mira"]),
  });
  const ana = canvas(mates.get("juno")!).store;
  const ben = canvas(mates.get("mira")!).store;
  ana.getState().seatsHere(new Set(["ben"]));
  ben.getState().seatsHere(new Set(["ana"]));
  ana.getState().tellSteps((steps) => ben.getState().hearSteps(steps, "ana"));
  ben.getState().tellSteps((steps) => ana.getState().hearSteps(steps, "ben"));
  const body = readScreen(textOf(ben)).body;
  ben.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "insert", parent: body, index: 0, html: `<div>Box</div>` }],
    },
  });
  ana.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "style", nodes: [nodeOf(ana, "Box")], set: { color: "#e11d48" } }],
    },
  });
  ben.getState().undoChange();
  for (const store of [ana, ben]) {
    expect(textOf(store)).toContain(">Box<");
    expect(textOf(store)).toContain("e11d48");
  }
  // Her colour taken back, nobody's work stands in the box: his undo takes it, as at every Mate.
  ana.getState().undoChange();
  expect(ana.getState().redo).toHaveLength(1);
  expect(textOf(ana)).not.toContain(">Box<");
});

// witness: apps/web/src/components/zerops/designs/designSession.ts |           if (asked(one)) toKnown(key, one); →           void asked;
it("PPL-KNOWNKEPT: Ana's second tab recolours a line, then the heading, Ana recolours it over at her other Mate, the tab takes its colour back and goes on elsewhere, so no entry of its stacks names its colour any more; Ana's undo of hers, heard by the tab before its Mate has it, shows the heading as it stands without both colours at once; breaks: the tab shows its own colour again, taken back long ago, until its Mate holds her undo", async () => {
  let hold = false;
  const held: Array<() => void> = [];
  const mates = designMates({ [HOME]: PAGE }, ["juno", "mira"], {
    // 7 ms is a step on its way between the Mates: held while `hold` says so.
    later: (then, ms) => {
      if (hold && ms === 7) held.push(then);
      else void Promise.resolve().then(then);
    },
    lateMs: () => 7,
    twice: () => false,
  });
  const juno = mates.get("juno")!;
  const mira = mates.get("mira")!;
  const ana = canvas(juno).store;
  const tab = canvas(mira).store;
  ana.getState().seatsHere(new Set(["tab"]));
  tab.getState().seatsHere(new Set(["ana"]));
  ana.getState().tellSteps((steps) => tab.getState().hearSteps(steps, "ana"));
  tab.getState().tellSteps((steps) => ana.getState().hearSteps(steps, "tab"));
  const colour = (store: DesignSessionStore, words: string, color: string) =>
    store.getState().changeDesign({
      screen: {
        file: HOME,
        edits: [{ kind: "style", nodes: [nodeOf(store, words)], set: { color } }],
      },
    });
  // An older entry on the tab's stacks: what is later on the page may still be asked for.
  colour(tab, "Fig", "#dddddd");
  await answered(tab);
  colour(tab, "Hello", "#aaaaaa");
  await until(juno, (text) => text.includes("aaaaaa"));
  colour(ana, "Hello", "#bbbbbb");
  await until(mira, (text) => text.includes("bbbbbb"));
  tab.getState().undoChange();
  await answered(tab);
  colour(tab, "Spring", "#cccccc");
  await answered(tab);
  await until(juno, (text) => text.includes("cccccc"));
  hold = true;
  ana.getState().undoChange();
  const heading = (text: string) => /<h1[^>]*>/u.exec(text)?.[0] ?? "";
  const meanwhile = heading(textOf(tab));
  hold = false;
  for (const then of held.splice(0)) then();
  await until(mira, (text) => !heading(text).includes("bbbbbb"));
  await alike(tab, mira);
  expect([meanwhile, heading(textOf(tab))]).toEqual([heading(PAGE), heading(PAGE)]);
});

// witness: apps/web/src/components/zerops/designs/designSession.ts |       const gone = (step: OpStep) => letGo(step) || anotherMake(step) || went(step); →       const gone = (step: OpStep) => anotherMake(step) || went(step);
it("PPL-HEARDLETGO: Ben's recolour of a heading reaches Ana's canvas over the room, and her Mate lets it go unsaved after his Mate never saves it: her canvas shows the heading as her Mate does; one her Mate never hears waits on her canvas while Ben is in the room; breaks: his colour stands on her canvas for good, over what her Mate tells", async () => {
  const mates = designMates({ [HOME]: PAGE }, ["juno", "mira"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
    withinMs: 45_000,
    unsaved: new Set(["mira"]),
  });
  const juno = mates.get("juno")!;
  const source = (): DesignSource => ({
    path: "app/design/shop",
    state: "live",
    files: juno.files(),
    assets: new Map(),
    mayEdit: true,
    hands: [],
    order: { seat: juno.seat, clock: juno.clock() },
    unsent: accountUnsentSteps,
    write: (edits) => juno.write(edits),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const ana = createDesignSession(source());
  ana.getState().sync(source());
  ana.getState().seatsHere(new Set(["ben"]));
  const ben = canvas(mates.get("mira")!);
  ben.store.getState().tellSteps((steps) => ana.getState().hearSteps(steps, "ben"));
  const recolour = (node: string, color: string) =>
    ben.store.getState().changeDesign({
      screen: {
        file: HOME,
        edits: [{ kind: "style", nodes: [nodeOf(ben.store, node)], set: { color } }],
      },
    });
  recolour("Hello", "#e11d48");
  expect(textOf(ana)).toContain("e11d48");
  // Juno held his step and let it go; Ana's canvas reads only the text that names it let go.
  await new Promise<void>((done) => {
    const look = () =>
      (juno.files().get(HOME)?.holds ?? []).some((said) => said[2] !== undefined) && done();
    juno.listen(look);
    look();
  });
  ana.getState().sync(source());
  expect(juno.files().get(HOME)?.text).not.toContain("e11d48");
  expect(textOf(ana)).toBe(juno.files().get(HOME)?.text);
  // The boundary: a step his Mate never passes on is heard by Ana's canvas alone, and waits.
  ben.link(true);
  recolour("Bestsellers", "#2563eb");
  ana.getState().sync(source());
  expect(textOf(ana)).toContain("2563eb");
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | const all = [...pending.map(({ step }) => madeAgain.get(stampKey(step)) ?? step), → const all = [...pending.filter(() => !writing).map(({ step }) => madeAgain.get(stampKey(step)) ?? step),
it("PPL-ONEWAY: Ana recolours a heading and types into a paragraph's open field while Ben's change to another line is told; every page her canvas shows is her Mate's with her steps on it by the one fold, a page that reads the same is never drawn anew, and her field stays open on its words; breaks: her colour or her words go from the page and come back as the answers land, or her field loses its place", async () => {
  const mates = designMates({ [HOME]: PAGE }, ["juno", "mira"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  });
  const juno = mates.get("juno")!;
  const ana = canvas(juno).store;
  const ben = canvas(mates.get("mira")!).store;
  const shown: string[] = [];
  ana.subscribe((now, was) => {
    const text = now.files.get(HOME)?.text;
    if (text !== undefined && text !== was.files.get(HOME)?.text) shown.push(text);
  });
  ana.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "style", nodes: [nodeOf(ana, "Hello")], set: { color: "#e11d48" } }],
    },
  });
  const spring = nodeOf(ana, "Spring");
  ana.getState().setEditingText({ screen: HOME, node: spring });
  const field = ana.getState().editingText;
  const typing = field!.id;
  for (const words of ["Spring s", "Spring sale"])
    ana.getState().changeDesign({
      screen: { file: HOME, edits: [{ kind: "words", node: spring, runs: [words] }] },
      typing,
    });
  ben.getState().changeDesign({
    screen: { file: HOME, edits: [{ kind: "words", node: nodeOf(ben, "Fig"), runs: ["Figs"] }] },
  });
  await until(juno, (text) => text.includes("Figs"));
  await new Promise<void>((done) => {
    const look = () => !ana.getState().writing && done();
    ana.subscribe(look);
    look();
  });
  expect(juno.files().get(HOME)?.text).toContain("Spring sale");
  expect(textOf(ana)).toBe(juno.files().get(HOME)?.text);
  // Each page shown holds what she did up to it; none takes her colour or her words away again.
  expect(shown.every((text) => text.includes("e11d48"))).toBe(true);
  expect(shown.filter((text) => text.includes("Spring sale")).length).toBe(
    shown.length - shown.findIndex((text) => text.includes("Spring sale")),
  );
  expect(new Set(shown).size).toBe(shown.length);
  expect(ana.getState().editingText?.node).toBe(field?.node);
  expect(ana.getState().editingText?.gone).toBeUndefined();
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | if (meaningOf(after) === meaningOf(on)) continue; → if (after === on) continue;
it("PPL-EDITSAID: An edit whose page reads as before (Ana writes the heading's classes in another order) is no step and no defect, and nothing comes of it; an edit that changes the page always goes as a step; breaks: a harmless rewrite is refused and logged as a defect, or a change stands on the canvas that no Mate is ever sent", async () => {
  const LINED = PAGE.replace(`class="text-xl"`, `class="text-xl underline"`);
  const juno = designMates({ [HOME]: LINED }, ["juno"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  }).get("juno")!;
  const ana = canvas(juno).store;
  const heading = nodeOf(ana, "Hello");
  const was = textOf(ana);
  const defects: unknown[] = [];
  const error = console.error;
  console.error = (...said: unknown[]) => void defects.push(said);
  try {
    const reordered = ana.getState().changeDesign({
      screen: {
        file: HOME,
        edits: [{ kind: "attribute", nodes: [heading], name: "class", value: "underline text-xl" }],
      },
    });
    expect(reordered).not.toBeNull();
    expect(textOf(ana)).toBe(was);
    ana.getState().changeDesign({
      screen: {
        file: HOME,
        edits: [{ kind: "attribute", nodes: [heading], name: "class", value: "text-xl" }],
      },
    });
    await until(juno, (text) => text.includes(`<h1 class="text-xl">`));
  } finally {
    console.error = error;
  }
  expect(defects).toEqual([]);
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | if (ops.unsaid !== undefined) { → if (false) {
it("PPL-FILESAID: A page rewritten whole (a transform, a page brought in) whose ops do not give what was written is refused, said to the person and logged as a defect, the page as it stood and nothing sent; breaks: the canvas draws part of it, no Mate is ever sent the rest, and nobody hears of it", async () => {
  const juno = designMates({ [HOME]: PAGE }, ["juno"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  }).get("juno")!;
  const ana = canvas(juno).store;
  const was = textOf(ana);
  const defects: unknown[] = [];
  const error = console.error;
  console.error = (...said: unknown[]) => void defects.push(said);
  try {
    const done = ana.getState().changeDesign({
      files: [
        {
          file: HOME,
          // A style and a comment side by side among a line's words, past a bold word: the last
          // write ops cannot yet say exactly, even the line put in whole (the blank between them).
          apply: (text) =>
            text?.replace(
              "<p>Spring</p>",
              "<p>Spring <b>new</b> <style>.a{}</style><!-- c --> now</p>",
            ) ?? null,
          refused: "Not changed.",
        },
      ],
    });
    expect(done).toBeNull();
  } finally {
    console.error = error;
  }
  expect(defects).toHaveLength(1);
  expect(ana.getState().notice?.text).toBe(
    "That did not take: the page changed as you did it. Try it again.",
  );
  expect(textOf(ana)).toBe(was);
  expect(ana.getState().writing).toBe(false);
  expect(juno.files().get(HOME)?.text).toBe(PAGE);
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | const only = screen?.edits.length === 1 ? screen.edits[0] : undefined; → const only = screen?.edits[0];
it("PPL-LOOKRUN: Presses that set each thing its own value (line up, spread, resize of several) are each one act, also in quick turns while the Mate is away: each ⌘Z takes back exactly one, and the Mate gets what the canvas shows; a held arrow on several and a value scrubbed stay one act; breaks: one ⌘Z takes back a spread and both line-ups around it, and the second box is saved where the line-up after it put it", async () => {
  const BOXES = `<title>Home</title>\n<body class="relative">\n  <div data-name="h3" class="absolute left-6 top-[200px] w-[160px] h-[60px]"></div>\n  <div data-name="k69" class="absolute left-[300px] top-[400px] w-[160px] h-[60px]"></div>\n</body>\n`;
  type Press = {
    readonly set: readonly [Record<string, string>, Record<string, string>];
    readonly run?: string;
    readonly one?: Record<string, string>;
  };
  const table: ReadonlyArray<{
    readonly name: string;
    readonly presses: ReadonlyArray<Press>;
    readonly acts: number;
  }> = [
    {
      name: "line up, spread, line up",
      acts: 3,
      presses: [
        { set: [{ left: "24px" }, { left: "24px" }] },
        { set: [{ left: "417px" }, { left: "609px" }] },
        { set: [{ left: "417px" }, { left: "417px" }] },
      ],
    },
    {
      name: "resize of several, twice",
      acts: 2,
      presses: [
        { set: [{ width: "100px" }, { width: "200px" }] },
        { set: [{ width: "150px" }, { width: "150px" }] },
      ],
    },
    {
      name: "an arrow held on both",
      acts: 1,
      presses: [1, 2, 3].map((by) => ({
        set: [{ left: `${24 + by}px` }, { left: `${300 + by}px` }] as const,
        run: "nudge:both",
      })),
    },
    {
      name: "a colour scrubbed on both",
      acts: 1,
      presses: ["#111111", "#222222", "#333333"].map((colour) => ({
        set: [{}, {}] as const,
        one: { "background-color": colour },
      })),
    },
  ];
  for (const { name, presses, acts } of table) {
    const juno = designMates({ [HOME]: BOXES }, ["juno"], {
      later: (then) => void Promise.resolve().then(then),
      lateMs: () => 1,
      twice: () => false,
    }).get("juno")!;
    const ana = canvas(juno, true);
    const box = (named: string) =>
      [...readScreen(textOf(ana.store)).nodes.values()].find(
        (one) => one.attributes.get("data-name") === named,
      )!.id;
    const states = [textOf(ana.store)];
    for (const press of presses) {
      ana.store.getState().changeDesign({
        screen: {
          file: HOME,
          edits: press.one
            ? [{ kind: "style", nodes: [box("h3"), box("k69")], set: press.one }]
            : [
                { kind: "style", nodes: [box("h3")], set: press.set[0] },
                { kind: "style", nodes: [box("k69")], set: press.set[1] },
              ],
        },
        ...(press.run === undefined ? {} : { run: press.run }),
      });
      states.push(textOf(ana.store));
    }
    ana.link(false);
    await alike(ana.store, juno);
    expect(juno.files().get(HOME)?.text, name).toBe(states.at(-1));
    const back = [textOf(ana.store)];
    for (let one = 0; one < acts; one += 1) {
      ana.store.getState().undoChange();
      back.push(textOf(ana.store));
    }
    const wanted = acts === presses.length ? states.toReversed() : [states.at(-1)!, states[0]!];
    // As a reader takes a page: classes in any order.
    expect(back.map(meaningOf), name).toEqual(wanted.map(meaningOf));
  }
});

// witness: apps/web/src/components/zerops/designs/ownSteps.ts | (edit.act !== "none" && waiting.change !== edit.act) || →
it("PPL-RUNENDS: While the Mate is away, a box moved to 90 and on to 150 waits as one step only within one act; where the second move began an act of its own it is a step of its own, as it is after a sent one or once another's work on the page was heard; breaks: one undo throws the box back to 40, past the place the person had left it at", () => {
  const move = (clock: number, from: string, to: string): OpStep => ({
    seat: "ana",
    clock,
    file: HOME,
    ops: [
      {
        op: "style",
        id: "b",
        prop: "left",
        to,
        from,
        add: [`left-[${to}]`],
        drop: [`left-[${from}]`],
      },
    ],
  });
  const waiting = { step: move(1, "40px", "90px"), change: 1, run: "look:b" };
  const next = { step: move(2, "90px", "150px"), run: "look:b", on: undefined };
  const one = { ...move(1, "40px", "150px") };
  const nothing = new Set<string>();
  expect(joinedStep(waiting, { ...next, act: 1 }, nothing)).toEqual(one);
  expect(joinedStep(waiting, { ...next, act: "none" }, nothing)).toEqual(one);
  expect(joinedStep(waiting, { ...next, act: "new" }, nothing)).toBeNull();
  expect(joinedStep(waiting, { ...next, act: 2 }, nothing)).toBeNull();
  expect(joinedStep(waiting, { ...next, act: 1 }, new Set(["ana:1"]))).toBeNull();
  const heard: DesignText = { file: HOME, text: "", revision: "2" };
  expect(joinedStep(waiting, { ...next, act: 1, on: heard }, nothing)).toBeNull();
});

// witness: apps/web/src/components/zerops/designs/ownSteps.ts | ? valueKeyOf(op) : null; → ? `${op.id}|${"prop" in op ? op.prop : "words"}` : null;
it("PPL-RUNWIDTHS: A look set for every width and then for wide pages in one run keeps both; breaks: the wide page's value takes the other's away, and the narrow page falls back", () => {
  const look = (to: string, token: string): Op => ({
    op: "style",
    id: "b",
    prop: "left",
    to,
    from: null,
    add: [token],
    drop: [],
  });
  const [all, wide] = [look("90px", "left-[90px]"), look("150px", "md:left-[150px]")];
  expect(runOn([all], [wide])).toEqual([all, wide]);
});

// witness: apps/web/src/components/zerops/designs/ownSteps.ts | followByIds(was, now, nodes) ?? followNodes(was.tree, now.tree, nodes); → followNodes(was.tree, now.tree, nodes);
it("PPL-HELDBYIDS: Ben holds a box while Ana deletes it and draws a new box where it stood: his hand holds nothing, never her new box; and a box of his she moved next to one she deleted is still his box; breaks: his drop moves Ana's new box, or he is told his box changed though it stands", () => {
  const box = (left: number) =>
    `<div class="absolute left-[${String(left)}px] top-6 size-10"></div>`;
  const page = (...lefts: ReadonlyArray<number>) =>
    `<body class="relative">${lefts.map(box).join("")}</body>`;
  const of = (text: string, ids: ReadonlyArray<string>) => ({ tree: readScreen(text), ids });
  const boxes = (text: string) =>
    [...readScreen(text).nodes.values()].filter((one) => one.tag === "div").map((one) => one.id);
  const held = of(page(10, 60, 110), ["a", "b", "c"]);
  const [first, second] = boxes(page(10, 60, 110));
  // Box a deleted, a new one drawn at its place: Ben's hand on a holds nothing.
  const redrawn = page(60, 110, 10);
  expect(followAcross(held, of(redrawn, ["b", "c", "new"]), [first!]).get(first!)).toBeUndefined();
  // Box a moved next to b, b deleted: a is still a.
  const moved = page(64, 110);
  expect(followAcross(held, of(moved, ["a", "c"]), [first!, second!])).toEqual(
    new Map([[first!, boxes(moved)[0]!]]),
  );
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | if (state.drag !== null && state.drag.kind !== "pen") return; → if (false) return;
it("PPL-UNDODRAG: ⌘Z and ⇧⌘Z while Ana holds a drag do nothing until she lets go, and then take back as ever; breaks: the page changes under her hand and her drop lands on what the undo left, or on another thing", () => {
  const juno = designMates({ [HOME]: PAGE }, ["juno"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  }).get("juno")!;
  const ana = canvas(juno).store;
  ana.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "style", nodes: [nodeOf(ana, "Hello")], set: { color: "#e11d48" } }],
    },
  });
  const coloured = textOf(ana);
  ana.getState().setDrag({ kind: "screens", screens: [HOME], by: { x: 4, y: 0 } });
  ana.getState().undoChange();
  expect(textOf(ana)).toBe(coloured);
  ana.getState().setDrag(null);
  ana.getState().undoChange();
  expect(textOf(ana)).not.toContain("e11d48");
  ana.getState().setDrag({ kind: "screens", screens: [HOME], by: { x: 4, y: 0 } });
  ana.getState().redoChange();
  expect(textOf(ana)).not.toContain("e11d48");
  ana.getState().setDrag(null);
  ana.getState().redoChange();
  expect(textOf(ana)).toContain("e11d48");
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | ...chosenOnOf(state.selection), → ...{},
it("PPL-CHOSENBYIDS: Ana picks two boxes, recolours them and takes it back; Ben deletes one and draws a new box where it stood; her redo picks the box of hers that stands, never his new one; breaks: the redo's choice lands on Ben's box, and her next press changes it", async () => {
  const box = (left: number) =>
    `<div class="absolute left-[${String(left)}px] top-6 size-10"></div>`;
  const BOXES = `<title>Home</title>\n<body class="relative">\n  ${box(10)}\n  ${box(60)}\n</body>\n`;
  const mates = designMates({ [HOME]: BOXES }, ["juno", "mira"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  });
  const juno = mates.get("juno")!;
  // Her link is lost while she works: nothing of hers is waited on.
  const ana = canvas(juno, true);
  const ben = canvas(mates.get("mira")!).store;
  const boxes = (store: DesignSessionStore) =>
    [...readScreen(textOf(store)).nodes.values()]
      .filter((one) => one.tag === "div")
      .map((one) => one.id);
  const [first, second] = boxes(ana.store);
  const deleted = juno.files().get(HOME)!.ids![0]!;
  ana.store.getState().select({ kind: "nodes", screen: HOME, nodes: [first!, second!] });
  ana.store.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "style", nodes: [first!, second!], set: { color: "#e11d48" } }],
    },
  });
  ana.store.getState().undoChange();
  ben.getState().changeDesign({
    screen: { file: HOME, edits: [{ kind: "remove", nodes: [boxes(ben)[0]!] }] },
  });
  ben.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "insert", parent: readScreen(textOf(ben)).body, index: 0, html: box(10) }],
    },
  });
  // Ben's writes answered: the page reads as before, byte for byte, the new box known by its id.
  await new Promise<void>((done) => {
    const look = () => !ben.getState().writing && done();
    ben.subscribe(look);
    look();
  });
  expect(juno.files().get(HOME)?.ids).not.toContain(deleted);
  ana.link(false);
  ana.store.getState().select({ kind: "nodes", screen: HOME, nodes: [] });
  ana.store.getState().redoChange();
  const picked = ana.store.getState().selection;
  expect(picked.kind === "nodes" ? picked.nodes : []).toEqual([boxes(ana.store)[1]]);
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | { tree: treeOf(was), ids: before.get(editingText.screen)?.ids }, → { tree: treeOf(was), ids: undefined },
it("PPL-TYPINGBYIDS: Ana writes in the second of three equal lines and Ben deletes it: her field is on a line that is gone, and her words go into no other line; breaks: her field, and the save of her words, slide onto the line after it, somebody else's", async () => {
  const LINES = `<title>Home</title>\n<body>\n  <p>Same words</p>\n  <p>Same words</p>\n  <p>Same words</p>\n</body>\n`;
  const mates = designMates({ [HOME]: LINES }, ["juno", "mira"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  });
  const juno = mates.get("juno")!;
  const ana = canvas(juno).store;
  const ben = canvas(mates.get("mira")!).store;
  const lines = (store: DesignSessionStore) =>
    [...readScreen(textOf(store)).nodes.values()]
      .filter((one) => one.tag === "p")
      .map((one) => one.id);
  ana.getState().setEditingText({ screen: HOME, node: lines(ana)[1]! });
  ben
    .getState()
    .changeDesign({ screen: { file: HOME, edits: [{ kind: "remove", nodes: [lines(ben)[1]!] }] } });
  await new Promise<void>((done) => {
    const look = () => !ben.getState().writing && done();
    ben.subscribe(look);
    look();
  });
  expect(lines(ana)).toHaveLength(2);
  expect(ana.getState().editingText?.gone).toBe("theirs");
});

// witness: apps/web/src/components/zerops/designs/designSession.ts |       if (editingText === null || editingText.gone === "mine") return stays; →       if (editingText === null || editingText.gone) return stays;
it("PPL-TYPINGBACK: Ana writes in a box that Ben groups with another and then deletes, and Ben takes his deletion back while her field is still open: while the box is away her field writes in nothing, and once it is back her field is on her box again, never on another element; breaks: her field stays on a box that is gone for good and the words she types on after his undo never stand in it", async () => {
  const BOXES = `<title>Home</title>\n<body class="relative">\n  <h2>h2</h2>\n  <div data-name="k81" class="absolute left-6 top-6 size-10">k81</div>\n  <div data-name="k142" class="absolute left-40 top-6 size-10">k142</div>\n</body>\n`;
  const mates = designMates({ [HOME]: BOXES }, ["juno", "mira"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  });
  const juno = mates.get("juno")!;
  const ana = canvas(juno).store;
  const ben = canvas(mates.get("mira")!).store;
  const named = (store: DesignSessionStore, name: string) =>
    [...readScreen(textOf(store)).nodes.values()].find(
      (one) => one.attributes.get("data-name") === name,
    )?.id;
  // The Mates here answer and pass steps on in the next turns: what they do has come after these.
  const settled = async () => {
    for (let turn = 0; turn < 400; turn += 1) await Promise.resolve();
  };
  ana.getState().setEditingText({ screen: HOME, node: named(ana, "k142")! });
  ben.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "wrap", nodes: [named(ben, "k81")!, named(ben, "k142")!], style: {} }],
    },
  });
  await settled();
  expect(ana.getState().editingText?.node).toBe(named(ana, "k142"));
  ben.getState().changeDesign({
    screen: { file: HOME, edits: [{ kind: "remove", nodes: [named(ben, "k142")!] }] },
  });
  await settled();
  expect(named(ana, "k142")).toBeUndefined();
  expect(ana.getState().editingText?.gone).toBe("theirs");
  ben.getState().undoChange();
  await settled();
  expect(named(ana, "k142")).toBeDefined();
  expect(ana.getState().editingText?.gone).toBeUndefined();
  expect(ana.getState().editingText?.node).toBe(named(ana, "k142"));
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | return { files }; → say("What you changed was deleted meanwhile, so your change was not kept."); return { files };
it("PPL-LOSTBYMATE: Ben draws into a box while Ana's deletion of it reaches his Mate, his drawing on its way: his canvas says nothing of a loss of its own, only what his Mate says is lost is told; breaks: he is told his change was not kept though his Mate keeps it", async () => {
  const BOXES = `<title>Home</title>\n<body class="relative">\n  <div data-name="k1" class="absolute left-6 top-6 size-40"></div>\n</body>\n`;
  const mates = designMates({ [HOME]: BOXES }, ["juno", "mira"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  });
  const mira = mates.get("mira")!;
  let free = () => {};
  const held = new Promise<void>((done) => (free = done));
  const source = (): DesignSource => ({
    path: "app/design/shop",
    state: "live",
    files: mira.files(),
    assets: new Map(),
    mayEdit: true,
    hands: [],
    order: { seat: mira.seat, clock: mira.clock() },
    unsent: accountUnsentSteps,
    write: async (edits) => {
      await held;
      return mira.write(edits);
    },
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const ben = createDesignSession(source());
  ben.getState().sync(source());
  mira.listen(() => ben.getState().sync(source()));
  const ana = canvas(mates.get("juno")!).store;
  const box = (store: DesignSessionStore) =>
    [...readScreen(textOf(store)).nodes.values()].find(
      (one) => one.attributes.get("data-name") === "k1",
    )!.id;
  ben.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "insert", parent: box(ben), index: 0, html: `<p>Inside</p>` }],
    },
  });
  ana
    .getState()
    .changeDesign({ screen: { file: HOME, edits: [{ kind: "remove", nodes: [box(ana)] }] } });
  await until(mira, (text) => !text.includes(`data-name="k1"`));
  expect(ben.getState().notice?.text ?? null).toBeNull();
  free();
});

// witness: apps/web/src/components/zerops/designs/designSession.ts |             if (!heldSteps.has(stampKey(step))) taking.add(file); →             if (false) taking.add(file);
it("PPL-UNDOUNHEARD: Ben recolours a box while Ana's deletion of it reaches his canvas, his recolour still on its way, and presses ⌘Z: his canvas cannot take it back, the box gone from his page, but his Mate has not said it holds his step, so the undo goes to it as one on its way, says nothing here, and stands on his stack to redo; breaks: it leaves his stack as nothing to take back while his Mate may still take it", async () => {
  const BOXES = `<title>Home</title>\n<body class="relative">\n  <div data-name="k1" class="absolute left-6 top-6 size-40"></div>\n</body>\n`;
  const mates = designMates({ [HOME]: BOXES }, ["juno", "mira"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  });
  const mira = mates.get("mira")!;
  let free = () => {};
  const held = new Promise<void>((done) => (free = done));
  const sent: Array<Op["op"]> = [];
  const source = (): DesignSource => ({
    path: "app/design/shop",
    state: "live",
    files: mira.files(),
    assets: new Map(),
    mayEdit: true,
    hands: [],
    order: { seat: mira.seat, clock: mira.clock() },
    unsent: accountUnsentSteps,
    write: async (edits) => {
      for (const edit of edits)
        for (const step of edit.steps ?? []) sent.push(...step.ops.map(({ op }) => op));
      await held;
      return mira.write(edits);
    },
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const ben = createDesignSession(source());
  ben.getState().sync(source());
  mira.listen(() => ben.getState().sync(source()));
  const ana = canvas(mates.get("juno")!).store;
  const box = (store: DesignSessionStore) =>
    [...readScreen(textOf(store)).nodes.values()].find(
      (one) => one.attributes.get("data-name") === "k1",
    )!.id;
  ben.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "style", nodes: [box(ben)], set: { color: "#e11d48" } }],
    },
  });
  ana
    .getState()
    .changeDesign({ screen: { file: HOME, edits: [{ kind: "remove", nodes: [box(ana)] }] } });
  await until(mira, (text) => !text.includes(`data-name="k1"`));
  ben.getState().sync(source());
  sent.length = 0;
  ben.getState().undoChange();
  const redo = ben.getState().redo.length;
  const notice = ben.getState().notice?.text ?? null;
  free();
  // His recolour is answered first; the undo goes with the next write.
  await answered(ben);
  await answered(ben);
  expect({ notice, redo, sent: sent.includes("undo") }).toEqual({
    notice: null,
    redo: 1,
    sent: true,
  });
});

// witness: apps/web/src/components/zerops/designs/designSession.ts |       if (taking.size === 0) { →       if (true) {
it("PPL-UNDOUNSEEN: Ben draws into a box while Ana's deletion of it reaches his canvas, his drawing still on its way, and presses ⌘Z: the undo goes to his Mate, which holds his step and judges it, and stands on his stack to redo; breaks: it is refused for what his canvas cannot see, and his drawing can never be taken back", async () => {
  const BOXES = `<title>Home</title>\n<body class="relative">\n  <div data-name="k1" class="absolute left-6 top-6 size-40"></div>\n</body>\n`;
  const mates = designMates({ [HOME]: BOXES }, ["juno", "mira"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  });
  const mira = mates.get("mira")!;
  let free = () => {};
  const held = new Promise<void>((done) => (free = done));
  const source = (): DesignSource => ({
    path: "app/design/shop",
    state: "live",
    files: mira.files(),
    assets: new Map(),
    mayEdit: true,
    hands: [],
    order: { seat: mira.seat, clock: mira.clock() },
    unsent: accountUnsentSteps,
    write: async (edits) => {
      await held;
      return mira.write(edits);
    },
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const ben = createDesignSession(source());
  ben.getState().sync(source());
  mira.listen(() => ben.getState().sync(source()));
  const ana = canvas(mates.get("juno")!).store;
  const box = (store: DesignSessionStore) =>
    [...readScreen(textOf(store)).nodes.values()].find(
      (one) => one.attributes.get("data-name") === "k1",
    )!.id;
  ben.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "insert", parent: box(ben), index: 0, html: `<p data-name="k214">In</p>` }],
    },
  });
  ana
    .getState()
    .changeDesign({ screen: { file: HOME, edits: [{ kind: "remove", nodes: [box(ana)] }] } });
  await until(mira, (text) => !text.includes(`data-name="k1"`));
  ben.getState().undoChange();
  expect(ben.getState().notice?.text ?? null).toBeNull();
  expect(ben.getState().redo).toHaveLength(1);
  free();
});

// witness: packages/shared/src/design/ops.ts |     if (op.op === "insert" && !standing.has(op.id)) { →     if (op.op === "insert" && !standing.has(op.id) && false) {
it("PPL-REFUSEDNAMED: Ben draws a box and titles it; Ana deletes it: his ⌘Z of the title goes to his Mate, which tells him who changed it after him, and leaves his stack, his canvas saying nothing of it itself; had he only drawn it, his ⌘Z takes it, says nothing, stands on his stack to redo, and the next ⌘Z takes back his step before; breaks: his canvas tells him at the press and his Mate tells him again, one undo in two lines, or his ⌘Z of a drawing Ana deleted does nothing and swallows his next ⌘Z", async () => {
  const BOXES = `<title>Home</title>\n<body class="relative">\n  <div data-name="k166" class="absolute left-6 top-6 size-10"></div>\n</body>\n`;
  const play = async (last: "title" | "draw") => {
    const mates = designMates({ [HOME]: BOXES }, ["juno", "mira"], {
      later: (then) => void Promise.resolve().then(then),
      lateMs: () => 1,
      twice: () => false,
    });
    const mira = mates.get("mira")!;
    const sent: Array<Op["op"]> = [];
    const ben = canvas({
      ...mira,
      write: (edits) => {
        for (const edit of edits)
          for (const step of edit.steps ?? []) sent.push(...step.ops.map(({ op }) => op));
        return mira.write(edits);
      },
    }).store;
    const ana = canvas(mates.get("juno")!).store;
    const named = (store: DesignSessionStore, name: string) =>
      [...readScreen(textOf(store)).nodes.values()].find(
        (one) => one.attributes.get("data-name") === name,
      )?.id;
    const written = () =>
      new Promise<void>((done) => {
        const look = () => !ben.getState().writing && done();
        ben.subscribe(look);
        look();
      });
    const titled = (name: string) =>
      ben.getState().edit(HOME, {
        kind: "attribute",
        nodes: [named(ben, name)!],
        name: "title",
        value: "Ben's",
      });
    ben.getState().select({ kind: "nodes", screen: HOME, nodes: [named(ben, "k166")!] });
    if (last === "draw") {
      titled("k166");
      await written();
    }
    ben.getState().changeDesign({
      screen: {
        file: HOME,
        edits: [
          {
            kind: "insert",
            parent: readScreen(textOf(ben)).body,
            index: 1,
            html: `<div data-name="k214" class="absolute left-40 top-6 size-10"></div>`,
          },
        ],
      },
    });
    await written();
    if (last === "title") {
      titled("k214");
      await written();
    }
    await new Promise<void>((done) => {
      const look = () => named(ana, "k214") !== undefined && done();
      ana.subscribe(look);
      look();
    });
    ana.getState().changeDesign({
      screen: { file: HOME, edits: [{ kind: "remove", nodes: [named(ana, "k214")!] }] },
    });
    await until(mira, (text) => !text.includes(`data-name="k214"`));
    sent.length = 0;
    ben.getState().undoChange();
    const first = ben.getState().notice?.text ?? null;
    const redo = ben.getState().redo.length;
    await written();
    const went = [...sent];
    ben.getState().undoChange();
    await written();
    return { first, redo, went, title: textOf(ben).includes(`title="Ben's"`) };
  };
  expect(await play("title")).toMatchObject({ first: null, redo: 0, went: ["undo"] });
  expect(await play("draw")).toEqual({ first: null, redo: 1, went: ["undo"], title: false });
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | ...pending.map(({ step }) => madeAgain.get(stampKey(step)) ?? step), ...unshown]; → ...pending.map(({ step }) => step), ...unshown];
it("PPL-SINCESHOWN: Ben takes back a box he pasted, inside which Ana changed something his Mate already holds, and his undo is on its way: the moment his Mate says it did not take it back, his canvas shows the box again as his Mate does, not only once his write is answered; breaks: the box shows gone for as long as the answer takes, though his Mate keeps it", async () => {
  const BOXES = `<title>Home</title>\n<body class="relative">\n  <h1>Hello</h1>\n</body>\n`;
  const mates = designMates({ [HOME]: BOXES }, ["juno", "mira"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  });
  const mira = mates.get("mira")!;
  let held = false;
  let clashes: NonNullable<DesignSource["clashes"]> | null = null;
  const source = (): DesignSource => ({
    path: "app/design/shop",
    state: "live",
    files: mira.files(),
    assets: new Map(),
    mayEdit: true,
    hands: [],
    order: { seat: mira.seat, clock: mira.clock() },
    unsent: accountUnsentSteps,
    clashes,
    // While held, the write's answer is late: it never comes in this case.
    write: (edits) => (held ? new Promise(() => {}) : mira.write(edits)),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const ben = createDesignSession(source());
  ben.getState().sync(source());
  mira.listen(() => ben.getState().sync(source()));
  const ana = canvas(mates.get("juno")!).store;
  const named = (store: DesignSessionStore, name: string) =>
    [...readScreen(textOf(store)).nodes.values()].find(
      (one) => one.attributes.get("data-name") === name,
    )?.id;
  ben.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [
        {
          kind: "insert",
          parent: readScreen(textOf(ben)).body,
          index: 1,
          html: `<div data-name="k338" class="absolute left-6 top-6 size-40"><p data-name="k338_1">In</p></div>`,
        },
      ],
    },
  });
  await new Promise<void>((done) => {
    const look = () => named(ana, "k338_1") !== undefined && done();
    ana.subscribe(look);
    look();
  });
  ana.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "style", nodes: [named(ana, "k338_1")!], set: { color: "#e11d48" } }],
    },
  });
  await until(mira, (text) => text.includes("e11d48"));
  await alike(ben, mira);
  held = true;
  ben.getState().undoChange();
  expect(named(ben, "k338")).toBeUndefined();
  const page = mira.files().get(HOME)!;
  const tree = readScreen(page.text);
  const box = [...tree.nodes.values()].find((one) => one.attributes.get("data-name") === "k338");
  const pasted = page.ids![elementOrder(tree).indexOf(box!.id)]!;
  clashes = {
    seq: 1,
    list: [
      {
        file: HOME,
        of: "place",
        label: "",
        id: pasted,
        kind: "since",
        who: [],
        lost: [{ kind: "person", id: "u-ben", name: "Ben" }],
      },
    ],
    asides: [],
  };
  ben.getState().sync(source());
  expect(textOf(ben)).toBe(mira.files().get(HOME)?.text);
});

// witness: apps/web/src/components/zerops/designs/designSession.ts |           clashes: next.clashes ?? null, →           clashes: null,
it("PPL-UNDOPASTLOG: Ana's ⌘Z of a recolour her Mate no longer holds (older than all it keeps) is answered as taken with nothing in it: her canvas shows the heading as her Mate does, the colour standing, and she reads that it can't be taken back any more; breaks: her canvas shows the heading plain though no Mate took the colour back, or her ⌘Z says nothing", async () => {
  const juno = designMates({ [HOME]: PAGE }, ["juno"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  }).get("juno")!;
  // Her Mate holds the step her undo names nowhere: it takes the undo with nothing in it, as a
  // Mate takes one past its log, and tells the undo as not taken back, nobody named.
  let forgot = false;
  let clashes: NonNullable<DesignSource["clashes"]> | null = null;
  const source = (): DesignSource => ({
    path: "app/design/shop",
    state: "live",
    files: juno.files(),
    assets: new Map(),
    mayEdit: true,
    hands: [],
    order: { seat: juno.seat, clock: juno.clock() },
    unsent: accountUnsentSteps,
    clashes,
    write: (edits) =>
      juno.write(
        forgot
          ? edits.map((edit) => ({
              ...edit,
              ...(edit.steps === undefined
                ? {}
                : {
                    steps: edit.steps.map((step) =>
                      step.ops.some((op) => op.op === "undo") ? { ...step, ops: [] } : step,
                    ),
                  }),
            }))
          : edits,
      ),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const ana = createDesignSession(source());
  ana.getState().sync(source());
  juno.listen(() => ana.getState().sync(source()));
  ana.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "style", nodes: [nodeOf(ana, "Hello")], set: { color: "#e11d48" } }],
    },
  });
  await until(juno, (text) => text.includes("e11d48"));
  await alike(ana, juno);
  forgot = true;
  ana.getState().undoChange();
  await answered(ana);
  clashes = {
    seq: 1,
    list: [
      {
        file: HOME,
        of: "all",
        label: "",
        kind: "since",
        who: [],
        lost: [{ kind: "person", id: "u-ana", name: "Ana" }],
      },
    ],
    asides: [],
  };
  ana.getState().sync(source());
  await alike(ana, juno);
  expect(textOf(ana)).toContain("e11d48");
  expect(clashWords(ana.getState().clashes?.list ?? [], () => "Home", "u-ana").news).toEqual([
    "Something on Home can't be taken back any more.",
  ]);
});

// witness: apps/web/src/components/zerops/designs/designSession.ts |                 tookUnshown.set(stampKey(step), madeAgain.get(stampKey(step)) ?? step); →                 void 0;
it("PPL-TOOKBEFOREPAGE: Ana draws a box and takes it back; her Mate answers the undo as taken before it has folded it, with the page as it stood (a Mate that answers once the steps are kept sends no files), and its page comes after: her canvas never shows the box again meanwhile; breaks: the box she took back flashes back on her canvas until the page comes", async () => {
  const juno = designMates({ [HOME]: PAGE }, ["juno"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  }).get("juno")!;
  /** The page as the Mate's stream last told it; held while its fold has not come. */
  let told: ReadonlyMap<string, DesignText> | null = null;
  let early = false;
  const source = (): DesignSource => ({
    path: "app/design/shop",
    state: "live",
    files: told ?? juno.files(),
    assets: new Map(),
    mayEdit: true,
    hands: [],
    order: { seat: juno.seat, clock: juno.clock() },
    unsent: accountUnsentSteps,
    write: async (edits) => {
      const before = new Map(juno.files());
      if (early) told = before;
      const answer = await juno.write(edits);
      return early && answer.kind === "written"
        ? { ...answer, files: edits.flatMap((edit) => before.get(edit.file) ?? []) }
        : answer;
    },
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const ana = createDesignSession(source());
  ana.getState().sync(source());
  juno.listen(() => ana.getState().sync(source()));
  ana.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [
        {
          kind: "insert",
          parent: readScreen(textOf(ana)).body,
          index: 1,
          html: `<div data-name="k9" class="absolute left-40 top-6 size-10"></div>`,
        },
      ],
    },
  });
  await answered(ana);
  await alike(ana, juno);
  early = true;
  ana.getState().undoChange();
  await answered(ana);
  const meanwhile = textOf(ana).includes(`data-name="k9"`);
  told = null;
  ana.getState().sync(source());
  expect({ meanwhile, after: textOf(ana).includes(`data-name="k9"`) }).toEqual({
    meanwhile: false,
    after: false,
  });
});

// witness: apps/web/src/components/zerops/designs/designSession.ts |           if (sameMate && read !== undefined && read < at) behind.set(file, at); →           void at;
it("PPL-READBEHIND: Ana recolours the heading, takes it back and at once makes the next line bold; her Mate answers each, and only then her canvas reads the page as it stood after the recolour: it keeps showing what her Mate's answers gave, the heading plain and the line bold, never the colour again; and a newer page of her Mate's (its agent's) still stands at once; breaks: the colour comes back on her canvas while her Mate has it taken back, and the next move names what is not there", async () => {
  const juno = designMates({ [HOME]: PAGE }, ["juno"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  }).get("juno")!;
  /** What the canvas reads, and the Mate's state each file was taken in, as a read says it. */
  let read: { files: ReadonlyMap<string, DesignText>; at: number } | null = null;
  const source = (): DesignSource => ({
    path: "app/design/shop",
    state: "live",
    files: read?.files ?? juno.files(),
    assets: new Map(),
    mayEdit: true,
    hands: [],
    order: { seat: juno.seat, clock: juno.clock() },
    ...(read === null ? {} : { versions: new Map([[HOME, read.at]]) }),
    unsent: accountUnsentSteps,
    write: (edits) => juno.write(edits),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const ana = createDesignSession(source());
  ana.getState().sync(source());
  juno.listen(() => ana.getState().sync(source()));
  ana.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "style", nodes: [nodeOf(ana, "Hello")], set: { color: "#e11d48" } }],
    },
  });
  await until(juno, (text) => text.includes("e11d48"));
  await answered(ana);
  const recoloured = new Map(juno.files());
  ana.getState().undoChange();
  ana.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "style", nodes: [nodeOf(ana, "Spring")], set: { "font-weight": "700" } }],
    },
  });
  await until(juno, (text) => !text.includes("e11d48") && text.includes("font-bold"));
  await answered(ana);
  // The read of the page as it stood after the recolour, at the first state, comes only now.
  read = { files: recoloured, at: 1 };
  ana.getState().sync(source());
  expect(textOf(ana)).not.toContain("e11d48");
  expect(textOf(ana)).toContain("font-bold");
  // The Mate's agent writes the page anew: a newer state, which stands at once.
  const agent = new Map(recoloured).set(HOME, { ...recoloured.get(HOME)!, revision: "agent" });
  read = { files: agent, at: 1000 };
  ana.getState().sync(source());
  expect(textOf(ana)).toBe(agent.get(HOME)?.text);
  ana.getState().leave();
});

// witness: apps/web/src/components/zerops/designs/designSession.ts |         readBehind = new Set(behind.keys()); →         readBehind = new Set();
it("PPL-READBEHINDTOLD: Ana recolours the heading and takes it back, her Mate answering each; a late read of the page as it stood with the colour is passed over, and then her Mate's page comes at a newer state with those same bytes, its colour put back by another hand: her canvas shows the colour; breaks: the newer page reads as told already, and her canvas keeps the plain heading for good", async () => {
  const juno = designMates({ [HOME]: PAGE }, ["juno"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  }).get("juno")!;
  let read: { files: ReadonlyMap<string, DesignText>; at: number } | null = null;
  const source = (): DesignSource => ({
    path: "app/design/shop",
    state: "live",
    files: read?.files ?? juno.files(),
    assets: new Map(),
    mayEdit: true,
    hands: [],
    order: { seat: juno.seat, clock: juno.clock() },
    ...(read === null ? {} : { versions: new Map([[HOME, read.at]]) }),
    unsent: accountUnsentSteps,
    write: (edits) => juno.write(edits),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const ana = createDesignSession(source());
  ana.getState().sync(source());
  juno.listen(() => ana.getState().sync(source()));
  ana.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "style", nodes: [nodeOf(ana, "Hello")], set: { color: "#e11d48" } }],
    },
  });
  await until(juno, (text) => text.includes("e11d48"));
  await answered(ana);
  // The colour's page, with no `holds` said beside it (a Mate that sends none).
  const { holds: _holds, ...coloured } = juno.files().get(HOME)!;
  ana.getState().undoChange();
  await until(juno, (text) => !text.includes("e11d48"));
  await answered(ana);
  read = { files: new Map([[HOME, coloured]]), at: 1 };
  ana.getState().sync(source());
  expect(textOf(ana)).not.toContain("e11d48");
  // The same bytes at a newer state: what the Mate holds now.
  read = { files: new Map([[HOME, coloured]]), at: 1000 };
  ana.getState().sync(source());
  expect(textOf(ana)).toBe(coloured.text);
  ana.getState().leave();
});

// witness: apps/web/src/components/zerops/designs/ownSteps.ts | && !heldLater.some((one) => standsOver(one, step)) →
it("PPL-HEARDBYSTAMP: A heard step of a seat waits undrawn where the Mate's text holds a later step of that seat on the same value, words or a colour; on another thing, or with the later step waiting too, it is drawn in order; breaks: Fern's canvas shows Ana's first keystroke over her second, which a frame lost at Fern's Mate left behind, and what Fern types on it drops Ana's last letter", () => {
  const S = "id-Juno.a";
  const words = (clock: number, id: string, to: string) => ({
    seat: S,
    clock,
    file: HOME,
    ops: [{ op: "runs" as const, id, to: [to], from: ["Hello"] }],
  });
  const colour = (clock: number, id: string, to: string) => ({
    seat: S,
    clock,
    file: HOME,
    ops: [
      {
        op: "style" as const,
        id,
        prop: "background-color",
        to,
        from: null,
        add: [`bg-[${to}]`],
        drop: [],
      },
    ],
  });
  const held = (clock: number) => (step: { readonly clock: number }) => step.clock === clock;
  const clocks = (steps: ReadonlyArray<{ readonly clock: number }>) =>
    steps.map((step) => step.clock);
  expect([
    clocks(heardToDraw([words(26, "c:1", "t29x"), words(27, "c:1", "t29xx")], held(27))),
    clocks(heardToDraw([colour(26, "c:1", "#111111"), colour(27, "c:1", "#222222")], held(27))),
    clocks(heardToDraw([words(26, "c:1", "t29x"), words(27, "c:2", "t29xx")], held(27))),
    clocks(heardToDraw([words(26, "c:1", "t29x"), words(27, "c:1", "t29xx")], () => false)),
  ]).toEqual([[], [], [26], [26, 27]]);
});

/**
 * Ana's canvas at a Mate that answers her only once `free` is called (starved), and Ben's at his
 * own; Ana has just made a text, "Text", her Mate not yet answered.
 */
async function anaLateWithNewText(html = "<p>Text</p>") {
  const mates = designMates({ [HOME]: PAGE }, ["juno", "mira"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  });
  const juno = mates.get("juno")!;
  let free = () => {};
  const gate = new Promise<void>((done) => (free = done));
  const ana = canvas({
    ...juno,
    write: async (edits) => {
      await gate;
      return juno.write(edits);
    },
  }).store;
  const ben = canvas(mates.get("mira")!).store;
  ana.getState().seatsHere(new Set(["ben"]));
  ben.getState().seatsHere(new Set(["ana"]));
  ana.getState().tellSteps((steps) => ben.getState().hearSteps(steps, "ana"));
  ben.getState().tellSteps((steps) => ana.getState().hearSteps(steps, "ben"));
  const body = readScreen(textOf(ana)).body;
  ana.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "insert", parent: body, index: 0, html }],
    },
  });
  /** The words of her new text on her canvas. */
  const hers = () =>
    [...readScreen(textOf(ana)).nodes.values()].find((node) => node.tag === "p")?.text ?? null;
  /** Ben writes `words` in it as one step, taken at his Mate. */
  const benTypes = async (words: string) => {
    const node = [...readScreen(textOf(ben)).nodes.values()].find((one) => one.tag === "p")!.id;
    ben.getState().changeDesign({
      screen: { file: HOME, edits: [{ kind: "words", node, runs: [words] }] },
      typing: 1,
    });
    await answered(ben);
  };
  /** Once her Mate names Ben's steps, waiting for her text. */
  const named = () =>
    until(juno, () =>
      (juno.files().get(HOME)?.holds ?? []).some(([seat]) => seat.startsWith("mira")),
    );
  return { ana, ben, juno, free, hers, benTypes, named };
}

// witness: apps/web/src/components/zerops/designs/ownSteps.ts |         (worksOn(step).some((id) => makers.has(makerOf(id))) || →         (false ||
it("PPL-ONHERNEW: Ben writes in a text Ana has just made, while her Mate is late with her making: her Mate already names his step held, waiting for her text, and her canvas shows his words in her text all the same, before and after she deletes it and takes the deletion back; breaks: her canvas shows her text without his words until her late Mate answers", async () => {
  const { ana, juno, free, hers, benTypes, named } = await anaLateWithNewText();
  await benTypes("Now we Textall");
  await named();
  const seen = [hers()];
  ana.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [
        {
          kind: "remove",
          nodes: [[...readScreen(textOf(ana)).nodes.values()].find((node) => node.tag === "p")!.id],
        },
      ],
    },
  });
  ana.getState().undoChange();
  seen.push(hers());
  free();
  await answered(ana);
  await alike(ana, juno);
  seen.push(hers());
  expect(seen).toEqual(["Now we Textall", "Now we Textall", "Now we Textall"]);
});

// witness: apps/web/src/components/zerops/designs/ownSteps.ts |           step.ops.some((op) => op.op === "undo" && out.has(stampKey(op.of)))) →           false)
it("PPL-ONHERNEWBACK: Ben writes in the text Ana has just made and takes it back before her late Mate answers her: his words do not come back on her canvas, though her Mate names both his steps; breaks: his taken-back words stand in her text until her Mate answers", async () => {
  const { ben, ana, juno, free, hers, benTypes, named } = await anaLateWithNewText();
  await benTypes("Now we Textall");
  ben.getState().undoChange();
  await answered(ben);
  await named();
  const seen = [hers()];
  free();
  await answered(ana);
  await alike(ana, juno);
  seen.push(hers());
  expect(seen).toEqual(["Text", "Text"]);
});

// witness: apps/web/src/components/zerops/designs/ownSteps.ts |     ...heardToDraw(waiting, inText, [...own, ...taken]), →     ...heardToDraw(waiting, holds, [...own, ...taken]),
it("PPL-ONHERNEWRUN: Ben types N, No, Now in three steps in the text Ana has just made while her Mate is late with it: her canvas shows each as it comes, never an older one after a newer, and Now at rest; breaks: his words vanish from her text, or an older one stands over the last", async () => {
  const { ana, juno, free, hers, benTypes, named } = await anaLateWithNewText();
  const seen: Array<string | null> = [];
  const stop = ana.subscribe(() => {
    const now = hers();
    if (now !== seen.at(-1)) seen.push(now);
  });
  for (const words of ["N", "No", "Now"]) await benTypes(words);
  await named();
  free();
  await answered(ana);
  await alike(ana, juno);
  stop();
  expect([seen.filter((one) => one !== "Text"), hers()]).toEqual([["N", "No", "Now"], "Now"]);
});

// witness: apps/web/src/components/zerops/designs/designSession.ts |           others, →           others.filter((step) => (heard.get(stampKey(step))?.known ?? null) === null),
it("PPL-WAITINGLINE: Ben types in a line while his Mate is late with his step, and Ana types over his words: his line shows her change from when it comes, never his own older words again, though his Mate's newer text names her step and the text his typing began on does not; breaks: his line goes back to what he saw before her change until his Mate answers", async () => {
  const one = `<title>Home</title>\n<body>\n  <p>Open at six</p>\n</body>\n`;
  const mates = designMates({ [HOME]: one }, ["juno", "mira"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  });
  const juno = mates.get("juno")!;
  const mira = mates.get("mira")!;
  let free = () => {};
  const gate = new Promise<void>((done) => (free = done));
  const ana = canvas(juno).store;
  const ben = canvas({
    ...mira,
    write: async (edits) => {
      await gate;
      return mira.write(edits);
    },
  }).store;
  ana.getState().seatsHere(new Set(["ben"]));
  ben.getState().seatsHere(new Set(["ana"]));
  ana.getState().tellSteps((steps) => ben.getState().hearSteps(steps, "ana"));
  ben.getState().tellSteps((steps) => ana.getState().hearSteps(steps, "ben"));
  const line = (store: DesignSessionStore) =>
    [...readScreen(textOf(store)).nodes.values()].find((node) => node.tag === "p")!;
  const seen: Array<string | null> = [];
  const stop = ben.subscribe(() => {
    const words = line(ben).text ?? null;
    if (seen.at(-1) !== words) seen.push(words);
  });
  ben.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "words", node: line(ben).id, runs: ["Now Open at six"] }],
    },
    typing: 1,
  });
  ana.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "words", node: line(ana).id, runs: ["Now Open at ten"] }],
    },
    typing: 2,
  });
  await answered(ana);
  await until(mira, (text) => text.includes("ten"));
  free();
  await answered(ben);
  await alike(ben, mira);
  stop();
  expect(seen).toEqual(["Open at six", "Now Open at six", "Now Open at ten"]);
});

// witness: apps/web/src/components/zerops/designs/ownSteps.ts |   const inText = (step: OpStep) => !out.has(stampKey(step)); →   const inText = (step: OpStep) => !out.has(stampKey(step)) || heard.includes(step);
it("PPL-OWNHELDTHEIRSNOT: Ana's colour of a heading is held by her Mate while Ben's later colour of it, heard over the room, is not yet: her canvas shows his colour, the later, and so does her Mate once it hears it; breaks: her canvas shows her own colour over his until her Mate hears him", async () => {
  const mates = designMates({ [HOME]: PAGE }, ["juno", "mira"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  });
  const juno = mates.get("juno")!;
  const mira = mates.get("mira")!;
  let free = () => {};
  const gate = new Promise<void>((done) => (free = done));
  const ana = canvas(juno).store;
  const ben = canvas({
    ...mira,
    write: async (edits) => {
      await gate;
      return mira.write(edits);
    },
  }).store;
  ana.getState().seatsHere(new Set(["ben"]));
  ben.getState().seatsHere(new Set(["ana"]));
  ana.getState().tellSteps((steps) => ben.getState().hearSteps(steps, "ana"));
  ben.getState().tellSteps((steps) => ana.getState().hearSteps(steps, "ben"));
  ana.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "style", nodes: [nodeOf(ana, "Hello")], set: { color: "#e11d48" } }],
    },
  });
  await answered(ana);
  await until(juno, (text) => text.includes("e11d48"));
  ben.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "style", nodes: [nodeOf(ben, "Hello")], set: { color: "#2563eb" } }],
    },
  });
  const seen = [textOf(ana).includes("2563eb") && !textOf(ana).includes("e11d48")];
  free();
  await answered(ben);
  await until(juno, (text) => text.includes("2563eb"));
  await alike(ana, juno);
  seen.push(textOf(ana).includes("2563eb") && !textOf(ana).includes("e11d48"));
  expect(seen).toEqual([true, true]);
});

// witness: apps/web/src/components/zerops/designs/ownSteps.ts |     (step) => !ownKeys.has(stampKey(step)) && holds(step), →     () => false,
it("PPL-ONHERCHAIN: Ben puts a box in the card Ana has just made and colours his box, while her Mate is late with her text and already names both his steps: her canvas shows his box in her card, coloured, and every canvas and Mate the same at rest; breaks: his colour goes from his box on her canvas until her Mate answers, his colour resting on his box that rests on her card", async () => {
  const { ana, ben, juno, free, named } = await anaLateWithNewText("<div><p>Text</p></div>");
  const line = [...readScreen(textOf(ben)).nodes.values()].find((one) => one.tag === "div")!.id;
  ben.getState().changeDesign({
    screen: { file: HOME, edits: [{ kind: "insert", parent: line, index: 0, html: "<b>Box</b>" }] },
  });
  await answered(ben);
  ben.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [
        {
          kind: "style",
          nodes: [...readScreen(textOf(ben)).nodes.values()].flatMap((one) =>
            one.tag === "b" ? [one.id] : [],
          ),
          set: { color: "#2563eb" },
        },
      ],
    },
  });
  await answered(ben);
  await named();
  const coloured = () => /<b[^>]*2563eb[^>]*>Box<\/b>/u.test(textOf(ana));
  const seen = [coloured()];
  free();
  await answered(ana);
  await alike(ana, juno);
  seen.push(coloured(), /<b[^>]*2563eb[^>]*>Box<\/b>/u.test(textOf(ben)));
  expect(seen).toEqual([true, true, true]);
});

// witness: apps/web/src/components/zerops/designs/ownSteps.ts |         (worksOn(step).some((id) => makers.has(makerOf(id))) || →         (worksOn(step).some((id) => makers.has(makerOf(id)) || own.some((one) => !holds(one) && worksOn(one).includes(id))) ||
it("PPL-TAKENBACKSTAYS: Ana makes a text and writes in it, Ben writes on her words, she takes her text and words back (his words keep it), Ben writes on it again, her Mate holds it all; then, her Mate late, she deletes the text, takes the deletion back and presses undo once more: her canvas shows the text as her Mate does, gone only while deleted; breaks: her taken-back words show inside his until her Mate answers", async () => {
  const mates = designMates({ [HOME]: PAGE }, ["juno", "mira"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  });
  const juno = mates.get("juno")!;
  let late = false;
  let free = () => {};
  const gate = new Promise<void>((done) => (free = done));
  const ana = canvas({
    ...juno,
    write: async (edits) => {
      if (late) await gate;
      return juno.write(edits);
    },
  }).store;
  const ben = canvas(mates.get("mira")!).store;
  ana.getState().seatsHere(new Set(["ben"]));
  ben.getState().seatsHere(new Set(["ana"]));
  ana.getState().tellSteps((steps) => ben.getState().hearSteps(steps, "ana"));
  ben.getState().tellSteps((steps) => ana.getState().hearSteps(steps, "ben"));
  /** Her text on a page: the paragraph that is not the page's own. */
  const textIn = (page: string) =>
    [...readScreen(page).nodes.values()].find(
      (node) => node.tag === "p" && node.text !== "Spring" && node.text !== "Fig",
    );
  const text = (store: DesignSessionStore) => textIn(textOf(store));
  const words = (store: DesignSessionStore, runs: string, typing: number) =>
    store.getState().changeDesign({
      screen: { file: HOME, edits: [{ kind: "words", node: text(store)!.id, runs: [runs] }] },
      typing,
    });
  // Her new text and her words in it are one change, as she makes it and types.
  ana.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [
        { kind: "insert", parent: readScreen(textOf(ana)).body, index: 0, html: "<p>Text</p>" },
      ],
    },
    typing: 1,
  });
  words(ana, "Open at six", 1);
  await answered(ana);
  await until(mates.get("mira")!, (one) => one.includes("Open at six"));
  words(ben, "Now Open at six", 2);
  await answered(ben);
  await until(juno, (one) => one.includes("Now Open at six"));
  ana.getState().undoChange();
  await answered(ana);
  await until(mates.get("mira")!, (one) => !one.includes("Open at six"));
  // His words on what stands of her text: his own words, her taken-back ones gone.
  words(ben, "Now we Textall", 3);
  await answered(ben);
  await until(juno, (one) => one.includes("we Textall"));
  const held = textIn(juno.files().get(HOME)?.text ?? "")?.text ?? null;
  // A change of hers elsewhere, taken: her undo presses go on past the text.
  ana.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "style", nodes: [nodeOf(ana, "Hello")], set: { color: "#e11d48" } }],
    },
  });
  await answered(ana);
  late = true;
  const seen = [text(ana)?.text ?? null];
  ana.getState().changeDesign({
    screen: { file: HOME, edits: [{ kind: "remove", nodes: [text(ana)!.id] }] },
  });
  seen.push(text(ana)?.text ?? null);
  ana.getState().undoChange();
  seen.push(text(ana)?.text ?? null);
  ana.getState().undoChange();
  seen.push(text(ana)?.text ?? null);
  free();
  await answered(ana);
  await alike(ana, juno);
  seen.push(text(ana)?.text ?? null);
  expect([held, seen]).toEqual([
    "Now we Textall",
    ["Now we Textall", null, "Now we Textall", "Now we Textall", "Now we Textall"],
  ]);
});

// witness: apps/web/src/components/zerops/designs/designSession.ts |                 one.went = true; →                 void one;
it("PPL-WENTANEW: Ben's box put on a page, heard over the room, then the page taken away by Ana's Mate and made anew under its name: Ana's canvas shows the new page as her Mate does, without his box, though his step is in no text and was never let go; breaks: his box from the page that went stands on the new one, a box nobody else has", () => {
  const made = (text: string, revision: string, holds: DesignText["holds"] = []): DesignText => ({
    file: HOME,
    revision,
    text,
    ids: [...idsOf(text, revision).values()],
    holds,
  });
  let files = new Map<string, DesignText>([[HOME, made(PAGE, "r1")]]);
  const source = (): DesignSource => ({
    path: "app/design/shop",
    state: "live",
    files,
    assets: new Map(),
    mayEdit: true,
    hands: [],
    order: { seat: "juno", clock: 1 },
    write: () => new Promise(() => {}),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const ana = createDesignSession(source());
  ana.getState().sync(source());
  ana.getState().seatsHere(new Set(["ben"]));
  ana.getState().hearSteps(
    [
      {
        seat: "mira.b",
        clock: 5,
        file: HOME,
        ops: [
          { op: "insert", id: "s:mira.b:5:0", html: "<div>Box</div>", parent: "body", after: null },
        ],
      },
    ],
    "ben",
  );
  const seen = [textOf(ana).includes(">Box<")];
  files = new Map();
  ana.getState().sync(source());
  seen.push(ana.getState().files.has(HOME));
  files = new Map([[HOME, made(`<title>Home</title>\n<body>\n  <h1>Anew</h1>\n</body>\n`, "r2")]]);
  ana.getState().sync(source());
  seen.push(textOf(ana).includes(">Anew<") && !textOf(ana).includes(">Box<"));
  expect(seen).toEqual([true, false, true]);
});

// witness: apps/web/src/components/zerops/designs/ownSteps.ts |   const held = [...own, ...heard].filter(holds); →   const held = heard.filter(holds);
it("PPL-HEARDUNDERHELD: A heard step waits undrawn where the Mate's text holds a later step of anybody's on the same value, her own typing or another colleague's colour, and is drawn where a held undo took that later step back; breaks: Fern types over Ana's words, and the moment her Mate's text holds her typing her canvas shows Ana's older words again, until Fern's Mate hears Ana's step", () => {
  const step = (seat: string, clock: number, op: OpStep["ops"][number]): OpStep => ({
    seat,
    clock,
    file: HOME,
    ops: [op],
  });
  const words = (seat: string, clock: number, to: string) =>
    step(seat, clock, { op: "runs", id: "c:1", to: [to], from: ["Hello"] });
  const colour = (seat: string, clock: number, to: string) =>
    step(seat, clock, {
      op: "style",
      id: "c:1",
      prop: "background-color",
      to,
      from: null,
      add: [`bg-[${to}]`],
      drop: [],
    });
  const ana = words("id-Juno.a", 26, "t29x");
  const fern = words("id-Hull.f", 135, "t141xxxx");
  const red = colour("id-Juno.a", 26, "#111111");
  const ben = colour("id-Mira.b", 30, "#222222");
  const back: OpStep = {
    seat: "id-Hull.f",
    clock: 136,
    file: HOME,
    ops: [{ op: "undo", of: { seat: "id-Hull.f", clock: 135 } }],
  };
  const held =
    (...ones: ReadonlyArray<OpStep>) =>
    (other: OpStep) =>
      ones.includes(other);
  expect([
    heardToDraw([ana], held(fern), [fern]).length,
    heardToDraw([red, ben], held(ben)).length,
    heardToDraw([ana], held(fern, back), [fern, back]).length,
  ]).toEqual([0, 0, 1]);
});

// witness: apps/web/src/components/zerops/designs/ownSteps.ts |   if (later.some((op, at) => lastOf.has(keys[at]!) && !standsOn(op, lastOf.get(keys[at]!)!))) →   if (false)
it("PPL-RUNSTANDSON: A held arrow's presses, or a typing's keystrokes, join into one step only while each stands on what the one before wrote: eleven presses alone are one step, and a press after another's move heard over the room starts a step of its own; breaks: Fern's nudge joined across Mira's move writes both places on the box, and at rest it may stand at the one she left", () => {
  const PAGE = `<!doctype html><html><head><title>Home</title></head><body class="relative"><div class="absolute top-0 left-[478px] size-10"></div></body></html>`;
  const ids = idsOf(PAGE, "c0");
  const box = [...readScreen(PAGE).nodes.values()].find((node) => node.tag === "div")!.id;
  /** Presses of the arrow from `start`, each on the page as the one before left it; null: not one run. */
  const presses = (
    start: string,
    lefts: ReadonlyArray<string>,
    heard?: { at: number; left: string },
  ) => {
    let text = start;
    let joined: ReadonlyArray<Op> = [];
    for (const [at, left] of lefts.entries()) {
      if (heard?.at === at)
        text = applyEdit(text, { kind: "style", nodes: [box], set: { left: heard.left } })!.text;
      const edit = { kind: "style" as const, nodes: [box], set: { left } };
      const ops = editOps({ text, ids }, edit, { seat: "hull.f", clock: 89 }, () => null);
      if ("apart" in ops) throw new Error("the page's ids are apart");
      if (joined.length > 0) {
        const next = runOn(joined, ops);
        if (next === null) return null;
        joined = next;
      } else joined = ops;
      text = applyEdit(text, edit)!.text;
    }
    return joined;
  };
  const eleven = Array.from({ length: 11 }, (_, at) => `${488 + at * 10}px`);
  const alone = presses(PAGE, eleven);
  const across = presses(PAGE, ["488px", "498px", "967px"], { at: 2, left: "957px" });
  const words = (from: string, to: string): Op => ({ op: "runs", id: box, from: [from], to: [to] });
  expect([
    alone?.length,
    across,
    runOn([words("Hello", "t1")], [words("t1", "t14")])?.length,
    runOn([words("Hello", "t1")], [words("Ana's", "t14")]),
  ]).toEqual([1, null, 1, null]);
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | : record({ ...act, steps: steps.map(({ seat, clock }) => ({ seat, clock })) }, goesOn); → : record({ ...act, steps: steps.map(({ seat, clock }) => ({ seat, clock })) }, joined === null ? undefined : goesOn);
it("PPL-RUNUNDOACROSSMOVE: Ana holds an arrow on a box while Ben's move of the same box is heard over the room between her presses; her presses after it are a step of their own, and one undo takes her whole run back: the box stands where Ben put it and nothing of hers is left on it; breaks: one undo leaves her later presses standing, or her first place beside Ben's", async () => {
  const PAGE = `<title>Home</title>\n<body class="relative">\n  <div class="absolute top-0 left-[643px] size-10"></div>\n</body>\n`;
  const mates = designMates({ [HOME]: PAGE }, ["juno", "hearth"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  });
  const ana = canvas(mates.get("juno")!);
  const ben = canvas(mates.get("hearth")!);
  // The room: Ben's steps reach Ana's canvas as he makes them.
  ben.store
    .getState()
    .tellSteps((steps) => ana.store.getState().hearSteps(steps, "u-ben\u0000hearth"));
  const boxOf = (store: DesignSessionStore) =>
    [...readScreen(textOf(store)).nodes.values()].find((node) => node.tag === "div")!.id;
  const press = (left: string) =>
    ana.store
      .getState()
      .edit(HOME, [{ kind: "style", nodes: [boxOf(ana.store)], set: { left } }], "nudge:box");
  // Where the box stands, in pixels, whichever spelling the page uses (`left-225` is 900px).
  const pixels = (token: string) =>
    token.startsWith("left-[") ? Number.parseFloat(token.slice(6)) : Number(token.slice(5)) * 4;
  const lefts = (store: DesignSessionStore) =>
    /<div class="([^"]*)"/u
      .exec(textOf(store))?.[1]
      ?.split(" ")
      .filter((t) => t.startsWith("left-"))
      .map(pixels);

  press("653px");
  press("663px");
  ben.store
    .getState()
    .edit(HOME, [{ kind: "style", nodes: [boxOf(ben.store)], set: { left: "900px" } }]);
  press("910px");
  press("920px");

  ana.store.getState().undoChange();
  expect(lefts(ana.store)).toEqual([900]);
  // Settled at every Mate: her presses gone, his move standing, one place on the box.
  await new Promise<void>((done) => {
    const look = () =>
      [...mates.values()].every((mate) => {
        const text = mate.files().get(HOME)?.text ?? "";
        const tokens =
          /<div class="([^"]*)"/u
            .exec(text)?.[1]
            ?.split(" ")
            .filter((t) => t.startsWith("left-")) ?? [];
        return tokens.length === 1 && pixels(tokens[0]!) === 900;
      }) && done();
    for (const mate of mates.values()) mate.listen(look);
    look();
  });
  expect(lefts(ana.store)).toEqual([900]);
});

// witness: apps/web/src/components/zerops/designs/ownSteps.ts |     heard.some((other) => other.known === null && standsOver(one.step, other.step)); →     false;
it("PPL-HELDATHAND: A heard step the Mate knows stays at hand while an earlier step of its seat on the same value still waits, so the waiting one stays undrawn however long its frame is away; its seat leaving still takes both; breaks: after 45 s the later step leaves the hand and Ana's first keystroke is drawn over her second again", () => {
  const S = "id-Juno.a";
  const words = (clock: number, id: string) => ({
    seat: S,
    clock,
    file: HOME,
    ops: [{ op: "runs" as const, id, to: [`t${String(clock)}`], from: ["Hello"] }],
  });
  const held = { step: words(27, "c:1"), known: 1000 };
  const waiting = { step: words(26, "c:1"), known: null };
  const elsewhere = { step: words(26, "c:2"), known: null };
  expect([
    heardGoesAt(held, [held, waiting], undefined, 45_000),
    heardGoesAt(held, [held], undefined, 45_000),
    heardGoesAt(held, [held, elsewhere], undefined, 45_000),
    heardGoesAt(held, [held, waiting], 2000, 45_000),
  ]).toEqual([Infinity, 46_000, 46_000, 47_000]);
});

// witness: apps/web/src/components/zerops/designs/ownSteps.ts |         case "make": →         case "make": return [];
it("PPL-PAGEUNDONE: Ana makes a page and writes in it, her Mate holds both; then, her Mate late, she takes her words back and then the page: her canvas shows the page with its first words, then no page, as her Mate does once it answers; breaks: the page she took back stands on her canvas with its first words until her Mate answers", async () => {
  const TWO = "two.html";
  const MADE = `<title>Two</title>\n<body>\n  <p>Text</p>\n</body>\n`;
  const mates = designMates({ [HOME]: PAGE }, ["juno"], {
    later: (then) => void Promise.resolve().then(then),
    lateMs: () => 1,
    twice: () => false,
  });
  const juno = mates.get("juno")!;
  let late = false;
  let free = () => {};
  const gate = new Promise<void>((done) => (free = done));
  const ana = canvas({
    ...juno,
    write: async (edits) => {
      if (late) await gate;
      return juno.write(edits);
    },
  }).store;
  /** Her page's words on her canvas, null where it has no such page. */
  const words = () => {
    const text = ana.getState().files.get(TWO)?.text;
    return text === undefined
      ? null
      : ([...readScreen(text).nodes.values()].find((node) => node.tag === "p")?.text ?? null);
  };
  ana.getState().changeDesign({
    files: [{ file: TWO, apply: (now) => (now === null ? MADE : undefined), refused: "Not made." }],
  });
  await answered(ana);
  const line = [...readScreen(ana.getState().files.get(TWO)!.text).nodes.values()].find(
    (node) => node.tag === "p",
  )!.id;
  ana.getState().changeDesign({
    screen: { file: TWO, edits: [{ kind: "words", node: line, runs: ["Open at six"] }] },
    typing: 1,
  });
  await answered(ana);
  late = true;
  const seen = [words()];
  ana.getState().undoChange();
  seen.push(words());
  ana.getState().undoChange();
  seen.push(words());
  free();
  await answered(ana);
  seen.push(words(), juno.files().has(TWO) ? "at her Mate" : null);
  expect(seen).toEqual(["Open at six", "Text", null, null, null]);
});

// witness: apps/web/src/components/zerops/designs/designSession.ts |           folded.back === brought →           true
it("PPL-UNDOATONCE: Ana cuts a box her Mate takes, pastes it, and presses undo twice before her Mate answers the paste: her canvas shows the box back where it stood and no pasted one at once, as every Mate does once it answers; the same for a move and a colour taken and then one more change of hers on its way; breaks: the cut box is missing from her canvas, or the pasted one stands off its place, until her Mate answers", async () => {
  const BOXES = `<title>Home</title>\n<body class="relative">\n  <div class="absolute top-86 left-[505px] size-10">A</div>\n  <div class="absolute top-87 left-[888px] size-10">B</div>\n</body>\n`;
  const scene = async (taken: (ana: DesignSessionStore, box: string) => void) => {
    const mates = designMates({ [HOME]: BOXES }, ["juno"], {
      later: (then) => void Promise.resolve().then(then),
      lateMs: () => 1,
      twice: () => false,
    });
    const juno = mates.get("juno")!;
    let late = false;
    let free = () => {};
    const gate = new Promise<void>((done) => (free = done));
    const ana = canvas({
      ...juno,
      write: async (edits) => {
        if (late) await gate;
        return juno.write(edits);
      },
    }).store;
    const boxA = () =>
      [...readScreen(textOf(ana)).nodes.values()].find((one) => one.text === "A")?.id;
    taken(ana, boxA()!);
    await answered(ana);
    late = true;
    // One more change of hers, on its way: a box put in.
    ana.getState().changeDesign({
      screen: {
        file: HOME,
        edits: [
          {
            kind: "insert",
            parent: readScreen(textOf(ana)).body,
            index: 2,
            html: `<div class="absolute top-90 left-[700px] size-10">C</div>`,
          },
        ],
      },
    });
    ana.getState().undoChange();
    ana.getState().undoChange();
    const shown = textOf(ana);
    free();
    await answered(ana);
    await alike(ana, juno);
    return [shown === BOXES, textOf(ana) === BOXES];
  };
  expect([
    await scene((ana, box) =>
      ana
        .getState()
        .changeDesign({ screen: { file: HOME, edits: [{ kind: "remove", nodes: [box] }] } }),
    ),
    await scene((ana, box) =>
      ana.getState().edit(HOME, [{ kind: "style", nodes: [box], set: { left: "600px" } }]),
    ),
    await scene((ana, box) =>
      ana.getState().edit(HOME, [{ kind: "style", nodes: [box], set: { color: "#e11d48" } }]),
    ),
  ]).toEqual([
    [true, true],
    [true, true],
    [true, true],
  ]);
});

// witness: apps/web/src/components/zerops/designs/ownSteps.ts | else standing.set(id, copy(values)!); → else {}
it("PPL-UNDOREDOUNDO: Ana moves a box her Mate takes, then, her Mate not answering, presses undo, redo, undo, redo and undo: each press shows its own answer at once; and where Ben moves the same box between her undo and her redo, her canvas shows at once what her Mate shows once it holds all of it; breaks: her second undo shows nothing, the box stays where she moved it until her Mate answers", async () => {
  const BOXES = `<title>Home</title>\n<body class="relative">\n  <div class="absolute top-86 left-[443px] size-10">A</div>\n</body>\n`;
  const scene = () => {
    const juno = designMates({ [HOME]: BOXES }, ["juno"], {
      later: (then) => void Promise.resolve().then(then),
      lateMs: () => 1,
      twice: () => false,
    }).get("juno")!;
    let late = false;
    const gates: Array<() => void> = [];
    const ana = canvas({
      ...juno,
      write: async (edits) => {
        if (late) await new Promise<void>((done) => gates.push(done));
        return juno.write(edits);
      },
    }).store;
    const look = (store: DesignSessionStore) => /<div[^>]*>A</u.exec(textOf(store))?.[0];
    const box = [...readScreen(textOf(ana)).nodes.values()].find((one) => one.text === "A")!.id;
    const answer = async () => {
      late = false;
      while (gates.length > 0) gates.shift()!();
      await answered(ana);
      await alike(ana, juno);
    };
    return { juno, ana, box, look, hold: () => (late = true), answer };
  };
  const chain = scene();
  chain.ana.getState().edit(HOME, [{ kind: "style", nodes: [chain.box], set: { left: "246px" } }]);
  await answered(chain.ana);
  chain.hold();
  const seen = [chain.look(chain.ana)];
  for (const press of ["undo", "redo", "undo", "redo", "undo"] as const) {
    if (press === "undo") chain.ana.getState().undoChange();
    else chain.ana.getState().redoChange();
    seen.push(chain.look(chain.ana));
  }
  await chain.answer();
  const [moved, stood] = [seen[0], seen[1]];
  expect([...seen, chain.look(chain.ana)]).toEqual([
    moved,
    stood,
    moved,
    stood,
    moved,
    stood,
    stood,
  ]);
  expect(moved).not.toBe(stood);

  const between = scene();
  between.ana
    .getState()
    .edit(HOME, [{ kind: "style", nodes: [between.box], set: { left: "246px" } }]);
  await answered(between.ana);
  between.hold();
  between.ana.getState().undoChange();
  const ben = canvas(between.juno).store;
  ben.getState().edit(HOME, [{ kind: "style", nodes: [between.box], set: { left: "600px" } }]);
  await answered(ben);
  await until(between.juno, (text) => text.includes("left-150"));
  between.ana.getState().redoChange();
  const shown = between.look(between.ana);
  await between.answer();
  expect(shown).toBe(between.look(between.ana));
});

// witness: packages/shared/src/design/ops.ts | new Set(["make", "drop", "undo", "delete"]) → new Set(["make", "drop", "undo"])
it("PPL-PAGEBACKDELETED: Ana makes a page with a box, Ben deletes the box at his Mate, and Ana takes her page back, hearing his deletion before her undo or after it: her page is gone from her canvas at once and stays gone, as at both Mates, and nothing is said to her; breaks: the page comes back on her canvas for as long as her Mate has not heard his deletion, or stands for good, empty, and she reads that Ben deleted what she made", async () => {
  const TWO = "two.html";
  const BOXED = `<title>Two</title>\n<body class="relative">\n  <div data-k="k141" class="absolute left-6 top-6 size-10">Box</div>\n</body>\n`;
  const play = async (heardFirst: boolean) => {
    let hold = false;
    const held: Array<() => void> = [];
    const mates = designMates({ [HOME]: PAGE }, ["juno", "mira"], {
      // 7 ms is a step on its way between the Mates: held while `hold` says so.
      later: (then, ms) => {
        if (hold && ms === 7) held.push(then);
        else void Promise.resolve().then(then);
      },
      lateMs: () => 7,
      twice: () => false,
    });
    const juno = mates.get("juno")!;
    const mira = mates.get("mira")!;
    const ana = canvas(juno).store;
    const ben = canvas(mira).store;
    ana.getState().seatsHere(new Set(["ben"]));
    ben.getState().seatsHere(new Set(["ana"]));
    ana.getState().tellSteps((steps) => ben.getState().hearSteps(steps, "ana"));
    let roomLate = !heardFirst;
    const roomHeld: Array<() => void> = [];
    ben.getState().tellSteps((steps) => {
      if (roomLate) roomHeld.push(() => ana.getState().hearSteps(steps, "ben"));
      else ana.getState().hearSteps(steps, "ben");
    });
    ana.getState().changeDesign({
      files: [
        { file: TWO, apply: (now) => (now === null ? BOXED : undefined), refused: "Not made." },
      ],
    });
    await answered(ana);
    const box = (store: DesignSessionStore) =>
      [...readScreen(store.getState().files.get(TWO)?.text ?? "").nodes.values()].find(
        (one) => one.text === "Box",
      )?.id;
    await new Promise<void>((done) => {
      const look = () => box(ben) !== undefined && done();
      ben.subscribe(look);
      look();
    });
    hold = true;
    ben
      .getState()
      .changeDesign({ screen: { file: TWO, edits: [{ kind: "remove", nodes: [box(ben)!] }] } });
    const seen: Array<boolean> = [];
    const look = () => seen.push(ana.getState().files.has(TWO));
    ana.getState().undoChange();
    look();
    roomLate = false;
    for (const then of roomHeld.splice(0)) then();
    look();
    await answered(ana);
    look();
    hold = false;
    for (const then of held.splice(0)) then();
    await answered(ben);
    // His deletion reaches her Mate in the tasks the release queued: let them run.
    for (let turn = 0; turn < 50; turn += 1) await Promise.resolve();
    look();
    return { seen, notice: ana.getState().notice?.text ?? null, mira: mira.files().has(TWO) };
  };
  for (const heardFirst of [true, false])
    expect(await play(heardFirst)).toEqual({
      seen: [false, false, false, false],
      notice: null,
      mira: false,
    });
});
