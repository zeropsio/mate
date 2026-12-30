import { expect, it } from "vite-plus/test";

import { mateNamedFiles } from "@t3tools/client-runtime/data/fixtures";
import { editOps } from "@t3tools/shared/design/editOps";
import { joinFile } from "@t3tools/shared/design/join";
import type { DesignText } from "@t3tools/shared/design/model";
import { applyOps, fileNow, fileOps, idsOf, type Op } from "@t3tools/shared/design/ops";
import { elementOrder, readScreen } from "@t3tools/shared/design/tree";

import { createDesignSession } from "../designSession";
import type { DesignHand, DesignSource } from "../source";
import { sameThingsLine, takenWords } from "./clashLines";
import { fileSaid } from "./fileLine";
import { ownWork } from "./ownWork";

const HOME = "home.html";
const MINUTE = 60_000;
const card = (name: string, words: string) =>
  `  <section><h2>${name}</h2><p>${words}</p></section>\n`;
const page = (heading: string, ...cards: ReadonlyArray<string>) =>
  `<title>Invite</title>\n<body>\n  <h1>${heading}</h1>\n${cards.join("")}</body>\n`;
const [zine, hours] = [card("Featured zine", "Low tide"), card("Hours", "Noon to six")];
const start = page("The calendar", zine, hours);

// witness: apps/web/src/components/zerops/designs/people/ownWork.ts | if (standing === undefined) { → if (false) {
it("PPL-WORKTAKEN: What another's change took of what I made or set lately is told by my things' ids: set otherwise, taken away, or brought back after I deleted it, each by its own name, and nothing where my things stand as I left them; never a neighbour of the same kind; breaks: a recolour of my box is told as a deletion of another box, and its later deletion as nothing", () => {
  const PAGE = `<title>Home</title>\n<body class="relative">\n  <div data-name="h3" class="absolute left-[40px] top-[200px] size-40 bg-[#eeeeee]"></div>\n  <div data-name="h4" class="absolute left-[10px] top-[10px] size-20 bg-[#123123]"></div>\n</body>\n`;
  let page: DesignText = {
    file: HOME,
    revision: "r0",
    text: PAGE,
    ids: [...idsOf(PAGE, "c0").values()],
  };
  const work = ownWork();
  let clock = 0;
  /** A step of mine (`seat` juno.a) or of somebody else's on the page as it stands. */
  const step = (seat: string, edit: Parameters<typeof editOps>[1]) => {
    clock += 1;
    const idText = { text: page.text, ids: new Map(page.ids!.map((id, at) => [at, id] as const)) };
    const ops = editOps(idText, edit, { seat, clock }, () => null);
    if ("apart" in ops) throw new Error("the page's ids are apart");
    const next = fileNow(HOME, idText, [{ seat, clock, file: HOME, ops }]).file!;
    page = {
      file: HOME,
      revision: `r${String(clock)}`,
      text: next.text,
      ids: [...next.ids.values()],
    };
    return ops;
  };
  const node = (name: string) =>
    [...readScreen(page.text).nodes.values()].find(
      (one) => one.attributes.get("data-name") === name,
    )!.id;
  const mine = (edit: Parameters<typeof editOps>[1]) => {
    const ops = step("juno.a", edit);
    work.stepped(HOME, { key: `juno.a:${String(clock)}`, ops }, page, MINUTE);
  };
  /** What another's change says of mine: changed, deleted, brought back. */
  const theirs = (edit: Parameters<typeof editOps>[1]) => {
    const before = page.text;
    step("mira.b", edit);
    const taken = work.changedBy(HOME, before, page, 2 * MINUTE);
    return (
      taken && [
        taken.met.map(({ label }) => label),
        taken.deleted.map(({ label }) => label),
        taken.broughtBack,
      ]
    );
  };
  const body = readScreen(PAGE).body;
  mine({
    kind: "insert",
    parent: body,
    index: 2,
    html: `<div data-name="k0" class="absolute left-[300px] top-[54px] size-16 bg-[#f8bb36]"></div>`,
  });
  mine({ kind: "style", nodes: [node("k0")], set: { "background-color": "#9c38f5" } });
  // Somebody moves another box of the same kind: nothing of mine.
  expect(theirs({ kind: "style", nodes: [node("h4")], set: { left: "20px" } })).toBeNull();
  // My other seat recolours my box: changed, my box, never its neighbour.
  expect(
    theirs({ kind: "style", nodes: [node("k0")], set: { "background-color": "#551eb8" } }),
  ).toEqual([["k0"], [], []]);
  // Then deletes it: deleted, my box.
  expect(theirs({ kind: "remove", nodes: [node("k0")] })).toEqual([[], ["k0"], []]);
  // I delete a box; somebody brings it back.
  const h3 = PAGE.slice(PAGE.indexOf("  <div"), PAGE.indexOf("\n", PAGE.indexOf("  <div")) + 1);
  mine({ kind: "remove", nodes: [node("h3")] });
  // Somebody puts a copy of it in: a new thing, not mine brought back.
  expect(
    theirs({ kind: "insert", parent: readScreen(page.text).body, index: 0, html: h3.trim() }),
  ).toBeNull();
  expect([sameThingsLine(new Set(["Ana"])), sameThingsLine(new Set(["Ana", "Cy"]))]).toEqual([
    "You and Ana changed the same things, and theirs stand.",
    "You and others changed the same things, and theirs stand.",
  ]);
});

