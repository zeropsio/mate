import { expect, it } from "vite-plus/test";

import { applyEdit } from "./edit.ts";
import { editOps } from "./editOps.ts";
import type { ScreenEdit } from "./model.ts";
import { applyOps, idsOf, pageNow, undoOf, type OpStep } from "./ops.ts";
import { readScreen } from "./tree.ts";

const page = `<!doctype html><html><head><title>Home</title></head><body><h1 class="text-xl">Hi</h1><p>One</p><p>Two</p></body></html>`;
const ids = idsOf(page, "c0");
const node = (tag: string, nth = 0) =>
  [...readScreen(page).nodes.values()].filter((one) => one.tag === tag)[nth]!.id;
const step = { seat: "ana", clock: 7 };
/** The ops of an edit on a page whose ids line up. */
const opsOf = (...args: Parameters<typeof editOps>) => {
  const made = editOps(...args);
  if ("apart" in made) throw new Error("ids apart");
  return made;
};

// witness: packages/shared/src/design/editOps.ts | return { parent: idOf(parent), after: last === undefined ? null : idOf(last) }; → return { parent: idOf(parent), after: null };
it("DSG-EDIT-OPS: A person's edit said as ops on ids, applied by the ops' own rules to the page it was made on, gives the page the edit gives, for a property, a class, words, a piece put in, moved, copied and taken away; breaks: a step travels as ops that make another page on the other Mates than on the canvas that made it", () => {
  const edits: ReadonlyArray<ScreenEdit> = [
    { kind: "style", nodes: [node("h1")], set: { "font-weight": "700" } },
    { kind: "attribute", nodes: [node("h1")], name: "class", value: "text-xl underline" },
    { kind: "words", node: node("p"), runs: ["First"] },
    { kind: "insert", parent: readScreen(page).body, index: 2, html: "<hr>" },
    { kind: "move", nodes: [node("p", 1)], parent: readScreen(page).body, index: 0 },
    { kind: "duplicate", nodes: [node("p")] },
    { kind: "remove", nodes: [node("p", 1)] },
  ];
  for (const edit of edits) {
    const ops = opsOf({ text: page, ids }, edit, step, () => null);
    const byOps = applyOps("home.html", page, ids, ops).text;
    expect(byOps, edit.kind).toBe(applyEdit(page, edit, null)?.text);
  }
  expect(
    editOps(
      { text: page, ids },
      { kind: "move", nodes: [node("p", 1)], parent: readScreen(page).body, index: 0 },
      step,
      () => null,
    ),
  ).toEqual([
    {
      op: "move",
      id: "c:c0:2",
      from: { parent: "body", after: "c:c0:1" },
      parent: "body",
      after: null,
    },
  ]);
});

// witness: packages/shared/src/design/editOps.ts | if (page.ids.size !== order.length || order.some((_, at) => !page.ids.has(at))) → if (false)
it("DSG-EDIT-OPS-IDSAPART: A recolour on a page that has one id fewer than elements makes no op, and the answer says the ids are apart and how many of each; breaks: the colour lands on a neighbour, said to every Mate as that neighbour's", () => {
  const short = new Map([...ids].slice(0, -1));
  expect(
    editOps(
      { text: page, ids: short },
      { kind: "style", nodes: [node("h1")], set: { color: "#f00" } },
      step,
      () => null,
    ),
  ).toEqual({ apart: "ids", elements: 3, ids: 2 });
});

// witness: packages/shared/src/design/editOps.ts | ...outOf(from).map((node) => → ...[].map((node: NodeId) =>
it("DSG-EDIT-OPS-TYPEDAWAY: Ana types over a sentence and takes its bold word out, types on, saves, and takes both typings back: the sentence with its bold word is back; Ben's colour on the bold word meanwhile is told lost to Ana's deletion; breaks: from the save the bold word never comes back, its words gone with it", () => {
  const before = `<!doctype html><html><head><title>Home</title></head><body><p>Hello <b>bold</b> world</p></body></html>`;
  const known = idsOf(before, "c0");
  const tagged = (text: string, tag: string) =>
    [...readScreen(text).nodes.values()].find((one) => one.tag === tag)!.id;
  const typed = (text: string, ids: typeof known, clock: number, words: string) => ({
    seat: "ana",
    clock,
    file: "home.html",
    ops: opsOf(
      { text, ids },
      { kind: "words", node: tagged(text, "p"), runs: [words] },
      { seat: "ana", clock },
      () => null,
    ),
  });
  const first = typed(before, known, 1, "Hello world");
  const once = applyOps("home.html", before, known, first.ops);
  const second = typed(once.text, once.ids, 2, "Hello world again");
  const saved = pageNow("home.html", { text: before, ids: known }, [first, second]);
  expect(saved.text).toContain("<p>Hello world again</p>");
  const back = {
    seat: "ana",
    clock: 3,
    file: "home.html",
    ops: [
      { op: "undo" as const, of: { seat: "ana", clock: 2 } },
      { op: "undo" as const, of: { seat: "ana", clock: 1 } },
    ],
  };
  expect(
    pageNow("home.html", { text: saved.text, ids: saved.ids }, [first, second, back]).text,
  ).toBe(before);
  const colour = {
    seat: "ben",
    clock: 1,
    file: "home.html",
    ops: opsOf(
      { text: before, ids: known },
      { kind: "style", nodes: [tagged(before, "b")], set: { color: "#f00" } },
      { seat: "ben", clock: 1 },
      () => null,
    ),
  };
  const both = pageNow("home.html", { text: before, ids: known }, [first, colour]);
  expect(both.text).toContain("<p>Hello world</p>");
  expect(both.lost).toEqual(colour.ops);
});