// witness: apps/web/src/components/zerops/designs/people/ownWork.ts |         if (!one.deleted && one.made && step.ops.some((op) => op.op === "undo")) { →         if (false) {
it("PPL-WORKTAKENBACK: A box I drew and took back is mine as deleted: somebody's change that brings it back under its own id tells me so, by its name; breaks: an agent writes my taken-back box back onto the page and I am told nothing", () => {
  const PAGE = `<title>Home</title>\n<body class="relative">\n  <h1>Hello</h1>\n</body>\n`;
  const ids = idsOf(PAGE, "c0");
  const box = '<div data-name="k0" class="absolute left-[300px] size-16"></div>';
  const told = (text: string, ids: ReadonlyMap<number, string>, revision: string): DesignText => ({
    file: HOME,
    revision,
    text,
    ids: [...ids.values()],
  });
  const work = ownWork();
  const drawn = fileNow(HOME, { text: PAGE, ids }, [
    {
      seat: "juno.a",
      clock: 1,
      file: HOME,
      ops: [{ op: "insert", id: "s:juno.a:1:0", parent: "body", after: "c:c0:0", html: box }],
    },
  ]).file!;
  work.stepped(
    HOME,
    {
      key: "juno.a:1",
      ops: [{ op: "insert", id: "s:juno.a:1:0", parent: "body", after: "c:c0:0", html: box }],
    },
    told(drawn.text, drawn.ids, "r1"),
    MINUTE,
  );
  // My undo of it: the page as it was.
  work.stepped(
    HOME,
    { key: "juno.a:2", ops: [{ op: "undo", of: { seat: "juno.a", clock: 1 } }] },
    told(PAGE, ids, "r2"),
    MINUTE,
  );
  // Somebody's change brings it back under its own id.
  const taken = work.changedBy(HOME, PAGE, told(drawn.text, drawn.ids, "r3"), 2 * MINUTE);
  expect(taken?.broughtBack).toEqual(["k0"]);
});

// witness: apps/web/src/components/zerops/designs/people/ownWork.ts |         taking.size > 0 || (gone.size > 0 && (kept === null || !brings(kept.text))) →         gone.size > 0 && (kept === null || !brings(kept.text))
it("PPL-WORKDELETEAGAIN: What I had deleted, a box I drew and took back or a line of the page, that an agent's write brings back under its own id is mine to delete again with one press: its way back deletes that thing by its id on the page as it stands, and keeps the line the agent wrote beside it; breaks: I read that Juno brought my box back and find no Delete it", () => {
  const PAGE = `<title>Home</title>\n<body class="relative">\n  <h1>Hello</h1>\n  <p>Autumn menu</p>\n</body>\n`;
  const ids = idsOf(PAGE, "c0");
  const [heading, line] = [...ids.values()];
  const box = '<div data-name="k0" class="absolute left-[300px] size-16"></div>';
  const draw = {
    op: "insert",
    id: "s:juno.a:1:0",
    parent: "body",
    after: line!,
    html: box,
  } as const;
  const shown = (text: { text: string; ids: ReadonlyMap<number, string> }, revision: string) => ({
    file: HOME,
    revision,
    text: text.text,
    ids: [...text.ids.values()],
  });
  /** My steps on the page as my canvas takes them, then the agent's write of `written`. */
  const wayBack = (
    mine: ReadonlyArray<ReadonlyArray<Op>>,
    written: { text: string; ids: ReadonlyMap<number, string> },
  ) => {
    const work = ownWork();
    let now = { text: PAGE, ids };
    const steps = mine.map((ops, at) => ({ seat: "juno.a", clock: at + 1, file: HOME, ops }));
    mine.forEach((ops, at) => {
      const next = fileNow(HOME, { text: PAGE, ids }, steps.slice(0, at + 1)).file!;
      work.changed(HOME, now.text, next.text, MINUTE);
      work.stepped(HOME, { key: `juno.a:${at + 1}`, ops }, shown(next, `r${at}`), MINUTE);
      now = next;
    });
    // The agent's own line beside it.
    const its = fileNow(HOME, written, [
      {
        seat: "juno.m",
        clock: 1,
        file: HOME,
        ops: [
          { op: "insert", id: "s:juno.m:1:0", parent: "body", after: null, html: "<p>Memory</p>" },
        ],
      },
    ]).file!;
    const taken = work.changedBy(HOME, now.text, shown(its, "r9"), 2 * MINUTE);
    const back = applyOps(HOME, its.text, its.ids, taken?.ops ?? []).text;
    return { brought: taken?.broughtBack, backable: taken?.backable, back };
  };
  const drawn = fileNow(HOME, { text: PAGE, ids }, [
    { seat: "juno.a", clock: 1, file: HOME, ops: [draw] },
  ]).file!;
  const boxBack = wayBack([[draw], [{ op: "undo", of: { seat: "juno.a", clock: 1 } }]], drawn);
  expect([boxBack.brought, boxBack.backable]).toEqual([["k0"], true]);
  expect([boxBack.back.includes("k0"), boxBack.back.includes("Memory")]).toEqual([false, true]);
  const cut = {
    op: "delete",
    id: line!,
    was: "<p>Autumn menu</p>",
    ids: [line!],
    parent: "body",
    after: heading!,
  } as const;
  const lineBack = wayBack([[cut]], { text: PAGE, ids });
  expect([lineBack.brought, lineBack.backable]).toEqual([["Autumn menu"], true]);
  expect([lineBack.back.includes("Autumn menu"), lineBack.back.includes("Memory")]).toEqual([
    false,
    true,
  ]);
});