// witness: packages/shared/src/design/editOps.ts | from: named(from) }, → from: [] },
it("DSG-EDIT-OPS-WORDS: Words typed over an element's words, with an inline element among them, said as ops whose `from` put back on the typed page gives the page it was typed on; breaks: taking back a typed sentence wipes the element's words", () => {
  const before = `<!doctype html><html><head><title>Home</title></head><body><p class="m-2">Hello <em>there</em> &amp; welcome</p></body></html>`;
  const tree = readScreen(before);
  const [p, em] = ["p", "em"].map(
    (tag) => [...tree.nodes.values()].find((one) => one.tag === tag)!.id,
  );
  const known = idsOf(before, "c0");
  const edit: ScreenEdit = {
    kind: "words",
    node: p!,
    runs: ["Bye ", { node: em!, runs: ["you"] }, " now"],
  };
  const [op] = opsOf({ text: before, ids: known }, edit, step, () => null);
  const typed = applyOps("home.html", before, known, [op!]);
  expect(typed.text).toBe(applyEdit(before, edit, null)?.text);
  if (op?.op !== "runs") throw new Error("a words edit is a runs op");
  const back = applyOps("home.html", typed.text, typed.ids, [{ ...op, to: op.from, from: op.to }]);
  expect(back.text).toBe(before);
});

// witness: packages/shared/src/design/editOps.ts | ...runs.map(([from, to]) => ({ at: from, words: page.text.slice(from, to) })), → ...[],
it("DSG-EDIT-OPS-UNGROUP: An ungroup of a container holding loose words beside its elements, said as ops, gives the page the edit gives, its words each in a span of their own; breaks: Ana ungroups a price card and its words are gone on every Mate", () => {
  const card = `<!doctype html><html><head><title>Home</title></head><body><div class="flex">Price <p>9</p> each</div></body></html>`;
  const tree = readScreen(card);
  const shell = [...tree.nodes.values()].find((one) => one.tag === "div")!.id;
  const edit: ScreenEdit = { kind: "unwrap", node: shell };
  const ops = opsOf({ text: card, ids: idsOf(card, "c0") }, edit, step, () => null);
  expect(applyOps("home.html", card, idsOf(card, "c0"), ops).text).toBe(
    applyEdit(card, edit, null)?.text,
  );
});

// witness: packages/shared/src/design/editOps.ts | ...now.classes.filter((token) => !was.classes.includes(token)), → ...now.classes,
it("DSG-EDIT-OPS-TOKENS: A property set says the tokens its edit wrote on the element and took away, classes and inline declarations alike; breaks: a fold works the class out again from a theme of another moment, or an undo of a move takes the declaration away instead of putting it back", () => {
  const box = `<!doctype html><html><head><title>Box</title></head><body><div class="p-2 font-normal" style="left: 40px; top: 10px">Box</div></body></html>`;
  const div = [...readScreen(box).nodes.values()].find((one) => one.tag === "div")!.id;
  const [weight] = opsOf(
    { text: box, ids: idsOf(box, "c0") },
    { kind: "style", nodes: [div], set: { "font-weight": "700" } },
    step,
    () => null,
  );
  expect(weight).toMatchObject({ op: "style", add: ["font-bold"], drop: ["font-normal"] });
  const [left] = opsOf(
    { text: box, ids: idsOf(box, "c0") },
    { kind: "style", nodes: [div], set: { left: "90px" } },
    step,
    () => null,
  );
  // Its place is written as Tailwind writes it, the inline declaration taken away; what stood is
  // its `from`, though no look was measured.
  expect(left).toMatchObject({
    op: "style",
    add: ["left-22.5"],
    drop: ["style:left"],
    from: "40px",
  });
});

// witness: packages/shared/src/design/editOps.ts | after = { parent: place.parent, after: id }; → after = null;
it("DSG-EDIT-OPS-PASTEMANY: Several things put in at once are an insert each, one after the other, words among them a span each, and put on the page they give what the edit put in; breaks: an undo of a paste of three takes only the first away, or the second and third never stand on another Mate", () => {
  const edit: ScreenEdit = {
    kind: "insert",
    parent: readScreen(page).body,
    index: 1,
    html: `<p>A <b>a</b></p>\n<p>B</p>\nand C &amp; D`,
  };
  const ops = opsOf({ text: page, ids }, edit, step, () => null);
  expect(ops.map((op) => (op.op === "insert" ? [op.id, op.html] : op.op))).toEqual([
    ["s:ana:7:0", "<p>A <b>a</b></p>"],
    ["s:ana:7:2", "<p>B</p>"],
    ["s:ana:7:3", "<span>and C &amp; D</span>"],
  ]);
  expect(ops.slice(1).map((op) => (op.op === "insert" ? op.after : null))).toEqual([
    "s:ana:7:0",
    "s:ana:7:2",
  ]);
  const standing = (text: string) => {
    const tree = readScreen(text);
    return tree.nodes.get(tree.body)!.children.map((child) => tree.nodes.get(child)!.tag);
  };
  expect(standing(applyOps("home.html", page, ids, ops).text)).toEqual([
    "h1",
    "p",
    "p",
    "span",
    "p",
    "p",
  ]);
});

// witness: packages/shared/src/design/editOps.ts | was: withoutChildren(page.text, tree, edit.node), → was: emptied(page.text, tree, edit.node),
it("DSG-EDIT-OPS-UNGROUPBACK: An ungroup taken back gives the container its own words again, also from a project that saved the ungroup; breaks: Ana ungroups a card, saves, takes it back, and the card comes back without its words", () => {
  const card = `<!doctype html><html><head><title>Home</title></head><body><div class="flex">Price<p>9</p></div></body></html>`;
  const ids = idsOf(card, "c0");
  const shell = [...readScreen(card).nodes.values()].find((one) => one.tag === "div")!.id;
  const ops = opsOf({ text: card, ids }, { kind: "unwrap", node: shell }, step, () => null);
  const ungroup = { seat: "ana", clock: 7, file: "home.html", ops };
  const back = {
    seat: "ana",
    clock: 8,
    file: "home.html",
    ops: [{ op: "undo" as const, of: { seat: "ana", clock: 7 } }],
  };
  // Its deletion carries the words it held: any Mate brings them back from it, whatever else does.
  expect(ops.find((op) => op.op === "delete")).toMatchObject({
    was: `<div class="flex">Price</div>`,
  });
  const saved = pageNow("home.html", { text: card, ids }, [ungroup]);
  expect(pageNow("home.html", { text: saved.text, ids: saved.ids }, [ungroup, back]).text).toMatch(
    /<div class="flex">Price<p>9<\/p><\/div>/u,
  );
});

// witness: packages/shared/src/design/editOps.ts | const cut = before.includes("\n") ? a - before.length : a; → const cut = a;
it("DSG-EDIT-OPS-UNGROUPLINES: An ungroup of a box whose things stand on lines of their own, taken back before the Mate's word of the undo, gives the page as it stood byte for byte, on the Mate's page that holds the ungroup as on the one before it; breaks: Ana's ⌘Z of an ungroup draws the box with blank lines, and the Mate's page of the same box then comes in as a second text, an older one by its bytes", () => {
  const box = `<!doctype html><html><head><title>Home</title></head><body>\n  <h1>Fresh</h1>\n  <div class="flex gap-4">\n    <button>Buy</button>\n    <img alt="Loaf">\n  </div>\n</body></html>`;
  const ids = idsOf(box, "c0");
  const shell = [...readScreen(box).nodes.values()].find((one) => one.tag === "div")!.id;
  const ungroup = {
    ...step,
    file: "home.html",
    ops: opsOf({ text: box, ids }, { kind: "unwrap", node: shell }, step, () => null),
  };
  const back = { ...step, clock: 8, file: "home.html", ops: [{ op: "undo" as const, of: step }] };
  const held = pageNow("home.html", { text: box, ids }, [ungroup]);
  expect(pageNow("home.html", { text: box, ids }, [ungroup, back]).text).toBe(box);
  expect(pageNow("home.html", { text: held.text, ids: held.ids }, [ungroup, back]).text).toBe(box);
});

// witness: packages/shared/src/design/editOps.ts | const among = amongWordsOf(page.text, tree, node); → const among = undefined;
it("DSG-EDIT-OPS-UNGROUPBLANKS: An ungroup of a row of words and things taken back reads as it did, the spaces between its words and things included, from the base and from a project that saved the ungroup, and a thing in it another changed meanwhile keeps their change; breaks: after Ana's ⌘Z of an ungroup the row reads “Price:9Buy” where “Price: 9 Buy” stood", () => {
  const row = `<!doctype html><html><head><title>Home</title></head><body><div data-name="Buy row">Price: <b>9</b> <button>Buy</button></div></body></html>`;
  const ids = idsOf(row, "c0");
  const shell = [...readScreen(row).nodes.values()].find((one) => one.tag === "div")!.id;
  const ops = opsOf({ text: row, ids }, { kind: "unwrap", node: shell }, step, () => null);
  const ungroup = { seat: "ana", clock: 7, file: "home.html", ops };
  const bold = ids.get(1)!;
  const red = {
    seat: "ben",
    clock: 8,
    file: "home.html",
    ops: [{ op: "class" as const, id: bold, name: "text-red-600", to: true, from: false }],
  };
  const saved = pageNow("home.html", { text: row, ids }, [ungroup]);
  const undo = undoOf(ungroup, { steps: [ungroup, red], ids: saved.ids }, 9);
  if (!("step" in undo)) throw new Error("refused");
  expect(undo.told).toEqual([]);
  const steps = [ungroup, red, undo.step];
  const want = `<div data-name="Buy row">Price: <b class="text-red-600">9</b> <button>Buy</button></div>`;
  expect(pageNow("home.html", { text: row, ids }, steps).text).toContain(want);
  expect(pageNow("home.html", { text: saved.text, ids: saved.ids }, steps).text).toContain(want);
});

/** A step of Ana's edit on a page, and the page with it folded. */
const stepOn = (
  now: { text: string; ids: ReturnType<typeof idsOf> },
  edit: ScreenEdit,
  clock: number,
) => {
  const made = {
    seat: "ana",
    clock,
    file: "home.html",
    ops: opsOf(now, edit, { seat: "ana", clock }, () => null),
  };
  return made;
};