// witness: apps/web/src/components/zerops/designs/people/ownWork.ts | if (!holds(one.step)) continue; → void holds;
it("PPL-WORKONWAY: Somebody's change made before mine reached the Mate takes nothing of mine, though it lacks what I did: a recolour, a drawn box, a deletion and words alike; once the Mate holds mine, a change that keeps it says nothing and one that sets it otherwise says so; breaks: Ben reads that Ana changed the heading he just recoloured, though she never touched it", () => {
  const PAGE = `<title>Home</title>\n<body class="relative">\n  <h1 data-name="h1" class="bg-[#336699]">h1</h1>\n  <h5 data-name="h5">Words <b>bold</b> here</h5>\n  <div data-name="h3" class="size-10"></div>\n</body>\n`;
  const ids = idsOf(PAGE, "c0");
  const tree = readScreen(PAGE);
  const of = (name: string) =>
    [...tree.nodes.values()].find((one) => one.attributes.get("data-name") === name)!.id;
  const text = (at: { text: string; ids: ReadonlyMap<number, string> }, n: number): DesignText => ({
    file: HOME,
    revision: `r${String(n)}`,
    text: at.text,
    ids: [...at.ids.values()],
  });
  const base = { text: PAGE, ids };
  const mineEdits: ReadonlyArray<Parameters<typeof editOps>[1]> = [
    { kind: "style", nodes: [of("h1")], set: { "background-color": "#7fffff" } },
    {
      kind: "insert",
      parent: tree.body,
      index: 3,
      html: `<div data-name="k0" class="size-4"></div>`,
    },
    { kind: "remove", nodes: [of("h3")] },
    { kind: "words", node: of("h1"), runs: ["Hello"] },
  ];
  // Ana takes the bold word out of h5, on the page as it stood before any of mine.
  const hers = editOps(
    base,
    { kind: "remove", nodes: [of("h5")] },
    { seat: "juno.b", clock: 9 },
    () => null,
  );
  if ("apart" in hers) throw new Error("the page's ids are apart");
  const said = mineEdits.map((edit) => {
    const work = ownWork();
    const ops = editOps(base, edit, { seat: "mira.a", clock: 1 }, () => null);
    if ("apart" in ops) throw new Error("the page's ids are apart");
    const step = { seat: "mira.a", clock: 1, file: HOME, ops };
    work.stepped(
      HOME,
      { key: "mira.a:1", ops },
      text(fileNow(HOME, base, [step]).file!, 1),
      MINUTE,
    );
    const theirs = text(
      fileNow(HOME, base, [{ seat: "juno.b", clock: 9, file: HOME, ops: hers }]).file!,
      2,
    );
    // Hers, made before mine reached the Mate: it lacks mine and takes nothing of it.
    const before = work.changedBy(HOME, PAGE, theirs, 2 * MINUTE, () => false);
    // Hers again, as the Mate tells it once it holds mine: mine stands as I left it.
    const both = text(
      fileNow(HOME, base, [step, { seat: "juno.b", clock: 9, file: HOME, ops: hers }]).file!,
      3,
    );
    const after = work.changedBy(HOME, theirs.text, both, 2 * MINUTE, () => true);
    return [before, after];
  });
  expect(said).toEqual(mineEdits.map(() => [null, null]));
});

// witness: apps/web/src/components/zerops/designs/people/ownWork.ts | if (op.op === "make") for (const id of present?.keys() ?? []) thingOf(id).made = true; → if (op.op === "make") void present;
it("PPL-WORKNEWPAGE: What I bring with a new page is mine: somebody deleting a thing on it tells me once, by its name, and I can bring it back; my own undo of the page says nothing; breaks: Ana adds a page, Ben deletes its heading, and Ana is told nothing and cannot bring it back", () => {
  const PAGE = `<title>Offer</title>\n<body class="relative">\n  <h1 data-name="Title">Spring offer</h1>\n  <p data-name="Price">From 9</p>\n</body>\n`;
  const FILE = "offer--7f3k.html";
  const made = fileOps(FILE, null, PAGE, { seat: "juno.a", clock: 1 });
  const step = { seat: "juno.a", clock: 1, file: FILE, ops: made };
  const page = fileNow(FILE, null, [step]).file!;
  const shown: DesignText = {
    file: FILE,
    revision: "r1",
    text: page.text,
    ids: [...page.ids.values()],
  };
  const work = ownWork();
  work.changed(FILE, null, page.text, MINUTE);
  work.stepped(FILE, { key: "juno.a:1", ops: made }, shown, MINUTE);
  const title = [...readScreen(page.text).nodes.values()].find((one) => one.tag === "h1")!.id;
  const ids = new Map(page.ids);
  const gone = editOps(
    { text: page.text, ids },
    { kind: "remove", nodes: [title] },
    { seat: "mira.b", clock: 2 },
    () => null,
  );
  if ("apart" in gone) throw new Error("the page's ids are apart");
  const after = fileNow(FILE, page, [{ seat: "mira.b", clock: 2, file: FILE, ops: gone }]).file!;
  const told = work.changedBy(
    FILE,
    page.text,
    { file: FILE, revision: "r2", text: after.text, ids: [...after.ids.values()] },
    2 * MINUTE,
  );
  expect(
    told && [
      told.deleted.map(({ label }) => label),
      told.backable,
      told.mine.includes("Spring offer"),
    ],
  ).toEqual([["Title"], true, true]);
  // My own undo of the page takes it all away, and nothing of it is mine to be told of.
  const quiet = ownWork();
  quiet.stepped(FILE, { key: "juno.a:1", ops: made }, shown, MINUTE);
  quiet.stepped(FILE, { key: "juno.a:2", ops: [] }, undefined, MINUTE);
  expect(
    quiet.changedBy(
      FILE,
      page.text,
      { file: FILE, revision: "r2", text: after.text, ids: [...after.ids.values()] },
      2 * MINUTE,
    ),
  ).toBeNull();
});