// witness: packages/shared/src/design/ops.ts |     let among = anchor.among; →     let among = undefined as DesignAmong | undefined;
it("DSG-EDIT-OPS-AMONG: A word dragged out of a sentence, or deleted, and taken back stands where it stood among the words, blanks included, from the base and from a project that saved the change; breaks: after Ana's ⌘Z “Words bold here” reads “Words here bold”", () => {
  const card = `<!doctype html><html><head><title>Home</title></head><body><p>Words <b>bold</b> here</p><h2>Plans</h2></body></html>`;
  const ids = idsOf(card, "c0");
  const tree = readScreen(card);
  const bold = [...tree.nodes.values()].find((one) => one.tag === "b")!.id;
  const heading = [...tree.nodes.values()].find((one) => one.tag === "h2")!.id;
  for (const edit of [
    { kind: "move", nodes: [bold], parent: heading, index: 0 },
    { kind: "remove", nodes: [bold] },
  ] satisfies ReadonlyArray<ScreenEdit>) {
    const made = stepOn({ text: card, ids }, edit, 7);
    const saved = pageNow("home.html", { text: card, ids }, [made]);
    const undo = undoOf(made, { steps: [made], ids: saved.ids }, 8);
    if (!("step" in undo)) throw new Error("refused");
    for (const from of [
      { text: card, ids },
      { text: saved.text, ids: saved.ids },
    ])
      expect(pageNow("home.html", from, [made, undo.step]).text).toContain(
        "<p>Words <b>bold</b> here</p>",
      );
  }
});

// witness: packages/shared/src/design/ops.ts | if (found === "wait") continue; → if (false) continue;
it("DSG-EDIT-OPS-AMONGWAITS: A thing taken back to its place after a neighbour that comes back into the same line later in the fold waits for it: Ana drags a box into a line of words, ungroups the line and takes the ungroup back, and the line reads as before; breaks: the words after the box jump before it (“free today A” for “free A today”)", () => {
  const card = `<!doctype html><html><head><title>Home</title></head><body><div>Ship <em>free</em><div>A</div> today</div><section><p>Box</p></section></body></html>`;
  const ids = idsOf(card, "c0");
  const tree = readScreen(card);
  const line = [...tree.nodes.values()].find((one) => one.tag === "div")!.id;
  const box = [...tree.nodes.values()].find((one) => one.tag === "p")!.id;
  const drag = stepOn(
    { text: card, ids },
    { kind: "move", nodes: [box], parent: line, index: 1 },
    7,
  );
  const dragged = pageNow("home.html", { text: card, ids }, [drag]);
  const shown = readScreen(dragged.text);
  const again = [...shown.nodes.values()].find((one) => one.tag === "div")!.id;
  const ungroup = stepOn(
    { text: dragged.text, ids: dragged.ids },
    { kind: "unwrap", node: again },
    8,
  );
  const saved = pageNow("home.html", { text: card, ids }, [drag, ungroup]);
  const undo = undoOf(ungroup, { steps: [drag, ungroup], ids: saved.ids }, 9);
  if (!("step" in undo)) throw new Error("refused");
  const read = (text: string) => text.replace(/<[^>]*>/gu, "|").replace(/\|+/gu, "|");
  expect(read(pageNow("home.html", { text: card, ids }, [drag, ungroup, undo.step]).text)).toBe(
    read(dragged.text),
  );
});

// witness: packages/shared/src/design/editOps.ts | return withAmong(page, edit, step, ops.filter(changes), written); → return withAmong(page, edit, step, ops, written);
it("DSG-EDIT-OPS-SAMEVALUE: A look set to the value it has makes no op, so it takes nothing away where an earlier op on the same property stands; breaks: Ana spreads two boxes, takes it back, lines them up where they stand, and both lose their place for everybody", () => {
  const row = `<!doctype html><html><head><title>Home</title></head><body class="relative"><div class="absolute top-0 left-43 size-10"></div><div class="absolute top-20 left-[355px] size-10"></div></body></html>`;
  const ids = idsOf(row, "c0");
  const [first, second] = [...readScreen(row).nodes.values()]
    .filter((one) => one.tag === "div")
    .map((one) => one.id);
  const left = (node: string, value: string): ScreenEdit => ({
    kind: "style",
    nodes: [node],
    set: { left: value },
  });
  const spread = {
    seat: "ana",
    clock: 1,
    file: "home.html",
    ops: opsOf({ text: row, ids }, left(first!, "604px"), { seat: "ana", clock: 1 }, () => null),
  };
  const back = {
    seat: "ana",
    clock: 2,
    file: "home.html",
    ops: [{ op: "undo" as const, of: { seat: "ana", clock: 1 } }],
  };
  const lined = [left(first!, "172px"), left(second!, "172px")].flatMap((edit) =>
    opsOf({ text: row, ids }, edit, { seat: "ana", clock: 3 }, () => null),
  );
  // The first box stands at 172px already: its line-up says nothing.
  expect(lined.map((op) => ("id" in op ? op.id : null))).toEqual([ids.get(1)]);
  const page = pageNow("home.html", { text: row, ids }, [
    spread,
    back,
    { seat: "ana", clock: 3, file: "home.html", ops: lined },
  ]).text;
  expect(
    [...readScreen(page).nodes.values()]
      .filter((one) => one.tag === "div")
      .map((one) =>
        one.attributes
          .get("class")
          ?.split(" ")
          .find((token) => token.startsWith("left")),
      ),
  ).toEqual(["left-43", "left-43"]);
});

// witness: packages/shared/src/design/editOps.ts | return withAmong(page, edit, step, ops.filter(changes), written); → return withAmong(page, edit, step, ops.filter((op) => changes(op) && !(op.op === "move" && op.parent === op.from.parent && op.after === op.from.after)), written);
it("DSG-EDIT-OPS-MOVETOGETHER: Neighbours moved together keep the order the move gives them, whatever stood where before, plain or among words; breaks: A and B moved after D read BCDA, not CDAB", () => {
  const pages = [
    `<!doctype html><html><head><title>Home</title></head><body><p>A</p><p>B</p><p>C</p><p>D</p></body></html>`,
    `<!doctype html><html><head><title>Home</title></head><body><div>one <b>A</b> two <b>B</b> three <b>C</b> four <b>D</b> five</div></body></html>`,
  ];
  const wrong = pages.flatMap((page) => {
    const tree = readScreen(page);
    const ids = idsOf(page, "c0");
    const kids = [...tree.nodes.values()].filter((one) => one.tag === "p" || one.tag === "b");
    const parent = kids[0]!.parent ?? tree.body;
    const order = (text: string) =>
      [...readScreen(text).nodes.values()]
        .filter((one) => one.tag === "p" || one.tag === "b")
        .map((one) => text.slice(one.range[0], one.range[1]).replace(/<[^>]+>/gu, ""))
        .join("");
    return Array.from({ length: 15 }, (_, at) => at + 1).flatMap((mask) =>
      Array.from({ length: 5 }, (_, index) => index).flatMap((index) => {
        const edit: ScreenEdit = {
          kind: "move",
          nodes: kids.filter((_, i) => mask & (1 << i)).map((one) => one.id),
          parent,
          index,
        };
        const want = order(applyEdit(page, edit, null)?.text ?? page);
        const got = order(
          applyOps(
            "home.html",
            page,
            ids,
            opsOf({ text: page, ids }, edit, step, () => null),
          ).text,
        );
        return want === got ? [] : [`${want} → ${got}`];
      }),
    );
  });
  expect(wrong).toEqual([]);
});

/**
 * One person's edits on a page, each made on the page the steps so far give, then taken back one
 * by one and brought back again: every reading, from the page and from every save the course
 * could have left, against the page the person saw then. Answers the readings that differ.
 */
const course = (start: string, edits: ReadonlyArray<(text: string) => ScreenEdit>) => {
  const file = "home.html";
  const bases = [{ text: start, ids: idsOf(start, "c0") }];
  const steps: Array<OpStep> = [];
  const seen = [start];
  const wrong: Array<string> = [];
  let clock = 0;
  const now = (at = 0) => pageNow(file, bases[at]!, steps);
  const check = (what: string, want: string) => {
    bases.forEach((_, at) => {
      if (now(at).text !== want) wrong.push(`${what} from base ${at}: ${now(at).text}`);
    });
    bases.push({ text: now().text, ids: now().ids });
  };
  for (const edit of edits) {
    const page = now();
    const ops = opsOf(
      { text: page.text, ids: page.ids },
      edit(page.text),
      { seat: "ana", clock: ++clock },
      () => null,
    );
    steps.push({ seat: "ana", clock, file, ops });
    seen.push(now().text);
    bases.push({ text: now().text, ids: now().ids });
  }
  const undos: Array<number> = [];
  const undo = (of: number) => {
    steps.push({
      seat: "ana",
      clock: ++clock,
      file,
      ops: [{ op: "undo", of: { seat: "ana", clock: of } }],
    });
    return clock;
  };
  for (let at = edits.length; at > 0; at--) {
    undos.push(undo(at));
    check(`⌘Z ×${edits.length - at + 1}`, seen[at - 1]!);
  }
  for (let at = 1; at <= edits.length; at++) {
    undo(undos.pop()!);
    check(`⇧⌘Z ×${at}`, seen[at]!);
  }
  return wrong;
};
const tagged = (text: string, tag: string, nth = 0) =>
  [...readScreen(text).nodes.values()].filter((one) => one.tag === tag)[nth]!.id;
const LINE = `<!doctype html><html><head><title>Home</title></head><body><h1>Fresh bread</h1><div class="flex"><button>Buy</button><p>Hello <i>world</i> and <b>more</b> words</p></div><section><a href="#">Read on</a></section></body></html>`;

// witness: packages/shared/src/design/ops.ts |   const at = (one: Placed, back: boolean) => (back ? (one.undoneBy ?? NEVER) : one.stamp); →   const at = (one: Placed, back: boolean) => (back ? one.stamp : one.stamp);
it("DSG-OPS-BACKPLACES: Things taken back go back to their places newest first, after what stands: Ana deletes the heading, then the box under it, and ⌘Z ⌘Z gives the heading above the box again, from the page and from every save; breaks: the box comes back above the heading", () => {
  expect(
    course(LINE, [
      (text) => ({ kind: "remove", nodes: [tagged(text, "h1")] }),
      (text) => ({ kind: "remove", nodes: [tagged(text, "div")] }),
    ]),
  ).toEqual([]);
});

// witness: packages/shared/src/design/ops.ts |       if (moving.has(after) && movedSince(after, when) && then?.parent === parent.id) { →       if (false) {
it("DSG-OPS-NAMEDTHEN: A neighbour an op names is read where it stood on the page the op was made on: Ana drags the last card out, Ben drags the card before it to the front, and Ana takes hers back; Ana's card goes back after the place that card had, not after its new one; breaks: Ana's card jumps to the front behind Ben's", () => {
  const page = `<!doctype html><html><head><title>Home</title></head><body><section><h2>Plans</h2><p>P</p><p>Q</p><p>R</p></section></body></html>`;
  const ids = idsOf(page, "c0");
  const [section, , p, q, r] = [...ids.values()];
  const file = "home.html";
  const steps: Array<OpStep> = [
    {
      seat: "ana",
      clock: 1,
      file,
      ops: [
        {
          op: "move",
          id: r!,
          parent: "body",
          after: section!,
          from: { parent: section!, after: q! },
        },
      ],
    },
    { seat: "ana", clock: 3, file, ops: [{ op: "undo", of: { seat: "ana", clock: 1 } }] },
    {
      seat: "ben",
      clock: 2,
      file,
      ops: [
        {
          op: "move",
          id: q!,
          parent: section!,
          after: null,
          from: { parent: section!, after: p! },
        },
      ],
    },
  ];
  const read = (text: string) =>
    text
      .replace(/<[^>]*>/gu, " ")
      .replace(/\s+/gu, " ")
      .trim();
  expect(read(pageNow(file, { text: page, ids }, steps).text)).toBe("Home Q Plans P R");
});