// witness: apps/web/src/components/zerops/designs/people/ownWork.ts | else if (op.op === "runs") typedNow.add(thingOf(op.id)); → else if (op.op === "runs") void typedNow;
it("PPL-WORKTYPED: Words I typed into a line, its bold word among them, are mine: another taking the line away, or the group it stands in, tells me once, by the line, and brings it back with my words; my own undo of the typing, or a line only opened, is not mine; breaks: Ben types into a line, Ana deletes it, and he is told nothing and his words are nowhere", () => {
  const PAGE = `<title>Home</title>\n<body>\n  <section data-name="Group">\n    <p data-name="r1">Words <b>bold</b> here</p>\n  </section>\n  <p data-name="r2">Other</p>\n</body>\n`;
  const ids = idsOf(PAGE, "c0");
  const tree = readScreen(PAGE);
  const of = (name: string) =>
    [...tree.nodes.values()].find((one) => one.attributes.get("data-name") === name)!.id;
  const bold = [...tree.nodes.values()].find((one) => one.tag === "b")!.id;
  const shown = (
    at: { text: string; ids: ReadonlyMap<number, string> },
    n: number,
  ): DesignText => ({
    file: HOME,
    revision: `r${String(n)}`,
    text: at.text,
    ids: [...at.ids.values()],
  });
  const base = { text: PAGE, ids };
  const typed = editOps(
    base,
    {
      kind: "words",
      node: of("r1"),
      runs: ["Words ", { node: bold, runs: ["bold"] }, " here, typed"],
    },
    { seat: "mira.a", clock: 1 },
    () => null,
  );
  if ("apart" in typed) throw new Error("the page's ids are apart");
  const mine = { seat: "mira.a", clock: 1, file: HOME, ops: typed };
  const withMine = fileNow(HOME, base, [mine]).file!;
  /** What Ana's change on the page holding his words says to Ben. */
  const told = (work: ReturnType<typeof ownWork>, edit: Parameters<typeof editOps>[1]) => {
    const hers = editOps(withMine, edit, { seat: "juno.b", clock: 2 }, () => null);
    if ("apart" in hers) throw new Error("the page's ids are apart");
    const after = fileNow(HOME, withMine, [
      { seat: "juno.b", clock: 2, file: HOME, ops: hers },
    ]).file!;
    const taken = work.changedBy(HOME, withMine.text, shown(after, 2), 2 * MINUTE);
    return (
      taken && [
        taken.deleted.map(({ label }) => label),
        taken.backable,
        taken.mine.includes("here, typed"),
      ]
    );
  };
  const typing = () => {
    const work = ownWork();
    work.changed(HOME, PAGE, withMine.text, MINUTE);
    work.stepped(HOME, { key: "mira.a:1", ops: typed }, shown(withMine, 1), MINUTE);
    return work;
  };
  expect([
    told(typing(), { kind: "remove", nodes: [of("r1")] }),
    told(typing(), { kind: "remove", nodes: [of("Group")] }),
  ]).toEqual([
    [["r1"], true, true],
    [["r1"], true, true],
  ]);
  // His own undo of the typing: the line reads as before, nothing of it his.
  const undone = typing();
  undone.stepped(HOME, { key: "mira.a:2", ops: [] }, shown(base, 3), MINUTE);
  expect(told(undone, { kind: "remove", nodes: [of("r1")] })).toBeNull();
  // A line only opened and closed: no op, nothing his.
  const opened = editOps(
    base,
    { kind: "words", node: of("r1"), runs: ["Words ", { node: bold, runs: ["bold"] }, " here"] },
    { seat: "mira.a", clock: 1 },
    () => null,
  );
  expect(opened).toEqual([]);
});

// witness: apps/web/src/components/zerops/designs/people/ownWork.ts | ...[...declarations(one.attributes.get("style"))].flatMap(([prop, value]) => [ → ...[...declarations(undefined)].flatMap(([prop, value]) => [
it("PPL-WORKINLINE: A look I set lately is mine to be told of whatever way the page writes it, a class or an inline declaration: Ben's recolour written as `style=\"color: …\"` and his title, both lost to Ana's page told whole, are offered, and neither is where her page keeps them; breaks: his recolour goes in silence while his title is offered", () => {
  const PAGE = `<title>Invite</title>\n<body>\n  <h1>The calendar</h1>\n  <p>Low tide</p>\n</body>\n`;
  const ids = [...idsOf(PAGE, "c0").values()];
  const idText = (text: string, ids: ReadonlyArray<string>) => ({
    text,
    ids: new Map(ids.map((id, at) => [at, id] as const)),
  });
  const of = (text: string, tag: string) =>
    [...readScreen(text).nodes.values()].find((one) => one.tag === tag)!.id;
  /** Ben's look on the heading, then a page told whole by Ana: what is offered back to him. */
  const lostTo = (edit: Parameters<typeof editOps>[1], hers: (text: string) => string) => {
    const work = ownWork();
    const ops = editOps(idText(PAGE, ids), edit, { seat: "mira.b", clock: 1 }, () => null);
    if ("apart" in ops) throw new Error("the page's ids are apart");
    const his = fileNow(HOME, idText(PAGE, ids), [
      { seat: "mira.b", clock: 1, file: HOME, ops },
    ]).file!;
    const shown: DesignText = {
      file: HOME,
      revision: "r1",
      text: his.text,
      ids: [...his.ids.values()],
    };
    work.stepped(HOME, { key: "mira.b:1", ops }, shown, MINUTE);
    const told: DesignText = { file: HOME, revision: "r2", text: hers(his.text), ids: shown.ids };
    return work.changedBy(HOME, his.text, told, 2 * MINUTE)?.met.map(({ of }) => of) ?? [];
  };
  const colour = { kind: "style", nodes: [of(PAGE, "h1")], set: { color: "#e11d48" } } as const;
  const title = {
    kind: "attribute",
    nodes: [of(PAGE, "h1")],
    name: "title",
    value: "Weekends",
  } as const;
  const withoutHis = (text: string) =>
    text.replace(/<h1[^>]*>/u, "<h1>").replace("Low tide", "High tide");
  const keepingHis = (text: string) => text.replace("Low tide", "High tide");
  expect(lostTo(colour, withoutHis)).toEqual(["look"]);
  expect(lostTo(title, withoutHis)).toEqual(["look"]);
  expect(lostTo(colour, keepingHis)).toEqual([]);
  expect(lostTo(title, keepingHis)).toEqual([]);
});

const named = mateNamedFiles();