// witness: packages/shared/src/design/ops.ts |     if (done && "id" in op && (op.op === "runs" || op.op === "text")) { →     if (false) {
it("DSG-OPS-WORDSTHENPLACE: A thing an older step taken back puts among words goes to its own place after the words are written back: Ana deletes the bold word, types in its line, and ⌘Z ⌘Z gives “Hello world and more words” again; breaks: the bold comes back behind the italic, before “and”", () => {
  expect(
    course(LINE, [
      (text) => ({ kind: "remove", nodes: [tagged(text, "b")] }),
      (text) => ({
        kind: "words",
        node: tagged(text, "p"),
        runs: ["Oh hello ", { node: tagged(text, "i"), runs: ["world"] }, " and words"],
      }),
    ]),
  ).toEqual([]);
});

// witness: packages/shared/src/design/ops.ts |             (one.live || asOf(id, before(one))?.parent === op.id) && →             true &&
it("DSG-OPS-DISSOLVEBACK: A dissolve taken back keeps in it what an older step taken back brings back into it: Ana frames the heading, drags it out, deletes the empty frame, and ⌘Z ⌘Z gives the heading in its frame; breaks: the heading stands before an empty frame", () => {
  expect(
    course(LINE, [
      (text) => ({ kind: "wrap", nodes: [tagged(text, "h1")], style: {} }),
      (text) => ({
        kind: "move",
        nodes: [tagged(text, "h1")],
        parent: readScreen(text).body,
        index: 4,
      }),
      (text) => ({ kind: "unwrap", node: tagged(text, "div") }),
    ]),
  ).toEqual([]);
});

// witness: packages/shared/src/design/ops.ts |           : op.drop.length > 0 && op.drop.every((token) => !hasToken(el, token)); →           : false;
it("DSG-OPS-LOOKAWAYBACK: A look taken away and taken back comes back also from a save that holds it taken away: Ana takes the box's background away, links the button, and ⌘Z ⌘Z gives the background again; breaks: from the save the background stays away", () => {
  const page = LINE.replace(`<div class="flex">`, `<div class="flex bg-[#eeeeee]">`);
  expect(
    course(page, [
      (text) => ({
        kind: "style",
        nodes: [tagged(text, "div")],
        set: { "background-color": null },
      }),
      (text) => ({ kind: "attribute", nodes: [tagged(text, "a")], name: "href", value: "/more" }),
    ]),
  ).toEqual([]);
});

// witness: packages/shared/src/design/ops.ts |     if (kid.tag === "br") cut(doc, elOf(doc, idOfKid(doc, kid))!); →     void kid;
it("DSG-OPS-BREAKSAREWORDS: A typed line break is words, written anew with them: Ana types the heading with a break, types it again, and every save reads one break or none, never two; breaks: a save that holds the break folds to two", () => {
  expect(
    course(LINE, [
      (text) => ({
        kind: "words",
        node: tagged(text, "h1"),
        runs: ["Fresh", { break: true }, "bread"],
      }),
      (text) => ({ kind: "words", node: tagged(text, "h1"), runs: ["Warm bread"] }),
    ]),
  ).toEqual([]);
});

// witness: packages/shared/src/design/ops.ts |           if (!moving.has(id) && !named.has(id) && kid.tag !== "br") unseenKids.add(id); →           if (!moving.has(id) && !named.has(id)) unseenKids.add(id);
it("DSG-OPS-BREAKGOESWITH: A line break goes with its words when their element is deleted: Ana types the heading with a break, types it plain, deletes it, and no save keeps a break standing alone; breaks: on the save that holds the break, a `<br>` stands where the heading was", () => {
  expect(
    course(LINE, [
      (text) => ({
        kind: "words",
        node: tagged(text, "h1"),
        runs: ["Fresh", { break: true }, "bread"],
      }),
      (text) => ({ kind: "words", node: tagged(text, "h1"), runs: ["Warm bread"] }),
      (text) => ({ kind: "remove", nodes: [tagged(text, "h1")] }),
    ]),
  ).toEqual([]);
});

// witness: packages/shared/src/design/editOps.ts | const picked = (nodes: ReadonlyArray<NodeId>) => outermostOf(tree, nodes) ?? []; → const picked = (nodes: ReadonlyArray<NodeId>) => nodes;
it("DSG-EDIT-OPS-PICKORDER: Several things grouped, moved, copied or deleted make the same page whatever order they were picked in, one inside another among them counting once; breaks: Ana picks the lower box and then the upper one, groups them, and they change places, the group without its spacing or drawn like another box", () => {
  const flow = `<!doctype html><html><head><title>Home</title></head><body><h1>Head</h1><div class="p-4"><b>In</b></div><hr><footer>Foot</footer></body></html>`;
  const flowIds = idsOf(flow, "c0");
  const tree = readScreen(flow);
  const at = (tag: string) => [...tree.nodes.values()].find((one) => one.tag === tag)!.id;
  const picks = [
    [at("div"), at("h1")],
    [at("footer"), at("h1")],
    [at("footer"), at("div"), at("h1")],
    [at("hr"), at("footer"), at("div")],
    [at("b"), at("div")],
    [at("footer"), at("b"), at("div")],
  ];
  for (const nodes of picks) {
    const edits: ReadonlyArray<ScreenEdit> = [
      { kind: "wrap", nodes, style: { display: "flex", gap: "8px" } },
      { kind: "wrap", nodes, style: {} },
      { kind: "move", nodes, parent: tree.body, index: 0 },
      { kind: "move", nodes, parent: tree.body, index: 4 },
      { kind: "duplicate", nodes },
      { kind: "remove", nodes },
    ];
    for (const edit of edits) {
      const ops = opsOf({ text: flow, ids: flowIds }, edit, step, () => null);
      const made = applyEdit(flow, edit, null)?.text;
      expect(made, edit.kind).toBeDefined();
      const plain = (text: string) => text.replace(/\s+/gu, " ").replace(/> </gu, "><");
      expect(
        plain(applyOps("home.html", flow, flowIds, ops).text),
        `${edit.kind} ${nodes.join(" ")}`,
      ).toBe(plain(made!));
    }
  }
});

// witness: packages/shared/src/design/ops.ts |               chars: then.among.chars + among.chars, →               chars: among.chars,
it("DSG-OPS-AMONGGONE: A thing whose neighbour leaves stays where it stands among the words: Ana drags a menu into the line right after its bold word and deletes the bold word; the menu stays before “here”, from the page and from the save between; breaks: the menu jumps behind “here”", () => {
  const page = `<!doctype html><html><head><title>Home</title></head><body><div>Words <b>bold</b> here</div><nav><a href="#">One</a> <a href="#">Two</a></nav></body></html>`;
  const file = "home.html";
  const ids = idsOf(page, "c0");
  const drag = stepOn(
    { text: page, ids },
    { kind: "move", nodes: [tagged(page, "nav")], parent: tagged(page, "div"), index: 1 },
    1,
  );
  const dragged = pageNow(file, { text: page, ids }, [drag]);
  const gone = stepOn(
    { text: dragged.text, ids: dragged.ids },
    { kind: "remove", nodes: [tagged(dragged.text, "b")] },
    2,
  );
  for (const base of [
    { text: page, ids },
    { text: dragged.text, ids: dragged.ids },
  ])
    expect(pageNow(file, base, [drag, gone]).text).toContain(
      `<div>Words <nav><a href="#">One</a> <a href="#">Two</a></nav> here</div>`,
    );
});

// witness: packages/shared/src/design/edit.ts |   if (looseRuns(text, tree.nodes, parent.id).length === 0 && !spaced(before) && !spaced(after)) →   if (looseRuns(text, tree.nodes, parent.id).length === 0)
it("DSG-EDIT-OPS-WORDSPACE: Things side by side with a word space between them keep it when they come back: Ana ungroups a menu of two links and takes it back, and “One Two” reads as before; breaks: the links come back as “OneTwo”", () => {
  const page = `<!doctype html><html><head><title>Home</title></head><body><div>Words <nav><a href="#">One</a> <a href="#">Two</a></nav> here</div></body></html>`;
  expect(course(page, [(text) => ({ kind: "unwrap", node: tagged(text, "nav") })])).toEqual([]);
});

// witness: packages/shared/src/design/ops.ts |       after = then.spaceAfter; →       void then;
it("DSG-OPS-SPACEBELONGSTOWORDS: A space belongs to the words beside it, never to a thing: Ana drags a menu in right after the bold word, deletes the bold word, and takes both back; no reading on the way, from any save, glues the bold to “here”; breaks: “boldhere”, two words glued", () => {
  const page = `<!doctype html><html><head><title>Home</title></head><body><div>Words <b>bold</b> here</div><nav><a href="#">One</a> <a href="#">Two</a></nav></body></html>`;
  const readings = course(page, [
    (text) => ({
      kind: "move",
      nodes: [tagged(text, "nav")],
      parent: tagged(text, "div"),
      index: 1,
    }),
    (text) => ({ kind: "remove", nodes: [tagged(text, "b")] }),
  ]);
  expect(readings.filter((line) => line.includes("bold</b>here"))).toEqual([]);
});