// witness: apps/web/src/components/zerops/designs/designSession.ts | if (lost !== null && !asked && (others.length > 0 || anew || nameless)) → if (lost !== null && !asked && (others.length > 0 || anew))
it("PPL-WORKWHOSE: Another person's, another Mate's or my own Mate's agent's change takes my work, named by the hand the Mate tells, whether I asked for it or not; a change or a page's going the Mate names no hand for (its agent's, a hand outside the canvas, one read after a time away) is offered with no author, never said as the agent's or the Mate's: not my own from my other Mate, not a person's change the Mate names nobody for, not an earlier state brought back, which is said whole; breaks: my own Mate's agent rewrites the heading I typed and I read nothing and cannot bring it back, a colleague's or my own hand outside is blamed on the agent, or my own quick changes come back as someone's", async () => {
  const source = (text: string, told: Partial<DesignText> = {}): DesignSource => ({
    path: "app/design/invite",
    state: "live",
    files: new Map([[HOME, { ...named(HOME, text), ...told }]]),
    assets: new Map(),
    mayEdit: true,
    order: { seat: "juno", clock: 0 },
    hands: [],
    // The Mate holds each step written, as it answers.
    write: async (edits) => ({
      kind: "written",
      files: edits.map((edit) => named(edit.file, edit.text ?? "")),
      took: edits.flatMap((edit) => (edit.steps ?? []).map(({ seat, clock }) => ({ seat, clock }))),
      version: 1,
    }),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const person = (id: string, name: string) => ({ kind: "person" as const, id, name });
  const takenAfter = async (told: Partial<DesignText>) => {
    const store = createDesignSession(source(start));
    store.getState().sync(source(start));
    store.getState().setPerson("Ben", "ben");
    const heading = [...readScreen(start).nodes.values()].find((node) => node.tag === "h1")!.id;
    store
      .getState()
      .edit(HOME, { kind: "attribute", nodes: [heading], name: "title", value: "Ben weekends" });
    for (let tick = 0; tick < 5; tick += 1) await Promise.resolve();
    // The Mate tells the person's own write back, then the other's change over it.
    store.getState().sync(source(store.getState().files.get(HOME)!.text, { by: "person" }));
    store.getState().sync(source(page("Ana evenings", zine, hours), told));
    return store;
  };
  const takenBy = async (told: Partial<DesignText>) =>
    (await takenAfter(told)).getState().taken.map(({ who }) => who.map(({ name }) => name));
  expect(await takenBy({ by: "project", who: [person("ana", "Ana")] })).toEqual([["Ana"]]);
  expect(await takenBy({ by: "person" })).toEqual([]);
  expect(await takenBy({ by: "project", who: [person("ben", "Ben")] })).toEqual([]);
  // Found on disk, nobody's through the Mate: offered, with no author.
  const nameless = (await takenAfter({})).getState().taken;
  expect(nameless.map(({ who }) => who)).toEqual([[]]);
  expect(nameless.some((one) => "agent" in one)).toBe(false);
  // The page gone, the read naming no hand (as one read anew after a time away holds no
  // removal): offered, with no author.
  const store = createDesignSession(source(start));
  store.getState().sync(source(start));
  store.getState().setPerson("Ben", "ben");
  const heading = [...readScreen(start).nodes.values()].find((node) => node.tag === "h1")!.id;
  store.getState().edit(HOME, { kind: "attribute", nodes: [heading], name: "title", value: "Hi" });
  for (let tick = 0; tick < 5; tick += 1) await Promise.resolve();
  store.getState().sync(source(store.getState().files.get(HOME)!.text, { by: "person" }));
  store.getState().sync({ ...source(start), files: new Map() });
  expect(store.getState().taken.map(({ file, who }) => [file, who])).toEqual([[HOME, []]]);
  expect(store.getState().taken.some((one) => "agent" in one)).toBe(false);
  const back = "2026-12-23T10:00:00.000Z";
  expect(await takenBy({ by: "project", who: [person("ana", "Ana")], back })).toEqual([]);
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | ...(anew ? (next.removedBy?.get(file)?.who ?? []) : hand === null ? saved : []), → ...(anew ? (next.removedBy?.get(file)?.who ?? []) : saved),
it("PPL-WORKNAMED: My own Mate's agent's write that takes my work, which the Mate names as its own beside the conversation that wrote it, is said by that conversation's hand where one stands here, else by the Mate, never by another conversation's hand; breaks: a crewmate's write over my heading is said as Juno's and Fern's at once, or Fern's work is blamed for a write of the Mate's after its turn", async () => {
  const JUNO = { kind: "mate" as const, id: "id-Juno", name: "Juno" };
  const hand = (conversation: string, name: string, screen: string): DesignHand => ({
    id: conversation,
    name,
    face: "coral",
    screen,
    looking: false,
    words: null,
    by: "crewmate",
    of: null,
    copy: false,
    writing: true,
    waiting: false,
    conversation,
    alone: null,
  });
  const source = (
    text: string,
    hands: ReadonlyArray<DesignHand>,
    told: Partial<DesignText> = {},
  ): DesignSource => ({
    path: "app/design/invite",
    state: "live",
    files: new Map([[HOME, { ...named(HOME, text), ...told }]]),
    assets: new Map(),
    mayEdit: true,
    order: { seat: "juno", clock: 0 },
    hands,
    write: async (edits) => ({
      kind: "written",
      files: edits.map((edit) => named(edit.file, edit.text ?? "")),
      took: edits.flatMap((edit) => (edit.steps ?? []).map(({ seat, clock }) => ({ seat, clock }))),
      version: 1,
    }),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const takenBy = async (hands: ReadonlyArray<DesignHand>) => {
    const store = createDesignSession(source(start, []));
    store.getState().sync(source(start, []));
    store.getState().setPerson("Ben", "ben");
    const heading = [...readScreen(start).nodes.values()].find((node) => node.tag === "h1")!.id;
    store
      .getState()
      .edit(HOME, { kind: "attribute", nodes: [heading], name: "title", value: "Ben weekends" });
    for (let tick = 0; tick < 5; tick += 1) await Promise.resolve();
    store.getState().sync(source(store.getState().files.get(HOME)!.text, [], { by: "person" }));
    store
      .getState()
      .sync(source(page("Ana evenings", zine, hours), hands, { who: [JUNO], conversation: "c1" }));
    return store.getState().taken.map(({ who }) => who.map(({ name }) => name));
  };
  expect(await takenBy([])).toEqual([["Juno"]]);
  expect(await takenBy([hand("c1", "Fern", HOME)])).toEqual([["Fern"]]);
  expect(await takenBy([hand("c2", "Jade", HOME)])).toEqual([["Juno"]]);
});

// witness: apps/web/src/components/zerops/designs/people/ownWork.ts | else if (op.op === "runs") typedNow.add(thingOf(op.id)); → else if (op.op === "runs") void typedNow;
it("PPL-WORKTYPEDBACK: Ben types into a line, nothing saved yet, Ana deletes it: one line is said, the Mate's, with the canvas's press, and pressing it puts the line back with his words; breaks: he reads the Mate's note with no press and his words are in no save", async () => {
  const PAGE = `<title>Home</title>\n<body>\n  <p data-name="r1">Words <b>bold</b> here</p>\n  <p data-name="r2">Other</p>\n</body>\n`;
  const ids = [...idsOf(PAGE, "c0").values()];
  let mate: DesignText = { file: HOME, revision: "r0", text: PAGE, ids };
  const source = (file: DesignText): DesignSource => ({
    path: "app/design/invite",
    state: "live",
    files: new Map([[HOME, file]]),
    assets: new Map(),
    mayEdit: true,
    order: { seat: "mira", clock: 0 },
    hands: [],
    write: async (edits) => {
      const steps = edits.flatMap((edit) =>
        (edit.steps ?? []).map((one) => ({ ...one, file: edit.file })),
      );
      const now = fileNow(
        HOME,
        { text: mate.text, ids: new Map(mate.ids!.map((id, at) => [at, id] as const)) },
        steps,
      ).file!;
      mate = {
        file: HOME,
        revision: `m${String(steps.length)}`,
        text: now.text,
        ids: [...now.ids.values()],
      };
      return {
        kind: "written",
        files: [mate],
        took: steps.map(({ seat, clock }) => ({ seat, clock })),
        version: 1,
      };
    },
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const store = createDesignSession(source(mate));
  store.getState().sync(source(mate));
  store.getState().setPerson("Ben", "ben");
  const tree = readScreen(PAGE);
  const line = [...tree.nodes.values()].find((one) => one.attributes.get("data-name") === "r1")!.id;
  const bold = [...tree.nodes.values()].find((one) => one.tag === "b")!.id;
  store.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [
        {
          kind: "words",
          node: line,
          runs: ["Words ", { node: bold, runs: ["bold"] }, " here, typed by Ben"],
        },
      ],
    },
    typing: 1,
  });
  for (let tick = 0; tick < 6; tick += 1) await Promise.resolve();
  // Ana deletes the line before any save: the Mate's file without it, her hand named.
  const held = { text: mate.text, ids: new Map(mate.ids!.map((id, at) => [at, id] as const)) };
  const r1 = [...readScreen(mate.text).nodes.values()].find(
    (one) => one.attributes.get("data-name") === "r1",
  )!.id;
  const hers = editOps(
    held,
    { kind: "remove", nodes: [r1] },
    { seat: "juno", clock: 9 },
    () => null,
  );
  if ("apart" in hers) throw new Error("the page's ids are apart");
  const after = fileNow(HOME, held, [{ seat: "juno", clock: 9, file: HOME, ops: hers }]).file!;
  store.getState().sync(
    source({
      file: HOME,
      revision: "a1",
      text: after.text,
      ids: [...after.ids.values()],
      by: "project",
      who: [{ kind: "person", id: "ana", name: "Ana" }],
    }),
  );
  const [taken] = store.getState().taken;
  expect(taken).toBeDefined();
  const words = takenWords(
    { ...taken!, deleted: taken!.deleted.map(({ label }) => label) },
    () => "Home",
    "Ana",
  )!;
  // The Mate's note of it, naming the line by its id, and what the canvas holds: one line, with
  // its press.
  const id = held.ids.get(elementOrder(readScreen(mate.text)).indexOf(r1))!;
  expect(
    fileSaid({
      mate: [
        {
          file: HOME,
          of: "words",
          label: "r1",
          kind: "gone",
          id,
          who: [{ kind: "person", id: "ana", name: "Ana" }],
          lost: [{ kind: "person", id: "ben", name: "Ben" }],
        },
      ],
      canvas: null,
      back: { ids: taken!.deleted.map((one) => one.id), backable: taken!.backable },
    }),
  ).toEqual([{ of: "mate", press: true }]);
  const { file, theirs, mine } = taken!;
  store.getState().offerBack({ ...words, change: { file, theirs, mine } });
  const offer = store.getState().offers.at(-1)!;
  store.getState().answerOffer(offer.id, true);
  expect(store.getState().files.get(HOME)?.text).toContain("Words <b>bold</b> here, typed by Ben");
});

// witness: apps/web/src/components/zerops/designs/designSession.ts |           const saved = (text === undefined ? next.removedBy?.get(file)?.who : text.who) ?? []; →           const saved = text?.who ?? [];
it("PPL-WORKPAGEGONE: Ana deleting the whole page Ben worked on lately takes his work, named by the hand the Mate says took the page away, once, also when her save follows, and so does a removal the Mate names no hand for, with no author; his own deletion from his other tab says nothing; breaks: Ben's canvas stands empty and he reads nothing of who took his page", async () => {
  const ABOUT = "about.html";
  const about = page("About us", hours);
  const person = (id: string, name: string, mate?: string) => ({
    kind: "person" as const,
    id,
    name,
    ...(mate === undefined ? {} : { mate }),
  });
  const source = (
    files: ReadonlyArray<DesignText>,
    removedBy?: DesignSource["removedBy"],
  ): DesignSource => ({
    path: "app/design/invite",
    state: "live",
    files: new Map(files.map((file) => [file.file, file])),
    ...(removedBy === undefined ? {} : { removedBy }),
    assets: new Map(),
    mayEdit: true,
    order: { seat: "juno", clock: 0 },
    hands: [],
    write: async (edits) => ({
      kind: "written",
      files: edits.map((edit) => named(edit.file, edit.text ?? "")),
      took: edits.flatMap((edit) => (edit.steps ?? []).map(({ seat, clock }) => ({ seat, clock }))),
      version: 1,
    }),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const takenBy = async (who: NonNullable<DesignText["who"]> | null) => {
    const store = createDesignSession(source([named(HOME, start), named(ABOUT, about)]));
    store.getState().sync(source([named(HOME, start), named(ABOUT, about)]));
    store.getState().setPerson("Ben", "ben");
    const heading = [...readScreen(start).nodes.values()].find((node) => node.tag === "h1")!.id;
    store
      .getState()
      .edit(HOME, { kind: "attribute", nodes: [heading], name: "title", value: "Ben weekends" });
    for (let tick = 0; tick < 5; tick += 1) await Promise.resolve();
    const mine = { ...named(HOME, store.getState().files.get(HOME)!.text), by: "person" as const };
    store.getState().sync(source([mine, named(ABOUT, about)]));
    // Home taken away, its hand as the Mate says it; then her save, with another page changed.
    const removedBy = new Map(who === null ? [] : [[HOME, { by: "project" as const, who }]]);
    store.getState().sync(source([named(ABOUT, about)], removedBy));
    const told = store.getState().taken;
    const live = told.map((one) => [one.file, one.who.map(({ name }) => name)]);
    const saved = {
      ...named(ABOUT, page("About us", zine)),
      by: "project" as const,
      who: who ?? [],
    };
    store.getState().sync(source([saved], removedBy));
    // Told again is a new list; the same one is nothing new.
    return [live, store.getState().taken === told ? "once" : store.getState().taken];
  };
  expect(await takenBy([person("ana", "Ana")])).toEqual([[[HOME, ["Ana"]]], "once"]);
  expect(await takenBy([person("ben", "Ben", "juno")])).toEqual([[], "once"]);
  expect(await takenBy(null)).toEqual([[[HOME, []]], "once"]);
});

// witness: apps/web/src/components/zerops/designs/designSession.ts |             anew ? null : (text ?? null), →             text ?? null,
it("PPL-WORKANEW: Ana deleting the page Ben worked on lately and a new page made under its name, heard in one read, is his page gone: he is offered it back, by the hand the Mate says took it, or by nobody named where the Mate no longer says; breaks: Ben reads only that his heading was taken away, with no way to bring his page back", async () => {
  const takenBy = async (who: NonNullable<DesignText["who"]> | null) => {
    const told = mateNamedFiles();
    const source = (home: DesignText, removedBy?: DesignSource["removedBy"]): DesignSource => ({
      path: "app/design/invite",
      state: "live",
      files: new Map([[HOME, home]]),
      ...(removedBy === undefined ? {} : { removedBy }),
      assets: new Map(),
      mayEdit: true,
      order: { seat: "juno", clock: 0 },
      hands: [],
      write: async (edits) => ({
        kind: "written",
        files: edits.map((edit) => told(edit.file, edit.text ?? "")),
        took: edits.flatMap((edit) =>
          (edit.steps ?? []).map(({ seat, clock }) => ({ seat, clock })),
        ),
        version: 1,
      }),
      putAsset: () => Promise.reject(new Error("no pictures here")),
    });
    const store = createDesignSession(source(told(HOME, start)));
    store.getState().sync(source(told(HOME, start)));
    store.getState().setPerson("Ben", "ben");
    const heading = [...readScreen(start).nodes.values()].find((node) => node.tag === "h1")!.id;
    store
      .getState()
      .edit(HOME, { kind: "attribute", nodes: [heading], name: "title", value: "Ben weekends" });
    for (let tick = 0; tick < 5; tick += 1) await Promise.resolve();
    const mine = { ...told(HOME, store.getState().files.get(HOME)!.text), by: "person" as const };
    store.getState().sync(source(mine));
    // The agent's page under the name: another make, none of its elements Ben's page's.
    const agents = { ...mateNamedFiles()(HOME, page("Opening soon")), by: "project" as const };
    const removedBy = new Map(who === null ? [] : [[HOME, { by: "project" as const, who }]]);
    store.getState().sync(source(agents, removedBy));
    return store
      .getState()
      .taken.map((one) => [one.file, one.theirs, one.who.map(({ name }) => name)]);
  };
  expect(await takenBy([{ kind: "person", id: "ana", name: "Ana" }])).toEqual([
    [HOME, "", ["Ana"]],
  ]);
  expect(await takenBy(null)).toEqual([[HOME, "", []]]);
});

// witness: apps/web/src/components/zerops/designs/people/ownWork.ts |           ? putBack(file, after, gone, taking) →           ? null
it("PPL-WORKWHOLEBACK: What an agent's whole rewrite of a page took of mine comes back at a press as the elements they were, under their own ids, all at once in their old order, one inside another of mine inside it, where they stood or at the page's end where their place went; where the rewrite keeps the page's own lines, the way back is what it always was; breaks: Ana is told the agent deleted her box and has no way to bring it back", () => {
  const SKELETON = `<title>Book</title>\n<body>\n  <section data-name="Day"><h2>Day</h2></section>\n  <section data-name="Hours"><h2>Hours</h2></section>\n</body>\n`;
  let page: DesignText = {
    file: HOME,
    revision: "r0",
    text: SKELETON,
    ids: [...idsOf(SKELETON, "c0").values()],
  };
  const work = ownWork();
  let clock = 0;
  const idText = () => ({
    text: page.text,
    ids: new Map(page.ids!.map((id, at) => [at, id] as const)),
  });
  const node = (name: string) =>
    [...readScreen(page.text).nodes.values()].find(
      (one) => one.attributes.get("data-name") === name,
    )!.id;
  /** A step of Ana's, as her canvas makes and holds it. */
  const mine = (edit: Parameters<typeof editOps>[1]) => {
    clock += 1;
    const before = page.text;
    const ops = editOps(idText(), edit, { seat: "juno.a", clock }, () => null);
    if ("apart" in ops) throw new Error("the page's ids are apart");
    const next = fileNow(HOME, idText(), [{ seat: "juno.a", clock, file: HOME, ops }]).file!;
    page = {
      file: HOME,
      revision: `r${String(clock)}`,
      text: next.text,
      ids: [...next.ids.values()],
    };
    work.changed(HOME, before, page.text, MINUTE);
    work.stepped(HOME, { key: `juno.a:${String(clock)}`, ops }, page, MINUTE);
  };
  /** The agent writes the page whole: what that takes of hers, and what a press would put back. */
  const agentWrites = (text: string) => {
    clock += 1;
    const ops = fileOps(HOME, idText(), text, { seat: "juno", clock });
    const before = page.text;
    const next = fileNow(HOME, idText(), [{ seat: "juno", clock, file: HOME, ops }]).file!;
    page = {
      file: HOME,
      revision: `r${String(clock)}`,
      text: next.text,
      ids: [...next.ids.values()],
    };
    return work.changedBy(HOME, before, page, 2 * MINUTE);
  };
  const day = node("Day");
  mine({
    kind: "insert",
    parent: day,
    index: 1,
    html: `<div data-name="note" class="p-4"><p data-name="inner">Ana's note</p></div>`,
  });
  mine({
    kind: "insert",
    parent: readScreen(page.text).body,
    index: 2,
    html: `<div data-name="box" class="absolute left-[40px] top-[300px] p-4">Ana14 box</div>`,
  });
  const herIds = page.ids!.filter((id) => id.startsWith("s:juno.a:"));
  // The generator writes the page whole: nothing of the old page's lines left to join on.
  const rewrite = `<!doctype html>\n<title>Pick an hour</title>\n<body class="bg-paper">\n${Array.from({ length: 12 }, (_, at) => `  <section class="grid gap-4 px-${String(at)}"><h3>Hour ${String(at)}</h3><button>Book</button></section>\n`).join("")}</body>\n`;
  const taken = agentWrites(rewrite)!;
  expect(taken.deleted.map(({ label }) => label).toSorted()).toEqual(["box", "note"]);
  expect(taken.backable).toBe(true);
  // Under their own ids, the note whole with its line inside it, in their old order; the Day
  // section gone, both at the page's end.
  expect(taken.ops?.map((op) => (op.op === "restore" ? [op.id, op.ids, op.parent] : []))).toEqual([
    [herIds[0], herIds.slice(0, 2), "body"],
    [herIds[2], herIds.slice(2, 3), "body"],
  ]);
  const back = fileNow(HOME, idText(), [
    { seat: "juno.a", clock: 99, file: HOME, ops: taken.ops! },
  ]).file!;
  expect(back.text).toBe(taken.mine);
  expect(taken.mine.indexOf("Ana's note") < taken.mine.indexOf("Ana14 box")).toBe(true);
  expect(taken.mine.lastIndexOf("</section>") < taken.mine.indexOf("Ana's note")).toBe(true);
  expect(taken.mine).toContain(`class="absolute left-[40px] top-[300px] p-4"`);
  // Pressed at two seats: her things stand once.
  const twice = fileNow(HOME, idText(), [
    { seat: "juno.a", clock: 99, file: HOME, ops: taken.ops! },
    { seat: "mira.b", clock: 99, file: HOME, ops: taken.ops! },
  ]).file!;
  expect(twice.text).toBe(taken.mine);

  // Where the agent's write keeps the page's lines, the way back is the join of texts, as before.
  page = { file: HOME, revision: "s0", text: SKELETON, ids: [...idsOf(SKELETON, "c0").values()] };
  const joined = ownWork();
  const before = page.text;
  clock += 1;
  const ops = editOps(
    idText(),
    {
      kind: "insert",
      parent: readScreen(page.text).body,
      index: 2,
      html: `<p data-name="p">Ana's</p>`,
    },
    { seat: "juno.a", clock },
    () => null,
  );
  if ("apart" in ops) throw new Error("the page's ids are apart");
  page = {
    ...page,
    ...((next) => ({ text: next.text, ids: [...next.ids.values()] }))(
      fileNow(HOME, idText(), [{ seat: "juno.a", clock, file: HOME, ops }]).file!,
    ),
  };
  joined.changed(HOME, before, page.text, MINUTE);
  joined.stepped(HOME, { key: `juno.a:${String(clock)}`, ops }, page, MINUTE);
  const mineNow = page.text;
  const small = page.text
    .replace(`<p data-name="p">Ana's</p>\n`, "")
    .replace("<h2>Hours</h2>", "<h2>Open hours</h2>");
  clock += 1;
  const agentOps = fileOps(HOME, idText(), small, { seat: "juno", clock });
  const next = fileNow(HOME, idText(), [{ seat: "juno", clock, file: HOME, ops: agentOps }]).file!;
  const kept = joined.changedBy(
    HOME,
    mineNow,
    { file: HOME, revision: "s2", text: next.text, ids: [...next.ids.values()] },
    2 * MINUTE,
  )!;
  expect(kept.ops).toBeUndefined();
  expect(kept.mine).toBe(joinFile(HOME, before, next.text, mineNow)!.text);
});