// witness: packages/shared/src/design/editOps.ts |               drop: look.drop.filter((token) => whole.drop.includes(token)), →               drop: look.drop,
it("DSG-EDIT-OPS-SIDES: Sides set as the inspector writes them, every other side cleared beside them, said as ops, lay the page as the edit does, and taken back give the page they were set on, from classes, from inline style, at the theme's own step and at a free value; breaks: Ana writes 96 over a section's vertical padding of 64 and its horizontal padding of 80 is gone, its content 80 px to the left", () => {
  const padding = {
    padding: null,
    "padding-block": null,
    "padding-inline": null,
    "padding-top": null,
    "padding-right": null,
    "padding-bottom": null,
    "padding-left": null,
  };
  const fivePx = "@theme { --spacing: 5px; }";
  const rows: ReadonlyArray<
    readonly [string, Readonly<Record<string, string | null>>, string, string | null]
  > = [
    [
      'class="py-16 px-20"',
      { ...padding, "padding-block": "96px", "padding-inline": "80px" },
      'class="py-24 px-20"',
      null,
    ],
    [
      'class="py-16 px-20"',
      { ...padding, "padding-block": "64px", "padding-inline": "40px" },
      'class="py-16 px-10"',
      null,
    ],
    [
      'class="pt-2 pr-3 pb-4 pl-5"',
      {
        ...padding,
        "padding-top": "24px",
        "padding-right": "12px",
        "padding-bottom": "16px",
        "padding-left": "20px",
      },
      'class="pt-6 pr-3 pb-4 pl-5"',
      null,
    ],
    [
      'class="pt-2 pr-3 pb-4 pl-5"',
      {
        ...padding,
        "padding-top": "8px",
        "padding-right": "12px",
        "padding-bottom": "16px",
        "padding-left": "4px",
      },
      'class="pt-2 pr-3 pb-4 pl-1"',
      null,
    ],
    [
      'class="py-16 px-20"',
      {
        ...padding,
        "padding-top": "24px",
        "padding-right": "80px",
        "padding-bottom": "64px",
        "padding-left": "80px",
      },
      'class="pt-6 pr-20 pb-16 pl-20"',
      null,
    ],
    ['class="p-4"', { ...padding, padding: "24px" }, 'class="p-6"', null],
    [
      'class="py-[13px] px-[27px]"',
      { ...padding, "padding-block": "15px", "padding-inline": "27px" },
      'class="py-[15px] px-[27px]"',
      null,
    ],
    [
      'class="py-16 px-20"',
      { ...padding, "padding-block": "120px", "padding-inline": "100px" },
      'class="py-24 px-20"',
      fivePx,
    ],
    [
      'style="padding: 64px 80px"',
      { ...padding, "padding-block": "96px", "padding-inline": "80px" },
      'style="padding-block: 96px; padding-inline: 80px"',
      null,
    ],
    [
      'style="padding-top: 64px; padding-bottom: 64px; padding-left: 80px; padding-right: 80px"',
      { ...padding, "padding-block": "64px", "padding-inline": "40px" },
      'style="padding-block: 64px; padding-inline: 40px"',
      null,
    ],
    [
      'class="flex gap-x-6 gap-y-4"',
      { gap: "32px", "row-gap": null, "column-gap": null },
      'class="flex gap-8"',
      null,
    ],
  ];
  const seen = rows.map(([look, set, , theme]) => {
    const text = `<!doctype html><html><head><title>Home</title></head><body class="p-1"><div ${look}>Jobs</div></body></html>`;
    const ids = idsOf(text, "c0");
    const div = [...readScreen(text).nodes.values()].find((one) => one.tag === "div")!.id;
    const edit: ScreenEdit = { kind: "style", nodes: [div], set };
    const ops = opsOf({ text, ids }, edit, step, () => null, readScreen(text), theme);
    const made = { ...step, file: "home.html", ops };
    const back = {
      seat: "ana",
      clock: 8,
      file: "home.html",
      ops: [{ op: "undo" as const, of: step }],
    };
    const tag = (page: string) => /<div[^>]*>/u.exec(page)![0].slice(5, -1);
    return [
      look,
      tag(applyEdit(text, edit, theme)!.text),
      tag(applyOps("home.html", text, ids, ops).text),
      tag(pageNow("home.html", { text, ids }, [made, back]).text),
    ];
  });
  expect(seen).toEqual(rows.map(([look, , after]) => [look, after, after, look]));
});

// witness: packages/shared/src/design/ops.ts | taken.set(key, new Set(step.ops.map((_, at) => at))); → taken.set(key, new Set([...(taken.get(key) ?? []), ...putting(step)]));
it("DSG-EDIT-OPS-UNGROUPKEPT: Ana ungroups a price card, Ben types in the span its loose words went into, Ana undoes the ungroup: it stays whole while Ben's typing stands, the words once; a box she drew alone and Ben deleted goes by her undo as before; breaks: the card comes back with its words while Ben's span keeps them too", () => {
  const card = `<!doctype html><html><head><title>Home</title></head><body><div class="flex">Price <p>9</p> each</div></body></html>`;
  const ids = idsOf(card, "c0");
  const shell = [...readScreen(card).nodes.values()].find((one) => one.tag === "div")!.id;
  const ops = opsOf({ text: card, ids }, { kind: "unwrap", node: shell }, step, () => null);
  const ungroup: OpStep = { seat: "ana", clock: 7, file: "home.html", ops };
  const span = ops.find((op) => op.op === "insert")!.id;
  const typed: OpStep = {
    seat: "ben",
    clock: 8,
    file: "home.html",
    ops: [{ op: "text", id: span, from: "Price", to: "Prices" }],
  };
  const back = {
    seat: "ana",
    clock: 9,
    file: "home.html",
    ops: [{ op: "undo" as const, of: { seat: "ana", clock: 7 } }],
  };
  const words = (text: string) =>
    text
      .replace(/<[^>]*>/gu, " ")
      .replace(/\s+/gu, " ")
      .trim();
  expect(words(pageNow("home.html", { text: card, ids }, [ungroup, typed, back]).text)).toBe(
    "Home Prices 9 each",
  );
  const drawn: OpStep = {
    seat: "ana",
    clock: 7,
    file: "home.html",
    ops: [{ op: "insert", id: "s:ana:7:0", parent: "body", after: null, html: "<div>Box</div>" }],
  };
  const gone: OpStep = {
    seat: "ben",
    clock: 8,
    file: "home.html",
    ops: [
      {
        op: "delete",
        id: "s:ana:7:0",
        was: "<div>Box</div>",
        ids: ["s:ana:7:0"],
        parent: "body",
        after: null,
      },
    ],
  };
  const undone = pageNow("home.html", { text: card, ids }, [drawn, gone, back]);
  expect(words(undone.text)).toBe("Home Price 9 each");
});
