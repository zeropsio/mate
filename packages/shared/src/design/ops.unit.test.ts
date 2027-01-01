import { describe, expect, it } from "vite-plus/test";

import { elementOrder, readScreen } from "./tree.ts";
import { editOps } from "./editOps.ts";
import { runsOf } from "./edit.ts";

import {
  applyOps,
  designOps,
  diffOps,
  fileNow,
  fileOps,
  idsOf,
  keptAfter,
  knownFor,
  madeIds,
  pageMade,
  pageNow,
  saveText,
  undoOf,
  type Op,
  type OpStep,
  meaningOf,
  stampOf,
  type IdText,
  type OpHolds,
} from "./ops.ts";

const FILE = "home.html";
const page = (...lines: ReadonlyArray<string>) =>
  `<title>Guestbook</title>\n<body>\n${lines.map((line) => `  ${line}\n`).join("")}</body>\n`;
const project = (text: string) => ({ text, ids: idsOf(text, "p0") });
const step = (seat: string, clock: number, ...ops: ReadonlyArray<Op>): OpStep => ({
  seat,
  clock,
  file: FILE,
  ops,
});
const tops = (text: string) => [...text.matchAll(/top: (\d+)px/gu)].map((m) => Number(m[1]));

describe("a page put together of ops on its elements' ids", () => {
  const start = project(page('<h3 style="top: 200px">Hi</h3>', "<p>Come</p>"));
  const h3 = "c:p0:0";
  const move = (seat: string, clock: number, to: string, from: string): OpStep =>
    step(seat, clock, { op: "attr", id: h3, name: "style", to, from });

  // witness: packages/shared/src/design/ops.ts | values.set(key, one.live ? { ...known, last: one } : known); → values.set(key, { ...known, last: one });
  it("DSG-OPS-UNDOWITHOUT: An undo sets each value back to what stands without its step: the latest other op on it, whoever made it, else what stood before; breaks: Ben's undo of his move puts Ana's move, made at the same time, back to the start", () => {
    const ana = move("juno", 2, "top: 469px", "top: 200px");
    const ben = move("mira", 2, "top: 300px", "top: 200px");
    expect(tops(pageNow(FILE, start, [ana, ben]).text)).toEqual([300]);
    const undo = step("mira", 3, { op: "undo", of: { seat: "mira", clock: 2 } });
    expect(tops(pageNow(FILE, start, [ana, ben, undo]).text)).toEqual([469]);
    const alone = step("juno", 3, { op: "undo", of: { seat: "juno", clock: 2 } });
    expect(tops(pageNow(FILE, start, [ana, alone]).text)).toEqual([200]);
  });

  // witness: packages/shared/src/design/ops.ts | if (op.op !== "undo" || cancelled(step, at)) return; → if (op.op !== "undo") return;
  it("DSG-OPS-REDO: Redo is an undo of the undo: the step stands again, and undoing the redo takes it back again; breaks: a redone move stays taken back because the first undo still counts", () => {
    const ana = move("juno", 2, "top: 469px", "top: 200px");
    const undo = step("juno", 3, { op: "undo", of: { seat: "juno", clock: 2 } });
    const redo = step("juno", 4, { op: "undo", of: { seat: "juno", clock: 3 } });
    const again = step("juno", 5, { op: "undo", of: { seat: "juno", clock: 4 } });
    expect(tops(pageNow(FILE, start, [redo, ana, undo]).text)).toEqual([469]);
    expect(tops(pageNow(FILE, start, [again, ana, undo, redo]).text)).toEqual([200]);
  });

  // witness: packages/shared/src/design/ops.ts |   a.clock > b.clock || (a.clock === b.clock && a.seat > b.seat); →   a.clock > b.clock || (a.clock === b.clock && a.seat < b.seat);
  it("DSG-OPS-PERVALUE: The order decides each value by its own op, equal counters by the seat, whatever the file already holds; breaks: a later colour gives way because the other's save also holds a later size", () => {
    const ana = move("juno", 2, "top: 469px", "top: 200px");
    const ben = move("mira", 2, "top: 300px", "top: 200px");
    // Juno's save already holds Ana's move: Ben's, equal and of the later seat, still stands.
    const saved = { text: pageNow(FILE, start, [ana]).text, ids: start.ids };
    expect(tops(pageNow(FILE, saved, [ana, ben]).text)).toEqual([300]);
    expect(tops(pageNow(FILE, start, [ben, ana]).text)).toEqual([300]);
  });

  // witness: packages/shared/src/design/ops.ts | later(stamped(idOfKid(doc, kids[2 * index + 1] as El | Shape)), at.stamp) → later(at.stamp, stamped(idOfKid(doc, kids[2 * index + 1] as El | Shape)))
  it("DSG-OPS-UNDOADDED: Undoing an addition takes away exactly what that step added, never another's put beside it at the same moment; two put after one neighbour stand in the same order on every base; breaks: my undo takes away a colleague's shape", () => {
    const k13: Op = {
      op: "insert",
      id: "s:juno:5:0",
      parent: "body",
      after: h3,
      html: "<div>k13</div>",
    };
    const k26: Op = {
      op: "insert",
      id: "s:mira:5:0",
      parent: "body",
      after: h3,
      html: "<div>k26</div>",
    };
    const both = [step("juno", 5, k13), step("mira", 5, k26)];
    const order = (text: string) => [...text.matchAll(/k\d+/gu)].map((m) => m[0]);
    // The later made stands nearer the neighbour: k26 (mira) is later than k13 (juno) at 5.
    expect(order(pageNow(FILE, start, both).text)).toEqual(["k26", "k13"]);
    // From a base that already holds k26 alone, the order is the same.
    const base = pageNow(FILE, start, [both[1]!]);
    expect(order(pageNow(FILE, { text: base.text, ids: base.ids }, both).text)).toEqual([
      "k26",
      "k13",
    ]);
    const undo = step("juno", 6, { op: "undo", of: { seat: "juno", clock: 5 } });
    expect(order(pageNow(FILE, start, [...both, undo]).text)).toEqual(["k26"]);
  });

  // witness: packages/shared/src/design/ops.ts | present.set(id, false); → present.set(id, true);
  it("DSG-OPS-DELETE: A deleted element stays deleted against a change made on it, which is lost; the deletion taken back brings it back with its ids, and the change that waited on them finds its place again; breaks: an undone delete comes back as a new element that others' changes no longer find", () => {
    const del: Op = {
      op: "delete",
      id: h3,
      was: '<h3 style="top: 200px">Hi</h3>',
      ids: [h3],
      parent: "body",
      after: null,
    };
    const change = move("juno", 3, "top: 469px", "top: 200px");
    const gone = pageNow(FILE, start, [step("mira", 2, del), change]);
    expect(gone.text).not.toContain("<h3");
    expect(gone.lost).toHaveLength(1);
    const back = pageNow(FILE, start, [
      step("mira", 2, del),
      change,
      step("mira", 4, { op: "undo", of: { seat: "mira", clock: 2 } }),
    ]);
    expect(tops(back.text)).toEqual([469]);
    expect([...back.ids.values()]).toContain(h3);
  });

  // witness: packages/shared/src/design/ops.ts |           needs(op).some((id) => needsTheirs(step, id)), →           false,
  it("DSG-OPS-WAITS: My step with an op on an element another seat made in a step the project does not hold waits whole, and still shows, while a later step of mine that rests on nothing of it goes; once their save holds it, mine goes; if theirs is taken out unsaved, my op is lost and told; breaks: my save deletes the card another seat's Mate never saved, or all my later work in the page stays unsaved behind one step", () => {
    const k11: Op = {
      op: "insert",
      id: "s:juno:4:0",
      parent: "body",
      after: h3,
      html: "<div>k11</div>",
    };
    const ana = step("juno", 4, k11);
    const ben = step(
      "mira",
      5,
      {
        op: "delete",
        id: "s:juno:4:0",
        was: "<div>k11</div>",
        ids: ["s:juno:4:0"],
        parent: "body",
        after: h3,
      },
      { op: "text", id: "c:p0:1", to: "Go", from: "Come" },
    );
    const first = designOps({
      project: new Map([[FILE, start]]),
      holds: new Map(),
      known: [],
      seat: "mira",
      mine: [ben],
      theirs: [ana],
    });
    expect(first.waiting.map(({ clock }) => clock)).toEqual([5]);
    expect(first.ready).toEqual([]);
    expect(first.save.get(FILE)!.text).toContain("<p>Come</p>");
    expect(first.see.get(FILE)!.text).toContain("<p>Go</p>");
    expect(first.see.get(FILE)!.text).not.toContain("k11");
    // A later step of mine that rests on nothing of it goes ahead of it.
    const later = step("mira", 6, { op: "attr", id: "c:p0:1", name: "title", to: "x", from: null });
    const ahead = designOps({
      project: new Map([[FILE, start]]),
      holds: new Map(),
      known: [],
      seat: "mira",
      mine: [later, ben],
      theirs: [ana],
    });
    expect(ahead.waiting.map(({ clock }) => clock)).toEqual([5]);
    expect(ahead.ready.map(({ clock }) => clock)).toEqual([6]);
    expect(ahead.save.get(FILE)!.text).toContain('<p title="x">Come</p>');
    // Juno saved k11: Ben's deletion goes now, and k11 is gone everywhere.
    const saved = pageNow(FILE, start, [ana]);
    const after = designOps({
      project: new Map([[FILE, { text: saved.text, ids: saved.ids }]]),
      holds: new Map([["juno", new Map([[FILE, 4]])]]),
      known: [ana],
      seat: "mira",
      mine: [ben],
      theirs: [ana],
    });
    expect(after.save.get(FILE)!.text).not.toContain("k11");
    expect(after.save.get(FILE)!.text).toContain("<p>Go</p>");
    // Taken out unsaved instead: Ben's change on it is lost and told; his deletion of it stands.
    const titled = step("mira", 5, {
      op: "attr",
      id: "s:juno:4:0",
      name: "title",
      to: "Card",
      from: null,
    });
    const dropped = designOps({
      project: new Map([[FILE, start]]),
      holds: new Map(),
      known: [],
      seat: "mira",
      mine: [titled],
      theirs: [ana],
      dropped: [ana],
    });
    expect(dropped.lost.map(({ op }) => op.op)).toEqual(["attr"]);
    expect(dropped.ready.map(({ clock }) => clock)).toEqual([5]);
  });

  // witness: packages/shared/src/design/ops.ts |           namedBy(op).some((id) => unheard(step, id)) || →           false ||
  it("DSG-OPS-HEARDONLY: My deletion of a thing my Mate has heard nothing of yet (another seat's, known to my canvas over the room alone) waits, its undo waits with it and makes nothing, my other steps go; once the maker's save holds the thing, my two are laid on it in their order; breaks: my undo brings the thing back from what my deletion saw, and my save carries another's unsaved thing as mine", () => {
    const k116 = "s:mira:104:0";
    const make = step("mira", 104, {
      op: "insert",
      id: k116,
      parent: "body",
      after: h3,
      html: "<div>k116</div>",
    });
    const gone = step("juno", 113, {
      op: "delete",
      id: k116,
      was: "<div>k116</div>",
      ids: [k116],
      parent: "body",
      after: h3,
    });
    const back = step("juno", 164, { op: "undo", of: { seat: "juno", clock: 113 } });
    const words = step("juno", 170, { op: "text", id: "c:p0:1", to: "Go", from: "Come" });
    const now = designOps({
      project: new Map([[FILE, start]]),
      holds: new Map(),
      known: [],
      seat: "juno",
      mine: [gone, back, words],
      theirs: [],
    });
    expect(now.waiting.map(({ clock }) => clock)).toEqual([113, 164]);
    expect(now.ready.map(({ clock }) => clock)).toEqual([170]);
    expect(now.save.get(FILE)!.text).not.toContain("k116");
    expect(now.save.get(FILE)!.text).toContain("<p>Go</p>");
    // Mira's save holds her make, and Juno's holds the words: Juno's two are laid on Mira's thing.
    const saved = pageNow(FILE, start, [make, words]);
    const after = designOps({
      project: new Map([[FILE, { text: saved.text, ids: saved.ids }]]),
      holds: new Map(),
      known: [make, words],
      seat: "juno",
      mine: [gone, back],
      theirs: [],
    });
    expect(after.ready.map(({ clock }) => clock)).toEqual([113, 164]);
    expect(after.save.get(FILE)!.text.match(/k116/gu)).toHaveLength(1);
    expect(after.save.get(FILE)!.text).toContain("<p>Go</p>");
  });

  // witness: packages/shared/src/design/ops.ts |     if (leavesNothing(step)) return false; →     if (false) return false;
  it("DSG-OPS-GONEPAGE: My box put in after another Mate's thing my Mate has heard nothing of, on a page that stands nowhere, and my undo of it go: nothing of the box stands anywhere, and the save holds no byte of them; breaks: the two wait for good on a step nobody will ever send, and my Mate says saving to the end", () => {
    const GONE = "rectangle.html";
    const box = {
      ...step("juno", 651, {
        op: "insert",
        id: "s:juno:651:0",
        parent: "body",
        after: "s:mira.ben:594:0",
        html: '<div data-name="Rectangle">Box</div>',
      }),
      file: GONE,
    };
    const back = {
      ...step("juno", 652, { op: "undo", of: { seat: "juno", clock: 651 } }),
      file: GONE,
    };
    const now = designOps({
      project: new Map([[FILE, start]]),
      holds: new Map(),
      known: [],
      seat: "juno",
      mine: [box, back],
      theirs: [],
    });
    expect(now.waiting).toEqual([]);
    expect(now.ready.map(({ clock }) => clock)).toEqual([651, 652]);
    expect(now.save.has(GONE)).toBe(false);
    expect([...now.save.values()].some(({ text }) => text.includes("Box"))).toBe(false);
  });

  // witness: packages/shared/src/design/ops.ts |     if (leavesNothing(step)) return false; →     if (true) return false;
  it("DSG-OPS-UNHEARDPAGE: Ben draws a box after Ana's box on the page she made a moment ago, which his Mate has not heard of yet (it came to his canvas over the room): his box waits, and once her page comes his box is laid after hers and saved; breaks: his box is saved at once with no byte of it, his save says it holds it, and when her page comes his box is never laid", () => {
    const PAGE = "page.html";
    const make: OpStep = {
      seat: "juno.ana",
      clock: 10,
      file: PAGE,
      ops: [{ op: "make", file: PAGE, text: "<title>Page</title>\n<body>\n</body>\n" }],
    };
    const hers: OpStep = {
      seat: "juno.ana",
      clock: 11,
      file: PAGE,
      ops: [
        {
          op: "insert",
          id: "s:juno.ana:11:0",
          parent: "body",
          after: null,
          html: "<div>Ana</div>",
        },
      ],
    };
    const his: OpStep = {
      seat: "mira.ben",
      clock: 12,
      file: PAGE,
      ops: [
        {
          op: "insert",
          id: "s:mira.ben:12:0",
          parent: "body",
          after: "s:juno.ana:11:0",
          html: "<div>Ben</div>",
        },
      ],
    };
    const before = designOps({
      project: new Map(),
      holds: new Map(),
      known: [],
      seat: "mira",
      mine: [his],
      theirs: [],
    });
    expect(before.waiting.map(({ clock }) => clock)).toEqual([12]);
    expect(before.ready).toEqual([]);
    // Juno's save of her page comes, without his box.
    const saved = fileNow(PAGE, null, [make, hers]).file!;
    const after = designOps({
      project: new Map([[PAGE, { text: saved.text, ids: saved.ids }]]),
      holds: new Map([["juno.ana", new Map([[PAGE, 11]])]]),
      known: [make, hers],
      seat: "mira",
      mine: [his],
      theirs: [],
    });
    expect(after.ready.map(({ clock }) => clock)).toEqual([12]);
    expect(after.save.get(PAGE)!.text).toMatch(/Ana<\/div>\s*<div>Ben/u);
  });

  // witness: packages/shared/src/design/ops.ts | if (one.live && !life(one.op) && one.op.op !== "undo" && beforeIn(drop, one)) → if (one.live && !life(one.op) && one.op.op !== "undo" && beforeIn(one, drop))
  it("DSG-OPS-FILES: A page made, taken back, dropped against a change on it, a theme token and a place in design.json each go by the same order, the latest standing per value; breaks: a page deleted under a colleague's change comes back, or two people's places of two screens overwrite each other", () => {
    const S6 = "s6.html";
    const make: OpStep = {
      seat: "juno",
      clock: 1,
      file: S6,
      ops: [{ op: "make", file: S6, text: page("<p>New</p>") }],
    };
    expect(fileNow(S6, null, [make]).file?.text).toBe(page("<p>New</p>"));
    const undoMake: OpStep = {
      seat: "juno",
      clock: 2,
      file: S6,
      ops: [{ op: "undo", of: { seat: "juno", clock: 1 } }],
    };
    expect(fileNow(S6, null, [make, undoMake]).file).toBeNull();
    const change: OpStep = {
      seat: "juno",
      clock: 3,
      file: S6,
      ops: [{ op: "text", id: "s:juno:1:0", to: "Newer", from: "New" }],
    };
    const drop: OpStep = {
      seat: "mira",
      clock: 2,
      file: S6,
      ops: [{ op: "drop", file: S6, was: page("<p>New</p>") }],
    };
    const dropped = fileNow(S6, null, [make, drop, change]);
    expect(dropped.file).toBeNull();
    expect(dropped.lost).toHaveLength(1);

    const theme = ":root {\n  --color-brand: #0ea5e9;\n}\n";
    const tokens = (...steps: ReadonlyArray<OpStep>) =>
      fileNow("theme.css", { text: theme, ids: new Map() }, steps).file?.text;
    const brand = (seat: string, clock: number, to: string): OpStep => ({
      seat,
      clock,
      file: "theme.css",
      ops: [{ op: "token", id: "t:--color-brand", to, from: "#0ea5e9" }],
    });
    expect(tokens(brand("mira", 4, "#e11d48"), brand("juno", 4, "#16a34a"))).toContain("#e11d48");

    const places = (...steps: ReadonlyArray<OpStep>) =>
      JSON.parse(
        fileNow("design.json", { text: "{}\n", ids: new Map() }, steps).file!.text,
      ) as unknown;
    const place = (seat: string, clock: number, screen: string, x: number): OpStep => ({
      seat,
      clock,
      file: "design.json",
      ops: [{ op: "entry", id: `/places/${screen}`, to: { x, y: 0 }, from: null }],
    });
    expect(places(place("juno", 3, "home.html", 10), place("mira", 3, "plans.html", 20))).toEqual({
      places: { "home.html": { x: 10, y: 0 }, "plans.html": { x: 20, y: 0 } },
    });
  });

  // witness: packages/shared/src/design/ops.ts | } else if (standing === null) standing = one; → } else if (true) standing = one;
  it("DSG-OPS-MAKETWICE: Two people's new pages of one name: the first made stands, the later make is lost and told with who holds the name, never put over it in silence; breaks: Ana's new page is replaced by Ben's without a word", () => {
    const S6 = "s6.html";
    const ana: OpStep = {
      seat: "juno",
      clock: 3,
      file: S6,
      ops: [{ op: "make", file: S6, text: page("<p>Ana</p>") }],
    };
    const ben: OpStep = {
      seat: "mira",
      clock: 3,
      file: S6,
      ops: [{ op: "make", file: S6, text: page("<p>Ben</p>") }],
    };
    for (const steps of [
      [ana, ben],
      [ben, ana],
    ]) {
      const now = fileNow(S6, null, steps);
      expect(now.file?.text).toContain("Ana");
      expect(now.lost).toEqual([{ step: ben, op: ben.ops[0], by: { seat: "juno", clock: 3 } }]);
    }
  });

  // witness: packages/shared/src/design/ops.ts |       (named.length === 0 ? beforeIn(one, last) : named.some((id) => gone.has(id))); →       beforeIn(one, last);
  it("DSG-OPS-MADEANEW: A page made again after a drop holds nothing its deleter had of the old page, by the ids the drop carries, and whatever the deleter did not have stays, whatever its counter: a box put into the old page unheard, one put into the new page numbered before the make; a drop from outside without ids takes all before it; breaks: Ana's line comes back in the agent's new page, or Ben's box in the new page goes with the old one", () => {
    const old = project(page("<h1>Menu</h1>"));
    const box = (seat: string, clock: number, mark: string): OpStep =>
      step(seat, clock, {
        op: "insert",
        id: `s:${seat}:${String(clock)}:0`,
        parent: "body",
        after: null,
        html: `<div class="rect">${mark}</div>`,
      });
    const line = box("ana", 2, "Our menu");
    const into = step("ana", 3, {
      op: "insert",
      id: "s:ana:3:0",
      parent: "s:ana:2:0",
      after: null,
      html: "<b>Bold</b>",
    });
    const look = step("ana", 4, {
      op: "attr",
      id: "s:ana:3:0",
      name: "data-x",
      to: "1",
      from: null,
    });
    const was = page("<h1>Menu</h1>", '<div class="rect">Our menu<b>Bold</b></div>');
    const drop = (ids?: ReadonlyArray<string>) =>
      step("juno", 5, { op: "drop", file: FILE, was, ...(ids === undefined ? {} : { ids }) });
    const unheard = box("ben", 5, "Old");
    const make = step("juno", 6, { op: "make", file: FILE, text: page("<h1>Back again</h1>") });
    const behind = box("ben", 6, "New");
    const after = box("mira", 7, "Later");
    const marks = (text: string | undefined) =>
      [...(text ?? "").matchAll(/(?:class="rect"|<h1|<b)>([^<]+)</gu)].map((m) => m[1]);
    const steps = (cut: OpStep) => [line, into, look, cut, unheard, make, behind, after];
    const anew = fileNow(FILE, old, steps(drop(["c:p0:0", "s:ana:2:0", "s:ana:3:0"])));
    expect(marks(anew.file?.text).toSorted()).toEqual(["Back again", "Later", "New", "Old"]);
    expect(anew.lost).toEqual([]);
    const blind = fileNow(FILE, old, steps(drop()));
    expect(marks(blind.file?.text).toSorted()).toEqual(["Back again", "Later", "New"]);
  });

  // witness: packages/shared/src/design/ops.ts |         if (op.op === "drop" && !(steps === known && takenBack(stepKey(step)))) →         if (false)
  it("DSG-OPS-ANEWSAVED: A page made again folds to the page the plain fold of all its steps gives, whatever its saves hold: from the project only where they hold that make and it stood in them, else from the make with every saved step; in every order and every cut of the saves; breaks: after a page went and an agent wrote it anew, a later save takes away its things or the looks set on them", () => {
    const P = "plans.html";
    const two = page("<p>p1</p>", "<p>p2</p>");
    const anew = page('<div class="k">k25</div>', '<div class="k">k25b</div>');
    type Made = (clock: number, at: (n: number) => number) => OpStep;
    const by =
      (seat: string, ops: (at: (n: number) => number) => ReadonlyArray<Op>): Made =>
      (clock, at) => ({ seat, clock, file: P, ops: ops(at) });
    const drop = (was: string, ids: ReadonlyArray<string>): Op => ({
      op: "drop",
      file: P,
      was,
      ids,
    });
    const make = (text: string): Op => ({ op: "make", file: P, text });
    const look = (id: string): Op => ({ op: "attr", id, name: "data-x", to: "1", from: null });
    const orders = (n: number): ReadonlyArray<ReadonlyArray<number>> =>
      n === 0
        ? [[]]
        : orders(n - 1).flatMap((rest) =>
            Array.from({ length: n }, (_, at) => [...rest.slice(0, at), n - 1, ...rest.slice(at)]),
          );
    // Each step after those it names; every order of the rest, every cut of each seat's saved steps.
    const each = (
      start: string | null,
      steps: ReadonlyArray<{ made: Made; after: ReadonlyArray<number> }>,
    ) => {
      const base = start === null ? null : project(start);
      for (const order of orders(steps.length)) {
        if (
          steps.some(({ after }, at) => after.some((one) => order.indexOf(one) > order.indexOf(at)))
        )
          continue;
        const at = (n: number) => order.indexOf(n) + 1;
        const all = order.map((n, k) => steps[n]!.made(k + 1, at));
        const want = fileNow(P, base, all).file?.text;
        const seats = [...new Set(all.map(({ seat }) => seat))];
        const cuts = (k: number): ReadonlyArray<ReadonlyArray<number>> =>
          k === seats.length
            ? [[]]
            : cuts(k + 1).flatMap((rest) =>
                [0, ...all.filter(({ seat }) => seat === seats[k]).map(({ clock }) => clock)].map(
                  (one) => [one, ...rest],
                ),
              );
        for (const cut of cuts(0)) {
          const holds = (one: OpStep) => one.clock <= cut[seats.indexOf(one.seat)]!;
          const held = all.filter(holds);
          const fresh = all.filter((one) => !holds(one));
          const saved = fileNow(P, base, held).file;
          const atSave = new Map(saved === null ? [] : [[P, saved] as const]);
          const read = [...knownFor(held, fresh, atSave), ...fresh];
          // With the saves' holds, and without them, as a Mate's server folds.
          expect(fileNow(P, saved, read, { holds }).file?.text).toBe(want);
          expect(fileNow(P, saved, read).file?.text).toBe(want);
        }
      }
    };
    const k25 = (at: (n: number) => number, n: number) => `s:juno:${String(at(n))}:0`;
    // F1's files 9000117: Ben empties the page, Ana drops it, the agent writes it anew, Ben's look.
    each(two, [
      {
        made: by("ben", () => [
          {
            op: "delete",
            id: "c:p0:0",
            was: "<p>p1</p>",
            ids: ["c:p0:0"],
            parent: "body",
            after: null,
          },
          {
            op: "delete",
            id: "c:p0:1",
            was: "<p>p2</p>",
            ids: ["c:p0:1"],
            parent: "body",
            after: null,
          },
        ]),
        after: [],
      },
      { made: by("ana", () => [drop(page(), [])]), after: [0] },
      { made: by("juno", () => [make(anew)]), after: [1] },
      { made: by("ben", (at) => [look(k25(at, 2))]), after: [2] },
    ]);
    // An empty old page; two makes after one drop; made again twice.
    each(page(), [
      { made: by("ana", () => [drop(page(), [])]), after: [] },
      { made: by("juno", () => [make(anew)]), after: [0] },
      { made: by("ben", (at) => [look(k25(at, 1))]), after: [1] },
    ]);
    each(two, [
      { made: by("ana", () => [drop(two, ["c:p0:0", "c:p0:1"])]), after: [] },
      { made: by("juno", () => [make(anew)]), after: [0] },
      { made: by("mira", () => [make(page("<h2>B</h2>"))]), after: [0] },
      { made: by("ben", (at) => [look(k25(at, 1))]), after: [1] },
    ]);
    each(two, [
      { made: by("ana", () => [drop(two, ["c:p0:0", "c:p0:1"])]), after: [] },
      { made: by("juno", () => [make(anew)]), after: [0] },
      {
        made: by("ana", (at) => [drop(anew, [k25(at, 1), `s:juno:${String(at(1))}:1`])]),
        after: [1],
      },
      { made: by("juno", () => [make(page("<p>third</p>"))]), after: [2] },
      { made: by("ben", (at) => [look(k25(at, 3))]), after: [3] },
    ]);
    // Ben's box, put into the old page unheard by Ana, stays in the page made again, with his nudge.
    const box = (at: (n: number) => number) => `s:ben:${String(at(0))}:0`;
    const nudge = (id: string): Op => ({
      op: "style",
      id,
      prop: "left",
      to: "30px",
      from: "10px",
      add: ["left-[30px]"],
      drop: ["left-[10px]"],
    });
    each(two, [
      {
        made: by("ben", (at) => [
          {
            op: "insert",
            id: box(at),
            html: '<div class="b left-[10px]">Box</div>',
            parent: "body",
            after: "c:p0:1",
          },
        ]),
        after: [],
      },
      { made: by("ben", (at) => [nudge(box(at))]), after: [0] },
      { made: by("ana", () => [drop(two, ["c:p0:0", "c:p0:1"])]), after: [] },
      { made: by("juno", () => [make(anew)]), after: [2] },
    ]);
    // Ana makes the page and takes it back, Ben makes it anew and nudges what he made in it.
    each(null, [
      { made: by("ana", () => [make(two)]), after: [] },
      {
        made: by("ana", (at) => [{ op: "undo", of: { seat: "ana", clock: at(0) } }]),
        after: [0],
      },
      {
        made: by("ben", () => [make(page('<div class="b left-[10px]">Box</div>'))]),
        after: [1],
      },
      { made: by("ben", (at) => [nudge(`s:ben:${String(at(2))}:0`)]), after: [2] },
      {
        made: by("juno", () => [
          { op: "head", to: { title: "Plans" }, from: { title: "Guestbook" } },
        ]),
        after: [2],
      },
    ]);
    // A look of a day the log no longer holds lives in the project alone: kept where it holds the make.
    const drop0 = by("ana", () => [drop(two, ["c:p0:0", "c:p0:1"])])(1, () => 0);
    const make0 = by("juno", () => [make(anew)])(2, () => 0);
    const looked = {
      text: page('<div class="k" data-x="1">k25</div>', '<div class="k">k25b</div>'),
      ids: new Map([
        [0, "s:juno:2:0"],
        [1, "s:juno:2:1"],
      ] as const),
    };
    expect(fileNow(P, looked, [drop0, make0], { holds: () => true }).file?.text).toBe(looked.text);
    expect(
      fileNow(P, project(two), [drop0, make0], { holds: (one) => one.seat === "ana" }).file?.text,
    ).toBe(anew);
  });

  /**
   * Random sets of three Mates' steps on a page and a page made and dropped, each step on what its
   * Mate heard, and a random cut of them held by the saves: `each` is called with every set.
   */
  const threeMates = (
    plays: number,
    each: (set: {
      readonly play: number;
      readonly steps: ReadonlyArray<OpStep>;
      readonly cut: OpHolds;
      readonly known: ReadonlyArray<OpStep>;
      readonly unsaved: ReadonlyArray<OpStep>;
      readonly saved: ReadonlyMap<string, IdText>;
      readonly rand: (n: number) => number;
    }) => void,
  ) => {
    const S1 = "s1.html";
    const base = new Map([
      [FILE, project(page('<div class="k">A</div>', '<div class="k">B</div>'))],
    ]);
    let seed = 7;
    const rand = (n: number) => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return Math.floor((seed / 2_147_483_648) * n);
    };
    const pick = <T>(list: ReadonlyArray<T>): T => list[rand(list.length)]!;
    const seats = ["ben", "juno", "mira"];
    const order = (a: OpStep, b: OpStep) => a.clock - b.clock || (a.seat < b.seat ? -1 : 1);
    const now = (file: string, steps: ReadonlyArray<OpStep>) =>
      fileNow(
        file,
        base.get(file) ?? null,
        steps.filter((one) => one.file === file),
      ).file;
    // A person's or an agent's act on what stands after every step before it in the order.
    const act = (steps: ReadonlyArray<OpStep>, n: number): string | null | undefined => {
      const text = now(FILE, steps)?.text ?? "";
      const words = [...text.matchAll(/class="k"(?: data-x="\d+")?>(K?\w+)</gu)].map((m) => m[1]!);
      const leaves = [...text.matchAll(/<div class="k"(?: data-x="\d+")?>(K?\w+)<\/div>/gu)];
      // A box with what is in it, one deep.
      const boxes = [
        ...text.matchAll(
          /<div class="k"(?: data-x="\d+")?>K?\w+(?:<div class="k"(?: data-x="\d+")?>K?\w+<\/div>)*<\/div>/gu,
        ),
      ];
      const box = `<div class="k">K${String(n)}</div>`;
      switch (rand(6)) {
        case 0:
          return text.replace("</body>", `  ${box}\n</body>`);
        case 1:
          if (words.length === 0) return undefined;
          return text.replace(
            new RegExp(`>${pick(words)}<`, "u"),
            (m) => `${m.slice(0, -1)}${box}<`,
          );
        case 2: {
          if (words.length === 0) return undefined;
          const word = pick(words);
          return text.replace(
            new RegExp(`class="k"(?: data-x="\\d+")?>${word}<`, "u"),
            `class="k" data-x="${String(n)}">${word}<`,
          );
        }
        case 3: {
          if (boxes.length === 0) return undefined;
          return text.replace(pick(boxes)[0], "");
        }
        case 4: {
          if (leaves.length === 0) return undefined;
          const leaf = pick(leaves)[0];
          return text.replace(leaf, "").replace("</body>", `  ${leaf}\n</body>`);
        }
        default: {
          // Into another box, after its words.
          if (leaves.length === 0 || words.length === 0) return undefined;
          const leaf = pick(leaves)[0];
          const into = pick(words);
          const out = text.replace(leaf, "");
          return out.replace(new RegExp(`>${into}<`, "u"), `>${into}${leaf}<`);
        }
      }
    };
    for (let play = 0; play < plays; play++) {
      const steps: Array<OpStep> = [];
      let clock = 1;
      let last = "";
      // What each Mate heard of each other's steps, in their order: a part that only grows.
      const heard = new Map(seats.map((seat) => [seat, new Map(seats.map((o) => [o, 0]))]));
      for (let n = 0; n < 3 + rand(6); n++) {
        const seat = pick(seats);
        const ears = heard.get(seat)!;
        for (const other of seats) {
          const all = steps.filter((one) => one.seat === other).length;
          const was = ears.get(other)!;
          ears.set(other, other === seat ? all : was + rand(all - was + 1));
        }
        const seen = seats.flatMap((other) =>
          steps.filter((one) => one.seat === other).slice(0, ears.get(other)),
        );
        // Each step later than the one before it in the order: a step names only what it saw.
        if (seat <= last || rand(2) === 0) clock++;
        last = seat;
        const own = seen.filter((one) => one.seat === seat);
        const roll = rand(10);
        if (roll < 2 && own.length > 0) {
          const of = pick(own);
          steps.push({
            seat,
            clock,
            file: of.file,
            ops: [{ op: "undo", of: { seat: of.seat, clock: of.clock } }],
          });
          continue;
        }
        if (roll < 5) {
          const page1 = now(S1, seen);
          const ops = fileOps(S1, page1, page1 === null ? page('<div class="k">S</div>') : null, {
            seat,
            clock,
          });
          steps.push({ seat, clock, file: S1, ops });
          continue;
        }
        const before = now(FILE, seen);
        const after = act(seen, n);
        if (before === null || after === undefined || after === before.text) continue;
        steps.push({ seat, clock, file: FILE, ops: fileOps(FILE, before, after, { seat, clock }) });
      }
      // Each seat's saves hold a part of its steps in each file, in counter order.
      const cut = new Map(
        seats.map((seat) => [
          seat,
          new Map(
            [FILE, S1].map((file) => {
              const own = steps.filter((one) => one.seat === seat && one.file === file);
              return [file, own.length === 0 ? 0 : pick([0, ...own.map(({ clock }) => clock)])];
            }),
          ),
        ]),
      );
      const held = (one: OpStep) => (cut.get(one.seat)?.get(one.file) ?? 0) >= one.clock;
      const known = steps.filter(held);
      const unsaved = steps.filter((one) => !held(one)).toSorted(order);
      const saved = new Map(
        [FILE, S1].flatMap((file) => {
          const it = now(file, known);
          return it === null ? [] : [[file, it] as const];
        }),
      );
      each({ play, steps, cut, known, unsaved, saved, rand });
    }
  };

  // witness: packages/shared/src/design/ops.ts |     const saved = saveText(file, input.project.get(file) ?? null, input.known, ready, held); →     const saved = shown.file;
  it("DSG-OPS-SAVEONEFOLD: Whatever steps three Mates took, whatever cut the saves hold and whatever a Mate heard, the text it saves is the one fold every Mate that takes the save in folds again, of the saved page, the saved steps and exactly the steps the save takes; breaks: a Mate writes what it sees, others' heard steps in it, and the save's steps do not give its text (211)", () => {
    let checked = 0;
    threeMates(600, ({ play, cut, known, unsaved, saved, rand }) => {
      const seat = unsaved[0]?.seat;
      if (seat === undefined) return;
      const theirs = unsaved.filter((one) => one.seat !== seat && rand(2) > 0);
      const put = designOps({
        project: saved,
        holds: cut,
        known,
        seat,
        mine: unsaved.filter((one) => one.seat === seat),
        theirs,
      });
      const held = (one: OpStep) =>
        (cut.get(one.seat)?.get(one.file) ?? -Infinity) >= one.clock ||
        known.some(
          (each) => each.seat === one.seat && each.clock === one.clock && each.file === one.file,
        );
      for (const [file, page] of put.save) {
        if (!file.endsWith(".html")) continue;
        expect(page.text, `play ${String(play)} ${file}`).toBe(
          saveText(file, saved.get(file) ?? null, known, put.ready, held)?.text,
        );
        checked++;
      }
    });
    expect(checked).toBeGreaterThan(300);
  });

  // witness: packages/shared/src/design/ops.ts |         later(step, their), →         true,
  it("DSG-OPS-EARLIESTGOES: Whatever steps three Mates took and whatever cut of them the saves hold, the earliest step in the order that no save holds never waits at its Mate, whatever else it heard: what a step waits on is always earlier, so no two Mates wait on each other; breaks: Ben makes a page, Ana drops it and her agent writes it anew, and both Mates say saving until the 45 s let-go", () => {
    let checked = 0;
    threeMates(1500, ({ play, steps, cut, known, unsaved, saved, rand }) => {
      const first = unsaved[0];
      if (first === undefined) return;
      // What its Mate heard of the others' unsaved steps: any part of them.
      const theirs = unsaved.filter((one) => one.seat !== first.seat && rand(4) > 0);
      const put = designOps({
        project: saved,
        holds: cut,
        known,
        seat: first.seat,
        mine: unsaved.filter((one) => one.seat === first.seat),
        theirs,
      });
      expect(
        put.ready.some((one) => one.clock === first.clock && one.file === first.file),
        `play ${String(play)}: ${JSON.stringify({ first, cut: [...cut], steps })}`,
      ).toBe(true);
      checked++;
    });
    expect(checked).toBeGreaterThan(1000);
  });

  // witness: packages/shared/src/design/ops.ts |         (id) => !standing.has(id) && here.some((one) => one.it.names.has(id)), →         (id) => here.some((one) => one.it.names.has(id)),
  it("DSG-OPS-BESIDEMOVESNOTHING: A new box put beside a thing a saved group once held moves nothing else: Ana grouped h1 and k87 and took it back, Ben then put h1 at the end; her box after k87, or after h1, stands there and every other thing stays as saved; breaks: h1 goes back to the head of the page, as the saved group laid it again (211 after the swap)", () => {
    const base = `<!doctype html>\n<html>\n<body>\n${["h1", "A", "k87", "C"].map((k) => `  <div data-k="${k}">${k}</div>\n`).join("")}</body>\n</html>\n`;
    const ids = [...idsOf(base, "p0").values()];
    const [h1, A, k87, C] = [ids[0]!, ids[1]!, ids[2]!, ids[3]!];
    const g = "s:juno.ana:5:0";
    const saved = [
      step(
        "juno.ana",
        5,
        { op: "insert", id: g, parent: "body", after: A, html: "<div></div>" },
        { op: "move", id: h1, from: { parent: "body", after: null }, parent: g, after: null },
        { op: "move", id: k87, from: { parent: "body", after: A }, parent: g, after: h1 },
      ),
      step("juno.ana", 6, { op: "undo", of: { seat: "juno.ana", clock: 5 } }),
      step("mira.ben", 7, {
        op: "move",
        id: h1,
        from: { parent: "body", after: null },
        parent: "body",
        after: C,
      }),
    ];
    const page = fileNow(FILE, project(base), saved).file!;
    const order = (text: string | undefined) =>
      [...(text ?? "").matchAll(/data-k="(\w+)"/gu)].map((match) => match[1]).join(" ");
    const beside = (anchor: string) =>
      order(
        designOps({
          project: new Map([[FILE, page]]),
          holds: new Map(),
          known: saved,
          seat: "juno",
          mine: [
            step("juno.ana", 19, {
              op: "insert",
              id: "s:juno.ana:19:0",
              parent: "body",
              after: anchor,
              html: `<div data-k="X">X</div>`,
            }),
          ],
          theirs: [],
        }).save.get(FILE)?.text,
      );
    expect([order(page.text), beside(k87), beside(h1)]).toEqual([
      "A k87 C h1",
      "A k87 X C h1",
      "A k87 C h1 X",
    ]);
  });

  // witness: packages/shared/src/design/ops.ts |       if (theirs.length > 0) →       if (false)
  it("DSG-OPS-UNDOONEOFTWO: An undo lifts only its maker's own deletion: Ana and Ben delete h1 in one moment, Ben takes his back, and h1 stays gone, at his save as in his view; where only Ben deleted it, his undo brings it back; breaks: h1 comes back at Ben's save though Ana's deletion stands (A74)", () => {
    const base = `<!doctype html>\n<html>\n<body>\n  <h1 data-k="h1">Hello</h1>\n  <p data-k="p">x</p>\n</body>\n</html>\n`;
    const h1 = [...idsOf(base, "p0").values()][0]!;
    const gone = (seat: string, clock: number) =>
      step(seat, clock, {
        op: "delete",
        id: h1,
        ids: [h1],
        parent: "body",
        after: null,
        was: `<h1 data-k="h1">Hello</h1>`,
      });
    const ana = gone("juno.ana", 5);
    const ben = gone("mira.ben", 5);
    const back = step("mira.ben", 6, { op: "undo", of: { seat: "mira.ben", clock: 5 } });
    const stands = (known: ReadonlyArray<OpStep>) => {
      const page = fileNow(FILE, project(base), known).file!;
      const put = designOps({
        project: new Map([[FILE, page]]),
        holds: new Map(),
        known,
        seat: "mira",
        mine: [ben, back],
        theirs: [],
      });
      return [put.see, put.save].map((files) => files.get(FILE)?.text.includes(`data-k="h1"`));
    };
    expect([stands([ana]), stands([])]).toEqual([
      [false, false],
      [true, true],
    ]);
  });

  // witness: packages/shared/src/design/ops.ts |         if (op.op === "drop" && !(steps === known && takenBack(stepKey(step)))) →         if (op.op === "drop")
  it("DSG-OPS-BROUGHTBACKATREST: On a page dropped and brought back, an act elsewhere leaves a line letter for letter as its save holds it: a bold typed before an italic, an italic before a bold, two bolds side by side, each by the last save; breaks: every saved step of the page is laid again at the act, and the blank between the two marks goes (pSwIAJ: the bold went behind the italic)", () => {
    const line = (first: string, tag: string) => {
      const base = `<!doctype html>\n<html>\n<body>\n  <p data-k="f5">Hello ${first}</p>\n  <div data-k="x">x</div>\n</body>\n</html>\n`;
      const all = [...idsOf(base, "p0").values()];
      const [f5, mark, x] = [all[0]!, all[1]!, all[2]!];
      const made = "s:mira.ben:6:0";
      const steps = [
        step("juno.ana", 2, { op: "drop", file: FILE, was: base, ids: all }),
        step("juno.ana", 3, { op: "undo", of: { seat: "juno.ana", clock: 2 } }),
        step(
          "mira.ben",
          6,
          { op: "insert", id: made, parent: f5, after: null, html: `<${tag}></${tag}>` },
          {
            op: "runs",
            id: f5,
            from: ["Hello ", { node: mark, runs: ["world"] }],
            to: ["t29x ", { node: made, runs: ["b29"] }, " ", { node: mark, runs: ["world"] }],
          },
        ),
      ];
      const page = fileNow(FILE, project(base), steps).file!;
      const act = step("zz.t", 99, { op: "attr", id: x, name: "data-zz", to: "1", from: null });
      const put = designOps({
        project: new Map([[FILE, page]]),
        holds: new Map(),
        known: steps,
        seat: "zz",
        mine: [act],
        theirs: [],
      });
      const words = (text: string | undefined) =>
        /<p data-k="f5">([\s\S]*?)<\/p>/u.exec(text ?? "")?.[1];
      return [words(page.text), words(put.save.get(FILE)?.text)];
    };
    expect([
      line(`<i data-k="i">world</i>`, "b"),
      line(`<b data-k="b">world</b>`, "i"),
      line(`<b data-k="b1">world</b>`, "b"),
    ]).toEqual([
      [`t29x <b>b29</b> <i data-k="i">world</i>`, `t29x <b>b29</b> <i data-k="i">world</i>`],
      [`t29x <i>b29</i> <b data-k="b">world</b>`, `t29x <i>b29</i> <b data-k="b">world</b>`],
      [`t29x <b>b29</b> <b data-k="b1">world</b>`, `t29x <b>b29</b> <b data-k="b1">world</b>`],
    ]);
  });

  // Ana changes a heading with a mark, as the canvas sends it; Ben retypes it over hers; Ana undoes.
  const marked = (mark: string, act: "retype" | "unwrap") => {
    const text = `<title>Home</title>\n<body>\n  <h1>${mark}</h1>\n</body>\n`;
    const start = project(text);
    const tree = readScreen(text);
    const h1 = [...tree.nodes.values()].find((node) => node.tag === "h1")!;
    const ops = editOps(
      start,
      act === "retype"
        ? { kind: "words", node: h1.id, runs: ["Swap plants with Ana 5235"] }
        : { kind: "unwrap", node: h1.children[0]! },
      { seat: "juno.ana", clock: 3 },
      () => null,
      tree,
    );
    if (!Array.isArray(ops)) throw new Error("ids apart");
    const hers = step("juno.ana", 3, ...ops);
    const herPage = fileNow(FILE, start, [hers]).file!;
    const herTree = readScreen(herPage.text);
    const benOps = editOps(
      herPage,
      {
        kind: "words",
        node: [...herTree.nodes.values()].find((node) => node.tag === "h1")!.id,
        runs: ["Ben swaps all plants 5235"],
      },
      { seat: "mira.ben", clock: 5 },
      () => null,
      herTree,
    );
    if (!Array.isArray(benOps)) throw new Error("ids apart");
    const his = step("mira.ben", 5, ...benOps);
    const back = step("juno.ana", 9, { op: "undo", of: { seat: "juno.ana", clock: 3 } });
    const line = (page: string | undefined) => /<h1>([\s\S]*?)<\/h1>/u.exec(page ?? "")?.[1];
    const fold = (
      known: ReadonlyArray<OpStep>,
      mine: ReadonlyArray<OpStep>,
      theirs: ReadonlyArray<OpStep>,
    ) => {
      const put = designOps({
        project: new Map([[FILE, known.length === 0 ? start : fileNow(FILE, start, known).file!]]),
        holds: new Map(),
        known,
        seat: mine[0]?.seat.split(".")[0] ?? "juno",
        mine,
        theirs,
      });
      return {
        line: line(put.save.get(FILE)?.text),
        seen: line(put.see.get(FILE)?.text),
        told: put.lost.map(({ op }) => op.op),
      };
    };
    return { hers, his, back, fold };
  };
  const end = `Plants to swap near <span class="font-normal">you</span>`;

  // witness: packages/shared/src/design/ops.ts |     for (const id of marksOf(typed)) if (!typed.saved || !onPage.has(id)) keepOut(id); →     ;
  it("DSG-OPS-UNDOMARKS: An undo of a typing is decided once for its line, words and the marks it took out together: Ana retypes a heading that held a mark, Ben types over hers, her undo does not take, and the mark stays out with her words; breaks: “Ben swaps all plants 5235you”, the mark back beside his words (live, run109)", () => {
    const { hers, his, back, fold } = marked(end, "retype");
    const { line, told } = fold([hers, his], [back], []);
    expect({ line, told }).toEqual({ line: "Ben swaps all plants 5235", told: ["undo"] });
  });

  // witness: packages/shared/src/design/ops.ts |       !undosOf(stepKey(one.stamp)).some((undo) => undo.undoneBy !== undefined) →       false
  it("DSG-OPS-UNDOMARKSNOW: A line retyped and taken back before anything is saved is as it stood, letter for letter, its marks where they were, also a mark in the middle; and Ben's words typed over hers before her undo stand; breaks: “Plants near <em>to swap</em> you”, or her old line over his words", () => {
    const middle = marked(`Plants <em>to swap</em> near you`, "retype");
    const over = marked(end, "retype");
    expect([
      middle.fold([], [middle.hers, middle.back], []).line,
      over.fold([], [over.hers, over.back], [over.his]).seen,
    ]).toEqual([`Plants <em>to swap</em> near you`, "Ben swaps all plants 5235"]);
  });

  // witness: packages/shared/src/design/ops.ts |         for (const id of marksOf(held)) keepOut(id); →         ;
  it("DSG-OPS-UNDOMARKSFIRST: Her undo saved before Ben's typing over her words, made before he heard it, lets his line stand as he typed it, and her mark that the undo brought back goes with her words; breaks: “Ben swaps all plants 5235you”", () => {
    const { hers, his, back, fold } = marked(end, "retype");
    expect(fold([hers, back], [his], []).line).toBe("Ben swaps all plants 5235");
  });

  // witness: packages/shared/src/design/ops.ts |           (op.op === "runs" && named(op.to, put)) || (op.op === "insert" && op.among !== undefined), →           op.op === "runs" && named(op.to, put),
  it("DSG-OPS-UNDOMARKOFF: A look Ana took off a word by the format press stays off where Ben then typed the line anew: her undo does not take and she is told; where nobody typed after her, her undo puts it back as it stood; breaks: “Ben swaps all plants <span>you</span>5235”", () => {
    const { hers, his, back, fold } = marked(end, "unwrap");
    expect([fold([hers, his], [back], []).line, fold([hers], [back], []).line]).toEqual([
      "Ben swaps all plants 5235",
      end,
    ]);
  });

  // witness: packages/shared/src/design/ops.ts |   const named = new Set(namesIn(runs)); →   const named = new Set(keptIn(runs));
  it("DSG-OPS-MARKINMARK: A mark inside a mark stays as it stood when the line's words change around them: “a <i>b <b>c</b></i>” with its first word retyped; breaks: a blank more inside the outer mark, “x <i>b <b>c</b> </i>”", () => {
    const line = (inside: string) => {
      const text = `<title>Home</title>\n<body>\n  <h1>${inside}</h1>\n</body>\n`;
      const tree = readScreen(text);
      const h1 = [...tree.nodes.values()].find((node) => node.tag === "h1")!;
      const [first, ...rest] = runsOf(text, tree, h1.id);
      const ops = editOps(
        project(text),
        { kind: "words", node: h1.id, runs: [`x${(first as string).slice(1)}`, ...rest] },
        { seat: "juno.ana", clock: 2 },
        () => null,
        tree,
      );
      if (!Array.isArray(ops)) throw new Error("ids apart");
      return /<h1>([\s\S]*?)<\/h1>/u.exec(
        fileNow(FILE, project(text), [step("juno.ana", 2, ...ops)]).file!.text,
      )?.[1];
    };
    expect([line("a <i>b <b>c</b></i>"), line("a <i>b <b>c</b></i> d")]).toEqual([
      "x <i>b <b>c</b></i>",
      "x <i>b <b>c</b></i> d",
    ]);
  });

  // witness: packages/shared/src/design/ops.ts |               ...((op.op === "insert" || op.op === "move") && op.after !== null →               ...(false
  it("DSG-OPS-AFTERWAITS: A box put right after one a colleague drew a moment ago, not saved yet, waits for that one's save and then keeps its place beside it; breaks: Juno saves Ana's box first, before Mira's is saved, and it stands at the front of the page for good (A69)", () => {
    const base = `<!doctype html>\n<html>\n<body>\n${["A", "C"].map((k) => `  <div data-k="${k}">${k}</div>\n`).join("")}</body>\n</html>\n`;
    const [A] = [...idsOf(base, "p0").values()];
    const his = step("mira.ben", 5, {
      op: "insert",
      id: "s:mira.ben:5:0",
      parent: "body",
      after: A!,
      html: `<div data-k="M">M</div>`,
    });
    const hers = step("juno.ana", 6, {
      op: "insert",
      id: "s:juno.ana:6:0",
      parent: "body",
      after: "s:mira.ben:5:0",
      html: `<div data-k="X">X</div>`,
    });
    const order = (text: string | undefined) =>
      [...(text ?? "").matchAll(/data-k="(\w)"/gu)].map((match) => match[1]).join("");
    const first = designOps({
      project: new Map([[FILE, project(base)]]),
      holds: new Map(),
      known: [],
      seat: "juno",
      mine: [hers],
      theirs: [his],
    });
    const savedHis = fileNow(FILE, project(base), [his]).file!;
    const then = designOps({
      project: new Map([[FILE, savedHis]]),
      holds: new Map(),
      known: [his],
      seat: "juno",
      mine: [hers],
      theirs: [],
    });
    expect([first.waiting, order(then.save.get(FILE)?.text)]).toEqual([[hers], "AMXC"]);
  });

  // witness: packages/shared/src/design/ops.ts |       if (gone.length > 0) placing.set(stepKey(step), new Set(gone)); →       void gone;
  it("DSG-OPS-SAVEGIVESTEXT: A save's text is what its carried steps give on its saved page, by the one fold every Mate that takes it in folds again: Ana's box put after one Mira's saved deletion took out, stamped after it, stands where that one stood; breaks: Juno's save puts it first while every other Mate reads it after A, the save's steps do not give its text and Juno's next steps wait for good (211, 1344)", () => {
    const base = `<!doctype html>\n<html>\n<body>\n${["A", "B", "C"].map((k) => `  <div data-k="${k}">${k}</div>\n`).join("")}</body>\n</html>\n`;
    const ids = [...idsOf(base, "p0").values()];
    const [A, B] = [ids[0]!, ids[1]!];
    const gone = step("mira.ben", 5, {
      op: "delete",
      id: B,
      ids: [B],
      parent: "body",
      after: A,
      was: `<div data-k="B">B</div>`,
    });
    const saved = fileNow(FILE, project(base), [gone]).file!;
    const box = step("juno.ana", 6, {
      op: "insert",
      id: "s:juno.ana:6:0",
      parent: "body",
      after: B,
      html: `<div data-k="X">X</div>`,
    });
    const put = designOps({
      project: new Map([[FILE, saved]]),
      holds: new Map(),
      known: [gone],
      seat: "juno",
      mine: [box],
      theirs: [],
    });
    const order = (text: string | undefined) =>
      [...(text ?? "").matchAll(/data-k="(\w)"/gu)].map((match) => match[1]).join("");
    const taken = saveText(FILE, saved, [gone], put.ready, (one) => one === gone);
    expect([order(put.save.get(FILE)?.text), order(taken?.text)]).toEqual(["AXC", "AXC"]);
  });

  // witness: packages/shared/src/design/ops.ts |     !undone.has(stepKey(drop.step)) && →     true &&
  it("DSG-OPS-REDODROP: A page's deletion taken back and done again takes the page again, also where the save holds the page its taking back brought back; breaks: Ana deletes a page, takes that back, her Mate saves, she redoes the deletion and the page stays, at her Mate and in her save (A55)", () => {
    const S9 = "s9.html";
    const text = page("<p>Nine</p>");
    const on = (clock: number, op: Op): OpStep => ({
      seat: "juno.ana",
      clock,
      file: S9,
      ops: [op],
    });
    const make = on(1, { op: "make", file: S9, text });
    const made = fileNow(S9, null, [make]).file!;
    const drop = on(2, { op: "drop", file: S9, was: made.text, ids: [...made.ids.values()] });
    const back = on(3, { op: "undo", of: { seat: "juno.ana", clock: 2 } });
    const redo = on(4, { op: "undo", of: { seat: "juno.ana", clock: 3 } });
    const saved = fileNow(S9, null, [make, drop, back]).file!;
    const put = designOps({
      project: new Map([[S9, saved]]),
      holds: new Map(),
      known: [make, drop, back],
      seat: "juno",
      mine: [redo],
      theirs: [],
    });
    expect([put.see.has(S9), put.save.has(S9), put.ready]).toEqual([false, false, [redo]]);
  });

  // witness: packages/shared/src/design/ops.ts |       (savedMake === null ? standing === first : stepKey(savedMake) === stepKey(standing.stamp)); →       (standing === first || (savedMake !== null && stepKey(savedMake) === stepKey(standing.stamp)));
  it("DSG-OPS-REDOMAKE: A page's first make, taken back and redone after an agent made the page anew and that make was saved, stands as its own page and the agent's make is lost to it, whatever the project's text; breaks: Ana redoes her new page and gets the agent's page instead, hers gone with nobody told", () => {
    const S25 = "s25.html";
    const on = (seat: string, clock: number, op: Op): OpStep => ({
      seat,
      clock,
      file: S25,
      ops: [op],
    });
    const ana = on("juno.t0", 1, { op: "make", file: S25, text: page("<p>Ana</p>") });
    const back = on("juno.t0", 2, { op: "undo", of: { seat: "juno.t0", clock: 1 } });
    const agent = on("juno", 3, { op: "make", file: S25, text: page("<p>Agent</p>") });
    const redo = on("juno.t0", 4, { op: "undo", of: { seat: "juno.t0", clock: 2 } });
    // The project's text after the agent's save: its page.
    const saved = { text: page("<p>Agent</p>"), ids: madeIds(page("<p>Agent</p>"), agent) };
    const held = new Set([ana, back, agent]);
    const now = fileNow(S25, saved, [ana, back, agent, redo], { holds: (one) => held.has(one) });
    expect(now.file?.text).toContain("<p>Ana</p>");
    expect(now.lost).toEqual([
      { step: agent, op: agent.ops[0], by: { seat: "juno.t0", clock: 1 } },
    ]);
  });

  // witness: packages/shared/src/design/ops.ts |   const holding = takingBackOf([...known, ...fresh]); →   const holding = takingBackOf(fresh);
  it("DSG-OPS-KNOWNWORK: A thing its maker took back, kept by another's later look on what it made, stays in every later save, also one whose own steps name nothing of it; breaks: Ana takes back her copy of a box after Ben nudged the copy's heading, and Juno's next save of something else takes the copy and all in it away for everybody", () => {
    const start = project(page("<h1>One</h1>"));
    const copy = step("ana", 1, {
      op: "insert",
      id: "s:ana:1:0",
      parent: "body",
      after: "c:p0:0",
      html: '<div class="box"><p class="in">In</p></div>',
    });
    const back = step("ana", 2, { op: "undo", of: { seat: "ana", clock: 1 } });
    const nudge = step("ben", 3, {
      op: "attr",
      id: "s:ana:1:1",
      name: "data-x",
      to: "1",
      from: null,
    });
    const later = step("ana", 4, { op: "attr", id: "c:p0:0", name: "data-y", to: "1", from: null });
    // Each save folds from the project before it, the earlier saves' steps read through knownFor.
    let saved: IdText = start;
    let known: ReadonlyArray<OpStep> = [];
    for (const fresh of [[copy, back], [nudge], [later]]) {
      const held = new Set(known);
      saved = fileNow(
        FILE,
        saved,
        [...knownFor(known, fresh, new Map([[FILE, saved]])), ...fresh],
        {
          holds: (one) => held.has(one),
        },
      ).file!;
      known = [...known, ...fresh];
    }
    expect(saved.text).toContain('<p class="in" data-x="1">In</p>');
    expect(saved.text).toBe(fileNow(FILE, start, [copy, back, nudge, later]).file?.text);
  });

  // witness: packages/shared/src/design/ops.ts |       for (const id of insertedIds(op)) dissolved.set(id, { parent: op.parent, after: op.after }); →       for (const id of [op.id]) dissolved.set(id, { parent: op.parent, after: op.after });
  it("DSG-OPS-OWNBOX: A thing its maker drew by a later step into anything inside a piece he then takes back stands where the piece stood: in a box of the piece, not only in its root; breaks: Ana duplicates a card, draws a box into the copy's heading, takes the duplicate back, and her box is gone", () => {
    const start = project(page("<h1>One</h1>"));
    const copy = step("ana", 1, {
      op: "insert",
      id: "s:ana:1:0",
      parent: "body",
      after: "c:p0:0",
      html: '<div class="card"><p class="head">Head</p></div>',
    });
    const drawn = step("ana", 2, {
      op: "insert",
      id: "s:ana:2:0",
      parent: "s:ana:1:1",
      after: null,
      html: '<div class="k">K</div>',
    });
    const back = step("ana", 3, { op: "undo", of: { seat: "ana", clock: 1 } });
    for (const steps of [
      [copy, drawn, back],
      [back, drawn, copy],
    ]) {
      const now = fileNow(FILE, start, steps);
      expect(now.file?.text).toContain('<h1>One</h1>\n  <div class="k">K</div>');
      expect(now.file?.text).not.toContain("Head");
      expect(now.lost).toEqual([]);
    }
  });

  // witness: packages/shared/src/design/ops.ts |               ...(op.op === "make" ? droppersOf(step) : []), →               ...[],
  it("DSG-OPS-MAKEWAITSDROP: A page made again under a name another's earlier drop freed, that drop not saved yet, waits for its save; saved, it goes; breaks: Mira saves the agent's new booking-phone.html before Ana's deletion of the old one, and HQ holds two pages of one name", () => {
    const S1 = "s1.html";
    const old = { text: page("<p>Old</p>"), ids: idsOf(page("<p>Old</p>"), "p0") };
    const drop: OpStep = {
      seat: "juno.ana",
      clock: 5,
      file: S1,
      ops: [{ op: "drop", file: S1, was: old.text, ids: [...old.ids.values()] }],
    };
    const make: OpStep = {
      seat: "mira",
      clock: 6,
      file: S1,
      ops: [{ op: "make", file: S1, text: page("<p>New</p>") }],
    };
    const before = designOps({
      project: new Map([[S1, old]]),
      holds: new Map(),
      known: [],
      seat: "mira",
      mine: [make],
      theirs: [drop],
    });
    expect(before.ready).toEqual([]);
    expect(before.see.get(S1)?.text).toContain("New");
    const after = designOps({
      project: new Map(),
      holds: new Map([["juno.ana", new Map([[S1, 5]])]]),
      known: [drop],
      seat: "mira",
      mine: [make],
      theirs: [],
    });
    expect(after.ready).toEqual([make]);
    expect(after.save.get(S1)?.text).toContain("New");
  });

  // witness: packages/shared/src/design/ops.ts |               ...(op.op === "move" ? placersOf(step, op.id) : []), →               ...[],
  it("DSG-OPS-MOVEDFROM: My move of a thing out of where another's earlier unsaved move put it waits for that save, and a save of my other steps keeps what I put into the thing before; breaks: Ben puts a copy into h3, Ana moves h3 into Ben's new box unsaved, Ben drags h3 on into h2, and his save drops his own copy", () => {
    const start = project(page("<h2>Two</h2>", '<div class="h3"><div class="h4">Four</div></div>'));
    const [h2, h3, h4] = ["c:p0:0", "c:p0:1", "c:p0:2"];
    const copy = step("mira.t1", 1, {
      op: "insert",
      id: "s:mira.t1:1:0",
      parent: h3,
      after: h4,
      html: '<div class="h4">Four</div>',
    });
    const box = step("mira.t1", 2, {
      op: "insert",
      id: "s:mira.t1:2:0",
      parent: "body",
      after: null,
      html: '<div class="box"></div>',
    });
    const anas = step("juno.t0", 3, {
      op: "move",
      id: h3,
      parent: "s:mira.t1:2:0",
      after: null,
      from: { parent: "body", after: h2 },
    });
    const on = step("mira.t1", 4, {
      op: "move",
      id: h3,
      parent: h2,
      after: null,
      from: { parent: "s:mira.t1:2:0", after: null },
    });
    const put = designOps({
      project: new Map([[FILE, start]]),
      holds: new Map(),
      known: [],
      seat: "mira",
      mine: [copy, box, on],
      theirs: [anas],
    });
    expect(put.waiting).toEqual([on]);
    expect([...put.save.get(FILE)!.ids.values()]).toContain("s:mira.t1:1:0");
  });

  // witness: packages/shared/src/design/ops.ts |           ? placersOf(step, op.id) →           ? []
  it("DSG-OPS-DELETEDFROM: My deletion of a thing out of where another's earlier unsaved move put it waits for that save, as a move from there does, and a save of my other steps keeps what stood around it; breaks: Ana drags h4 out of h3 into her box, Ben drags h3 into h4 unsaved, Ana ungroups h3, and her save loses h4 and her box's place with it", () => {
    const start = project(
      page('<div class="k">Box</div>', '<div class="h3"><div class="h4">Four</div></div>'),
    );
    const [k, h3, h4] = ["c:p0:0", "c:p0:1", "c:p0:2"];
    const drag = step("juno.t0", 1, {
      op: "move",
      id: h4,
      parent: k,
      after: null,
      from: { parent: h3, after: null },
    });
    const bens = step("hull.t2", 2, {
      op: "move",
      id: h3,
      parent: h4,
      after: null,
      from: { parent: "body", after: k },
    });
    const ungroup = step("juno.t0", 3, {
      op: "delete",
      id: h3,
      was: '<div class="h3"></div>',
      ids: [h3],
      parent: h4,
      after: null,
    });
    const put = designOps({
      project: new Map([[FILE, start]]),
      holds: new Map(),
      known: [],
      seat: "juno",
      mine: [drag, ungroup],
      theirs: [bens],
    });
    expect(put.waiting).toEqual([ungroup]);
    expect([...put.save.get(FILE)!.ids.values()]).toEqual([k, h4, h3]);
  });

  // witness: packages/shared/src/design/ops.ts |     const up = above === undefined ? [] : makingsOf(above, seen); →     const up: ReadonlyArray<OpStep> = [];
  it("DSG-OPS-WORKINSIDE: A look on a thing inside a box its maker took back is work in the box, which keeps the box standing, so every later save reads it: Ana draws a box and a card into it and takes the box back, Ben nudges the card, before or after her undo in the order, and every cut of the saves, with and without their holds, gives the page the fold of all steps gives; breaks: Juno's next save of a title leaves the nudge out, Ana's undo stands again and the box is gone for everybody", () => {
    const start = project(page("<h1>One</h1>"));
    const box = step("ana", 1, {
      op: "insert",
      id: "s:ana:1:0",
      parent: "body",
      after: "c:p0:0",
      html: '<div class="g"></div>',
    });
    const card = step("ana", 2, {
      op: "insert",
      id: "s:ana:2:0",
      parent: "s:ana:1:0",
      after: null,
      html: '<div class="k left-[10px]">k</div>',
    });
    const title = step("juno", 6, {
      op: "head",
      to: { title: "Six" },
      from: { title: "Guestbook" },
    });
    for (const [back, nudged] of [
      [3, 4],
      [4, 3],
    ] as const) {
      const all = [
        box,
        card,
        step("ana", back, { op: "undo", of: { seat: "ana", clock: 1 } }),
        step("ben", nudged, {
          op: "style",
          id: "s:ana:2:0",
          prop: "left",
          to: "30px",
          from: "10px",
          add: ["left-[30px]"],
          drop: ["left-[10px]"],
        }),
        title,
      ];
      const want = fileNow(FILE, start, all).file?.text;
      expect(want).toContain('<div class="g"><div class="k left-[30px]">k</div></div>');
      for (const ana of [0, 1, 2, back])
        for (const ben of [0, nudged]) {
          const holds = (one: OpStep) =>
            one.seat === "juno" ? false : one.clock <= (one.seat === "ana" ? ana : ben);
          const held = all.filter(holds);
          const fresh = all.filter((one) => !holds(one));
          const saved = fileNow(FILE, start, held).file!;
          const read = [...knownFor(held, fresh, new Map([[FILE, saved]])), ...fresh];
          expect(fileNow(FILE, saved, read, { holds }).file?.text).toBe(want);
          expect(fileNow(FILE, saved, read).file?.text).toBe(want);
        }
    }
  });

  // witness: packages/shared/src/design/ops.ts |         keep.has(at) ? [] : takingsOf(one, new Set([...seen, key]), !back), →         [],
  it("DSG-OPS-UNDOTAKES: My deletion of a thing that another's earlier unsaved undo takes something out of waits for that save: a drag into it taken back, a group's moves taken back with the group kept; saved after, the thing taken out stands; breaks: Ana drags h2 into h4 and takes it back, Ben deletes h3 around h4 before her undo is saved, and h2 is gone for everybody", () => {
    const start = project(
      page("<h1>One</h1>", "<h2>Two</h2>", '<div class="h3"><div class="h4">Four</div></div>'),
    );
    const [h2, h3, h4] = ["c:p0:1", "c:p0:2", "c:p0:3"];
    const box = "s:juno.t0:1:0";
    const holds = (clock: number) => new Map([["juno.t0", new Map([[FILE, clock]])]]);
    // Ana's drag into h4 and its undo; Ben deletes h3 with h4, as he saw it after her undo.
    const drag = step("juno.t0", 1, {
      op: "move",
      id: h2,
      parent: h4,
      after: null,
      from: { parent: "body", after: "c:p0:0" },
    });
    const dragBack = step("juno.t0", 2, { op: "undo", of: { seat: "juno.t0", clock: 1 } });
    const h3Away = step("mira.t1", 3, {
      op: "delete",
      id: h3,
      was: '<div class="h3"><div class="h4">Four</div></div>',
      ids: [h3, h4],
      parent: "body",
      after: "c:p0:1",
    });
    // Ana groups h2; Ben moves h4 into her group; she takes the group back keeping the box; Ben
    // deletes the box with h4, as he saw it after her undo.
    const group = step(
      "juno.t0",
      1,
      { op: "insert", id: box, parent: "body", after: null, html: '<div class="g"></div>' },
      { op: "move", id: h2, parent: box, after: null, from: { parent: "body", after: "c:p0:0" } },
    );
    const h4In = step("mira.t1", 2, {
      op: "move",
      id: h4,
      parent: box,
      after: h2,
      from: { parent: h3, after: null },
    });
    const ungroup = step("juno.t0", 3, {
      op: "undo",
      of: { seat: "juno.t0", clock: 1 },
      keep: [0],
    });
    const boxAway = step("mira.t1", 4, {
      op: "delete",
      id: box,
      was: '<div class="g"><div class="h4">Four</div></div>',
      ids: [box, h4],
      parent: "body",
      after: null,
    });
    for (const [made, undo, mine] of [
      [drag, dragBack, [h3Away]],
      [group, ungroup, [h4In, boxAway]],
    ] as const) {
      const before = designOps({
        project: new Map([[FILE, fileNow(FILE, start, [made]).file!]]),
        holds: holds(1),
        known: [made],
        seat: "mira",
        mine,
        theirs: [undo],
      });
      expect(before.ready).not.toContain(mine.at(-1));
      const after = designOps({
        project: new Map([[FILE, fileNow(FILE, start, [made, undo]).file!]]),
        holds: holds(undo.clock),
        known: [made, undo],
        seat: "mira",
        mine,
        theirs: [],
      });
      expect(after.ready).toContain(mine.at(-1));
      expect(after.save.get(FILE)?.text).toContain("<h2>Two</h2>");
    }
  });

  // witness: packages/shared/src/design/ops.ts |       restsOnUnsaved(step); →       false;
  it("DSG-OPS-SAVEHOLDS: Whatever steps three Mates took and whatever cut of them the saves hold, what a Mate's save carries never rests on a step it knows unsaved and does not carry: no op of it changes, moves or puts something into a thing such a step made, takes a thing out of one, or takes such a step back; breaks: Ana moves her box inside Ben's group and takes that back, Ben takes his group back, and her save names a group no save holds", () => {
    const key = (one: { readonly seat: string; readonly clock: number }) =>
      `${one.seat}:${String(one.clock)}`;
    // What an op rests on (a deletion: nothing; what it takes that stands nowhere goes anyway).
    const restsOn = (op: Op): ReadonlyArray<{ readonly seat: string; readonly clock: number }> =>
      op.op === "undo"
        ? [op.of]
        : op.op === "delete" || op.op === "head" || !("id" in op) || typeof op.id !== "string"
          ? []
          : (op.op === "insert" || op.op === "restore"
              ? [op.parent]
              : op.op === "move"
                ? [op.id, op.parent, op.from.parent]
                : [op.id]
            ).map(stampOf);
    // F1's groupcard 50000122: Ben groups A and B (unsaved), Ana moves A among them inside his group
    // and takes that back, Ben takes the group back: her steps rest on his group, so they wait.
    const start = project(page('<div class="k">A</div>', '<div class="k">B</div>'));
    const group: OpStep = step(
      "mira.t1",
      1,
      {
        op: "insert",
        id: "s:mira.t1:1:0",
        parent: "body",
        after: null,
        html: '<div class="g"></div>',
      },
      {
        op: "move",
        id: "c:p0:0",
        parent: "s:mira.t1:1:0",
        after: null,
        from: { parent: "body", after: null },
      },
      {
        op: "move",
        id: "c:p0:1",
        parent: "s:mira.t1:1:0",
        after: "c:p0:0",
        from: { parent: "body", after: "c:p0:0" },
      },
    );
    const among = step("juno.t0", 2, {
      op: "move",
      id: "c:p0:0",
      parent: "s:mira.t1:1:0",
      after: "c:p0:1",
      from: { parent: "s:mira.t1:1:0", after: null },
    });
    const back = step("juno.t0", 3, { op: "undo", of: { seat: "juno.t0", clock: 2 } });
    const ungroup = step("mira.t1", 4, { op: "undo", of: { seat: "mira.t1", clock: 1 } });
    const atJuno = designOps({
      project: new Map([[FILE, start]]),
      holds: new Map(),
      known: [],
      seat: "juno",
      mine: [among, back],
      theirs: [group, ungroup],
    });
    expect(atJuno.ready).toEqual([]);
    let checked = 0;
    threeMates(1500, ({ play, steps, cut, known, unsaved, saved }) => {
      const open = new Set(unsaved.map(key));
      for (const seat of new Set(unsaved.map((one) => one.seat))) {
        const put = designOps({
          project: saved,
          holds: cut,
          known,
          seat,
          mine: unsaved.filter((one) => one.seat === seat),
          theirs: unsaved.filter((one) => one.seat !== seat),
        });
        const carried = new Set(put.ready.map(key));
        // A move rests also on another's earlier unsaved move of the same thing (its `from`), where
        // that Mate's unsaved steps will be saved: they change the page my earlier steps leave.
        const held = (one: OpStep) => (cut.get(one.seat)?.get(one.file) ?? -Infinity) >= one.clock;
        const text = (file: string, folded: ReadonlyArray<OpStep>) =>
          fileNow(file, saved.get(file) ?? null, folded, { holds: held }).file?.text ?? null;
        const willSave = (on: OpStep, step: OpStep) => {
          const before = [
            ...known,
            ...unsaved.filter(
              (one) =>
                one.seat === step.seat &&
                (one.clock < step.clock || (one.clock === step.clock && one.seat < step.seat)),
            ),
          ];
          const theirs = unsaved.filter((one) => one.seat === on.seat && one.file === on.file);
          return text(on.file, [...before, ...theirs]) !== text(on.file, before);
        };
        const placers = (step: OpStep, op: Op) =>
          op.op === "make"
            ? unsaved.filter(
                (one) =>
                  one.seat !== step.seat &&
                  one.file === step.file &&
                  (one.clock < step.clock || (one.clock === step.clock && one.seat < step.seat)) &&
                  one.ops.some((x) => x.op === "drop"),
              )
            : op.op !== "move"
              ? []
              : unsaved.filter(
                  (one) =>
                    one.seat !== step.seat &&
                    one.file === step.file &&
                    (one.clock < step.clock ||
                      (one.clock === step.clock && one.seat < step.seat)) &&
                    one.ops.some(
                      (x) => (x.op === "move" || x.op === "restore") && x.id === op.id,
                    ) &&
                    willSave(one, step),
                );
        for (const step of put.ready)
          for (const op of step.ops)
            for (const on of [...restsOn(op), ...placers(step, op)])
              if (open.has(key(on)) && !carried.has(key(on)) && key(on) !== key(step))
                expect(
                  `play ${String(play)}: ${key(step)} rests on ${key(on)}: ${JSON.stringify({ cut: [...cut], steps })}`,
                ).toBe("nothing it does not carry");
        checked++;
      }
    });
    expect(checked).toBeGreaterThan(1000);
  });

  // witness: packages/shared/src/design/ops.ts |       holdsIt && !stale →       holdsIt
  it("DSG-OPS-ANEWSTALE: A page made again folds to the plain fold of its steps also where the save that holds its make was made before a drop of the page before it was heard: what went with that page goes, though the project's text still holds it; breaks: Ben drops Ana's page with her box, the agent makes the page twice, and her box stands on the agent's page for good, Ben's typing in it gone", () => {
    const S20 = "s20.html";
    const on = (seat: string, clock: number, op: Op): OpStep => ({
      seat,
      clock,
      file: S20,
      ops: [op],
    });
    const ana = on("juno.t2", 1, { op: "make", file: S20, text: page() });
    const k21 = on("juno.t2", 2, {
      op: "insert",
      id: "s:juno.t2:2:0",
      parent: "body",
      after: null,
      html: '<div class="k">k21</div>',
    });
    const typed = on("mira.t1", 3, {
      op: "attr",
      id: "s:juno.t2:2:0",
      name: "data-w",
      to: "1",
      from: null,
    });
    const benDrop = on("mira.t1", 4, {
      op: "drop",
      file: S20,
      was: page('<div class="k">k21</div>'),
      ids: ["s:juno.t2:2:0"],
    });
    const agent = on("juno", 5, { op: "make", file: S20, text: page("<p>Agent</p>") });
    const anaDrop = on("juno.t0", 6, {
      op: "drop",
      file: S20,
      was: page("<p>Agent</p>"),
      ids: [...madeIds(page("<p>Agent</p>"), agent).values()],
    });
    const again = on("juno", 7, { op: "make", file: S20, text: page("<p>Again</p>") });
    const all = [ana, k21, typed, benDrop, agent, anaDrop, again];
    // Juno's save, made before Ben's steps: it still holds k21.
    const junos = [ana, k21, agent, anaDrop, again];
    const saved = fileNow(S20, null, junos).file!;
    expect(saved.text).toContain("k21");
    const held = new Set(junos);
    const atMira = fileNow(S20, saved, all, { holds: (one) => held.has(one) });
    expect(atMira.file?.text).toBe(fileNow(S20, null, all).file?.text);
    expect(atMira.file?.text).not.toContain("k21");
  });

  // witness: packages/shared/src/design/ops.ts |     ...("parent" in op && typeof op.parent === "string" ? [op.parent] : []), →     ...namedBy(op),
  it("DSG-OPS-NEIGHBOURNOWORK: A step that names a thing of a page taken back only as its neighbour does no work on that page: the page made anew after it stands, and the taken-back one stays taken back; breaks: Ana draws on the agent's new page next to where Ben's old box stood, Ben's page he took back comes back and the agent's page is gone", () => {
    const S11 = "s11.html";
    const on = (seat: string, clock: number, op: Op): OpStep => ({
      seat,
      clock,
      file: S11,
      ops: [op],
    });
    const ben = on("mira.t1", 1, {
      op: "make",
      file: S11,
      text: page('<div class="k11">k11</div>'),
    });
    const back = on("mira.t1", 2, { op: "undo", of: { seat: "mira.t1", clock: 1 } });
    const agent = on("juno", 3, {
      op: "make",
      file: S11,
      text: page('<div class="k31">k31</div>'),
    });
    const draw = on("juno.t0", 4, {
      op: "insert",
      id: "s:juno.t0:4:0",
      parent: "body",
      after: "s:mira.t1:1:0",
      html: '<div class="k36">k36</div>',
    });
    for (const steps of [
      [ben, back, agent, draw],
      [draw, agent, back, ben],
    ]) {
      const now = fileNow(S11, null, steps);
      expect(now.file?.text).toContain("k31");
      expect(now.file?.text).toContain("k36");
      expect(now.file?.text).not.toContain("k11");
    }
  });

  // witness: packages/shared/src/design/ops.ts |     (before === undefined || stands(before) →     (true
  it("DSG-OPS-PAGEWORKSTANDING: A step on a page itself, made on a make its maker took back, belongs to the later make of that name that stands, before or after it in the order: Ben's box lands on the agent's page, and Ana's page stays taken back; breaks: Ben draws on Ana's page unaware she took it back, the agent writes the page anew, and Ana's page comes back while the agent's whole page goes", () => {
    const S13 = "s13.html";
    const on = (seat: string, clock: number, op: Op): OpStep => ({
      seat,
      clock,
      file: S13,
      ops: [op],
    });
    const ana = on("juno.t0", 1, {
      op: "make",
      file: S13,
      text: page('<div class="k13">k13</div>'),
    });
    const back = on("juno.t0", 2, { op: "undo", of: { seat: "juno.t0", clock: 1 } });
    const agent = on("juno", 3, {
      op: "make",
      file: S13,
      text: page('<div class="k22">k22</div>'),
    });
    for (const clock of [2, 4]) {
      const ben = on("mira.t1", clock, {
        op: "insert",
        id: `s:mira.t1:${String(clock)}:0`,
        parent: "body",
        after: "s:juno.t0:1:0",
        html: '<div class="k14">k14</div>',
      });
      const now = fileNow(S13, null, [ana, back, ben, agent]);
      expect(now.file?.text).toContain("k22");
      expect(now.file?.text).toContain("k14");
      expect(now.file?.text).not.toContain("k13");
      expect(now.lost).toEqual([]);
    }
  });

  // witness: packages/shared/src/design/ops.ts |       if (unknownMakeAfter(one)) continue; →       if (false) continue;
  it("DSG-OPS-PRUNEDHOLE: A saved drop of a page with no make known after it, while the project holds the page, takes nothing away: a make after it was saved and is no longer known (a log pruned with a hole); breaks: a day later Ben's old drop of the page is all its log still knows, and Ana's next look takes the whole page away", () => {
    const S20 = "s20.html";
    const on = (seat: string, clock: number, op: Op): OpStep => ({
      seat,
      clock,
      file: S20,
      ops: [op],
    });
    const drop = on("mira.t1", 4, {
      op: "drop",
      file: S20,
      was: page("<p>Old</p>"),
      ids: ["s:juno.t2:1:0"],
    });
    const agentPage = page("<p>Again</p>");
    const project = { text: agentPage, ids: madeIds(agentPage, { seat: "juno", clock: 7 }) };
    const look = on("juno.t0", 9, {
      op: "attr",
      id: "s:juno:7:0",
      name: "data-a",
      to: "1",
      from: null,
    });
    const now = fileNow(S20, project, [drop, look], { holds: (one) => one === drop });
    expect(now.file?.text).toContain('<p data-a="1">Again</p>');
    // Not saved, the drop stands: the page goes.
    expect(fileNow(S20, project, [drop, look], { holds: () => false }).file).toBe(null);
  });

  // witness: packages/shared/src/design/ops.ts |     if (op.op === "delete" && (dissolving(op) || one.live)) { →     if (op.op === "delete" && dissolving(op)) {
  it("DSG-OPS-UNNAMEDSTAYS: A deletion takes exactly what it names: a thing moved into what it takes by a step its deleter did not see stands where the taken thing stood, on every base alike, and so the same steps give the same page from any base; breaks: Fern drags her group into Ben's box, Ben deletes the box unaware, and a save made from a page that already lacks the box loses her group for good", () => {
    const start = project(
      page('<div class="box"><p>In</p></div>', '<div class="g"><p>G</p></div>'),
    );
    const [box, inside, group] = ["c:p0:0", "c:p0:1", "c:p0:2"];
    const drag = step("hull.t2", 5, {
      op: "move",
      id: group,
      parent: box,
      after: inside,
      from: { parent: "body", after: box },
    });
    const away = step("mira.t1", 6, {
      op: "delete",
      id: box,
      was: '<div class="box"><p>In</p></div>',
      ids: [box, inside],
      parent: "body",
      after: null,
    });
    const plain = pageNow(FILE, start, [drag, away]);
    expect(plain.text).toContain('<div class="g"><p>G</p></div>');
    expect(plain.text).not.toContain("In");
    expect(plain.lost).toEqual([]);
    for (const base of [start, pageNow(FILE, start, [away]), pageNow(FILE, start, [drag])])
      expect(pageNow(FILE, base, [drag, away]).text).toBe(plain.text);
    // The same on the random sets: the fold from what the saves hold equals the plain fold.
    let wrong: string | null = null;
    const base = project(page('<div class="k">A</div>', '<div class="k">B</div>'));
    threeMates(1500, ({ play, steps, known, saved }) => {
      if (wrong !== null) return;
      const held = new Set(known);
      for (const file of new Set(steps.map((one) => one.file))) {
        const now = fileNow(file, saved.get(file) ?? null, steps, {
          holds: (one) => held.has(one),
        });
        const all = fileNow(file, file === FILE ? base : null, steps);
        if (now.file?.text !== all.file?.text) wrong = `play ${String(play)} ${file}`;
      }
    });
    expect(wrong).toBe(null);
  });

  // witness: packages/shared/src/design/ops.ts |       if (stands || one.live) { →       if (stands) {
  it("DSG-OPS-UNNAMEDUNGROUPED: A deletion whose own element another took away first (an ungroup) still takes exactly what it names: what a step its deleter did not see put into a thing it names stands where that thing stood, on every base alike; breaks: Ana drags her note into the heading of a group and ungroups it, Mira deletes the group unaware, and the note goes with the heading", () => {
    const start = project(
      page('<div class="g"><div class="h">Head</div></div>', '<p class="n">Note</p>'),
    );
    const [group, head, note] = ["c:p0:0", "c:p0:1", "c:p0:2"];
    const drag = step("juno.t0", 1, {
      op: "move",
      id: note,
      parent: head,
      after: null,
      from: { parent: "body", after: group },
    });
    const ungroup = step(
      "juno.t0",
      2,
      { op: "move", id: head, parent: "body", after: group, from: { parent: group, after: null } },
      {
        op: "delete",
        id: group,
        was: '<div class="g"></div>',
        ids: [group],
        parent: "body",
        after: null,
      },
    );
    const away = step("mira.t1", 2, {
      op: "delete",
      id: group,
      was: '<div class="g"><div class="h">Head</div></div>',
      ids: [group, head],
      parent: "body",
      after: null,
    });
    const plain = pageNow(FILE, start, [drag, ungroup, away]);
    expect(plain.text).toContain('<p class="n">Note</p>');
    expect(plain.text).not.toContain("Head");
    // Lost is only Ana's ungroup moving the heading Mira deleted.
    expect(plain.lost.map((op) => ("id" in op ? op.id : null))).toEqual([head]);
    for (const base of [pageNow(FILE, start, [drag, ungroup]), pageNow(FILE, start, [away])])
      expect(pageNow(FILE, base, [drag, ungroup, away]).text).toBe(plain.text);
  });

  // witness: packages/shared/src/design/ops.ts |       return lives.has(stepKey(step)) || (first !== undefined && !later(first, step)) →       return log.some((one) => one.step === step && one.at > cut)
  it("DSG-OPS-PRUNEDSUFFIX: Whatever steps three Mates took, whatever the saves hold and whenever the log is pruned by age, the fold from the project with the saved steps the log keeps loses nothing that stands in the plain fold of every step: no page, no thing, no words or value set within the day; one thing too many, or an older place an undo goes back to, is allowed; breaks: Ben's drop of a page, saved after the agent's later make of it, stays in a log the make left, and the next fold takes the page away", () => {
    // Each element's own tag and words, by id: its text without what its children hold.
    const own = (folded: IdText | null | undefined): ReadonlyMap<string, string> => {
      const out = new Map<string, string>();
      if (folded === null || folded === undefined) return out;
      const tree = readScreen(folded.text);
      const order = elementOrder(tree);
      const range = (n: number) => tree.nodes.get(order[n]!)!.range;
      order.forEach((node, n) => {
        const id = folded.ids.get(n);
        if (id === undefined) return;
        const [from, to] = range(n);
        let text = folded.text.slice(from, to);
        order.forEach((other, m) => {
          if (tree.nodes.get(other)!.parent !== node) return;
          const [a, b] = range(m);
          text = text.replace(folded.text.slice(a, b), "");
        });
        out.set(id, text.replace(/\s+/gu, " "));
      });
      return out;
    };
    let checked = 0;
    let allowed = 0;
    let wrong: string | null = null;
    const start = project(page('<div class="k">A</div>', '<div class="k">B</div>'));
    threeMates(1500, ({ play, steps, known, unsaved, saved, rand }) => {
      if (wrong !== null || known.length === 0) return;
      // Each saved step taken in when its seat's save of that file came: per seat and file in order.
      const turns = new Map<string, number>();
      const log = known.map((step) => {
        const key = `${step.seat}\n${step.file}`;
        const at = Math.max(turns.get(key) ?? 0, rand(known.length)) + 1;
        turns.set(key, at);
        return { step, at };
      });
      const cut = rand(known.length + 2) - 1;
      const kept = keptAfter(log, cut, unsaved).map(({ step }) => step);
      const held = new Set(known);
      // What was set within the day or is not saved yet, and what an undo touches.
      const fresh = [...log.filter(({ at }) => at > cut).map(({ step }) => step), ...unsaved];
      const undone = new Set(
        steps.flatMap((one) =>
          one.ops.some((op) => op.op === "undo")
            ? steps
                .filter((x) =>
                  one.ops.some(
                    (op) => op.op === "undo" && op.of.seat === x.seat && op.of.clock === x.clock,
                  ),
                )
                .flatMap((x) =>
                  x.ops.flatMap((op) => ("id" in op && typeof op.id === "string" ? [op.id] : [])),
                )
            : [],
        ),
      );
      for (const file of new Set(steps.map((one) => one.file))) {
        const now = fileNow(file, saved.get(file) ?? null, [...kept, ...unsaved], {
          holds: (one) => held.has(one),
        }).file;
        const plain = fileNow(file, file === FILE ? start : null, steps).file;
        if (plain === null) continue;
        if (now === null) {
          wrong = `play ${String(play)}: ${file} gone`;
          return;
        }
        const [a, b] = [own(now), own(plain)];
        if (a.size > b.size) allowed++;
        for (const [id, text] of b) {
          if (!a.has(id)) {
            wrong = `play ${String(play)}: ${id} missing in ${file}`;
            return;
          }
          const setNow = fresh.some(
            (one) => one.file === file && one.ops.some((op) => "id" in op && op.id === id),
          );
          if (!setNow || a.get(id) === text) continue;
          if (undone.has(id)) allowed++;
          else {
            wrong = `play ${String(play)}: ${id} in ${file} reads otherwise`;
            return;
          }
        }
      }
      checked++;
    });
    expect(wrong).toBe(null);
    expect(checked).toBeGreaterThan(1000);
    expect(allowed).toBeLessThan(checked);
  });

  // witness: packages/shared/src/design/ops.ts |     latest(of.filter((one) => named.has(stepKey(one)))) ?? →     undefined ??
  it("DSG-OPS-WORKONMAKE: Work belongs to the make it was done on: a step on the things of a page made again, or on the page after that make, never keeps the page taken back before it standing; a step on the old page's things still does; breaks: Ben groups two of the agent's boxes on its new page and Ana's page she took back comes back instead, the agent's page and his group gone", () => {
    const S16 = "s16.html";
    const on = (seat: string, clock: number, ...ops: ReadonlyArray<Op>): OpStep => ({
      seat,
      clock,
      file: S16,
      ops,
    });
    const ana = on("juno.t0", 2, { op: "make", file: S16, text: page('<div class="a">A</div>') });
    const back = on("juno.t0", 3, { op: "undo", of: { seat: "juno.t0", clock: 2 } });
    const agent = on("mira", 4, {
      op: "make",
      file: S16,
      text: page('<div class="b1">B1</div>', '<div class="b2">B2</div>'),
    });
    const group = (seat: string, clock: number) =>
      on(
        seat,
        clock,
        {
          op: "insert",
          id: `s:${seat}:${String(clock)}:0`,
          parent: "body",
          after: null,
          html: '<div class="g"></div>',
        },
        {
          op: "move",
          id: "s:mira:4:0",
          parent: `s:${seat}:${String(clock)}:0`,
          after: null,
          from: { parent: "body", after: null },
        },
        {
          op: "move",
          id: "s:mira:4:1",
          parent: `s:${seat}:${String(clock)}:0`,
          after: "s:mira:4:0",
          from: { parent: "body", after: "s:mira:4:0" },
        },
      );
    // After the make, and with a counter behind it (ordered before it) on the agent's things.
    for (const grouped of [group("mira.t1", 7), group("ben", 4)]) {
      const all = [ana, back, agent, grouped];
      const saved = fileNow(S16, null, [ana, back, agent]).file!;
      for (const [base, steps] of [
        [null, all],
        [null, all.toReversed()],
        [saved, all],
      ] as const) {
        const now = fileNow(S16, base, steps);
        expect(now.file?.text.replace(/\s+/gu, "")).toContain(
          '<divclass="g"><divclass="b1">B1</div><divclass="b2">B2</div></div>',
        );
        expect(now.file?.text).not.toContain(">A<");
        expect(now.lost).toEqual([]);
      }
    }
    // Ben's change on Ana's own thing, unheard her undo: her page stands, told to her once.
    const hers = on("ben", 3, {
      op: "attr",
      id: "s:juno.t0:2:0",
      name: "data-x",
      to: "1",
      from: null,
    });
    expect(fileNow(S16, null, [ana, back, hers]).file?.text).toContain('data-x="1">A<');
  });

  // witness: packages/shared/src/design/ops.ts |           later(one, step) && →           later(step, one) &&
  it("DSG-OPS-DROPBACKANEW: The undo of a page's drop does not stand while a make of that page later than the drop stands, whichever of the undo and the make comes first, and its maker is told once by the make; once that make is taken back the undo brings the old page back; breaks: Ana takes back her deletion while the agent writes the page anew, her old page comes back and the agent's page is lost", () => {
    const old = project(page("<h1>Menu</h1>"));
    const drop = step("ana", 5, { op: "drop", file: FILE, was: old.text, ids: ["c:p0:0"] });
    const make = step("juno", 6, { op: "make", file: FILE, text: page("<h1>Back again</h1>") });
    for (const clock of [6, 7]) {
      const undo = step("ana", clock, { op: "undo", of: { seat: "ana", clock: 5 } });
      const now = fileNow(FILE, old, [drop, make, undo]);
      expect(now.file?.text).toBe(page("<h1>Back again</h1>"));
      expect(now.lost).toEqual([
        { step: undo, op: undo.ops[0], by: { seat: "juno", clock: 6 }, kept: "unsaved" },
      ]);
      const back = step("juno", 8, { op: "undo", of: { seat: "juno", clock: 6 } });
      const again = fileNow(FILE, old, [drop, make, undo, back]);
      expect(again.file?.text).toBe(old.text);
      expect(again.lost).toEqual([]);
    }
  });

  // witness: packages/shared/src/design/ops.ts |       if (name === "style") { →       if (false) {
  it("DSG-OPS-INLINE: Two writes from one copy that change two properties of one inline style each stand: an inline style is diffed one property at a time; breaks: Ana's move down and Ben's move right of the same box, unseen by each other, keep only one", () => {
    const copy = project(page('<div style="top: 10px; left: 10px">Box</div>'));
    const ana = diffOps(copy, page('<div style="top: 90px; left: 10px">Box</div>'), {
      seat: "juno",
      clock: 4,
    });
    const ben = diffOps(copy, page('<div style="top: 10px; left: 70px">Box</div>'), {
      seat: "mira",
      clock: 4,
    });
    const both = pageNow(FILE, copy, [step("juno", 4, ...ana), step("mira", 4, ...ben)]).text;
    expect(both).toContain("top: 90px");
    expect(both).toContain("left: 70px");
  });

  // witness: packages/shared/src/design/ops.ts | const { text: html, inside: fresh } = pieceWithout(after, now, node, (one) => from.has(one)); → const { text: html, inside: fresh } = pieceWithout(after, now, node, () => false);
  it("DSG-OPS-WRAP: A write from outside that puts found elements into a new one gives an insert of only what is new and moves for the found ones, which keep their ids, each element once; put back on its copy it gives the page as written; breaks: wrapping two headings in a group copies them and loses a colleague's change on them", () => {
    const copy = project(page("<h1>Top</h1>", "<h2>Plans</h2>", "<h3>Sub</h3>"));
    const wrapped = page(
      "<h1>Top</h1>",
      '<div class="flex">',
      "  <h2>Plans</h2>",
      "  <h3>Sub</h3>",
      '  <div class="k"><span>x</span></div>',
      "</div>",
    );
    const ops = diffOps(copy, wrapped, { seat: "juno", clock: 7 });
    expect(pageNow(FILE, copy, [step("juno", 7, ...ops)]).text).toBe(wrapped);
    // Ben's colour on the heading, made meanwhile, stands inside the group.
    const ben = step("mira", 6, { op: "attr", id: "c:p0:1", name: "title", to: "b", from: null });
    const both = pageNow(FILE, copy, [ben, step("juno", 7, ...ops)]).text;
    expect(both).toContain('<h2 title="b">Plans</h2>');
    expect(both.match(/<h2/gu)).toHaveLength(1);
    expect(both.match(/<span>x<\/span>/gu)).toHaveLength(1);
  });

  // witness: packages/shared/src/design/ops.ts |     const { text: piece, inside } = pieceWithout(page.text, was, node, (one) => to.has(one)); →     const { text: piece, inside } = pieceWithout(page.text, was, node, () => false);
  it("DSG-OPS-UNWRAP: A write from outside that takes a group away and keeps what it held moves those out before the group goes, with their ids, and put back on its copy gives the page as written; breaks: undoing a group deletes the headings it held", () => {
    const flat = page("<h1>Top</h1>", "<h2>Plans</h2>", "<h3>Sub</h3>");
    const grouped = project(
      page("<h1>Top</h1>", '<div class="flex">', "  <h2>Plans</h2>", "  <h3>Sub</h3>", "</div>"),
    );
    const ops = diffOps(grouped, flat, { seat: "juno", clock: 8 });
    const back = pageNow(FILE, grouped, [step("juno", 8, ...ops)]);
    expect(back.text).toBe(flat);
    expect([...back.ids.values()]).toEqual(["c:p0:0", "c:p0:2", "c:p0:3"]);
  });

  // witness: packages/shared/src/design/ops.ts | const declared = (name: string) => (name.startsWith("style:") ? name.slice(6) : null); → const declared = (name: string) => (name.startsWith("style:") ? null : null);
  it("DSG-OPS-INLINEKEPT: A declaration changed in an inline style from outside goes back into that style, also on an element that has Tailwind classes, so the page diffed and put back is as written; breaks: a box's inline left and top become classes on every Mate", () => {
    const copy = project(
      page('<div class="absolute rounded" style="left: 100px; top: 40px">A0</div>'),
    );
    const moved = page('<div class="absolute rounded" style="left: 100px; top: 90px">A0</div>');
    const ops = diffOps(copy, moved, { seat: "juno", clock: 4 });
    expect(pageNow(FILE, copy, [step("juno", 4, ...ops)]).text).toBe(moved);
  });

  // witness: packages/shared/src/design/ops.ts |       } else if (a.text !== b.text) ops.push({ op: "text", id, to: b.text, from: a.text ?? "" }); →       } else if (a.children.length === 0 && a.text !== b.text) ops.push({ op: "text", id, to: b.text, from: a.text ?? "" });
  it("DSG-OPS-WORDSFORCHILDREN: Words written from outside where an element's elements stood are its words, and the elements go; put back on its copy it gives the page as written; breaks: a button's label typed over its slot is lost and the button has no words", () => {
    const copy = project(page('<button class="px-4"><slot>{label}</slot></button>'));
    const typed = page('<button class="px-4">buy6</button>');
    const ops = diffOps(copy, typed, { seat: "juno", clock: 4 });
    expect(pageNow(FILE, copy, [step("juno", 4, ...ops)]).text).toBe(typed);
  });

  // witness: packages/shared/src/design/ops.ts | if (nowIds.has(node) || !nowIds.has(parent)) continue; → continue;
  it("DSG-OPS-OUTSIDE: A page written anew from an old copy is diffed once against that copy: what it changed goes on, what a person drew since stands; diffed and put back on its own copy it gives the page as written; breaks: an agent's rewrite takes away what a person drew meanwhile", () => {
    const copy = project(page("<h1>Guestbook</h1>", '<p class="text-sm">Come</p>'));
    const written = page(
      "<h1>Our guestbook</h1>",
      '<p class="text-lg">Come</p>',
      "<p>New line</p>",
    );
    const ops = diffOps(copy, written, { seat: "juno", clock: 7 });
    expect(pageNow(FILE, copy, [step("juno", 7, ...ops)]).text).toBe(written);
    // Meanwhile a person put a card in after the heading.
    const card: Op = {
      op: "insert",
      id: "s:mira:6:0",
      parent: "body",
      after: "c:p0:0",
      html: "<div>Card</div>",
    };
    const now = pageNow(FILE, copy, [step("mira", 6, card)]);
    const both = pageNow(FILE, { text: now.text, ids: now.ids }, [
      step("mira", 6, card),
      step("juno", 7, ...ops),
    ]).text;
    expect(both).toContain("<div>Card</div>");
    expect(both).toContain("Our guestbook");
    expect(both).toContain("New line");
  });

  // witness: packages/shared/src/design/tree.ts | if (kept(node, candidate)) found.set(id, candidate.id); → found.set(id, candidate.id);
  it("DSG-OPS-ANOTHERTHING: An element written in the place of another that keeps none of its words, its look or an attribute of its own is another thing: the old one deleted, the new one put in; breaks: a person's deletion of an agent's old box takes away the new box the agent wrote in its place, and a change she made on the old box sticks to the new one", () => {
    const fig =
      '<div class="absolute left-[626px] top-[264px] w-[160px] h-[60px] bg-[#787ffb]">Fig</div>';
    const pot =
      '<div class="absolute w-[160px] h-[60px] left-[214px] top-[248px] bg-[#d95f39]">Pot</div>';
    const copy = project(page(fig, "<p>Come</p>"));
    const written = page(pot, "<p>Come</p>");
    const agent = step("juno", 7, ...diffOps(copy, written, { seat: "juno", clock: 7 }));
    expect(pageNow(FILE, copy, [agent]).text).toBe(written);
    // Ana deleted Fig meanwhile: the agent's Pot stands, in either order and on either base.
    const deleted = step("mira", 6, {
      op: "delete",
      id: "c:p0:0",
      was: fig,
      ids: ["c:p0:0"],
      parent: "body",
      after: null,
    });
    const without = pageNow(FILE, copy, [deleted]);
    for (const [base, steps] of [
      [copy, [deleted, agent]],
      [copy, [agent, deleted]],
      [{ text: without.text, ids: without.ids }, [deleted, agent]],
    ] as const) {
      expect(pageNow(FILE, base, steps).text).toBe(written);
    }
    // Ana gave Fig a shadow meanwhile: it went with Fig, and Pot is as the agent wrote it.
    const shadow: Op = { op: "class", id: "c:p0:0", name: "shadow-lg", to: true, from: false };
    const shaded = pageNow(FILE, copy, [step("mira", 6, shadow), agent]);
    expect(shaded.text).toBe(written);
    expect(shaded.lost).toEqual([shadow]);
  });

  // witness: packages/shared/src/design/tree.ts | return empty(a) && empty(b); → return false;
  it("DSG-OPS-SAMETHING: An element written anew in its place that keeps its words, its look, an attribute of its own, or holds nothing on either side, is the same element changed: new words, a new look, moved; breaks: an agent's whole write that moves an empty box or retitles a heading deletes it and puts in a copy, so a person's change on it is lost", () => {
    const copy = project(
      page(
        '<h2 class="text-sm">Features</h2>',
        '<div class="absolute left-[10px] top-[10px] w-[40px] h-[40px] bg-[#111111]"></div>',
        '<img src="a.png" class="w-10">',
        '<p class="text-sm">Come</p>',
      ),
    );
    const written = page(
      '<h2 class="text-sm">Pricing</h2>',
      '<div class="absolute left-[300px] top-[90px] w-[40px] h-[40px] bg-[#222222]"></div>',
      '<img src="a.png" class="w-20">',
      '<p class="text-lg">Come</p>',
    );
    const ops = diffOps(copy, written, { seat: "juno", clock: 7 });
    expect(ops.filter(({ op }) => op === "insert" || op === "delete")).toEqual([]);
    expect(new Set(ops.map((op) => ("id" in op ? op.id : null)))).toEqual(
      new Set(["c:p0:0", "c:p0:1", "c:p0:2", "c:p0:3"]),
    );
  });
});

describe("structure decided by the order", () => {
  // A card holding a heading, and a list beside it.
  const start = project(
    page('<div class="card">', "  <h2>Plans</h2>", "</div>", "<ul>", "  <li>One</li>", "</ul>"),
  );
  const [card, h2, ul, li] = ["c:p0:0", "c:p0:1", "c:p0:2", "c:p0:3"];
  const names = (text: string) => [...text.matchAll(/<(\w+)/gu)].map((m) => m[1]).slice(1);

  // witness: packages/shared/src/design/ops.ts | if (missing !== null || within(there.parent, op.id)) { → if (missing !== null) {
  it("DSG-OPS-MOVECYCLE: Two people moving a parent into its own child at once lose nothing and make no loop: the later move is lost and both stand; breaks: the card and the list vanish, or the fold never ends", () => {
    const ana = step("juno", 4, {
      op: "move",
      id: card,
      parent: ul,
      after: li,
      from: { parent: "body", after: null },
    });
    const ben = step("mira", 4, {
      op: "move",
      id: ul,
      parent: card,
      after: h2,
      from: { parent: "body", after: card },
    });
    const both = pageNow(FILE, start, [ana, ben]);
    expect(names(both.text)).toEqual(["body", "ul", "li", "div", "h2"]);
    expect(both.lost).toEqual([ben.ops[0]]);
  });

  // witness: packages/shared/src/design/ops.ts |         if (holder !== undefined) →         if (holder === undefined)
  it("DSG-OPS-MOVEINTODELETED: A thing moved or drawn into something a deletion its maker never saw took stands where the deleted thing stood, nothing lost, whether its step comes before the deletion in the order or after it; breaks: Ben draws a box into the card Fern deleted unseen, and it is lost only because his step comes after hers in the order", () => {
    const del = step("juno", 5, {
      op: "delete",
      id: card,
      was: '<div class="card">\n    <h2>Plans</h2>\n  </div>',
      ids: [card, h2],
      parent: "body",
      after: null,
    });
    const pages = [4, 6].map((clock) => {
      const into = step("mira", clock, {
        op: "move",
        id: ul,
        parent: card,
        after: h2,
        from: { parent: "body", after: card },
      });
      const drawn = step("mira", clock + 1, {
        op: "insert",
        id: `s:mira:${String(clock + 1)}:0`,
        parent: card,
        after: null,
        html: "<p>New</p>",
      });
      const now = pageNow(FILE, start, [del, into, drawn]);
      expect(now.lost).toEqual([]);
      // The same from a page that already lacks the card.
      expect(pageNow(FILE, pageNow(FILE, start, [del]), [del, into, drawn]).text).toBe(now.text);
      return names(now.text);
    });
    expect(pages[0]).toEqual(pages[1]);
    expect([...pages[1]!].toSorted()).toEqual(["body", "li", "p", "ul"]);
    // Where the deleted thing stood first: the first place, also on a page that already holds a
    // copy put before it (Juno ungroups h3 and drags h4 into h1, Mira deleted h1 earlier unseen).
    const twice = project(
      page('<div class="h1">One</div>', '<div class="h3"><div class="h4">Four</div></div>'),
    );
    const [h1, h3, h4] = ["c:p0:0", "c:p0:1", "c:p0:2"];
    const ungroup = step(
      "juno.t0",
      3,
      { op: "move", id: h4, from: { parent: h3, after: null }, parent: "body", after: h1 },
      { op: "delete", id: h3, was: '<div class="h3"></div>', ids: [h3], parent: "body", after: h1 },
    );
    const gone = step("mira.t1", 4, {
      op: "delete",
      id: h1,
      was: '<div class="h1">One</div>',
      ids: [h1],
      parent: "body",
      after: null,
    });
    const dragged = step("juno.t0", 8, {
      op: "move",
      id: h4,
      from: { parent: "body", after: h1 },
      parent: h1,
      after: null,
    });
    const copy = step("juno.t0", 10, {
      op: "insert",
      id: "s:juno.t0:10:0",
      parent: "body",
      after: h4,
      html: '<div class="h4">Copy</div>',
    });
    const k = step("mira.t1", 10, {
      op: "insert",
      id: "s:mira.t1:10:0",
      parent: "body",
      after: h4,
      html: '<div class="k">K</div>',
    });
    const both = [ungroup, gone, dragged, copy, k];
    expect(pageNow(FILE, pageNow(FILE, twice, [ungroup, dragged, copy]), both).text).toBe(
      pageNow(FILE, twice, both).text,
    );
  });

  // witness: packages/shared/src/design/ops.ts | (dissolving(op) || one.live)) { → dissolving(op)) {
  it("DSG-OPS-BASE: A page put together from a base that already holds some of the steps is the page put together from none, also for an element moved out of a piece before the piece was deleted; breaks: a Mate that read a save shows the moved item gone", () => {
    const two = project(page("<ul>", "  <li>One</li>", "  <li>Two</li>", "</ul>"));
    const [list, one, other] = ["c:p0:0", "c:p0:1", "c:p0:2"];
    const out = step("mira", 3, {
      op: "move",
      id: one,
      parent: "body",
      after: null,
      from: { parent: list, after: null },
    });
    // Ana saw the first item moved out: her deletion is of the list with the second alone.
    const del = step("juno", 5, {
      op: "delete",
      id: list,
      was: "<ul>\n  <li>Two</li>\n  </ul>",
      ids: [list, other],
      parent: "body",
      after: null,
    });
    const whole = pageNow(FILE, two, [out, del]);
    expect(names(whole.text)).toEqual(["body", "li"]);
    // A save that holds the deletion alone, then the move heard late.
    const saved = pageNow(FILE, two, [del]);
    const late = pageNow(FILE, { text: saved.text, ids: saved.ids }, [out, del]);
    expect(late.text).toBe(whole.text);
    // Heard in any order.
    expect(pageNow(FILE, two, [del, out]).text).toBe(whole.text);
  });

  // witness: packages/shared/src/design/ops.ts | (doc.atOf.has(op.id) || → (true ||
  it("DSG-OPS-MOVEUNKNOWN: A move of an element whose making step was not heard here claims nothing: what is moved into it stays where it stood, and the move is lost; breaks: a list item moved into a card not heard yet vanishes", () => {
    const card = "s:mira:4:0";
    const ahead = step("mira", 6, {
      op: "move",
      id: card,
      parent: "body",
      after: null,
      from: { parent: "body", after: ul },
    });
    const into = step("mira", 7, {
      op: "move",
      id: li,
      parent: card,
      after: null,
      from: { parent: ul, after: null },
    });
    const now = pageNow(FILE, start, [ahead, into]);
    expect(names(now.text)).toEqual(["body", "div", "h2", "ul", "li"]);
    expect(now.lost).toEqual([ahead.ops[0], into.ops[0]]);
  });

  // witness: packages/shared/src/design/ops.ts |     deleter.get(missing)?.stamp ?? undoOfMaking(missing); →     deleter.get(missing)?.stamp;
  it("DSG-OPS-OWNTAKEN: A change of the maker's own on a thing their own undo took back is no loss and nothing is told, though the thing goes; breaks: Ben, whose ⌘Z took back his card past a change of his own that could not be taken back, is told his words found no place", () => {
    const made = step("juno", 2, {
      op: "insert",
      id: "s:juno:2:0",
      parent: "body",
      after: null,
      html: "<div>Card</div>",
    });
    const words = step("juno", 3, { op: "text", id: "s:juno:2:0", to: "Ben's", from: "Card" });
    const back = step("juno", 4, { op: "undo", of: { seat: "juno", clock: 2 } });
    const now = pageNow(FILE, start, [made, words, back]);
    expect(now.text).not.toContain("Ben's");
    expect(now.lost).toEqual([]);
  });

  // witness: packages/shared/src/design/ops.ts | return by !== undefined && later(step, by) && !standsHere(step, id); → return false;
  it("DSG-OPS-WAITBACK: My step into an element that stands only because another seat's unsaved undo brought it back, earlier than my step, waits for their save; breaks: my card put into the brought-back list is saved as nothing and the save says it holds it", () => {
    const del = step("juno", 2, {
      op: "delete",
      id: ul,
      was: "<ul>\n    <li>One</li>\n  </ul>",
      ids: [ul, li],
      parent: "body",
      after: card,
    });
    const back = step("juno", 3, { op: "undo", of: { seat: "juno", clock: 2 } });
    const put = step("mira", 4, {
      op: "insert",
      id: "s:mira:4:0",
      parent: ul,
      after: li,
      html: "<li>Two</li>",
    });
    const saved = new Map([
      [FILE, { text: pageNow(FILE, start, [del]).text, ids: pageNow(FILE, start, [del]).ids }],
    ]);
    const before = designOps({
      project: saved,
      holds: new Map([["juno", new Map([[FILE, 2]])]]),
      known: [del],
      seat: "mira",
      mine: [put],
      theirs: [back],
    });
    expect(before.waiting.map(({ clock }) => clock)).toEqual([4]);
    expect(before.see.get(FILE)!.text).toContain("<li>Two</li>");
    // The save that holds her undo holds the list it brought back.
    const withBack = pageNow(FILE, start, [del, back]);
    const after = designOps({
      project: new Map([[FILE, { text: withBack.text, ids: withBack.ids }]]),
      holds: new Map([["juno", new Map([[FILE, 3]])]]),
      known: [del, back],
      seat: "mira",
      mine: [put],
      theirs: [],
    });
    expect(after.ready.map(({ clock }) => clock)).toEqual([4]);
    expect(after.save.get(FILE)!.text).toContain("<li>Two</li>");
  });

  // witness: packages/shared/src/design/ops.ts | fold(step.file, [...known, ...mine.filter((own) => later(step, own))]).file, → fold(step.file, [...known, ...mine]).file,
  it("DSG-OPS-NOSELFWAIT: My step on an element the project holds never waits because my own steps take it away, though another seat deleted it and took that back unsaved; breaks: Ana's colour and deletion of the list Ben deleted and took back sit in saving until his steps, which change nothing and are never saved, are dropped", () => {
    const del = step("juno", 2, {
      op: "delete",
      id: ul,
      was: "<ul>\n    <li>One</li>\n  </ul>",
      ids: [ul, li],
      parent: "body",
      after: card,
    });
    const back = step("juno", 3, { op: "undo", of: { seat: "juno", clock: 2 } });
    const paint = step("mira", 4, { op: "attr", id: ul, name: "data-c", to: "1", from: null });
    const gone = step("mira", 5, {
      op: "delete",
      id: ul,
      was: '<ul data-c="1">\n    <li>One</li>\n  </ul>',
      ids: [ul, li],
      parent: "body",
      after: card,
    });
    const now = designOps({
      project: new Map([[FILE, start]]),
      holds: new Map(),
      known: [],
      seat: "mira",
      mine: [paint, gone],
      theirs: [del, back],
    });
    expect(now.waiting).toEqual([]);
    expect(names(now.save.get(FILE)!.text)).toEqual(["body", "div", "h2"]);
  });
  // witness: packages/shared/src/design/ops.ts |     if (takings.some(({ id }) => id !== op.id && op.ids.includes(id))) return true; →     if (takings.some(({ id }) => id === op.id && op.ids.includes(id))) return true;
  it("DSG-OPS-WAITMOVED: My deletion naming a thing another's unsaved earlier step moved waits for that save, so what their later step took out of it, which I saw out, never goes with my save; breaks: Ana deletes a card Ben had dragged her group into, his heading dragged out of the group is not in her deletion, her save takes it along and it is gone for everybody", () => {
    const text = page('<div class="k">K</div>', '<div class="g"><h1>One</h1></div>');
    const start = {
      text,
      ids: new Map([
        [0, "s:ben:1:0"],
        [1, "s:ana:1:0"],
        [2, "c:p0:0"],
      ] as const),
    };
    const into = step("ben", 2, {
      op: "move",
      id: "s:ana:1:0",
      parent: "s:ben:1:0",
      after: null,
      from: { parent: "body", after: "s:ben:1:0" },
    });
    const out = step("ben", 3, {
      op: "move",
      id: "c:p0:0",
      parent: "body",
      after: null,
      from: { parent: "s:ana:1:0", after: null },
    });
    const gone = step("ana", 4, {
      op: "delete",
      id: "s:ben:1:0",
      was: '<div class="k">K<div class="g"></div></div>',
      ids: ["s:ben:1:0", "s:ana:1:0"],
      parent: "body",
      after: null,
    });
    const now = designOps({
      project: new Map([[FILE, start]]),
      holds: new Map(),
      known: [],
      seat: "ana",
      mine: [gone],
      theirs: [into, out],
    });
    expect(now.waiting).toEqual([gone]);
    expect(now.see.get(FILE)!.text).toContain("<h1>One</h1>");
    expect(now.see.get(FILE)!.text).not.toContain('class="k"');
  });
  // witness: packages/shared/src/design/ops.ts |     if (!one.live && op.op === "insert" && one.undoneBy !== undefined) →     if (!one.live && op.op === "insert" && one.undoneBy === undefined)
  it("DSG-OPS-BACKKEEPS: A thing another step put into a group its maker took back stands, never deleted by that: where the group stood, or where a colleague moved it since; what the group's own step put in, what is itself taken back or deleted, goes; a group in a group alike; a redo puts it back in once; a colleague's work still inside keeps the group; in every order and on every base; breaks: Ben takes his group back after Ana dragged his card out of it into hers, and the card is gone for everybody", () => {
    const start = project(page('<div class="x">X</div>'));
    const X = "c:p0:0";
    const put = (seat: string, clock: number, parent: string, mark: string, html?: string) =>
      step(seat, clock, {
        op: "insert",
        id: `s:${seat}:${String(clock)}:0`,
        parent,
        after: parent === "body" ? X : null,
        html: html ?? `<div class="${mark}">${mark.toUpperCase()}</div>`,
      });
    const back = (seat: string, clock: number, of: number) =>
      step(seat, clock, { op: "undo", of: { seat, clock: of } });
    const G = "s:ben:1:0";
    const T = "s:ben:2:0";
    const group = put("ben", 1, "body", "g");
    const card = put("ben", 2, G, "t");
    // Every order of the later steps (their counters from 3 on), from the page alone and from the
    // page the steps without the undos give (a save that holds them, one that does not).
    const each = (
      fixed: ReadonlyArray<OpStep>,
      later: ReadonlyArray<(clock: number) => OpStep>,
      want: string,
    ) => {
      const orders = (left: ReadonlyArray<number>): ReadonlyArray<ReadonlyArray<number>> =>
        left.length === 0
          ? [[]]
          : left.flatMap((one) =>
              orders(left.filter((x) => x !== one)).map((rest) => [one, ...rest]),
            );
      for (const order of orders(later.map((_, at) => at))) {
        const all = [...fixed, ...order.map((at, n) => later[at]!(3 + n))];
        const saved = fileNow(
          FILE,
          start,
          all.filter((one) => one.ops[0]?.op !== "undo"),
        ).file!;
        for (const base of [start, saved])
          expect(fileNow(FILE, base, all).file?.text.replace(/\s+/gu, "")).toContain(want);
      }
    };
    const look = (clock: number) =>
      step("ana", clock, { op: "attr", id: T, name: "data-x", to: "1", from: null });
    const move = (clock: number) =>
      step("ana", clock, {
        op: "move",
        id: T,
        parent: X,
        after: null,
        from: { parent: G, after: null },
      });
    // Moved out by a colleague: in her box, the group gone.
    each(
      [group, card],
      [look, move, (c) => back("ben", c, 1)],
      '<divclass="x">X<divclass="t"data-x="1">T</div></div></body>',
    );
    // Left in it: where the group stood.
    each(
      [group, card],
      [(c) => back("ben", c, 1)],
      '<divclass="x">X</div><divclass="t">T</div></body>',
    );
    // Its own step's child goes with it; so does what is itself taken back, or deleted.
    each(
      [put("ben", 1, "body", "g", '<div class="g"><div class="c">C</div></div>')],
      [(c) => back("ben", c, 1)],
      '<body><divclass="x">X</div></body>',
    );
    each(
      [group, card],
      [(c) => back("ben", c, 1), (c) => back("ben", c, 2)],
      '<body><divclass="x">X</div></body>',
    );
    each(
      [group, card],
      [
        (c) =>
          step("ana", c, {
            op: "delete",
            id: T,
            was: '<div class="t">T</div>',
            ids: [T],
            parent: G,
            after: null,
          }),
        (c) => back("ben", c, 1),
      ],
      '<body><divclass="x">X</div></body>',
    );
    // A group in a group, both taken back.
    const inner = [group, put("ben", 2, G, "g2")];
    each(
      [...inner, put("ben", 3, "s:ben:2:0", "t")],
      [(c) => back("ben", c + 1, 1), (c) => back("ben", c + 1, 2)],
      '<body><divclass="x">X</div><divclass="t">T</div></body>',
    );
    // A redo puts it back in, once; taking the redo back takes it out again.
    const undone = [group, card, back("ben", 4, 1), back("ben", 5, 4)];
    each(undone, [], '<divclass="g">G<divclass="t">T</div></div></body>');
    each([...undone, back("ben", 6, 5)], [], '<divclass="x">X</div><divclass="t">T</div></body>');
    // A colleague's thing still inside keeps the group (and Ben's card in it).
    each(
      [group, card],
      [(c) => put("ana", c, G, "h"), (c) => back("ben", c, 1)],
      '<divclass="g">G<divclass="h">H</div><divclass="t">T</div></div>',
    );
  });

  // witness: packages/shared/src/design/ops.ts |       if (op.op !== "insert" && cancelled(step, at)) return; →       if (op.op !== "insert" && cancelled(step, at) && false) return;
  it("DSG-OPS-GROUPBACK: A group its maker takes back is not kept by a colleague's change on what it gathered: that stays theirs and comes out of it, and the save holds the same page as the fold; breaks: Ana's colour on a heading Ben grouped keeps his ungrouped box on one Mate and not on the other, and every save after says its steps do not give its text", () => {
    const start = project(page("<h1>Top</h1>", "<p>Come</p>"));
    const group = "s:mira:5:0";
    const grouped = step(
      "mira",
      5,
      { op: "insert", id: group, parent: "body", after: null, html: "<div></div>" },
      {
        op: "move",
        id: "c:p0:0",
        from: { parent: "body", after: null },
        parent: group,
        after: null,
      },
    );
    const back = step("mira", 6, { op: "undo", of: { seat: "mira", clock: 5 } });
    const red = step("juno", 7, {
      op: "class",
      id: "c:p0:0",
      name: "text-red",
      to: true,
      from: false,
    });
    const all = pageNow(FILE, start, [grouped, back, red]).text;
    expect(all).not.toContain("<div>");
    expect(all).toContain('<h1 class="text-red">Top</h1>');
    const saved = pageNow(FILE, start, [grouped, red]);
    const now = designOps({
      project: new Map([[FILE, { text: saved.text, ids: saved.ids }]]),
      holds: new Map(),
      known: [grouped, red],
      seat: "mira",
      mine: [back],
      theirs: [],
    });
    expect(now.save.get(FILE)!.text).toBe(all);
  });

  // witness: packages/shared/src/design/ops.ts |     if (whole.has(step) || deciding.has(key) || context.has(key)) return [step]; →     if (whole.has(step) || context.has(key)) return [step];
  it("DSG-OPS-MADEBACKSAVED: A page whose maker takes its making back after another seat's later change on it was saved stays, in what is shown and in the save, with that change; breaks: Ben takes back his new page after Ana's change of it was saved, his Mate saves the page away though he is told it stays", () => {
    const file = "s9.html";
    const made: OpStep = {
      seat: "mira.ben",
      clock: 8,
      file,
      ops: [{ op: "make", file, text: page("<p>one</p>") }],
    };
    const ana: OpStep = {
      seat: "juno.ana",
      clock: 10,
      file,
      ops: [{ op: "attr", id: "s:mira.ben:8:0", name: "data-a", to: "1", from: null }],
    };
    const undo: OpStep = {
      seat: "mira.ben",
      clock: 11,
      file,
      ops: [{ op: "undo", of: { seat: "mira.ben", clock: 8 } }],
    };
    const saved = fileNow(file, null, [made, ana]).file!;
    const now = designOps({
      project: new Map([[file, saved]]),
      holds: new Map(),
      known: [made, ana],
      seat: "mira",
      mine: [undo],
      theirs: [],
    });
    expect(now.see.get(file)?.text).toContain('data-a="1"');
    expect(now.save.get(file)?.text).toContain('data-a="1"');
  });

  // witness: packages/shared/src/design/ops.ts |         if (!moving.has(inner.id)) return elOf(doc, inner.id) !== undefined; →         if (!moving.has(inner.id)) return false;
  it("DSG-OPS-ONCE: An id stands once: a deleted group brought back holds no element that stands elsewhere here, because the step that moved it in was not heard, and what is typed in it shows; breaks: a heading stands twice and the words typed in it go into the hidden copy", () => {
    const start2 = project(page("<h3>Hi</h3>", "<h4>Old</h4>"));
    const del = step("mira", 5, {
      op: "delete",
      id: "s:juno:3:0",
      was: '<div class="k12">\n    <h4>Old</h4>\n  </div>',
      ids: ["s:juno:3:0", "c:p0:1"],
      parent: "body",
      after: "c:p0:0",
    });
    const back = step("mira", 6, { op: "undo", of: { seat: "mira", clock: 5 } });
    const words = step("mira", 7, { op: "text", id: "c:p0:1", to: "Hello", from: "Old" });
    const now = pageNow(FILE, start2, [del, back, words]);
    expect([...now.ids.values()].filter((id) => id === "c:p0:1")).toHaveLength(1);
    expect(now.text).toContain("<h4>Hello</h4>");
    expect(now.text).not.toContain("Old");
  });

  // witness: packages/shared/src/design/ops.ts |       if (by !== undefined && by.seat !== one.stamp.seat) { →       if (by === undefined) {
  it("DSG-OPS-UNDONOWHERE: Taking back my deletion of a heading that sits in a group another deleted since brings nothing back, and is said with who deleted the group, also where that deletion was not heard when I pressed undo; breaks: my undo silently does nothing", () => {
    const del = step("mira", 3, {
      op: "delete",
      id: h2,
      was: "<h2>Plans</h2>",
      ids: [h2],
      parent: card,
      after: null,
    });
    const group = step("juno", 4, {
      op: "delete",
      id: card,
      was: '<div class="card">\n    <h2>Plans</h2>\n  </div>',
      ids: [card, h2],
      parent: "body",
      after: null,
    });
    const back = step("mira", 5, { op: "undo", of: { seat: "mira", clock: 3 } });
    const now = pageNow(FILE, start, [del, group, back]);
    expect(now.text).not.toContain("Plans");
    expect(
      designOps({
        project: new Map([[FILE, start]]),
        holds: new Map(),
        known: [del, group],
        seat: "mira",
        mine: [back],
        theirs: [],
      }).lost.map(({ by }) => by),
    ).toEqual([{ seat: "juno", clock: 4 }]);
    expect(
      undoOf(del, { steps: [del, group], ids: pageNow(FILE, start, [del, group]).ids }, 5),
    ).toEqual({
      refused: [{ step: del, op: del.ops[0], by: { seat: "juno", clock: 4 } }],
    });
  });

  // witness: packages/shared/src/design/ops.ts |         if (id === "body" || (id !== op.id && !moving.has(id)) || fallen(id) !== null) continue; →         if (id === "body" || id !== op.id || fallen(id) !== null) continue;
  it("DSG-OPS-DELETEUNSEEN: A deletion takes all its element held as its deleter saw it, also what another moved out of it unseen, and the mover is told; breaks: Ben deletes a heading with its subtitle, an agent's ungroup moved the subtitle out a moment before, and the subtitle stays", () => {
    const out = step("juno", 4, {
      op: "move",
      id: h2,
      parent: "body",
      after: null,
      from: { parent: card, after: null },
    });
    const del = step("mira", 5, {
      op: "delete",
      id: card,
      was: '<div class="card">\n    <h2>Plans</h2>\n  </div>',
      ids: [card, h2],
      parent: "body",
      after: null,
    });
    const now = pageNow(FILE, start, [out, del]);
    expect(names(now.text)).toEqual(["body", "ul", "li"]);
    expect(now.lost).toEqual([out.ops[0]]);
  });

  // witness: packages/shared/src/design/ops.ts | if (!moving.has(inner.id)) return elOf(doc, inner.id) !== undefined; → return false;
  it("DSG-OPS-PIECEINPIECE: An element moved inside the piece that made it is laid once; breaks: the piece stands twice, once inside itself", () => {
    const made = step("juno", 2, {
      op: "insert",
      id: "s:juno:2:0",
      parent: "body",
      after: null,
      html: '<div class="k6"><span>k6</span></div>',
    });
    const again = step("juno", 3, {
      op: "move",
      id: "s:juno:2:1",
      parent: "s:juno:2:0",
      after: null,
      from: { parent: "s:juno:2:0", after: null },
    });
    expect(pageNow(FILE, start, [made, again]).text.match(/k6/gu)).toHaveLength(2);
  });

  // witness: packages/shared/src/design/ops.ts | [...needsOf(one.op), one.op.id, ...namedIn(one.op)].some(madeHere), → false,
  it("DSG-OPS-UNDOOF: An undo keeps an addition somebody changed inside since and says so, says what was deleted since, and is refused when nothing of it can be done; breaks: my undo takes away the card a colleague is writing in", () => {
    const made = step(
      "juno",
      2,
      { op: "insert", id: "s:juno:2:0", parent: "body", after: null, html: "<div>Card</div>" },
      { op: "attr", id: li, name: "title", to: "x", from: null },
    );
    const inside = step("mira", 3, {
      op: "text",
      id: "s:juno:2:0",
      to: "Ben's card",
      from: "Card",
    });
    const steps = [made, inside];
    const now = pageNow(FILE, start, steps);
    const undo = undoOf(made, { steps, ids: now.ids }, 4);
    // The undo says it all: the fold keeps the addition, its step whole, while that change stands.
    expect("step" in undo && undo.step.ops).toEqual([
      { op: "undo", of: { seat: "juno", clock: 2 } },
    ]);
    expect(pageNow(FILE, start, [...steps, (undo as { step: OpStep }).step]).text).toContain(
      "Ben's card",
    );
    expect("step" in undo && undo.told.map(({ by }) => by)).toEqual([{ seat: "mira", clock: 3 }]);
    const titled = step("juno", 5, { op: "attr", id: li, name: "title", to: "y", from: null });
    const gone = step("mira", 6, {
      op: "delete",
      id: ul,
      was: "<ul>\n    <li>One</li>\n  </ul>",
      ids: [ul, li],
      parent: "body",
      after: card,
    });
    const after = pageNow(FILE, start, [titled, gone]);
    expect(undoOf(titled, { steps: [titled, gone], ids: after.ids }, 7)).toEqual({
      refused: [{ step: titled, op: titled.ops[0], by: { seat: "mira", clock: 6 } }],
    });
  });

  // witness: packages/shared/src/design/ops.ts |       else if (op.op === "delete" && (op.id === id || op.ids.includes(id)) && stands) { →       else if (op.op === "delete" && (op.id === id || op.ids.includes(id))) {
  it("DSG-OPS-UNDOGONEBEFORE: The undo of a change to a thing deleted before that change, in the order, names no deleter, though a second deletion of the same thing, which took nothing, comes after the change; breaks: Ben reads that his undo was not taken back, when nothing of his resize ever stood", () => {
    const deleted = (seat: string, clock: number) =>
      step(seat, clock, {
        op: "delete",
        id: li,
        was: "<li>One</li>",
        ids: [li],
        parent: ul,
        after: null,
      });
    const resized = step("mira", 43, { op: "attr", id: li, name: "title", to: "y", from: null });
    const steps = [deleted("juno.a", 43), resized, deleted("juno.b", 44)];
    expect(undoOf(resized, { steps, ids: pageNow(FILE, start, steps).ids }, 45)).toEqual({
      refused: [{ step: resized, op: resized.ops[0] }],
    });
  });

  // witness: packages/shared/src/design/ops.ts | const brought = undone?.ops.length === 1 ? named(undone.ops[0]) : undefined; → const brought = undefined as OpStep | undefined;
  it("DSG-OPS-UNDOREDO: Undoing a redo is undoing what it brought back: an addition somebody changed inside since is said, as for the first undo, and the fold keeps it while that change stands; breaks: Ben's undo after his redo takes away the card Ana drew inside meanwhile", () => {
    const made = step("mira", 2, {
      op: "insert",
      id: "s:mira:2:0",
      parent: "body",
      after: null,
      html: "<div>Card</div>",
    });
    const undo = step("mira", 3, { op: "undo", of: { seat: "mira", clock: 2 } });
    const redo = step("mira", 4, { op: "undo", of: { seat: "mira", clock: 3 } });
    const inside = step("juno", 5, {
      op: "insert",
      id: "s:juno:5:0",
      parent: "s:mira:2:0",
      after: null,
      html: "<p>Ana</p>",
    });
    const steps = [made, undo, redo, inside];
    // The addition's own undo again, said with who drew inside; the fold keeps the card.
    const again = undoOf(redo, { steps, ids: pageNow(FILE, start, steps).ids }, 6);
    expect(again).toEqual({
      step: {
        seat: "mira",
        clock: 6,
        file: FILE,
        ops: [{ op: "undo", of: { seat: "mira", clock: 2 } }],
      },
      told: [{ step: made, op: made.ops[0], by: { seat: "juno", clock: 5 } }],
    });
    expect(pageNow(FILE, start, [...steps, (again as { step: OpStep }).step]).text).toContain(
      "Card",
    );
  });

  // witness: packages/shared/src/design/ops.ts | const anchor = anchorOf(el, at, false) as Anchor; → if (at !== undefined) continue; const anchor = anchorOf(el, at, false) as Anchor;
  it("DSG-OPS-WORDS: Words set on an element keep the elements it holds, so a deletion taken back inside it and the words both stand; breaks: setting a heading's words takes away the badge brought back inside it", () => {
    const start2 = project(page("<h3>Hi <span>new</span></h3>"));
    const del = step("juno", 2, {
      op: "delete",
      id: "c:p0:1",
      was: "<span>new</span>",
      ids: ["c:p0:1"],
      parent: "c:p0:0",
      after: null,
    });
    const words = step("mira", 3, { op: "text", id: "c:p0:0", to: "Hello", from: "Hi" });
    const back = step("juno", 4, { op: "undo", of: { seat: "juno", clock: 2 } });
    const text = pageNow(FILE, start2, [del, words, back]).text;
    expect(text).toContain("Hello");
    expect(text).toContain("<span>new</span>");
  });

  // witness: packages/shared/src/design/ops.ts | const words = el.kids.filter((kid) => typeof kid === "string").join(""); → const words = el.kids.map((kid) => (typeof kid === "string" ? kid : sourceOf(kid))).join("");
  it("DSG-OPS-WORDSBACK: Words taken back on an element that holds elements go back to what they were, also from a save that holds them; breaks: an undone heading keeps its new words on every Mate that read the save", () => {
    const start2 = project(page("<h3>Hi <b>there</b></h3>"));
    const words = step("mira", 3, { op: "text", id: "c:p0:0", to: "Hello", from: "Hi" });
    const back = step("mira", 4, { op: "undo", of: { seat: "mira", clock: 3 } });
    const saved = pageNow(FILE, start2, [words]);
    expect(saved.text).toContain("Hello");
    const now = pageNow(FILE, { text: saved.text, ids: saved.ids }, [words, back]).text;
    expect(now).toContain("Hi");
    expect(now).not.toContain("Hello");
  });

  // witness: packages/shared/src/design/ops.ts | first.op.ids === undefined → true
  it("DSG-OPS-DROPBACK: A dropped page taken back comes back with its ids, so a change made before the drop is neither doubled nor lost; breaks: the page comes back with a card twice", () => {
    const text = page("<p>One</p>");
    const insert = step("juno", 1, {
      op: "insert",
      id: "s:juno:1:0",
      parent: "body",
      after: null,
      html: "<div>Card</div>",
    });
    const saved = pageNow(FILE, project(text), [insert]);
    const [drop] = fileOps(FILE, { text: saved.text, ids: saved.ids }, null, {
      seat: "mira",
      clock: 2,
    });
    const dropped = step("mira", 2, drop!);
    const back = step("mira", 3, { op: "undo", of: { seat: "mira", clock: 2 } });
    const now = fileNow(FILE, null, [insert, dropped, back]).file!.text;
    expect(now.match(/Card/gu)).toHaveLength(1);
  });

  // witness: packages/shared/src/design/ops.ts | op.op !== "entry" && → true &&
  it("DSG-OPS-UNDOVALUES: An undo of a theme token or of a page's place takes it back, whatever elements stand; breaks: Ada's undo of her new page's place is refused as deleted by somebody", () => {
    const placed: OpStep = {
      seat: "juno.a",
      clock: 5,
      file: "design.json",
      ops: [{ op: "entry", id: "/places/s7.html", to: { x: 100, y: 40 }, from: null }],
    };
    const brand: OpStep = {
      seat: "juno.a",
      clock: 6,
      file: "theme.css",
      ops: [{ op: "token", id: "t:--color-brand", to: "#e11d48", from: "#0ea5e9" }],
    };
    for (const one of [placed, brand])
      expect(undoOf(one, { steps: [one], ids: new Map() }, 9)).toEqual({
        step: {
          seat: "juno.a",
          clock: 9,
          file: one.file,
          ops: [{ op: "undo", of: { seat: "juno.a", clock: one.clock } }],
        },
        told: [],
      });
  });

  // witness: packages/shared/src/design/ops.ts | standing.has(one.op.id) && → true &&
  it("DSG-OPS-UNDOINSIDEGONE: An undo takes away an addition whose only change by somebody else inside was taken away again; breaks: Ben's undo of his card is refused because Ana drew in it and deleted her drawing", () => {
    const made = step("mira", 12, {
      op: "insert",
      id: "s:mira:12:0",
      parent: "body",
      after: null,
      html: "<div>Card</div>",
    });
    const drawn = step("juno", 14, {
      op: "insert",
      id: "s:juno:14:0",
      parent: "s:mira:12:0",
      after: null,
      html: "<div>Note</div>",
    });
    const erased = step("juno", 16, {
      op: "delete",
      id: "s:juno:14:0",
      was: "<div>Note</div>",
      ids: ["s:juno:14:0"],
      parent: "s:mira:12:0",
      after: null,
    });
    const steps = [made, drawn, erased];
    const undo = undoOf(made, { steps, ids: pageNow(FILE, start, steps).ids }, 19);
    expect(undo).toEqual({
      step: {
        seat: "mira",
        clock: 19,
        file: FILE,
        ops: [{ op: "undo", of: { seat: "mira", clock: 12 } }],
      },
      told: [],
    });
  });

  // witness: packages/shared/src/design/ops.ts |     if (op.op === "insert" && !standing.has(op.id)) { →     if (op.op === "insert" && !standing.has(op.id) && false) {
  it("DSG-OPS-UNDOMADEGONE: Taking back an addition of several things, one of which somebody deleted since, takes the whole addition back and says nothing: what the deletion took is what the undo would take; breaks: Ben duplicates three boxes, Ana deletes one of the copies, Ben's undo takes the copies away and still tells him it was not taken back", () => {
    const copies = step(
      "mira",
      79,
      { op: "insert", id: "s:mira:79:0", parent: "body", after: null, html: "<div>k71</div>" },
      {
        op: "insert",
        id: "s:mira:79:1",
        parent: "body",
        after: "s:mira:79:0",
        html: "<div>k71</div>",
      },
      {
        op: "insert",
        id: "s:mira:79:2",
        parent: "body",
        after: "s:mira:79:1",
        html: "<div>k123</div>",
      },
    );
    const gone = step("juno", 84, {
      op: "delete",
      id: "s:mira:79:1",
      was: "<div>k71</div>",
      ids: ["s:mira:79:1"],
      parent: "body",
      after: "s:mira:79:0",
    });
    const steps = [copies, gone];
    expect(undoOf(copies, { steps, ids: pageNow(FILE, start, steps).ids }, 85)).toEqual({
      step: {
        seat: "mira",
        clock: 85,
        file: FILE,
        ops: [{ op: "undo", of: { seat: "mira", clock: 79 } }],
      },
      told: [],
    });
  });

  // witness: packages/shared/src/design/ops.ts | (!("id" in one.op) || typeof one.op.id !== "string" || standing.has(one.op.id)), → true,
  it("DSG-OPS-UNDOPAGEGONE: An undo takes away a new page whose only drawing by somebody else was taken away again; breaks: Ana's undo of her new page is refused because Ben drew on it and deleted his drawing", () => {
    const file = "s3.html";
    const on = (seat: string, clock: number, ...ops: ReadonlyArray<Op>): OpStep => ({
      seat,
      clock,
      file,
      ops,
    });
    const made = on("juno", 1, { op: "make", file, text: page("<p>One</p>") });
    const drawn = on("mira", 2, {
      op: "insert",
      id: "s:mira:2:0",
      parent: "body",
      after: null,
      html: "<div>Note</div>",
    });
    const erased = on("mira", 3, {
      op: "delete",
      id: "s:mira:2:0",
      was: "<div>Note</div>",
      ids: ["s:mira:2:0"],
      parent: "body",
      after: null,
    });
    const steps = [made, drawn, erased];
    const now = fileNow(file, null, steps).file!;
    expect(undoOf(made, { steps, ids: now.ids }, 4)).toEqual({
      step: { seat: "juno", clock: 4, file, ops: [{ op: "undo", of: { seat: "juno", clock: 1 } }] },
      told: [],
    });
  });

  // witness: packages/shared/src/design/ops.ts |       if (entry !== undefined && parent.kids.indexOf(entry) > 0) →       if (false)
  it("DSG-OPS-STEPORDER: A step's moves are laid one after another in the step's order, whatever their ids; breaks: the paragraphs Ana takes out of a section in one ungroup come out in another order than she sees", () => {
    const base = project(page("<p>X</p>", "<section><p>C</p><p>A</p><p>B</p></section>"));
    const [x, section, c, a, b] = [...base.ids.values()];
    const out = step(
      "juno",
      1,
      { op: "move", id: a!, parent: "body", after: x!, from: { parent: section!, after: c! } },
      { op: "move", id: b!, parent: "body", after: a!, from: { parent: section!, after: c! } },
      { op: "move", id: c!, parent: "body", after: b!, from: { parent: section!, after: null } },
    );
    expect([...pageNow(FILE, base, [out]).ids.values()]).toEqual([x, a, b, c, section]);
  });

  // witness: packages/shared/src/design/ops.ts |       if (entry !== undefined && parent.kids.indexOf(entry) > 0) →       if (false)
  it("DSG-OPS-PARENTLATER: What goes into an element moved later is laid in the order it went in; breaks: Ana's second card in a box she then moved lands before her first", () => {
    const base = project(page("<div>Box</div>", "<div>Shelf</div>"));
    const [box, shelf] = [...base.ids.values()];
    const first = step("juno", 1, {
      op: "insert",
      id: "s:juno:1:0",
      parent: box!,
      after: null,
      html: "<p>First</p>",
    });
    const moved = step("juno", 2, {
      op: "move",
      id: box!,
      parent: shelf!,
      after: null,
      from: { parent: "body", after: null },
    });
    const second = step("juno", 3, {
      op: "insert",
      id: "s:juno:3:0",
      parent: box!,
      after: "s:juno:1:0",
      html: "<p>Second</p>",
    });
    const ids = [...pageNow(FILE, base, [first, moved, second]).ids.values()];
    expect(ids.filter((id) => id.startsWith("s:juno:"))).toEqual(["s:juno:1:0", "s:juno:3:0"]);
  });

  // witness: packages/shared/src/design/ops.ts | const one = named.has(id) ? undefined : elOf(doc, id); → const one = named.has(id) || true ? undefined : elOf(doc, id);
  it("DSG-OPS-WORDSTHENIN: Words set on an element keep an inline element moved into it later; breaks: Ana types a heading, drags a bold word into it, and the word is gone", () => {
    const base = project(page("<p>Hello</p>", "<b>bold</b>"));
    const [words, bold] = [...base.ids.values()];
    const typed = step("juno", 1, { op: "runs", id: words!, to: ["Hi"], from: ["Hello"] });
    const moved = step("juno", 2, {
      op: "move",
      id: bold!,
      parent: words!,
      after: null,
      from: { parent: "body", after: words! },
    });
    const now = pageNow(FILE, base, [typed, moved]).text;
    expect(now).toMatch(/<p>[^<]*Hi[^<]*<b>bold<\/b>|<p><b>bold<\/b>[^<]*Hi/u);
  });

  // witness: packages/shared/src/design/ops.ts |       if (one.parent?.id !== holder) return []; →       if (false) return [];
  it("DSG-OPS-WORDSTHENOUT: Words set on an element, then an inline element of them dragged out, both stand: the element's words and the dragged one's own; breaks: Ana retypes a sentence, drags its bold word out, and both are back to what they were", () => {
    const base = project(page("<p>Hello <b>bold</b></p>"));
    const [words, bold] = [...base.ids.values()];
    const typed = step("juno", 1, {
      op: "runs",
      id: words!,
      to: ["Hi ", { node: bold!, runs: ["brave"] }],
      from: ["Hello ", { node: bold!, runs: ["bold"] }],
    });
    const moved = step("juno", 2, {
      op: "move",
      id: bold!,
      parent: "body",
      after: words!,
      from: { parent: words!, after: null },
    });
    const now = pageNow(FILE, base, [typed, moved]).text;
    expect(now).toMatch(/<p>Hi\s*<\/p>\s*<b>brave<\/b>/u);
  });

  // witness: packages/shared/src/design/ops.ts | const one = named.has(id) ? undefined : elOf(doc, id); → const one = named.has(id) || true ? undefined : elOf(doc, id);
  it("DSG-OPS-WORDSTHENBLOCK: Words set on an element, then a block drawn into it, both stand; breaks: Ana types a card's words, draws a box into the card, and her words are gone", () => {
    const base = project(page("<div>Hello</div>"));
    const [card] = [...base.ids.values()];
    const typed = step("juno", 1, { op: "runs", id: card!, to: ["Hi"], from: ["Hello"] });
    const drawn = step("juno", 2, {
      op: "insert",
      id: "s:juno:2:0",
      parent: card!,
      after: null,
      html: "<div>Box</div>",
    });
    const now = pageNow(FILE, base, [typed, drawn]);
    expect(now.lost).toEqual([]);
    expect(now.text).toMatch(/Hi/u);
    expect(now.text).toMatch(/<div>Box<\/div>/u);
  });

  // witness: packages/shared/src/design/ops.ts | if (one === undefined) return []; → if (one === undefined) return [run];
  it("DSG-OPS-WORDSTHENGONE: Words typed with two bold words, then one bold word deleted, stand without it; breaks: Ana retypes a sentence, deletes one of its bold words, and the sentence is back to what it was", () => {
    const base = project(page("<p>Hello <b>one</b> <b>two</b></p>"));
    const [words, one, two] = [...base.ids.values()];
    const typed = step("juno", 1, {
      op: "runs",
      id: words!,
      to: ["Hi ", { node: one!, runs: ["first"] }, " ", { node: two!, runs: ["second"] }],
      from: ["Hello ", { node: one!, runs: ["one"] }, " ", { node: two!, runs: ["two"] }],
    });
    const gone = step("juno", 2, {
      op: "delete",
      id: two!,
      was: "<b>two</b>",
      ids: [two!],
      parent: words!,
      after: one!,
    });
    const now = pageNow(FILE, base, [typed, gone]);
    expect(now.lost).toEqual([]);
    expect(now.text).toMatch(/Hi\s*<b>first<\/b>/u);
  });

  // witness: packages/shared/src/design/ops.ts |       if (one.parent?.id !== holder) return []; →       if (false) return [];
  it("DSG-OPS-WORDSTHENGROUP: Words typed in a card with a label in them, then the label grouped, keep the label's words; breaks: Ana retypes a card, groups its label, and the label shows its old words", () => {
    const base = project(page("<div>Price <span>old</span></div>"));
    const [card, label] = [...base.ids.values()];
    const typed = step("juno", 1, {
      op: "runs",
      id: card!,
      to: ["Cost ", { node: label!, runs: ["new"] }],
      from: ["Price ", { node: label!, runs: ["old"] }],
    });
    const group = step(
      "juno",
      2,
      { op: "insert", id: "s:juno:2:0", parent: card!, after: label!, html: "<div></div>" },
      {
        op: "move",
        id: label!,
        parent: "s:juno:2:0",
        after: null,
        from: { parent: card!, after: null },
      },
    );
    const now = pageNow(FILE, base, [typed, group]).text;
    expect(now).toMatch(/<span>new<\/span>/u);
    expect(now).toMatch(/Cost/u);
  });

  // witness: packages/shared/src/design/ops.ts | for (const one of valued.flatMap((each) => [each, ...nested(each)])) { → for (const one of valued) {
  it("DSG-OPS-WORDSOUTTHENGONE: A bold word dragged out of retyped words keeps its new words when the paragraph is then deleted; breaks: Ana retypes a sentence, drags its bold word out, deletes the sentence, and the bold word is back to its old words", () => {
    const base = project(page("<p>Hello <b>bold</b></p>"));
    const [words, bold] = [...base.ids.values()];
    const typed = step("juno", 1, {
      op: "runs",
      id: words!,
      to: ["Hi ", { node: bold!, runs: ["brave"] }],
      from: ["Hello ", { node: bold!, runs: ["bold"] }],
    });
    const out = step("juno", 2, {
      op: "move",
      id: bold!,
      parent: "body",
      after: words!,
      from: { parent: words!, after: null },
    });
    const gone = step("juno", 3, {
      op: "delete",
      id: words!,
      was: "<p>Hi </p>",
      ids: [words!],
      parent: "body",
      after: null,
    });
    expect(pageNow(FILE, base, [typed, out, gone]).text).toMatch(/<b>brave<\/b>/u);
  });

  describe("a look as the canvas wrote it", () => {
    const card = () => project(page('<div class="absolute left-[40px] p-4">Card</div>'));
    const look = (
      seat: string,
      clock: number,
      id: string,
      prop: string,
      add: ReadonlyArray<string>,
      drop: ReadonlyArray<string>,
    ) => step(seat, clock, { op: "style", id, prop, to: "x", from: null, add, drop });
    const classes = (text: string) => /class="([^"]*)"/u.exec(text)![1]!.split(" ").sort();

    // witness: packages/shared/src/design/ops.ts | done = writeTokens(el, away, op.add, op.to, op.prop); → done = writeTokens(el, away, [], op.to, op.prop);
    it("DSG-OPS-LOOK-WRITTEN: Ana changes the theme's spacing step, then moves her card: every Mate writes the move as her canvas wrote it, whatever theme it knows; breaks: the card lands 507 px out instead of 676", () => {
      const base = card();
      const [id] = [...base.ids.values()];
      const moved = look("juno", 1, id!, "left", ["left-169"], ["left-[40px]"]);
      expect(classes(pageNow(FILE, base, [moved]).text)).toEqual(["absolute", "left-169", "p-4"]);
    });

    // witness: packages/shared/src/design/ops.ts | one.op.op === "style" ? [...one.op.add, ...one.op.drop] : [], → one.op.op === "style" ? [...one.op.drop] : [],
    it("DSG-OPS-LOOK-SAME: Ana and Ben move the same card at once, or colour it by the theme's names: the later change stands alone; breaks: the card holds both colours", () => {
      const base = card();
      const [id] = [...base.ids.values()];
      const ana = look("juno", 1, id!, "left", ["left-[100px]"], ["left-[40px]"]);
      const ben = look("mira", 2, id!, "left", ["left-[200px]"], ["left-[40px]"]);
      // From the project as it holds Ana's move (her save came first).
      const saved = pageNow(FILE, base, [ana]);
      const held = { text: saved.text, ids: saved.ids };
      expect(classes(pageNow(FILE, held, [ana, ben]).text)).toEqual([
        "absolute",
        "left-[200px]",
        "p-4",
      ]);
      expect(classes(pageNow(FILE, held, [ben, ana]).text)).toEqual([
        "absolute",
        "left-[200px]",
        "p-4",
      ]);
      // A theme's names say nothing of the property they set but to the theme: only the ops do.
      const red = look("juno", 3, id!, "background-color", ["bg-brand"], []);
      const blue = look("mira", 4, id!, "background-color", ["bg-accent"], []);
      const colored = pageNow(FILE, base, [red]);
      expect(
        classes(pageNow(FILE, { text: colored.text, ids: colored.ids }, [red, blue]).text),
      ).toEqual(["absolute", "bg-accent", "left-[40px]", "p-4"]);
    });

    // witness: packages/shared/src/design/ops.ts |   if (later(x, y)) return 1; →   if (later(x, y)) return -1;
    it("DSG-OPS-LOOK-SHORTHAND: Ana sets the padding while Ben sets the left padding after her: both stand, in either order of hearing; breaks: Ana's padding takes away Ben's later left padding", () => {
      const base = card();
      const [id] = [...base.ids.values()];
      // Ana saw an earlier pl-1 of Ben's and her shorthand took it away; Ben then set pl-1 again.
      const earlier = look("mira", 1, id!, "padding-left", ["pl-1"], []);
      const ana = look("juno", 2, id!, "padding", ["p-8"], ["p-4", "pl-1"]);
      const ben = look("mira", 3, id!, "padding-left", ["pl-1"], []);
      for (const steps of [
        [earlier, ana, ben],
        [ben, ana, earlier],
      ])
        expect(classes(pageNow(FILE, base, steps).text)).toEqual([
          "absolute",
          "left-[40px]",
          "p-8",
          "pl-1",
        ]);
      expect(classes(pageNow(FILE, base, [earlier, ana]).text)).toEqual([
        "absolute",
        "left-[40px]",
        "p-8",
      ]);
    });

    // witness: packages/shared/src/design/ops.ts | first.op === "style" ? first.drop : [], → [],
    it("DSG-OPS-LOOK-UNDO: Undoing the first of two moves leaves the second; undoing both brings the card back where it stood; breaks: Ana's undo moves Ben's card back, or the card has no position left", () => {
      const base = card();
      const [id] = [...base.ids.values()];
      const ana = look("juno", 1, id!, "left", ["left-[100px]"], ["left-[40px]"]);
      const ben = look("mira", 2, id!, "left", ["left-[200px]"], ["left-[100px]"]);
      const anaBack = step("juno", 3, { op: "undo", of: { seat: "juno", clock: 1 } });
      const benBack = step("mira", 4, { op: "undo", of: { seat: "mira", clock: 2 } });
      expect(classes(pageNow(FILE, base, [ana, ben, anaBack]).text)).toEqual([
        "absolute",
        "left-[200px]",
        "p-4",
      ]);
      expect(classes(pageNow(FILE, base, [ana, ben, benBack]).text)).toEqual([
        "absolute",
        "left-[100px]",
        "p-4",
      ]);
      // From the project as it holds both moves.
      const both = pageNow(FILE, base, [ana, ben]);
      const project2 = { text: both.text, ids: both.ids };
      expect(classes(pageNow(FILE, project2, [ana, ben, anaBack, benBack]).text)).toEqual([
        "absolute",
        "left-[40px]",
        "p-4",
      ]);
    });

    // witness: packages/shared/src/design/ops.ts | const at = token.startsWith("style:") ? "" : token.slice(0, token.lastIndexOf(":") + 1); → const at = "";
    it("DSG-OPS-LOOK-WIDTH: A move at a phone's width and one at the full width both stand, each at its width, and so does a variant's; breaks: Ben's desktop move takes away Ana's phone layout", () => {
      const base = card();
      const [id] = [...base.ids.values()];
      const phone = look("juno", 1, id!, "left", ["max-md:left-[10px]"], []);
      const desk = look("mira", 2, id!, "left", ["left-[200px]"], ["left-[40px]"]);
      const ghost = step("juno", 3, {
        op: "style",
        id: id!,
        prop: "padding",
        to: "x",
        from: null,
        when: { prop: "variant", value: "ghost" },
        add: ["data-[variant=ghost]:p-2"],
        drop: [],
      });
      expect(classes(pageNow(FILE, base, [phone, desk, ghost]).text)).toEqual([
        "absolute",
        "data-[variant=ghost]:p-2",
        "left-[200px]",
        "max-md:left-[10px]",
        "p-4",
      ]);
    });

    // witness: packages/shared/src/design/ops.ts |       style = editDeclarations(style, { [declaration]: value }); →       void value;
    it("DSG-OPS-LOOK-INLINE: In a page without Tailwind a move is written into its style, and taken back out of it; breaks: a page of plain CSS gets a class nothing styles", () => {
      const base = project(page('<div style="position: absolute; left: 40px">Card</div>'));
      const [id] = [...base.ids.values()];
      const moved = step("juno", 1, {
        op: "style",
        id: id!,
        prop: "left",
        to: "90px",
        from: "40px",
        add: ["style:left"],
        drop: ["style:left"],
      });
      const now = pageNow(FILE, base, [moved]).text;
      expect(now).toMatch(/style="position: absolute; left: 90px;?"/u);
      expect(now).not.toMatch(/class=/u);
      const back = step("juno", 2, { op: "undo", of: { seat: "juno", clock: 1 } });
      expect(pageNow(FILE, base, [moved, back]).text).toMatch(/left: 40px/u);
    });
  });

  const shelf = page(
    '<section><div class="grid"><p>A</p><p>B</p></div></section>',
    "<footer></footer>",
  );
  // witness: packages/shared/src/design/ops.ts |           : (standsAt(op.id) ?? op.from)), →           : op.from),
  it("DSG-OPS-PLACEUNKNOWN-MOVE: Ana drags the grid out of the box Ben put it in, before Ben's Mate saved his box; her save holds the grid in the footer; breaks: her save loses the grid, gone from the project though nobody deleted it", () => {
    const out = step("juno", 2, {
      op: "move",
      id: "c:p0:1",
      from: { parent: "s:mira:1:0", after: null },
      parent: "c:p0:4",
      after: null,
    });
    const saved = pageNow(FILE, project(shelf), [out]);
    expect(saved.text).toContain('<footer><div class="grid"><p>A</p><p>B</p></div></footer>');
    expect(saved.lost).toEqual([]);
  });

  // witness: packages/shared/src/design/ops.ts | ...(knownHere(op.parent) → ...(true
  it("DSG-OPS-PLACEUNKNOWN-DELETE: Ana drags the grid out of a section Ben put in a box of his, then deletes the section, before Ben's Mate saved his box; her save holds the grid in the footer and no section; breaks: her save loses the grid with the section", () => {
    const steps = [
      step("juno", 2, {
        op: "move",
        id: "c:p0:1",
        from: { parent: "c:p0:0", after: null },
        parent: "c:p0:4",
        after: null,
      }),
      step("juno", 3, {
        op: "delete",
        id: "c:p0:0",
        was: "<section></section>",
        ids: ["c:p0:0"],
        parent: "s:mira:1:0",
        after: null,
      }),
    ];
    const saved = pageNow(FILE, project(shelf), steps);
    expect(saved.text).toContain('<footer><div class="grid"><p>A</p><p>B</p></div></footer>');
    expect(saved.text).not.toContain("<section>");
  });

  const boxed = step(
    "juno",
    1,
    { op: "insert", id: "s:juno:1:0", html: "<div></div>", parent: "c:p0:0", after: null },
    {
      op: "move",
      id: "c:p0:1",
      from: { parent: "c:p0:0", after: null },
      parent: "s:juno:1:0",
      after: null,
    },
  );
  // witness: packages/shared/src/design/ops.ts | const unsaved = new Set(theirs.filter(({ seat }) => seat !== input.seat).map(stepKey)); → const unsaved = new Set<string>();
  it("DSG-OPS-UNDONEEDS: Ben deletes the grid Ana put in a box of hers and takes it back at once, before Ana's Mate saved her box; his taking back waits for her save; breaks: Ben's save carries the undo and has no grid, gone from the project though nobody deleted it", () => {
    const gone = step("mira", 2, {
      op: "delete",
      id: "c:p0:1",
      was: '<div class="grid"><p>A</p><p>B</p></div>',
      ids: ["c:p0:1", "c:p0:2", "c:p0:3"],
      parent: "s:juno:1:0",
      after: null,
    });
    const back = step("mira", 3, { op: "undo", of: { seat: "mira", clock: 2 } });
    const now = designOps({
      project: new Map([[FILE, project(shelf)]]),
      holds: new Map(),
      known: [],
      seat: "mira",
      mine: [gone, back],
      theirs: [boxed],
    });
    expect(now.waiting).toContainEqual(back);
  });

  // witness: packages/shared/src/design/ops.ts |           unseenInside(step, op) || →           false ||
  it("DSG-OPS-TAKENOUT: Ana deletes the grid after she saw Ben drag B out of it into the footer, before Ben's Mate saved that; her deletion waits for his save; breaks: her save deletes B with the grid, though she never deleted B", () => {
    const drag = step("mira", 1, {
      op: "move",
      id: "c:p0:3",
      from: { parent: "c:p0:1", after: "c:p0:2" },
      parent: "c:p0:4",
      after: null,
    });
    const gone = step("juno", 2, {
      op: "delete",
      id: "c:p0:1",
      was: '<div class="grid"><p>A</p></div>',
      ids: ["c:p0:1", "c:p0:2"],
      parent: "c:p0:0",
      after: null,
    });
    const now = designOps({
      project: new Map([[FILE, project(shelf)]]),
      holds: new Map(),
      known: [],
      seat: "juno",
      mine: [gone],
      theirs: [drag],
    });
    expect(now.ready).toEqual([]);
  });

  const grouped = project(page('<div class="g">', "  <p>A</p>", "  <p>B</p>", "</div>"));
  const [g, a, b] = ["c:p0:0", "c:p0:1", "c:p0:2"];
  const away = step("juno", 5, {
    op: "delete",
    id: a,
    was: "<p>A</p>",
    ids: [a],
    parent: g,
    after: null,
  });
  const ungroup = (clock: number) =>
    step(
      "mira",
      clock,
      { op: "move", id: b, from: { parent: g, after: a }, parent: "body", after: null },
      { op: "delete", id: g, was: '<div class="g"></div>', ids: [g], parent: "body", after: null },
    );
  // witness: packages/shared/src/design/ops.ts |       !knownHere(at.parent) && →       false &&
  it("DSG-OPS-DISSOLVE-SAVED: Ana's box drawn and moved into a group Ben ungrouped unseen stands where the group stood also on a page that already lacks the group, without his ungroup among the steps; breaks: Ana's own canvas hides her box", () => {
    const into = [
      step("juno", 7, { op: "insert", id: "s:juno:7:0", html: "<p>C</p>", parent: g, after: b }),
      step("juno", 8, {
        op: "move",
        id: a,
        from: { parent: g, after: null },
        parent: g,
        after: "s:juno:7:0",
      }),
    ];
    const all = pageNow(FILE, grouped, [ungroup(6), ...into]);
    expect(all.lost).toEqual([]);
    const saved = pageNow(FILE, grouped, [ungroup(6)]);
    for (const [from, steps] of [
      [saved, into],
      [saved, [ungroup(6), ...into]],
    ] as const) {
      const now = pageNow(FILE, from, steps);
      expect(meaningOf(now.text)).toBe(meaningOf(all.text));
      expect(now.lost).toEqual([]);
    }
  });

  // witness: packages/shared/src/design/ops.ts |             putAt(id, out); →             void out;
  it("DSG-OPS-DISSOLVE-UNSEEN: Ana takes back her deletion of a box in a group, and Ben, who has not seen that, ungroups it (before or after her undo in the order): her box stands where the group stood, nothing lost; breaks: Ben's ungroup deletes a box nobody deleted", () => {
    const now = pageNow(FILE, grouped, [
      away,
      step("juno", 6, { op: "undo", of: { seat: "juno", clock: 5 } }),
      ungroup(7),
    ]);
    expect(now.text).toContain("<p>A</p>");
    expect(now.text).toContain("<p>B</p>");
    expect(now.text).not.toContain('class="g"');
    expect(now.lost).toEqual([]);
    // Her taking back comes after his ungroup in the order: the same.
    const after = pageNow(FILE, grouped, [
      away,
      ungroup(6),
      step("juno", 7, { op: "undo", of: { seat: "juno", clock: 5 } }),
    ]);
    expect(after.text).toBe(now.text);
    expect(after.lost).toEqual([]);
  });

  // witness: packages/shared/src/design/ops.ts | madeUnsaved(step) || → false ||
  it("DSG-OPS-WAITPAGE: Ben deleting Ana's new page before her Mate saved it, and taking that back, waits for her save; breaks: Ben's Mate saves Ana's page as his, and her save makes it twice", () => {
    const made = {
      seat: "juno.a",
      clock: 1,
      file: "s7.html",
      ops: [{ op: "make", file: "s7.html", text: page("<p>Ana's</p>") }],
    } as const;
    const ids = [...idsOf(made.ops[0].text, "made").keys()].map((at) => `s:juno.a:1:${String(at)}`);
    const drop = {
      seat: "mira.b",
      clock: 2,
      file: "s7.html",
      ops: [{ op: "drop", file: "s7.html", was: made.ops[0].text, ids }],
    } as OpStep;
    const back = {
      seat: "mira.b",
      clock: 3,
      file: "s7.html",
      ops: [{ op: "undo", of: { seat: "mira.b", clock: 2 } }],
    } as OpStep;
    const now = designOps({
      project: new Map(),
      holds: new Map(),
      known: [],
      seat: "mira",
      mine: [drop, back],
      theirs: [made as unknown as OpStep],
    });
    expect(now.ready).toEqual([]);
    expect(now.save.has("s7.html")).toBe(false);
  });

  // witness: packages/shared/src/design/ops.ts |         !outdone.has(stepKey(one)), →         true,
  it("DSG-OPS-WORKONFIRSTMAKE: Work on a page waits for another's unsaved make only where the page stands by that make in the fold: a make that loses to an earlier one of its name is nothing to wait for, while work on a page that stands by another's unsaved make still waits; breaks: Kai makes rect4 first, Nora makes rect4 too and names hers apart unheard, and Kai's shapes on his own page wait 45 s for Nora's make to be let go", () => {
    const file = "rect4.html";
    const make = (seat: string, clock: number, title: string): OpStep => ({
      seat,
      clock,
      file,
      ops: [{ op: "make", file, text: page(`<h1>${title}</h1>`) }],
    });
    const shape = (seat: string, clock: number): OpStep => ({
      seat,
      clock,
      file,
      ops: [
        {
          op: "insert",
          id: `s:${seat}:${String(clock)}:0`,
          parent: "body",
          after: null,
          html: '<div class="rect">K</div>',
        },
      ],
    });
    const kai = make("kai.n", 1, "Kai");
    const nora = make("nora.n", 24, "Nora");
    const onMine = designOps({
      project: new Map(),
      holds: new Map(),
      known: [],
      seat: "kai",
      mine: [kai, shape("kai.n", 28)],
      theirs: [nora],
    });
    expect(onMine.waiting).toEqual([]);
    const onTheirs = designOps({
      project: new Map(),
      holds: new Map(),
      known: [],
      seat: "kai",
      mine: [shape("kai.n", 28)],
      theirs: [nora],
    });
    expect(onTheirs.waiting).toEqual([shape("kai.n", 28)]);
  });

  // witness: packages/shared/src/design/ops.ts | if (op.op === "insert" && parentsIn(op.html, op).filter((holder) => holder < 0).length > 1) { → if (false) {
  it("DSG-OPS-ONEROOT: An insert holding several roots is refused whole and said, never laid as its first alone; breaks: Ana pastes three cards, one stands, two vanish without a word", () => {
    const base = project(page("<p>One</p>"));
    const paste = step("juno", 1, {
      op: "insert",
      id: "s:juno:1:0",
      parent: "body",
      after: null,
      html: "<div>A</div><div>B</div>",
    });
    const now = pageNow(FILE, base, [paste]);
    expect(now.text).not.toMatch(/<div>A<\/div>/u);
    expect(now.lost).toEqual([paste.ops[0]]);
  });

  describe("design.json's lists, as people change them at once", () => {
    const JSON_FILE = "design.json";
    const manifest = (pages: ReadonlyArray<{ name: string; screens: ReadonlyArray<string> }>) =>
      `${JSON.stringify({ name: "Shop", pages }, null, 2)}\n`;
    const base = manifest([{ name: "Main", screens: ["home.html", "plans.html"] }]);
    /** A person's write of design.json made on `on`, as the canvas's write says it in entries. */
    const wrote = (
      seat: string,
      clock: number,
      on: string,
      pages: Parameters<typeof manifest>[0],
    ): OpStep => ({
      seat,
      clock,
      file: JSON_FILE,
      ops: fileOps(JSON_FILE, { text: on, ids: new Map() }, manifest(pages), { seat, clock }),
    });
    const pagesOf = (steps: ReadonlyArray<OpStep>, on = base) =>
      JSON.parse(fileNow(JSON_FILE, { text: on, ids: new Map() }, steps).file!.text).pages;

    // witness: packages/shared/src/design/ops.ts | .filter((key) => !named.has(unPath(key))) → .filter(() => false)
    it("DSG-OPS-LIST-ADD: Ana, Ben and Cy each add a page in the same second: all three stand in the list; breaks: one of the new pages is gone from the list for everybody, without a word", () => {
      const ana = wrote("juno.a", 5, base, [
        { name: "Main", screens: ["home.html", "plans.html", "s8.html"] },
      ]);
      const ben = wrote("mira.b", 5, base, [
        { name: "Main", screens: ["home.html", "plans.html", "s9.html"] },
      ]);
      const cy = wrote("hull.c", 6, base, [
        { name: "Main", screens: ["home.html", "plans.html", "s10.html"] },
      ]);
      for (const steps of [
        [ana, ben, cy],
        [cy, ben, ana],
      ])
        expect(pagesOf(steps)[0].screens.toSorted()).toEqual([
          "home.html",
          "plans.html",
          "s10.html",
          "s8.html",
          "s9.html",
        ]);
    });

    // witness: packages/shared/src/design/ops.ts | ...here.map(([key]) => key).filter((key) => !named.has(unPath(key))), → ...here.map(([key]) => key).filter((key) => !named.has(unPath(key))).toSorted(),
    it("DSG-OPS-LIST-CUT: Mira's agent adds Booking, then Booking phone: every side lists them in that order, whether its fold starts before both adds or between them; breaks: Ben's canvas lists the two pages in another order than his Mate, the project and Ana for good", () => {
      const first = manifest([
        { name: "Main", screens: ["home.html", "plans.html", "booking.html"] },
      ]);
      const booking = wrote("mira", 1, base, [
        { name: "Main", screens: ["home.html", "plans.html", "booking.html"] },
      ]);
      const phone = wrote("mira", 3, first, [
        {
          name: "Main",
          screens: ["home.html", "plans.html", "booking.html", "booking-phone.html"],
        },
      ]);
      const order = ["home.html", "plans.html", "booking.html", "booking-phone.html"];
      expect(pagesOf([booking, phone])[0].screens).toEqual(order);
      expect(pagesOf([phone], first)[0].screens).toEqual(order);
    });

    // witness: packages/shared/src/design/ops.ts | value as ReadonlyArray<string>; → [] as ReadonlyArray<string>;
    it("DSG-OPS-LIST-ORDER: Ana reorders the pages while Ben adds one: her order, his page at the end; both reorder: the latest stands, none missing, none twice; breaks: Ana's order is undone by Ben's add", () => {
      const ana = wrote("juno.a", 5, base, [
        { name: "Main", screens: ["plans.html", "home.html"] },
      ]);
      const ben = wrote("mira.b", 6, base, [
        { name: "Main", screens: ["home.html", "plans.html", "s9.html"] },
      ]);
      expect(pagesOf([ana, ben])[0].screens).toEqual(["plans.html", "home.html", "s9.html"]);
      const three = manifest([{ name: "Main", screens: ["home.html", "plans.html", "s5.html"] }]);
      const anaToo = wrote("juno.a", 5, three, [
        { name: "Main", screens: ["plans.html", "home.html", "s5.html"] },
      ]);
      const benToo = wrote("mira.b", 7, three, [
        { name: "Main", screens: ["s5.html", "home.html", "plans.html"] },
      ]);
      for (const steps of [
        [anaToo, benToo],
        [benToo, anaToo],
      ])
        expect(pagesOf(steps, three)[0].screens).toEqual(["s5.html", "home.html", "plans.html"]);
    });

    // witness: packages/shared/src/design/ops.ts | for (const [one, entry] of left) if (!target.kids.has(one)) target.kids.set(one, entry); → void left;
    it("DSG-OPS-LIST-RENAME: Ana renames the group while Ben adds a page to it: Ben's page stands in the renamed group; breaks: Ben's page is lost because its group's name went away", () => {
      const ana = wrote("juno.a", 5, base, [
        { name: "Shop pages", screens: ["home.html", "plans.html"] },
      ]);
      const ben = wrote("mira.b", 6, base, [
        { name: "Main", screens: ["home.html", "plans.html", "s9.html"] },
      ]);
      for (const steps of [
        [ana, ben],
        [ben, ana],
      ])
        expect(pagesOf(steps)).toEqual([
          { name: "Shop pages", screens: ["home.html", "plans.html", "s9.html"] },
        ]);
    });

    // witness: packages/shared/src/design/ops.ts | keys.push(key); → void key;
    it("DSG-OPS-LIST-GROUPGONE: Ana deletes a group while Ben puts a page into it: the group stands again with his page in it, other groups left or not, as what a person put into a thing another deleted brings it back; breaks: Ben's new page is in no list and cannot be found", () => {
      const two = manifest([
        { name: "Main", screens: ["home.html", "plans.html"] },
        { name: "Extra", screens: ["x.html"] },
      ]);
      const ana = wrote("juno.a", 5, two, [{ name: "Extra", screens: ["x.html"] }]);
      const ben = wrote("mira.b", 6, two, [
        { name: "Main", screens: ["home.html", "plans.html", "s9.html"] },
        { name: "Extra", screens: ["x.html"] },
      ]);
      for (const steps of [
        [ana, ben],
        [ben, ana],
      ])
        expect(pagesOf(steps, two)).toEqual([
          { name: "Extra", screens: ["x.html"] },
          { name: "Main", screens: ["s9.html"] },
        ]);
      const anaAll = wrote("juno.a", 5, base, []);
      const benAdd = wrote("mira.b", 6, base, [
        { name: "Main", screens: ["home.html", "plans.html", "s9.html"] },
      ]);
      expect(pagesOf([anaAll, benAdd])).toEqual([{ name: "Main", screens: ["s9.html"] }]);
    });

    // witness: packages/shared/src/design/ops.ts | const value = last === undefined ? op.from : item → const value = last === undefined ? op.to : item
    it("DSG-OPS-LIST-RENAMEBACK: Ana renames a group, Ben puts a page into it, Ana takes the rename back: the group has its name again with Ben's page in it; breaks: the undo brings the old group back without Ben's page", () => {
      const ana = wrote("juno.a", 5, base, [
        { name: "Shop pages", screens: ["home.html", "plans.html"] },
      ]);
      const ben = wrote("mira.b", 6, base, [
        { name: "Main", screens: ["home.html", "plans.html", "s9.html"] },
      ]);
      const back = {
        seat: "juno.a",
        clock: 7,
        file: JSON_FILE,
        ops: [{ op: "undo", of: { seat: "juno.a", clock: 5 } }],
      } as OpStep;
      expect(pagesOf([ana, ben, back])).toEqual([
        { name: "Main", screens: ["home.html", "plans.html", "s9.html"] },
      ]);
    });

    // witness: packages/shared/src/design/ops.ts | entries.delete(id); → void id;
    it("DSG-OPS-LIST-GONE: Ana deletes a page while Ben moves it in the list: it is gone, once; breaks: the deleted page comes back in the list, or stands twice", () => {
      // As the canvas's write says a page taken out of the list (its own entry), and a move (the order).
      const ana: OpStep = {
        seat: "juno.a",
        clock: 5,
        file: JSON_FILE,
        ops: [{ op: "entry", id: "/pages/Main/screens/plans.html", to: null, from: true }],
      };
      const ben = wrote("mira.b", 6, base, [
        { name: "Main", screens: ["plans.html", "home.html"] },
      ]);
      for (const steps of [
        [ana, ben],
        [ben, ana],
      ])
        expect(pagesOf(steps)[0].screens).toEqual(["home.html"]);
    });

    // witness: packages/shared/src/design/ops.ts | const value = last === undefined ? op.from : → const value =
    it("DSG-OPS-LIST-UNDO: Undoing an add, an order or a deletion takes back that alone, whatever the other did; breaks: Ana's undo of her page takes Ben's page with it", () => {
      const ana = wrote("juno.a", 5, base, [
        { name: "Main", screens: ["home.html", "plans.html", "s8.html"] },
      ]);
      const ben = wrote("mira.b", 6, base, [
        { name: "Main", screens: ["plans.html", "home.html", "s9.html"] },
      ]);
      const anaBack = {
        seat: "juno.a",
        clock: 7,
        file: JSON_FILE,
        ops: [{ op: "undo", of: { seat: "juno.a", clock: 5 } }],
      } as OpStep;
      const benBack = {
        seat: "mira.b",
        clock: 8,
        file: JSON_FILE,
        ops: [{ op: "undo", of: { seat: "mira.b", clock: 6 } }],
      } as OpStep;
      expect(pagesOf([ana, anaBack])[0].screens).toEqual(["home.html", "plans.html"]);
      expect(pagesOf([ana, ben, anaBack])[0].screens).toEqual([
        "plans.html",
        "home.html",
        "s9.html",
      ]);
      expect(pagesOf([ana, ben, benBack])[0].screens).toEqual([
        "home.html",
        "plans.html",
        "s8.html",
      ]);
      const gone = wrote("mira.b", 9, base, [{ name: "Main", screens: ["home.html"] }]);
      const goneBack = {
        seat: "mira.b",
        clock: 10,
        file: JSON_FILE,
        ops: [{ op: "undo", of: { seat: "mira.b", clock: 9 } }],
      } as OpStep;
      expect(pagesOf([gone, goneBack])[0].screens).toEqual(["home.html", "plans.html"]);
    });
  });

  // witness: packages/shared/src/design/ops.ts | const one = named.has(id) ? undefined : elOf(doc, id); → const one = named.has(id) || true ? undefined : elOf(doc, id);
  it("DSG-OPS-WORDSUNSEEN: Ana drags a box into a heading while Ben, not yet seeing it there, types new words into it: his words and her box both stand, in either order, and his undo brings his old words back with her box left alone; breaks: Ben's words vanish for everybody and he is told they could not be put in place", () => {
    const base = project(page("<h1>Hello</h1>", '<div class="box">Box</div>'));
    const [h1, box] = [...base.ids.values()];
    const moved = (clock: number) =>
      step("juno", clock, {
        op: "move",
        id: box!,
        parent: h1!,
        after: null,
        from: { parent: "body", after: h1! },
      });
    const typed = (clock: number, to: string, from: string) =>
      step("mira", clock, { op: "runs", id: h1!, to: [to], from: [from] });
    for (const steps of [
      [moved(2), typed(1, "Hi", "Hello")],
      [moved(1), typed(2, "Hi", "Hello")],
      [moved(2), typed(1, "H", "Hello"), typed(3, "Hi", "H")],
    ]) {
      const now = pageNow(FILE, base, steps);
      expect(now.lost).toEqual([]);
      expect(now.text).toMatch(
        /<h1>[^<]*Hi[^<]*<div class="box">Box<\/div>\s*<\/h1>|<h1><div class="box">Box<\/div>[^<]*Hi[^<]*<\/h1>/u,
      );
    }
    const back = step("mira", 4, { op: "undo", of: { seat: "mira", clock: 2 } });
    const undone = pageNow(FILE, base, [moved(1), typed(2, "Hi", "Hello"), back]).text;
    expect(undone).toMatch(/Hello/u);
    expect(undone).toMatch(/<div class="box">Box<\/div>/u);
  });

  // witness: packages/shared/src/design/ops.ts |       if (one.parent?.id !== holder) return []; →       if (false) return [];
  it("DSG-OPS-WORDSNAMEDOUT: Ana drags the bold word out of a sentence before Ben's retyping of it reaches her: his words stand without it, and it keeps its place where she put it; breaks: Ben's whole sentence is refused", () => {
    const base = project(page("<p>Hello <b>bold</b></p>"));
    const [words, bold] = [...base.ids.values()];
    const out = step("juno", 1, {
      op: "move",
      id: bold!,
      parent: "body",
      after: words!,
      from: { parent: words!, after: null },
    });
    const typed = step("mira", 2, {
      op: "runs",
      id: words!,
      to: ["Hi ", { node: bold!, runs: ["brave"] }],
      from: ["Hello ", { node: bold!, runs: ["bold"] }],
    });
    const now = pageNow(FILE, base, [out, typed]);
    expect(now.lost).toEqual([]);
    expect(now.text).toMatch(/<p>Hi\s*<\/p>\s*<b>brave<\/b>/u);
  });

  // witness: packages/shared/src/design/ops.ts | inDeleted.has(op.id))), → false)),
  it("DSG-OPS-BASEUNDO: Ben groups two boxes, Ana deletes one of them, both save, Ana takes the deletion back: the box is back in the group, from the project as saved and from the start alike; breaks: on the saved project the box stays gone and the other Mate's check says the save's steps do not give its text", () => {
    const base = project(page("<div>One</div>", "<div>Two</div>", "<p>End</p>"));
    const [one, two] = [...base.ids.values()];
    const group = step(
      "mira",
      1,
      { op: "insert", id: "s:mira:1:0", parent: "body", after: null, html: "<section></section>" },
      {
        op: "move",
        id: one!,
        parent: "s:mira:1:0",
        after: null,
        from: { parent: "body", after: null },
      },
      {
        op: "move",
        id: two!,
        parent: "s:mira:1:0",
        after: one!,
        from: { parent: "body", after: one! },
      },
    );
    const gone = step("juno", 3, {
      op: "delete",
      id: two!,
      was: "<div>Two</div>",
      ids: [two!],
      parent: "s:mira:1:0",
      after: one!,
    });
    const back = step("juno", 19, { op: "undo", of: { seat: "juno", clock: 3 } });
    const fromStart = pageNow(FILE, base, [group, gone, back]);
    const saved = pageNow(FILE, base, [group, gone]);
    const fromSave = pageNow(FILE, { text: saved.text, ids: saved.ids }, [group, gone, back]);
    expect(fromSave.text).toBe(fromStart.text);
    expect(fromSave.lost).toEqual([]);
    expect(fromStart.text).toMatch(/<section><div>One<\/div><div>Two<\/div><\/section>/u);
  });

  // witness: packages/shared/src/design/ops.ts | if (!open.has(file)) continue; → void open;
  it("DSG-OPS-SAVEDSTAYS: A page whose every step is saved is what the project holds, byte for byte, at every Mate; breaks: both Mates show and hold a page two spaces away from the project for good, and both say saved", () => {
    const text = page("<div>One</div>");
    const saved = step("mira", 1, {
      op: "insert",
      id: "s:mira:1:0",
      parent: "body",
      after: null,
      html: "<p>New</p>",
    });
    // The project as the saving Mate wrote it (its own bytes), holding the step.
    const held = `${text.replace("<body>\n", "<body>\n    <p>New</p>\n")}`;
    const project = new Map([
      [
        FILE,
        {
          text: held,
          ids: new Map([
            [0, "s:mira:1:0"],
            [1, "c:p0:0"],
          ]),
        },
      ],
    ]);
    const now = designOps({
      project,
      holds: new Map(),
      known: [saved],
      seat: "juno",
      mine: [],
      theirs: [],
    });
    expect(now.see.get(FILE)?.text).toBe(held);
    expect(now.save.get(FILE)?.text).toBe(held);
  });

  // witness: packages/shared/src/design/ops.ts |       if (back && !all.some((one) => holdsTo(el, one.op)) && !holdsFrom(el, all[0]!.op)) continue; →       if (back && !all.some((one) => holdsTo(el, one.op))) continue;
  it("DSG-OPS-BACKPLACE: A look, a class or an attribute taken back by an undo stands where the undo puts it back, the same bytes on a page that never saw it go and on one that did, so the canvas, folding from the page as last told, and the Mate, folding from its older start, write one text; breaks: after Ana's undo of a size the canvas holds text-ink text-6xl, the Mate text-6xl text-ink, and her canvas takes the Mate's page for somebody else's change", () => {
    const base = project(page('<h1 title="Hi" class="text-6xl text-ink">Hello</h1>'));
    const [h1] = [...base.ids.values()];
    const undo = step("juno.ana", 2, { op: "undo", of: { seat: "juno.ana", clock: 1 } });
    for (const ops of [
      fileOps(FILE, base, base.text.replace("text-6xl text-ink", "text-ink text-[72px]"), {
        seat: "juno.ana",
        clock: 1,
      }),
      [
        {
          op: "style" as const,
          id: h1!,
          prop: "font-size",
          to: "72px",
          from: "60px",
          add: ["text-[72px]"],
          drop: ["text-6xl"],
        },
      ],
      [{ op: "attr" as const, id: h1!, name: "title", to: null, from: "Hi" }],
    ]) {
      const size = step("juno.ana", 1, ...ops);
      const told = pageNow(FILE, base, [size]);
      const mate = pageNow(FILE, base, [size, undo]).text;
      expect(pageNow(FILE, told, [size, undo]).text).toBe(mate);
      expect(meaningOf(mate)).toBe(meaningOf(base.text));
    }
  });

  // witness: packages/shared/src/design/ops.ts |     const classes = [...stay.slice(0, at), ...fresh, ...stay.slice(at)].join(" "); →     const classes = [...stay, ...fresh].join(" ");
  it("DSG-OPS-INPLACE: A look or a class changed takes the place of the class it replaces, so two people's changes of one box give the same bytes whichever of their saves came first; breaks: Juno's colour is saved before Mira's earlier nudge, and the page folded from that save holds the box's classes in another order than every Mate folding from before it", () => {
    const base = project(page('<div class="absolute left-[10px] top-[10px] bg-[#123123]">A</div>'));
    const [box] = [...base.ids.values()];
    const nudge = step("mira.t1", 1, {
      op: "style",
      id: box!,
      prop: "left",
      to: "13px",
      from: "10px",
      add: ["left-[13px]"],
      drop: ["left-[10px]"],
    });
    const fill = step("juno.t3", 2, {
      op: "style",
      id: box!,
      prop: "background-color",
      to: "#ffd3d2",
      from: "#123123",
      add: ["bg-[#ffd3d2]"],
      drop: ["bg-[#123123]"],
    });
    const plain = pageNow(FILE, base, [nudge, fill]).text;
    expect(plain).toContain('class="absolute left-[13px] top-[10px] bg-[#ffd3d2]"');
    expect(pageNow(FILE, pageNow(FILE, base, [fill]), [nudge, fill]).text).toBe(plain);
    // An agent's write of the box from outside, said class by class, after the nudge.
    const nudged = pageNow(FILE, base, [nudge]);
    const written = nudged.text.replace("left-[13px]", "left-10");
    const agent = step("juno", 3, ...fileOps(FILE, nudged, written, { seat: "juno", clock: 3 }));
    const after = pageNow(FILE, base, [nudge, agent]).text;
    expect(after).toBe(written);
    expect(pageNow(FILE, { text: written, ids: nudged.ids }, [nudge, agent]).text).toBe(after);
  });

  // witness: packages/shared/src/design/ops.ts | if (there && all.includes(name)) return all.join(" "); → void all;
  it("DSG-OPS-CLASSKEEP: Writing a look again that already stands moves no class; breaks: a Mate folding saved steps writes the classes in another order and its page never equals the project's", () => {
    const base = project(page('<div class="absolute left-[40px] top-[10px]">Card</div>'));
    const [id] = [...base.ids.values()];
    const moved = step("juno", 1, {
      op: "style",
      id: id!,
      prop: "left",
      to: "40px",
      from: "10px",
      add: ["left-[40px]"],
      drop: ["left-[10px]"],
    });
    expect(pageNow(FILE, base, [moved]).text).toBe(base.text);
  });
});

// witness: packages/shared/src/design/ops.ts | if (saysNothing(op)) return null; → void op;
it("DSG-OPS-LOOKSAYSNOTHING: A look op that writes nothing and takes nothing away leaves the standing look, however it reached the fold (an old record, a carried step), also when taken back and brought back; breaks: the box at left-43 loses its place for everybody", () => {
  const base = project(page(`<div class="absolute left-[43px]">A</div>`));
  const [box] = [...base.ids.values()];
  const look = (clock: number, to: string, add: Array<string>, drop: Array<string>) => ({
    seat: "ana",
    clock,
    file: FILE,
    ops: [{ op: "style" as const, id: box!, prop: "left", to, from: "43px", add, drop }],
  });
  const spread = look(1, "90px", ["left-[90px]"], ["left-[43px]"]);
  const back = {
    seat: "ana",
    clock: 2,
    file: FILE,
    ops: [{ op: "undo" as const, of: { seat: "ana", clock: 1 } }],
  };
  const same = look(3, "43px", [], []);
  const undo = {
    seat: "ana",
    clock: 4,
    file: FILE,
    ops: [{ op: "undo" as const, of: { seat: "ana", clock: 3 } }],
  };
  const redo = {
    seat: "ana",
    clock: 5,
    file: FILE,
    ops: [{ op: "undo" as const, of: { seat: "ana", clock: 4 } }],
  };
  for (const steps of [
    [spread, back, same],
    [spread, back, same, undo],
    [spread, back, same, undo, redo],
  ])
    expect(pageNow(FILE, base, steps).text).toContain("left-[43px]");
});

// witness: packages/shared/src/design/ops.ts | if (JSON.stringify(shallow(ra, both, kept)) === JSON.stringify(shallow(rb, both, kept))) → if (true)
it("DSG-OPS-FILEOPS-SAYS: A page written whole is said as ops that, put on the page before, give the page after: a line's words typed beside its bold word, a line break typed, the bold word moved in its line, things reordered, the page's title, loose words in a box with a button; where its ops could not say it, it would say so; breaks: words typed in a line with a bold word, saved whole while somebody else drew, reach no Mate", () => {
  const line = (inner: string, title = "Guestbook") =>
    `<title>${title}</title>\n<body>\n  <h1>Fresh bread</h1>\n  <p class="text-lg">${inner}</p>\n  <div class="flex"><a href="#">One</a><a href="#">Two</a></div>\n</body>\n`;
  const before = line("Words <b>bold</b> here");
  const ids = idsOf(before, "p0");
  const changed = [
    line("Words <b>bold</b> here typed"),
    line("Words<br><b>bold</b> here"),
    line("<b>bold</b> Words here"),
    line("Words <b>bold</b> here", "Bakery"),
    before.replace(
      `<a href="#">One</a><a href="#">Two</a>`,
      `<a href="#">Two</a><a href="#">One</a>`,
    ),
  ];
  const meaning = (text: string) => text.replace(/\s+/gu, " ").replace(/> </gu, "><");
  for (const after of changed) {
    const ops = fileOps(FILE, { text: before, ids }, after, { seat: "eva", clock: 3 });
    expect(ops.unsaid).toBeUndefined();
    // Said as what changed, never as an element taken out and written anew.
    expect(ops.filter(({ op }) => op === "delete")).toEqual([]);
    expect(meaning(pageNow(FILE, { text: before, ids }, [step("eva", 3, ...ops)]).text)).toBe(
      meaning(after),
    );
  }
  // Loose words in a box that holds a button are a part of their own (`in:words:…`): said too.
  const box = (words: string) =>
    `<title>Shop</title>\n<body>\n  <div>${words} <b>9</b> <button>Buy</button></div>\n</body>\n`;
  const said = fileOps(FILE, project(box("Price:")), box("Cost:"), { seat: "eva", clock: 4 });
  expect(said.unsaid).toBeUndefined();
  expect(meaningOf(pageNow(FILE, project(box("Price:")), [step("eva", 4, ...said)]).text)).toBe(
    meaningOf(box("Cost:")),
  );
});

// witness: packages/shared/src/design/tree.ts |   if (node.typable || node.mixed === true || node.line === true) return true; →   if (node.typable || node.mixed === true) return true;
it("DSG-OPS-WORDSINLINKS: Words a step writes stand on every base, whatever the element holds there yet: Ana types a word before the links of a menu she had typed in before, and the fold on a project that holds neither typing gives her words as the fold on her save does; words typed beside a button's icon stand where the button has no words yet; breaks: on one Mate her words are refused and told lost, on the other they stand", () => {
  const text = page(`<nav><a href="#">One</a><a href="#">Two</a></nav>`);
  const base = project(text);
  const [nav, one, two] = [...base.ids.values()];
  const first = step("ana", 4, { op: "runs", id: nav!, to: ["w5 "], from: [] });
  const second = step("ana", 5, {
    op: "runs",
    id: nav!,
    to: ["m8 ", { node: one!, runs: ["One"] }, { node: two!, runs: ["Two"] }],
    from: ["w5", { node: one!, runs: ["One"] }, { node: two!, runs: ["Two"] }],
  });
  const saved = pageNow(FILE, base, [first]);
  const fresh = pageNow(FILE, base, [first, second]);
  expect(fresh.lost).toEqual([]);
  expect(fresh.text).toContain("m8 <a");
  // As a reader reads it (the blank a save left before the menu's end aside).
  const reads = (text: string) => text.replace(/\s+/gu, " ").replace(/ </gu, "<");
  expect(reads(pageNow(FILE, { text: saved.text, ids: saved.ids }, [first, second]).text)).toBe(
    reads(fresh.text),
  );
  // A button with only its icon yet: words typed beside the icon stand on a base without words.
  const icon = project(page(`<button><img src="i.png" alt=""></button>`));
  const [button, img] = [...icon.ids.values()];
  const typed = step("ana", 6, {
    op: "runs",
    id: button!,
    to: [{ node: img!, runs: [], kept: true }, " Buy"],
    from: [{ node: img!, runs: [], kept: true }],
  });
  const bought = pageNow(FILE, icon, [typed]);
  expect(bought.lost).toEqual([]);
  expect(bought.text).toContain("Buy</button>");
});

// witness: packages/shared/src/design/ops.ts |           placedByTheirs(step, op) || →           false ||
it("DSG-OPS-WAITPLACED: Ana's undo of her move of a heading Ben put into her box, before Ben's Mate saved that, waits for his save; breaks: Ana takes her box and her move back, and her save lacks the heading, which nobody deleted, until Ben's save comes, and for good if it never does", () => {
  const base = project(page("<h1>Hi</h1>", "<p>Words</p>"));
  const [heading, words] = [...base.ids.values()];
  const box = step("juno", 1, {
    op: "insert",
    id: "s:juno:1:0",
    html: "<div></div>",
    parent: "body",
    after: words!,
  });
  const into = step("mira", 2, {
    op: "move",
    id: heading!,
    from: { parent: "body", after: null },
    parent: "s:juno:1:0",
    after: null,
  });
  const nudge = step("juno", 3, {
    op: "move",
    id: heading!,
    from: { parent: "s:juno:1:0", after: null },
    parent: "s:juno:1:0",
    after: null,
  });
  const back = step(
    "juno",
    4,
    { op: "undo", of: { seat: "juno", clock: 3 } },
    { op: "undo", of: { seat: "juno", clock: 1 } },
  );
  // Her box and nudge saved (an older Mate's save: the nudge rests on Ben's place), her undo not.
  const now = designOps({
    project: new Map([[FILE, fileNow(FILE, base, [box, nudge]).file!]]),
    holds: new Map([["juno", new Map([[FILE, 3]])]]),
    known: [box, nudge],
    seat: "juno",
    mine: [back],
    theirs: [into],
  });
  expect(now.ready).toEqual([]);
  expect([...now.save.get(FILE)!.ids.values()]).toContain(heading);
});

// witness: packages/shared/src/design/ops.ts |           unseenInside(step, op) || →           false ||
it("DSG-OPS-WAITUNSEENINSIDE: Ana's deletion of a section, or her typing in a line, that leaves out a thing she saw moved out of it by Ben's step his Mate has not saved yet, waits for that save; breaks: Ana's save deletes the price Ben dragged out of the line she typed in, though nobody deleted it", () => {
  const base = project(page(`<p>Total <span>12</span> each <b>now</b></p>`, `<footer></footer>`));
  const [line, price, bold, footer] = [...base.ids.values()];
  const out = step("mira", 1, {
    op: "move",
    id: price!,
    from: { parent: line!, after: null },
    parent: footer!,
    after: null,
  });
  const typed = step("juno", 2, {
    op: "runs",
    id: line!,
    to: ["Total each"],
    from: ["Total ", { node: price!, runs: ["12"] }, " each"],
  });
  const gone = step("juno", 2, {
    op: "delete",
    id: line!,
    was: "<p>Total  each <b>now</b></p>",
    ids: [line!, bold!],
    parent: "body",
    after: null,
  });
  for (const mine of [typed, gone]) {
    const now = designOps({
      project: new Map([[FILE, base]]),
      holds: new Map(),
      known: [],
      seat: "juno",
      mine: [mine],
      theirs: [out],
    });
    expect(now.ready).toEqual([]);
  }
});

const framed = (head: string, html = "<html>", body = "<body>", inside = "<h1>Hi</h1>") =>
  `<!doctype html>\n${html}\n<head>\n<meta charset="utf-8" />\n<title>Home</title>\n${head}\n</head>\n${body}\n  ${inside}\n</body>\n</html>\n`;

// witness: packages/shared/src/design/ops.ts |       if (from === to) continue; →       continue;
it("DSG-OPS-OUTER: What an agent writes outside the body, a style or font or script in the head or a class on the html element, is said part by part and every Mate writes it; two agents' two fonts both stand; breaks: an agent's new font or dark class is put back without a word", () => {
  const before = framed(`<style>\n.a { color: red }\n</style>`);
  const ids = idsOf(before, "p0");
  for (const after of [
    framed(`<style>\n.a { color: blue }\n</style>`),
    framed(
      `<style>\n.a { color: red }\n</style>\n<link rel="stylesheet" href="https://fonts.example/a.css" />`,
    ),
    framed(`<style>\n.a { color: red }\n</style>\n<script src="/x.js"></script>`),
    framed(`<style>\n.a { color: red }\n</style>`, `<html class="dark">`),
    framed(""),
  ]) {
    const ops = fileOps(FILE, { text: before, ids }, after, { seat: "eva", clock: 3 });
    expect(ops.unsaid).toBeUndefined();
    expect(meaningOf(applyOps(FILE, before, ids, ops).text)).toBe(meaningOf(after));
  }
  const font = (name: string) =>
    `<link rel="stylesheet" href="https://fonts.example/${name}.css" />`;
  const ana = fileOps(
    FILE,
    { text: before, ids },
    framed(`<style>\n.a { color: red }\n</style>\n${font("a")}`),
    { seat: "ana", clock: 3 },
  );
  const ben = fileOps(
    FILE,
    { text: before, ids },
    framed(`<style>\n.a { color: red }\n</style>\n${font("b")}`),
    { seat: "ben", clock: 3 },
  );
  const both = pageNow(FILE, { text: before, ids }, [
    step("ana", 3, ...ana),
    step("ben", 3, ...ben),
  ]).text;
  expect(both).toContain(font("a"));
  expect(both).toContain(font("b"));
});

// witness: packages/shared/src/design/ops.ts |   changedOn("body", was.nodes.get(was.body)!.attributes, now.nodes.get(now.body)!.attributes); →   void changedOn;
it("DSG-OPS-BODYATTRS: The body's own classes and attributes are said as any element's, on `body`: an agent's background on the body stands beside a person's class on it; breaks: the agent's body class is put back 25 s later without a word", () => {
  const before = framed("", "<html>", `<body class="bg-page text-ink">`);
  const ids = idsOf(before, "p0");
  const after = framed("", "<html>", `<body class="bg-stone-200 text-ink" data-theme="dark">`);
  const agent = fileOps(FILE, { text: before, ids }, after, { seat: "eva", clock: 3 });
  expect(agent.unsaid).toBeUndefined();
  const person = step("ana", 4, {
    op: "class",
    id: "body",
    name: "font-serif",
    to: true,
    from: false,
  });
  const text = pageNow(FILE, { text: before, ids }, [step("eva", 3, ...agent), person]).text;
  expect(text).toMatch(/<body class="[^"]*bg-stone-200[^"]*" data-theme="dark">/u);
  expect(text).toMatch(/<body class="[^"]*font-serif/u);
});

// witness: packages/shared/src/design/tree.ts |   if (/<(?:html|head|body)[\s>]/iu.test(bare) || !/<template[\s>]/iu.test(bare)) return null; →   if (!/^<template[\s>]/iu.test(bare) || !/<\/template\s*>$/iu.test(bare)) return null;
it("DSG-OPS-COMPONENTBESIDE: A component's file with its own style or a comment beside its template stays a component, and what an agent writes there is said: a prop added, a style put before it; breaks: the fold deletes the button and writes a page's viewport into the component", () => {
  const part = `<template label="Buy" tone="a | b">\n  <button class="px-4">{label}</button>\n</template>\n`;
  const ids = idsOf(part, "p0");
  for (const after of [
    part.replace(`tone="a | b"`, `tone="a | b" size="s | m"`),
    `<style>.x{color:red}</style>\n${part}`,
    `<!-- the buy button -->\n${part}`,
  ]) {
    const ops = fileOps("parts/button.html", { text: part, ids }, after, { seat: "eva", clock: 3 });
    expect(ops.unsaid).toBeUndefined();
    expect(meaningOf(applyOps("parts/button.html", part, ids, ops).text)).toBe(meaningOf(after));
  }
});

// witness: packages/shared/src/design/ops.ts |     if (holder !== undefined) walk(holder, tree.body); →     void walk;
it("DSG-OPS-INNER: A style, script or comment an agent puts among what the page draws, changes or takes away is said with its holder, its neighbour and its place among the words, and every Mate writes it there; breaks: an agent's script in the body is put back without a word", () => {
  const page = (inside: string) =>
    `<!doctype html>\n<html>\n<head>\n<title>Home</title>\n</head>\n<body>\n  ${inside}\n</body>\n</html>\n`;
  const before = page(
    `<style>.a{color:red}</style>\n  <h1>Hi</h1>\n  <p>Words <b>bold</b> here</p>`,
  );
  const ids = idsOf(before, "p0");
  for (const after of [
    page(`<style>.a{color:blue}</style>\n  <h1>Hi</h1>\n  <p>Words <b>bold</b> here</p>`),
    page(`<h1>Hi</h1>\n  <p>Words <b>bold</b> here</p>`),
    page(
      `<style>.a{color:red}</style>\n  <h1>Hi</h1>\n  <script>let a = 1</script>\n  <p>Words <b>bold</b> <!-- note --> here</p>`,
    ),
  ]) {
    const ops = fileOps(FILE, { text: before, ids }, after, { seat: "eva", clock: 3 });
    expect(ops.unsaid).toBeUndefined();
    expect(meaningOf(applyOps(FILE, before, ids, ops).text)).toBe(meaningOf(after));
  }
});

// witness: packages/shared/src/design/ops.ts |       broken !== null && →       broken === "" &&
it("DSG-OPS-BREAKNAME: A line break Ana types before a link takes a name of its own: what Ben then does to the link, and to what stands after it, lands on them, from the project and from a page that holds her words; breaks: the link's words are gone and its new look sits on a line break", () => {
  const base = project(page('<p><a href="#">Read on</a> or <b>wait</b></p>'));
  const [line, link, bold] = [...base.ids.values()] as [string, string, string];
  const things = [{ node: link, runs: ["Read on"] }, " or ", { node: bold, runs: ["wait"] }];
  const ana = step("juno", 1, {
    op: "runs",
    id: line,
    to: ["Oh", { break: true }, ...things],
    from: things,
  });
  const ben = step(
    "mira",
    2,
    { op: "class", id: link, name: "underline", to: true, from: false },
    { op: "runs", id: bold, to: ["go"], from: ["wait"] },
  );
  for (const start of [base, pageNow(FILE, base, [ana])]) {
    const now = pageNow(FILE, start, [ana, ben]);
    expect(now.text).toContain(
      '<p>Oh<br><a href="#" class="underline">Read on</a> or <b>go</b></p>',
    );
    expect(new Set(now.ids.values()).size).toBe(now.ids.size);
  }
});

describe("two people typing in one line", () => {
  const base = project(page("<p>Our menu for today</p>"));
  const [line] = [...base.ids.values()];
  const typed = (seat: string, clock: number, to: string, from = "Our menu for today") =>
    step(seat, clock, { op: "runs", id: line!, to: [to], from: [from] });
  const ana = typed("juno", 2, "Our menu for today AAAx");
  const ben = typed("mira", 2, "Our menu for today BBBx");
  const words = (text: string) => /<p>([^<]*)<\/p>/u.exec(text)?.[1];

  // witness: packages/shared/src/design/ops.ts |   whole ? op.to : layWords(unsaid(op.from, new Set(keptIn(on))), op.to, on, null, rootOf).runs; →   op.to;
  it("DSG-OPS-WORDSTOGETHER: Ana and Ben type at the end of one line at the same time: both their words stand, the earlier in the order first, from the project before them and from one that holds either's words; Ana's undo takes out only her own words; breaks: Ben's words gone for everybody once both leave, and he is told nothing", () => {
    const after = (steps: ReadonlyArray<OpStep>) => {
      const now = pageNow(FILE, base, steps);
      return { text: now.text, ids: now.ids };
    };
    for (const start of [base, after([ana]), after([ben]), after([ana, ben])])
      expect(words(pageNow(FILE, start, [ben, ana]).text)).toBe("Our menu for today AAAx BBBx");
    const back = step("juno", 3, { op: "undo", of: { seat: "juno", clock: 2 } });
    for (const start of [base, after([ana, ben])])
      expect(words(pageNow(FILE, start, [ana, ben, back]).text)).toBe("Our menu for today BBBx");
  });

  // witness: packages/shared/src/design/ops.ts | if (sameLetters(was, said)) return cur; → return cur;
  it("DSG-OPS-WORDSOUTSIDE: A line the project holds with words no step says (written from outside, a save read without its steps) keeps them when a typing of the day is folded on it: what the typing changed is laid on the words as they stand; breaks: the words written from outside go back to what the typer saw", () => {
    for (const held of ["Welcome. Our menu for today", "Welcome. Our menu for today AAAx"]) {
      const start = { text: page(`<p>${held}</p>`), ids: base.ids };
      expect(words(pageNow(FILE, start, [ana]).text)).toBe("Welcome. Our menu for today AAAx");
    }
  });

  // witness: packages/shared/src/design/words.ts |     .replace(/[ \t\n\f\r]+/gu, " ") →     .replace(/\s+/gu, " ")
  it("DSG-OPS-WORDSBLANKKEPT: A blank Ana typed last (a no-break space, as a browser leaves it), folded on a page that already holds Ben's change of the line, stays: she starts her next word after it; breaks: the page holds her line without its blank, her canvas lays that into her field, and her next word is glued to the one before (“menuc0364olive”)", () => {
    const nb = "\u00a0";
    const start = { text: page("<p>Our menu for today, ben</p>"), ids: base.ids };
    const blank = typed("juno", 3, `Our menu for today${nb}`);
    expect(words(pageNow(FILE, start, [blank]).text)).toBe(`Our menu for today, ben${nb}`);
  });
});

// witness: packages/shared/src/design/ops.ts |         if (loose && node.nodeName === "#text") { →         if (false) {
it("DSG-OPS-LOOSEWORDS: Words among a box's blocks, or beside a button, are a part of their own, said and written where they stand; two agents' words in two gaps both stand; breaks: an agent's words between two blocks are put back without a word", () => {
  const page = (inside: string) => `<title>Home</title>\n<body>\n  ${inside}\n</body>\n`;
  const before = page(
    `<h1>Hi</h1>\n  <p>Spring</p>\n  <div class="flex">Hello <button>Buy</button></div>`,
  );
  const ids = idsOf(before, "p0");
  const ana = page(
    `<h1>Hi</h1>\n  Our story\n  <p>Spring</p>\n  <div class="flex">Hello <button>Buy</button></div>`,
  );
  const ben = page(
    `<h1>Hi</h1>\n  <p>Spring</p>\n  <div class="flex">Welcome <button>Buy</button></div>`,
  );
  const steps = [ana, ben].map((after, n) => {
    const ops = fileOps(FILE, { text: before, ids }, after, {
      seat: n === 0 ? "ana" : "ben",
      clock: 3,
    });
    expect(ops.unsaid).toBeUndefined();
    expect(meaningOf(applyOps(FILE, before, ids, ops).text)).toBe(meaningOf(after));
    return step(n === 0 ? "ana" : "ben", 3, ...ops);
  });
  const both = pageNow(FILE, { text: before, ids }, steps).text;
  expect(both).toContain("Our story");
  expect(both).toContain("Welcome <button>");
});

// witness: packages/shared/src/design/ops.ts |         .toSorted((x, y) => y.length - x.length)[0]; →         .toSorted(() => 0)[0];
it("DSG-OPS-INNERGROWN: Words an agent puts among a page's blocks and then grows by another line stand once, also on a Mate whose save already holds them; breaks: the agent's first line of words shows twice", () => {
  const page = (inside: string) => `<title>Home</title>\n<body>\n  ${inside}<h1>Hi</h1>\n</body>\n`;
  const base = page("");
  const start = { text: base, ids: idsOf(base, "p0") };
  const one = fileOps(FILE, start, page("Spring\n  "), { seat: "eva", clock: 1 });
  const first = pageNow(FILE, start, [step("eva", 1, ...one)]);
  const two = fileOps(FILE, first, page("Summer\n  Spring\n  "), { seat: "eva", clock: 2 });
  const steps = [step("eva", 1, ...one), step("eva", 2, ...two)];
  const saved = pageNow(FILE, start, steps);
  for (const from of [start, first, saved]) {
    const { text } = pageNow(FILE, from, steps);
    expect(text.match(/Spring|Summer/gu)).toEqual(["Summer", "Spring"]);
  }
});

// witness: packages/shared/src/design/ops.ts |     const key = (op.from === null ? undefined : chained.get(`${kind}|${op.from}`)) ?? own; →     const key = own;
it("DSG-OPS-OUTERCHANGED: A style an agent puts in and another changes, in the head or among what the page draws, with a person's step between, stands once with its last value on every Mate, the one whose page never held it included; a change of a style no page holds is told lost; breaks: the agent's style is gone from the page and nobody is told", () => {
  for (const inBody of [false, true]) {
    const base = framed("");
    const put = (text: string, css: string) =>
      inBody
        ? text.replace("<h1", `<style>.z{${css}}</style>\n  <h1`)
        : text.replace("</head>", `<style>.z{${css}}</style>\n</head>`);
    const start = { text: base, ids: idsOf(base, "p0") };
    const steps: Array<OpStep> = [];
    const pages = [start];
    const write = (seat: string, to: (text: string) => string) => {
      const on = pages.at(-1)!;
      const clock = steps.length + 1;
      steps.push(
        seat === "ana"
          ? step("ana", clock, {
              op: "insert",
              id: "s:ana:2:0",
              html: "<p>Box</p>",
              parent: "body",
              after: null,
            })
          : step(seat, clock, ...fileOps(FILE, on, to(on.text), { seat, clock })),
      );
      const now = pageNow(FILE, start, steps);
      pages.push({ text: now.text, ids: now.ids });
    };
    write("eva", (text) => put(text, "color:#123456"));
    write("ana", (text) => text);
    write("eva", (text) => text.replace("#123456", "#000000"));
    write("ben", (text) => text.replace("#000000", "#ff0000"));
    for (const from of pages) {
      const { text, lost } = pageNow(FILE, from, steps);
      expect(text.match(/\.z\{[^}]*\}/gu)).toEqual([".z{color:#ff0000}"]);
      expect(text).toContain("<p>Box</p>");
      expect(lost).toEqual([]);
    }
    // Its putting in not among the steps (saved on a project that has lost it since): told.
    const changes = steps.slice(2);
    expect(pageNow(FILE, start, changes).lost.length).toBeGreaterThan(0);
  }
});

// witness: packages/shared/src/design/ops.ts |       if (from === to && moved.has(part)) ops.push({ op: "outer", part, to, from, ...place(part) }); →       if (false) ops.push({ op: "outer", part, to, from, ...place(part) });
it("DSG-OPS-OUTERMOVED: A style an agent moves in the head, as the second after it moved before, is said as moved and every Mate writes it there, also from a save between and after the move is taken back; breaks: the agent's reordered styles go back to their old order", () => {
  const base = framed("<style>.a{color:red}</style>");
  const start = { text: base, ids: idsOf(base, "p0") };
  const put = step(
    "eva",
    1,
    ...fileOps(FILE, start, base.replace("</head>", "<style>.z{color:blue}</style>\n</head>"), {
      seat: "eva",
      clock: 1,
    }),
  );
  const one = pageNow(FILE, start, [put]);
  const swapped = one.text.replace(
    "<style>.a{color:red}</style>\n<style>.z{color:blue}</style>",
    "<style>.z{color:blue}</style>\n<style>.a{color:red}</style>",
  );
  const ops = fileOps(FILE, one, swapped, { seat: "ben", clock: 2 });
  expect(ops.unsaid).toBeUndefined();
  const move = step("ben", 2, ...ops);
  const order = (text: string) => [...text.matchAll(/<style>\.(\w)/gu)].map((m) => m[1]);
  const between = pageNow(FILE, start, [put, move]);
  for (const from of [start, one, between])
    expect(order(pageNow(FILE, from, [put, move]).text)).toEqual(["z", "a"]);
  const back = step("ben", 3, { op: "undo", of: { seat: "ben", clock: 2 } });
  for (const from of [start, one, between])
    expect(order(pageNow(FILE, from, [put, move, back]).text)).toEqual(["a", "z"]);
});

// witness: packages/shared/src/design/ops.ts |       return [{ ...run, kept: true }]; →       return [{ node: run.node, runs: run.runs }];
it("DSG-OPS-CHILDWORDS: The words of a bold word in a line are its own value: Ana types in the line and the bold word, Ben retypes the bold word, Ana types in the line again from her older page, and Ben's bold word stands; her undo takes out only what her typing put in; breaks: the line writes the bold word's words from its own typing and Ben's are gone, untold", () => {
  const start = project(page("<p>Words <b>bold</b> here</p>"));
  const [line, bold] = ["c:p0:0", "c:p0:1"];
  const ana = step("juno", 1, {
    op: "runs",
    id: line,
    to: ["Words ", { node: bold, runs: ["more1"] }, " here"],
    from: ["Words ", { node: bold, runs: ["bold"] }, " here"],
  });
  const ben = step("mira", 2, { op: "runs", id: bold, to: ["alone"], from: ["bold"] });
  const again = step("juno", 3, {
    op: "runs",
    id: line,
    to: ["Some ", { node: bold, runs: ["more1"] }, " here"],
    from: ["Words ", { node: bold, runs: ["more1"] }, " here"],
  });
  // The same, her second typing made on a page that showed the line without the bold word.
  const blind = step("juno", 3, { op: "runs", id: line, to: ["Some here"], from: ["Words here"] });
  const words = (steps: ReadonlyArray<OpStep>) => {
    const { text, lost } = pageNow(FILE, start, steps);
    return {
      line: /<p>([^<]*)<b>/u.exec(text)?.[1],
      bold: /<b>([^<]*)<\/b>/u.exec(text)?.[1],
      lost,
    };
  };
  // Ana and Ben each changed the bold word's one word: the later change has it, whole, as any two
  // people's in one element.
  expect(words([ana, ben, again])).toEqual({ line: "Some ", bold: "alone", lost: [] });
  expect(words([ana, ben, blind]).bold).toBe("alone");
  const undo = (clock: number, of: number) =>
    step("juno", clock, { op: "undo", of: { seat: "juno", clock: of } });
  // Her undo of her second typing: the line's words go back, Ben's bold word stays.
  expect(words([ana, ben, again, undo(4, 3)])).toMatchObject({ line: "Words ", bold: "alone" });
  // Her undo of her first typing, Ben's taken back too: the bold word as it was before her typing
  // (her second typing in the line put nothing in it).
  expect(
    words([
      ana,
      ben,
      again,
      step("mira", 4, { op: "undo", of: { seat: "mira", clock: 2 } }),
      undo(5, 1),
    ]).bold,
  ).toBe("bold");
});

// witness: packages/shared/src/design/ops.ts |           op: { ...op, from: own(op.from), to: own(op.to) }, →           op,
it("DSG-OPS-LINEOWNWORDS: A line decides only its loose words and where its elements stand: Ana and Ben type in a line and in its bold word, Ben drags the bold word out, Ana types the line again from her page with the bold word changed and moved before the italic, and no word the bold word once held stands loose in the line; breaks: the bold word's old words stand glued after the italic (“<i>world</i>more”), which nobody typed there", () => {
  const start = project(page("<div>Hello <i>world</i> and <b>more</b> words</div>"));
  const line = (text: string) =>
    /<div>(.*?)<\/div>/su
      .exec(text)?.[1]
      ?.replace(/ data-k="[^"]*"/gu, "")
      .replace(/\s+/gu, " ");
  // Together-type 81: Ana's (juno) two typings of the line around Ben's (mira) typings of the bold word.
  const p = (n: number) => `c:p0:${String(n)}`;
  const was = [
    "Hello ",
    { node: p(1), runs: ["world"] },
    " and ",
    { node: p(2), runs: ["more"] },
    " words",
  ];
  const oh = [
    "Oh Hello ",
    { node: p(1), runs: ["world"] },
    " and ",
    { node: p(2), runs: ["more"] },
    " words",
  ];
  const moved = (words: string, bold: string) => [
    words,
    " ",
    { node: p(2), runs: [bold] },
    " ",
    { node: p(1), runs: ["world"] },
  ];
  const steps81 = [
    step("juno", 1, { op: "runs", id: p(2), to: ["alone0"], from: ["more"] }),
    step("juno", 2, { op: "undo", of: { seat: "juno", clock: 1 } }),
    step("juno", 3, { op: "runs", id: p(0), to: oh, from: was }),
    step("juno", 10, {
      op: "runs",
      id: p(0),
      to: moved("t20x", "b20"),
      from: [
        "Oh Hello ",
        { node: p(1), runs: ["world"] },
        " and ",
        { node: p(2), runs: ["alone15"] },
        " words",
      ],
    }),
    step("juno", 11, {
      op: "runs",
      id: p(0),
      to: moved("t20xxx", "b20"),
      from: moved("t20x", "b20"),
    }),
    step("mira", 1, { op: "runs", id: p(0), to: oh, from: was }),
    step("mira", 2, { op: "undo", of: { seat: "mira", clock: 1 } }),
    step("mira", 3, { op: "undo", of: { seat: "mira", clock: 2 } }),
    step("mira", 6, { op: "runs", id: p(2), to: ["alone11"], from: ["alone0"] }),
    step("mira", 8, { op: "runs", id: p(2), to: ["alone15"], from: ["more alone11"] }),
  ];
  expect(line(pageNow(FILE, start, steps81).text)).toBe("t20xxx <b>b20</b> <i>world</i>");
  // Together-type 65: Ana (juno) drags the bold word out of the line and back, Ben (mira) types the line.
  const steps65 = [
    step("mira", 1, { op: "runs", id: p(0), to: oh, from: was }),
    step("juno", 1, { op: "runs", id: p(2), to: ["alone2"], from: ["more"] }),
    step("juno", 3, {
      op: "move",
      id: p(2),
      from: { parent: p(0), after: p(1), among: { chars: 3, spaceBefore: true, spaceAfter: true } },
      parent: "body",
      after: p(0),
    }),
    step("juno", 4, { op: "undo", of: { seat: "juno", clock: 3 } }),
    step("juno", 5, { op: "undo", of: { seat: "juno", clock: 1 } }),
    step("juno", 11, { op: "runs", id: p(2), to: ["alone24"], from: ["alone20"] }),
    step("mira", 4, { op: "runs", id: p(2), to: ["alone9"], from: ["alone2"] }),
    step("mira", 5, { op: "undo", of: { seat: "mira", clock: 4 } }),
    step("mira", 6, { op: "undo", of: { seat: "mira", clock: 5 } }),
    step("mira", 7, { op: "undo", of: { seat: "mira", clock: 4 } }),
    step("mira", 8, { op: "undo", of: { seat: "mira", clock: 1 } }),
    step("mira", 9, { op: "runs", id: p(2), to: ["alone20"], from: ["more"] }),
    step("mira", 10, {
      op: "runs",
      id: p(0),
      to: moved("t23x", "bold"),
      from: [
        "Hello ",
        { node: p(1), runs: ["world"] },
        " and ",
        { node: p(2), runs: ["alone20"] },
        " words",
      ],
    }),
    step("mira", 11, {
      op: "runs",
      id: p(0),
      to: moved("t23xx", "bold"),
      from: moved("t23x", "bold"),
    }),
  ];
  expect(line(pageNow(FILE, start, steps65).text)).toBe("t23xx <b>alone24</b> <i>world</i>");
});

// witness: packages/shared/src/design/words.ts |           changed !== null && rootOf !== undefined && rootOf(word) === rootOf(changed); →           changed !== null && rootOf !== undefined && false;
it("DSG-OPS-ONEWORDTWICE: Two people who each change the same one word of a link, one in the link and one by typing in its line, leave the later change, whole, also where the first typed it over and on; a word one typed beside her own change stays; breaks: both changes stand side by side (“t21xxx One32223”)", () => {
  const start = project(page('<div><a href="#">One</a> <a href="#">Two</a></div>'));
  const p = (n: number) => `c:p0:${String(n)}`;
  const links = (one: string, two: string) => [
    { node: p(1), runs: [one] },
    " ",
    { node: p(2), runs: [two] },
  ];
  // Together-type 99: Ben (mira) types on in the line, Ana (juno) types the first link anew.
  const steps = [
    step("juno", 1, { op: "runs", id: p(0), to: links("One3", "Two3"), from: links("One", "Two") }),
    step("mira", 22, {
      op: "runs",
      id: p(0),
      to: links("One322", "Two322"),
      from: links("One3", "Two3"),
    }),
    step("mira", 23, {
      op: "runs",
      id: p(0),
      to: links("One32223", "Two32223"),
      from: links("One322", "Two322"),
    }),
    step("mira", 24, { op: "runs", id: p(2), to: ["t26x"], from: ["Two32223"] }),
    step("mira", 25, { op: "runs", id: p(2), to: ["t26xx"], from: ["t26x"] }),
    step("juno", 12, { op: "runs", id: p(1), to: ["t21x"], from: ["One3"] }),
    step("juno", 13, { op: "runs", id: p(1), to: ["t21xxx"], from: ["t21x"] }),
  ];
  const words = [...pageNow(FILE, start, steps).text.matchAll(/<a[^>]*>([^<]*)<\/a>/gu)].map(
    (m) => m[1],
  );
  expect(words).toEqual(["One32223", "t26xx"]);
  // Together-type line words, two people: Ana types the bold word over, then a word before it; Ben,
  // later, types the bold word over from the page before hers. His change has the word, her word
  // beside it stays.
  const bold = project(page("<p>Start <b>bold</b> end</p>"));
  const beside = [
    step("juno", 5, { op: "runs", id: p(1), to: ["wa3"], from: ["bold"] }),
    step("juno", 6, { op: "runs", id: p(1), to: ["wa5 wa3"], from: ["wa3"] }),
    step("mira", 7, { op: "runs", id: p(1), to: ["wb7"], from: ["bold"] }),
  ];
  expect(/<b>([^<]*)<\/b>/u.exec(pageNow(FILE, bold, beside).text)?.[1]).toBe("wa5 wb7");
});

// witness: packages/shared/src/design/ops.ts |         if (one.step.ops.some((op) => op.op === "runs" && op.id === run.node)) continue; →         if (false) continue;
it("DSG-OPS-WORDSONCE: A step that says a bold word's typing twice, in its line's typing and in the bold word's own (as an agent's write of the page does), puts its words in once beside another's change made meanwhile; breaks: the word stands twice (“wa9 wa9 wb7”)", () => {
  const start = project(page("<p>Start <b>bold</b> end</p>"));
  const [line, bold] = ["c:p0:0", "c:p0:1"];
  const steps = [
    step("mira", 2, { op: "runs", id: bold, to: ["wb7"], from: ["bold"] }),
    step(
      "juno",
      3,
      {
        op: "runs",
        id: line,
        to: ["Start ", { node: bold, runs: ["wa9 bold"] }, " end"],
        from: ["Start ", { node: bold, runs: ["bold"] }, " end"],
      },
      { op: "runs", id: bold, to: ["wa9 bold"], from: ["bold"] },
    ),
  ];
  expect(/<b>([^<]*)<\/b>/u.exec(pageNow(FILE, start, steps).text)?.[1]).toBe("wa9 wb7");
});

// witness: packages/shared/src/design/ops.ts |       out[out.length - 1] = /\s$/u.test(last) ? last + run.replace(/^\s/u, "") : last + run; →       out[out.length - 1] = last + run;
it("DSG-OPS-DRAGGEDBLANK: Ana drags the italic word out of a line and types over a word in it; Ben, from the page before, types over the same word: the line holds his change alone, one blank where the italic stood; breaks: both changes stand (“midb mida”), or two blanks", () => {
  const start = project(page("<p>Start mid <i>world</i> and end</p>"));
  const [line, italic] = ["c:p0:0", "c:p0:1"];
  const steps = [
    step("juno", 3, {
      op: "move",
      id: italic,
      parent: "body",
      after: line,
      from: { parent: line, after: null, among: { chars: 8, spaceBefore: true, spaceAfter: true } },
    }),
    step("juno", 5, {
      op: "runs",
      id: line,
      to: ["Start mida and end"],
      from: ["Start mid and end"],
    }),
    step("juno", 6, {
      op: "runs",
      id: line,
      to: ["Start wa5 mida and end"],
      from: ["Start mida and end"],
    }),
    step("mira", 7, {
      op: "runs",
      id: line,
      to: ["Start midb ", { node: italic, runs: ["world"] }, " and end"],
      from: ["Start mid ", { node: italic, runs: ["world"] }, " and end"],
    }),
  ];
  expect(/<p>([^<]*)<\/p>/u.exec(pageNow(FILE, start, steps).text)?.[1]).toBe(
    "Start wa5 midb and end",
  );
});

// witness: packages/shared/src/design/ops.ts |       if (same === undefined && crossed.has(one.holder) && isLoose(one.part)) continue; →       if (false) continue;
it("DSG-OPS-LOOSECROSS: Words beside a box's child that become its own words when the child goes, or its own words that come to stand beside a new child, are said once, by the shape they have after: an agent's page written from a copy where the heading holds only its words keeps them on every Mate; breaks: the heading's words are gone (one-d 212)", () => {
  const box = (inside: string) => framed("", "<html>", "<body>", `<div class="a">${inside}</div>`);
  const child = '<div class="k">t80</div>';
  const rows: ReadonlyArray<readonly [string, string]> = [
    // One-d 212: Ana dragged a box into the heading; the agent writes the page from a copy without it.
    [`h1${child}`, "h1"],
    [`h1${child}`, "h2"],
    [`x${child}y`, "x y"],
    ["h1", `h1${child}`],
    ["h1", `h2${child}`],
    ["h1", child],
  ];
  for (const [a, b] of rows) {
    const start = project(box(a));
    const ops = fileOps(FILE, start, box(b), { seat: "juno", clock: 1 });
    expect(ops.unsaid).toBeUndefined();
    expect(pageNow(FILE, start, [step("juno", 1, ...ops)]).text).toBe(box(b));
  }
});

// witness: packages/shared/src/design/ops.ts |       isLoose(one.part) ? placeName(one.holder, one.prior) : one.part; →       one.part;
it("DSG-OPS-LOOSEBYPLACE: Loose words beside a box's boxes are the words standing there, never any words of their text: two alike words in one box changed by two people both stand; a box an agent's older page puts back keeps its words while another agent's ungroup moves the old box's words out; breaks: one person's change goes, or the box put back is empty (agents 50500518)", () => {
  const words = (text: string) =>
    text
      .replace(/<[^>]*>/gu, " ")
      .split(/\s+/u)
      .filter(Boolean);
  const twin = project(page('<div class="x">Hi<div class="a">A</div>Hi</div>'));
  const yo = fileOps(FILE, twin, page('<div class="x">Yo<div class="a">A</div>Hi</div>'), {
    seat: "juno",
    clock: 1,
  });
  const ho = fileOps(FILE, twin, page('<div class="x">Hi<div class="a">A</div>Ho</div>'), {
    seat: "mira",
    clock: 2,
  });
  for (const [a, b] of [
    [1, 2],
    [2, 1],
  ] as const)
    expect(
      words(
        pageNow(
          FILE,
          twin,
          [step("juno", a, ...yo), step("mira", b, ...ho)].toSorted((x, y) => x.clock - y.clock),
        ).text,
      ),
    ).toEqual(["Guestbook", "Yo", "A", "Ho"]);
  const box = project(page('<div class="k">k1<div class="h">h2</div></div>'));
  const remade = fileOps(
    FILE,
    box,
    page('<section class="k">k1<div class="h">h2</div></section>'),
    {
      seat: "juno",
      clock: 1,
    },
  );
  const ungroup = fileOps(FILE, box, page('k1<div class="h">h2</div>'), { seat: "mira", clock: 2 });
  for (const [a, b] of [
    [1, 2],
    [2, 1],
  ] as const) {
    const text = pageNow(
      FILE,
      box,
      [step("juno", a, ...remade), step("mira", b, ...ungroup)].toSorted(
        (x, y) => x.clock - y.clock,
      ),
    ).text;
    expect(/<section class="k">k1/u.test(text)).toBe(true);
  }
});

// witness: packages/shared/src/design/ops.ts |     return ((before === null || index >= 0) && takeOut(el, 2 * (index + 1))) || takeOut(el); →     return ((before === null || index >= 0) && takeOut(el, 2 * (index + 1))) || [...doc.byId.values()].some((one) => takeOut(one));
it("DSG-OPS-LOOSETWIN: Words a write takes out of a box it deletes never come out of another box that holds the same words: an agent ungroups a card holding its copy, and the copy keeps its words; breaks: the copy's words are gone and nobody is told (all 61000122)", () => {
  const card = (words: string) => `<div class="b">${words}<div class="k">Box</div></div>`;
  const start = project(page(`<div class="a">Hi Ben${card("Hi Ben")}</div>`));
  const written = page(`Hi Ben${card("Hi Ben")}`);
  const ops = fileOps(FILE, start, written, { seat: "mira", clock: 1 });
  expect(ops.unsaid).toBeUndefined();
  expect(meaningOf(pageNow(FILE, start, [step("mira", 1, ...ops)]).text)).toBe(meaningOf(written));
});

// witness: packages/shared/src/design/ops.ts |     typed.has(op.parent) →     false
it("DSG-OPS-LOOSETHENRETYPED: Words a write said beside a box, then typed over whole once the box is gone, are what was typed; breaks: Ana types “w5” on a card, a box is put in it, an agent writes the card's words “h1h2 w5” beside the box, the box is taken out, Ben types “w33” over all of it, and “h2” comes back (agents 61000399)", () => {
  const start = project(page("<div>h2</div>", "<div>Box</div>"));
  const [card, box] = ["c:p0:0", "c:p0:1"];
  const typed = step("juno", 1, { op: "runs", id: card, from: ["h2"], to: ["h2 w5"] });
  const into = step("mira", 2, {
    op: "move",
    id: box,
    parent: card,
    after: null,
    among: { chars: 4, spaceBefore: false, spaceAfter: false },
    from: { parent: "body", after: card },
  });
  const held = pageNow(FILE, start, [typed, into]);
  const written = fileOps(FILE, held, held.text.replace("h2 w5", "h1h2 w5"), {
    seat: "mira",
    clock: 3,
  });
  expect(written.unsaid).toBeUndefined();
  const out = step("mira", 4, {
    op: "move",
    id: box,
    parent: "body",
    after: card,
    from: { parent: card, after: null },
  });
  const over = step("mira", 5, { op: "runs", id: card, from: ["h1h2 w5"], to: ["w33"] });
  const now = pageNow(FILE, start, [typed, into, step("mira", 3, ...written), out, over]);
  expect(
    now.text
      .replace(/<[^>]*>/gu, " ")
      .split(/\s+/u)
      .filter(Boolean),
  ).toEqual(["Guestbook", "w33", "Box"]);
});

// witness: packages/shared/src/design/ops.ts |       const parts = partsOf(step, op.id); →       const parts = partsOf(undefined, op.id);
it("DSG-OPS-LOOSETHENTYPED: Words a write said whole puts beside a box in an element stand when a typing of that element later in the order is laid; breaks: Juno brings back a card that held a box and read “Old”; Ana, who had not heard it, types “ world” after “Hello”, and “Old” is gone on every Mate", () => {
  const start = project(page("<div>Hello</div>", "<div>Box</div>"));
  const card = "c:p0:0";
  // The save brought back: the box in the card, beside the words "Old" (said by an `in:words` part).
  const back = fileOps(FILE, start, page("<div>Old<div>Box</div></div>"), {
    seat: "juno",
    clock: 1,
  });
  expect(back.unsaid).toBeUndefined();
  const typed = step("mira", 2, { op: "runs", id: card, from: ["Hello"], to: ["Hello world"] });
  const now = pageNow(FILE, start, [step("juno", 1, ...back), typed]);
  const words = now.text.replace(/<[^>]*>/gu, " ").split(/\s+/u);
  expect(words.filter((word) => word === "Old")).toHaveLength(1);
  expect(words.filter((word) => word === "world")).toHaveLength(1);
  expect(now.text).toMatch(/<div>Box<\/div>/u);
});

// witness: packages/shared/src/design/ops.ts |       const one = named.has(id) ? undefined : elOf(doc, id); →       const one = named.has(id) || id !== "" ? undefined : elOf(doc, id);
it("DSG-OPS-WORDSKEEPTHINGS: Words never take an element out of their line: Ana groups the link in a span, Ben types the line naming the span, Ana takes the group back, and the link stands; two people who each put the line's elements in another order keep all three; breaks: the link is gone for everybody, though nobody deleted it", () => {
  const start = project(page("<p>Start <b>bold</b> mid and <a>link</a> end</p>"));
  const [line, bold, link, span] = ["c:p0:0", "c:p0:1", "c:p0:2", "s:juno:2:0"];
  const at = { chars: 6, spaceBefore: true, spaceAfter: true };
  const grouped = (end: string) => [
    "Start ",
    { node: bold, runs: ["bold"] },
    " mid and ",
    { node: span, runs: [{ node: link, runs: ["link"] }] },
    end,
  ];
  // Seed 337: Ana (juno) groups, Ben (mira) types, Ana takes the group back.
  const steps = [
    step(
      "juno",
      2,
      { op: "insert", id: span, html: "<span></span>", parent: line, after: bold, among: at },
      {
        op: "move",
        id: link,
        parent: span,
        after: null,
        from: { parent: line, after: bold, among: at },
      },
    ),
    step("mira", 3, { op: "runs", id: line, to: grouped(" endb"), from: grouped(" end") }),
    step("juno", 5, { op: "undo", of: { seat: "juno", clock: 2 } }),
  ];
  expect(pageNow(FILE, start, steps).text).toContain("<a>link</a>");
  // Seed 1201: Ben puts the link first and the bold last, Ana, unseen, the link before the bold's
  // neighbour.
  const three = project(page("<p>Start <b>bold</b> mid <i>world</i> and <a>link</a> end</p>"));
  const [b, i, a] = ["c:p0:1", "c:p0:2", "c:p0:3"];
  const was = [
    "Start ",
    { node: b, runs: ["bold"] },
    " mid ",
    { node: i, runs: ["world"] },
    " and ",
    { node: a, runs: ["link"] },
    " end",
  ];
  const both = [
    step("mira", 4, {
      op: "runs",
      id: "c:p0:0",
      to: [
        "Start ",
        { node: a, runs: ["link"] },
        " wb1 ",
        { node: i, runs: ["world"] },
        " and ",
        { node: b, runs: ["bold"] },
        " end",
      ],
      from: was,
    }),
    step("juno", 5, {
      op: "runs",
      id: "c:p0:0",
      to: [
        "Start ",
        { node: b, runs: ["bold"] },
        " mid ",
        { node: a, runs: ["link"] },
        " and ",
        { node: i, runs: ["world"] },
        " wa2",
      ],
      from: was,
    }),
  ];
  const text = pageNow(FILE, three, both).text;
  for (const one of ["<b>bold</b>", "<i>world</i>", "<a>link</a>"]) expect(text).toContain(one);
});

// witness: packages/shared/src/design/ops.ts |         .reduce((rest, token) => withoutRivals(rest, token, property), list.join(" ")) →         .reduce((rest) => rest, list.join(" "))
it("DSG-OPS-ONEVALUE: Ana and Ben move one box at once: Ana's canvas shows her move over her Mate's page, which already holds Ben's, with one value a side, as every Mate has it; breaks: the box holds both moves' classes (“top-16 top-75”) and the style sheet's order decides where it stands", () => {
  const start = project(page('<div class="absolute left-[40px] top-[200px]">Box</div>'));
  const box = "c:p0:0";
  const move = (seat: string, clock: number, to: string, token: string): OpStep =>
    step(seat, clock, {
      op: "style",
      id: box,
      prop: "top",
      to,
      from: null,
      add: [token],
      drop: ["top-[200px]"],
    });
  const ben = move("mira", 1, "64px", "top-16");
  const ana = move("juno", 2, "300px", "top-75");
  // Ana's Mate holds Ben's move; her own move, not taken yet, is put on that page.
  const mates = pageNow(FILE, start, [ben]);
  const shown = fileNow(FILE, { text: mates.text, ids: mates.ids }, [ana], {}).file!.text;
  const tops = (text: string) =>
    /class="([^"]*)"/u
      .exec(text.slice(text.indexOf("<div")))![1]!
      .split(" ")
      .filter((one) => one.startsWith("top-"));
  expect(tops(shown)).toEqual(["top-75"]);
  expect(tops(pageNow(FILE, start, [ben, ana]).text)).toEqual(["top-75"]);
});

// witness: packages/shared/src/design/ops.ts |     if (unsaved.has(stepKey(stampOf(id)))) return !takenBack(id); →     if (unsaved.has(stepKey(stampOf(id)))) return true;
it("DSG-OPS-MAKERUNDONE: Ben draws a box and takes it back before his Mate saves: Ana's typing in it keeps it standing, and waits for his save as on any box of his; had she deleted it instead, her deletion waits for nothing and her save goes at once; breaks: her deletion of a box that stands nowhere waits until his steps are dropped 45 s later", () => {
  const start = project(page("<p>Come</p>"));
  const box = "s:mira:5:0";
  const draw = step("mira", 5, {
    op: "insert",
    id: box,
    html: "<div>k6</div>",
    parent: "body",
    after: null,
  });
  const typed = step("juno", 6, { op: "runs", id: box, to: ["k6 wa"], from: ["k6"] });
  const after = step("juno", 8, { op: "attr", id: "c:p0:0", name: "title", to: "x", from: null });
  const back = step("mira", 23, { op: "undo", of: { seat: "mira", clock: 5 } });
  const ask = (mine: ReadonlyArray<OpStep>, theirs: ReadonlyArray<OpStep>) =>
    designOps({
      project: new Map([[FILE, start]]),
      holds: new Map(),
      known: [],
      seat: "juno",
      mine,
      theirs,
    });
  // Her typing keeps his box: it shows with her words, and her typing waits for his save.
  const kept = ask([typed, after], [draw, back]);
  expect(kept.waiting.map(({ clock }) => clock)).toEqual([6]);
  expect(kept.see.get(FILE)!.text).toContain("k6 wa");
  // Her deletion of it instead: it stands nowhere, nothing to wait for, her save goes.
  const gone = step("juno", 6, {
    op: "delete",
    id: box,
    was: "<div>k6</div>",
    ids: [box],
    parent: "body",
    after: null,
  });
  const now = ask([gone, after], [draw, back]);
  expect(now.waiting).toEqual([]);
  expect(now.ready.map(({ clock }) => clock)).toEqual([6, 8]);
  expect(now.save.get(FILE)!.text).toContain('<p title="x">Come</p>');
  expect(now.save.get(FILE)!.text).not.toContain("k6");
});

// witness: packages/shared/src/design/ops.ts |         one.live ? [] : one.step.ops.flatMap((each) => (each.op === "move" ? [each.id] : [])), →         one.step.ops.flatMap((each) => (each.op === "move" ? [each.id] : [])),
it("DSG-OPS-DISSOLVELOSTMOVE: Ana ungroups a header into a box that Ben takes back: her moves out of the header are lost, and what they would have moved stays, going out with the header where it stood, also in her save made before his steps are; breaks: the heading and the menu are gone with the header, though nobody deleted them", () => {
  const start = project(
    page("<header><h1>Hi</h1><nav><a>One</a></nav></header>", "<footer><p>End</p></footer>"),
  );
  const [header, h1, nav] = ["c:p0:0", "c:p0:1", "c:p0:2"];
  const box = "s:mira:2:0";
  const steps = [
    step("mira", 2, { op: "insert", id: box, html: "<div></div>", parent: "body", after: null }),
    step("mira", 3, {
      op: "move",
      id: header,
      from: { parent: "body", after: null },
      parent: box,
      after: null,
    }),
    step(
      "juno",
      4,
      { op: "move", id: h1, from: { parent: header, after: null }, parent: box, after: null },
      { op: "move", id: nav, from: { parent: header, after: h1 }, parent: box, after: h1 },
      {
        op: "delete",
        id: header,
        was: "<header></header>",
        ids: [header],
        parent: box,
        after: null,
      },
    ),
    step(
      "mira",
      11,
      { op: "undo", of: { seat: "mira", clock: 3 } },
      { op: "undo", of: { seat: "mira", clock: 2 } },
    ),
  ];
  // Folded with every step, and with her step alone (her save made at once, his not saved).
  for (const these of [steps, [steps[2]!]]) {
    const { text } = pageNow(FILE, start, these);
    expect(text).toContain("<h1>Hi</h1>");
    expect(text).toContain("<nav><a>One</a></nav>");
    expect(text).not.toContain("<header>");
  }
});

// witness: packages/shared/src/design/ops.ts |                   ? inPlaceOf(now, withoutRivals(now, op.name, null), op.name) →                   ? inPlaceOf(now, now, op.name)
it("DSG-OPS-ONEVALUECLASS: Two agents, Juno's lining a box up and another writing the whole page from a copy where the box stood elsewhere: the later left stands alone, as one value a side; breaks: the box holds both lefts (“left-36.5 left-[214px]”) and an undo later brings back the one its writer never saw (one-d 236)", () => {
  const start = project(page('<div class="absolute left-[626px] top-[264px]">Box</div>'));
  const box = "c:p0:0";
  const aligned = step("juno", 360, {
    op: "style",
    id: box,
    prop: "left",
    to: "146px",
    from: null,
    add: ["left-36.5"],
    drop: ["left-[626px]"],
  });
  const written = step(
    "agent",
    387,
    { op: "class", id: box, name: "left-[214px]", to: true, from: false },
    { op: "class", id: box, name: "left-[626px]", to: false, from: true },
  );
  const lefts = (text: string) =>
    /class="([^"]*)"/u
      .exec(text.slice(text.indexOf("<div")))![1]!
      .split(" ")
      .filter((one) => one.startsWith("left-"));
  expect(lefts(pageNow(FILE, start, [aligned, written]).text)).toEqual(["left-[214px]"]);
  // The other way round in the order: Juno's later move stands alone.
  const later = step("juno", 390, {
    op: "style",
    id: box,
    prop: "left",
    to: "146px",
    from: null,
    add: ["left-36.5"],
    drop: ["left-[626px]"],
  });
  expect(lefts(pageNow(FILE, start, [written, later]).text)).toEqual(["left-36.5"]);
});

// witness: packages/shared/src/design/ops.ts |     if (one.live || one.undoneBy === undefined) continue; →     if (one.live || one.undoneBy !== undefined) continue;
it("DSG-OPS-UNDONEPLACE: Ana moves a heading to the top, takes the move back, then puts a box in after the heading: the box goes after it where it stands again, from the project and from a page that holds her move and its undo; breaks: from the project the box goes to the top, where only the taken-back move had put the heading (one-a 207)", () => {
  const start = project(page("<p>One</p>", "<p>Two</p>", "<p>Three</p>"));
  const [two, three] = ["c:p0:1", "c:p0:2"];
  const before = [
    step("juno", 1, {
      op: "move",
      id: three,
      from: { parent: "body", after: two },
      parent: "body",
      after: null,
    }),
    step("juno", 2, { op: "undo", of: { seat: "juno", clock: 1 } }),
  ];
  const put = step("juno", 3, {
    op: "insert",
    id: "s:juno:3:0",
    html: "<p>New</p>",
    parent: "body",
    after: three,
  });
  const order = (text: string) => [...text.matchAll(/<p>(\w+)<\/p>/gu)].map((m) => m[1]);
  const between = pageNow(FILE, start, before);
  for (const [from, steps] of [
    [start, [...before, put]],
    [{ text: between.text, ids: between.ids }, [put]],
  ] as const)
    expect(order(pageNow(FILE, from, steps).text)).toEqual(["One", "Two", "Three", "New"]);
});

/** Each order of `count` steps in which every step comes after those `after` names for it. */
const ordersOf = (
  count: number,
  after: (n: number) => ReadonlyArray<number> = () => [],
): ReadonlyArray<ReadonlyArray<number>> => {
  const all = (n: number): ReadonlyArray<ReadonlyArray<number>> =>
    n === 0
      ? [[]]
      : all(n - 1).flatMap((rest) =>
          Array.from({ length: n }, (_, at) => [...rest.slice(0, at), n - 1, ...rest.slice(at)]),
        );
  return all(count).filter((order) =>
    order.every((n, at) => after(n).every((one) => order.indexOf(one) < at)),
  );
};
/**
 * The page every cut of each seat's saved steps folds to, the same page for all (blanks beside a
 * block's tags aside), or a failure.
 */
const foldedInEveryCut = (
  start: { text: string; ids: ReadonlyMap<number, string> },
  all: ReadonlyArray<OpStep>,
) => {
  const want = fileNow(FILE, start, all).file?.text;
  const seats = [...new Set(all.map(({ seat }) => seat))];
  const cuts = (k: number): ReadonlyArray<ReadonlyArray<number>> =>
    k === seats.length
      ? [[]]
      : cuts(k + 1).flatMap((rest) =>
          [0, ...all.filter(({ seat }) => seat === seats[k]).map(({ clock }) => clock)].map(
            (one) => [one, ...rest],
          ),
        );
  for (const cut of cuts(0)) {
    const holds = (one: OpStep) => one.clock <= cut[seats.indexOf(one.seat)]!;
    const held = all.filter(holds);
    const fresh = all.filter((one) => !holds(one));
    // Each save as a Mate makes it: its steps laid on the page it starts from.
    const saved = fileNow(FILE, start, held, { holds: () => false }).file;
    const atSave = new Map(saved === null ? [] : [[FILE, saved] as const]);
    const got = fileNow(FILE, saved, [...knownFor(held, fresh, atSave), ...fresh], {
      holds,
    }).file?.text;
    expect(meaningOf(got ?? "")).toBe(meaningOf(want ?? ""));
  }
  return want;
};
const bodyOf = (text: string | undefined) =>
  /<body>(.*)<\/body>/u.exec(meaningOf(text ?? ""))?.[1] ?? null;

// witness: packages/shared/src/design/ops.ts |     if (value === null) spots?.toReversed().some(inGap); →     ;
it("DSG-OPS-LOOSEFROMSAVE: Loose words an ungroup moved out and a later write takes away go from a page a save left them on too: Mira's agent ungroups a box, Juno's older page puts the box back with its words, and every cut of the saves gives the page the steps give; breaks: a Mate that folds from the save after the ungroup shows the box's words twice", () => {
  const start = project(page('<div class="k">k1<div class="h">h2</div></div>'));
  const ungroup = fileOps(FILE, start, page('k1<div class="h">h2</div>'), {
    seat: "mira",
    clock: 1,
  });
  const remade = fileOps(
    FILE,
    start,
    page('<section class="k">k1<div class="h">h2</div></section>'),
    {
      seat: "juno",
      clock: 2,
    },
  );
  expect(
    bodyOf(foldedInEveryCut(start, [step("mira", 1, ...ungroup), step("juno", 2, ...remade)])),
  ).toBe(bodyOf(page('<section class="k">k1<div class="h">h2</div></section>')));
});

// witness: packages/shared/src/design/ops.ts |         ...(knownHere(op.from.parent) && !onlyDeleted(op.from.parent) →         ...(knownHere(op.from.parent)
it("DSG-OPS-SAVEDOUTDELETE: A thing moved out of a box before the box was deleted stands where it was moved, also on a Mate that folds from a save holding both while the box's holder (a group not saved yet) is not on that page: Ana drags h4 out of h3 into h1, groups h3, Ben deletes h3 in the group, and h4 stays in h1 in every cut of the saves; breaks: a save that lands while Ana's group is unsaved loses h4 at HQ and on every Mate (nest 50500073, live 696a66a6f4)", () => {
  const start = project(
    page('<div class="a">h1</div>', '<div class="c">h3<div class="d">h4</div></div>'),
  );
  const [h1, h3, h4] = ["c:p0:0", "c:p0:1", "c:p0:2"];
  const out = step("juno", 1, {
    op: "move",
    id: h4,
    from: { parent: h3, after: null },
    parent: h1,
    after: null,
  });
  // Ben deletes h3 inside Ana's group (juno 2), which no save holds yet.
  const del = step("mira", 3, {
    op: "delete",
    id: h3,
    was: '<div class="c">h3</div>',
    ids: [h3],
    parent: "s:juno:2:0",
    after: null,
  });
  const saved = fileNow(FILE, start, [out, del]).file!;
  expect(fileNow(FILE, saved, [out, del], { holds: () => true }).file!.text).toMatch(
    /<div class="a">h1<div class="d">h4<\/div><\/div>/u,
  );
});

// witness: packages/shared/src/design/ops.ts |     return ((before === null || index >= 0) && takeOut(el, 2 * (index + 1))) || takeOut(el); →     return ((before === null || index >= 0) && takeOut(el, 2 * (index + 1))) || [...doc.byId.values()].some((one) => takeOut(one));
it("DSG-OPS-LOOSEWHERESTOOD: Words an agent's write takes out from beside a box's things are taken out where they stood, never out of an element whose own words share their text: Ben duplicates the heading and drags the copy into it, Mira's agent ungroups the heading, and the copy keeps its words, in every order of the steps and every cut of the saves; breaks: the copy is empty, its words lost (agents 40110343)", () => {
  const start = project(
    page('<div class="a">h1</div>', '<div class="b">h2 w2</div>', '<div class="c">h3</div>'),
  );
  const [h2, h3] = ["c:p0:1", "c:p0:2"];
  // 0: Ben deletes h3; 1: he duplicates h2; 2: drags the copy into h2; 3: the agent ungroups h2.
  for (const order of ordersOf(4, (n) => (n === 3 ? [1, 2] : n === 2 ? [1] : []))) {
    const clock = (n: number) => order.indexOf(n) + 1;
    const copy = `s:ben:${String(clock(1))}:0`;
    const all: Array<OpStep> = [];
    for (const n of order) {
      if (n === 0)
        all.push(
          step("ben", clock(0), {
            op: "delete",
            id: h3,
            was: '<div class="c">h3</div>',
            ids: [h3],
            parent: "body",
            after: h2,
          }),
        );
      if (n === 1)
        all.push(
          step("ben", clock(1), {
            op: "insert",
            id: copy,
            html: '<div class="b">h2 w2</div>',
            parent: "body",
            after: h2,
          }),
        );
      if (n === 2)
        all.push(
          step("ben", clock(2), {
            op: "move",
            id: copy,
            parent: h2,
            after: null,
            among: { chars: 4, spaceBefore: false, spaceAfter: false },
            from: { parent: "body", after: h2 },
          }),
        );
      if (n === 3) {
        const read = pageNow(FILE, start, all);
        const wrote = read.text.replace(
          '<div class="b">h2 w2<div class="b">h2 w2</div></div>',
          'h2 w2<div class="b">h2 w2</div>',
        );
        expect(wrote).not.toBe(read.text);
        const stamp = { seat: "mira", clock: clock(3) };
        all.push({ ...stamp, file: FILE, ops: fileOps(FILE, read, wrote, stamp) });
      }
    }
    expect(bodyOf(foldedInEveryCut(start, all))).toBe(
      '<div class="a">h1</div>h2 w2<div class="b">h2 w2</div>',
    );
  }
});

// witness: packages/shared/src/design/ops.ts |   ownWords("body", was.body, now.body); →   ;
it("DSG-OPS-BODYWORDS: The body's own words are said as any element's: an agent that groups the boxes beside words left alone in the body without them takes them away, one that ungroups the last box leaves its words in the body; breaks: the body's words stay beside the new group, doubled (agents 1000048)", () => {
  const rows: ReadonlyArray<readonly [string, string]> = [
    ["h2", '<div class="g"><div class="b">h2</div></div>'],
    ['<div class="b">h2</div>', "h2"],
  ];
  for (const [a, b] of rows) {
    const start = project(page(a));
    const ops = fileOps(FILE, start, page(b), { seat: "mira", clock: 1 });
    expect(bodyOf(pageNow(FILE, start, [step("mira", 1, ...ops)]).text)).toBe(bodyOf(page(b)));
  }
});

// witness: packages/shared/src/design/ops.ts |     if (meaningOf(put.text) === meant) return tried.ops; →     if (false) return tried.ops;
it("DSG-OPS-WRITEPLAIN: What likeness does not say of an agent's write is said the plainest way that does: a line holding a script whose words the agent changed is deleted and put in whole, the box around it and the rest keeping their ids; breaks: the agent's words are not taken, nothing of its write is a step (whole-props 4018)", () => {
  const start = project(
    page(
      '<div class="a"><p>Hello <b>big</b> <script>x()</script> world</p></div>',
      '<div class="c">c</div>',
    ),
  );
  const wrote = page(
    '<div class="a"><p>Hi <b>big</b> <script>x()</script> all</p></div>',
    '<div class="c">c</div>',
  );
  const ops = fileOps(FILE, start, wrote, { seat: "mira", clock: 1 });
  expect(ops.unsaid).toBeUndefined();
  const put = pageNow(FILE, start, [step("mira", 1, ...ops)]);
  expect(bodyOf(put.text)).toBe(bodyOf(wrote));
  expect(put.ids.get(0)).toBe("c:p0:0");
  expect([...put.ids.values()]).toContain("c:p0:3");
});

// witness: packages/shared/src/design/ops.ts |   if (typings.findLast(({ live }) => live)?.whole === true) return null; →   if (typings.some(({ whole }) => whole)) return null;
it("DSG-OPS-TYPEDONTEXT: A typing later in the order than an agent's words set whole is laid on those words as the change it is: the agent's a39h1 and Ben's w37 typed after h1 give “a39h1 w37”; the agent's a11h4, Fern's change of h4 to w15 and Ana's w18 typed after a11h4 give “w15 w18”; the agent's words later than a typing stand whole; in every order and every cut of the saves; breaks: the agent's words go, or Fern's word goes and she is told nothing (all 3000150, 3000175)", () => {
  const start = project(page('<div class="a">h1</div>'));
  const h1 = "c:p0:0";
  const set = (clock: number, to: string, from: string) =>
    step("juno", clock, { op: "text", id: h1, to, from });
  const typed = (seat: string, clock: number, to: string, from: string) =>
    step(seat, clock, { op: "runs", id: h1, to: [to], from: [from] });
  const words = (all: ReadonlyArray<OpStep>) => bodyOf(foldedInEveryCut(start, all));
  // Ben's typing beside the agent's words: the latest whole words stand, a later typing is laid on.
  const two = [
    (clock: number) => set(clock, "a39h1", "h1"),
    (clock: number) => typed("ben", clock, "h1 w37", "h1"),
  ];
  const ofTwo = new Map([
    ["0,1", "a39h1 w37"],
    ["1,0", "a39h1"],
  ]);
  for (const order of ordersOf(2))
    expect(words(order.map((n, at) => two[n]!(at + 1)))).toBe(
      `<div class="a">${ofTwo.get(order.join())!}</div>`,
    );
  // Fern changes h4 unseen; Ana, who saw the agent's words, types on them.
  const three = [
    (clock: number) => set(clock, "a11h4", "h1"),
    (clock: number) => typed("hull", clock, "w15", "h1"),
    (clock: number) => typed("ana", clock, "a11h4 w18", "a11h4"),
  ];
  const ofThree = new Map([
    ["0,1,2", "w15 w18"],
    ["0,2,1", "w15 w18"],
    ["1,0,2", "a11h4 w18"],
  ]);
  for (const order of ordersOf(3, (n) => (n === 2 ? [0] : [])))
    expect(words(order.map((n, at) => three[n]!(at + 1)))).toBe(
      `<div class="a">${ofThree.get(order.join())!}</div>`,
    );
});

// witness: packages/shared/src/design/ops.ts |       if (isLoose(one.part) && one.holder.startsWith(made)) continue; →       if (false) continue;
it("DSG-OPS-LOOSEONCE: Words an agent's write puts into a new box with what stood beside them stand once, in the box: Mira's agent groups the heading with the words before it, and they are not left in the body too; breaks: the words stand twice, in the body and in the group (agents 40200167)", () => {
  const start = project(page('a9h4<div class="a">h1</div>', '<div class="c">h2</div>'));
  const wrote = page('<div class="g">a9h4<div class="a">h1</div></div>', '<div class="c">h2</div>');
  const ops = fileOps(FILE, start, wrote, { seat: "mira", clock: 1 });
  expect(bodyOf(pageNow(FILE, start, [step("mira", 1, ...ops)]).text)).toBe(bodyOf(wrote));
});

// witness: packages/shared/src/design/words.ts |     if (heldBeside(index)) emit([], mineFrom, mineTo, theirOnes.length === 0); →     if (false) emit([], mineFrom, mineTo, theirOnes.length === 0);
it("DSG-OPS-TYPEDONCE: A typing laid on words that do not hold its `from` word (an agent's words it was typed after, let go since) gives the same words from the project before it and from a page that already holds it, its word put in at the start, the middle or the end, alone or as two typings of one run, from every page between; breaks: Ana's word stands twice, “h1 w24 w24”, at HQ and every Mate (all 50200383)", () => {
  const line = (words: string) => page(`<div class="a">${words}</div>`);
  const wordsOf = (text: string | undefined) => /<div class="a">([^<]*)/u.exec(text ?? "")?.[1];
  const typed = (clock: number, from: string, to: string) =>
    step("juno", clock, { op: "runs", id: "c:p0:0", from: [from], to: [to] });
  const rows: ReadonlyArray<readonly [string, ReadonlyArray<readonly [string, string]>, string]> = [
    ["h1", [["a16h1", "a16h1 w24"]], "h1 w24"],
    ["h1", [["a16h1", "w24 a16h1"]], "w24 h1"],
    ["h1 x", [["a16h1 x", "a16h1 w24 x"]], "h1 w24 x"],
    [
      "h1",
      [
        ["a16h1", "a16h1 w2"],
        ["a16h1 w2", "a16h1 w24"],
      ],
      "h1 w24",
    ],
    [
      "h1",
      [
        ["a16h1", "a16h1 w24"],
        ["a16h1 w24", "a16h1 w24 w25"],
      ],
      "h1 w24 w25",
    ],
    [
      "h1",
      [
        ["a16h1", "w2 a16h1"],
        ["w2 a16h1", "w24 a16h1"],
      ],
      "w24 h1",
    ],
    [
      "h1 x",
      [
        ["a16h1 x", "a16h1 w2 x"],
        ["a16h1 w2 x", "a16h1 w24 x"],
      ],
      "h1 w24 x",
    ],
  ];
  for (const [start, typings, want] of rows) {
    const base = project(line(start));
    const steps = typings.map(([from, to], at) => typed(at + 1, from, to));
    for (let held = 0; held <= steps.length; held++) {
      const saved = fileNow(FILE, base, steps.slice(0, held)).file!;
      expect(wordsOf(fileNow(FILE, saved, steps).file?.text)).toBe(want);
    }
  }
});

// witness: packages/shared/src/design/ops.ts |       (same === undefined ? away : said).push({ →       said.push({
it("DSG-OPS-LOOSEJOINED: Loose words on both sides of a box an agent's write moves away come to stand as one, and both stand once: Juno's agent moves Ben's box to the top, and the body's “4” and “k1” read “4 k1”, also where Ben deleted the box first; breaks: “k1” is taken out of the joined words, lost (agents 9001234)", () => {
  // As the two ungroups left them: “4” right against the box, “k1” after it.
  const start = project(page('<div class="h">h4</div>', '4<div class="k">k15</div> k1'));
  const wrote = page('<div class="k">k15</div>', '<div class="h">h4</div>', "4 k1");
  const ops = fileOps(FILE, start, wrote, { seat: "juno", clock: 2 });
  const words = (text: string) => bodyOf(text)?.replace(/<div class="k">k15<\/div>/u, "");
  expect(bodyOf(pageNow(FILE, start, [step("juno", 2, ...ops)]).text)).toBe(bodyOf(wrote));
  const gone = step("mira", 1, {
    op: "delete",
    id: "c:p0:1",
    was: '<div class="k">k15</div>',
    ids: ["c:p0:1"],
    parent: "body",
    after: "c:p0:0",
  });
  expect(words(pageNow(FILE, start, [gone, step("juno", 2, ...ops)]).text)).toBe(words(wrote));
});

// witness: packages/shared/src/design/ops.ts | : attributeValue(el, token) === (op.to?.trim() ?? null), → : attributeValue(el, token) !== null,
it("DSG-OPS-UNDOVALUE: Ana moves a box to 90, a helper that read it writes it at 150, and her undo leaves the helper's 150, the same whether the page fell together from the start or from a save; breaks: her undo throws the box back to 40 over work done after hers", () => {
  const at = (left: number) => page(`<div style="left: ${left}px">A</div>`);
  const box = "c:p0:0";
  const moved = step("juno", 1, {
    op: "style",
    id: box,
    prop: "left",
    to: "90px",
    from: "40px",
    add: ["style:left"],
    drop: ["style:left"],
  });
  const wrote = step(
    "mira",
    2,
    ...fileOps(FILE, project(at(90)), at(150), { seat: "mira", clock: 2 }),
  );
  const back = step("juno", 3, { op: "undo", of: { seat: "juno", clock: 1 } });
  expect(pageNow(FILE, project(at(40)), [moved, back]).text).toBe(at(40));
  expect(pageNow(FILE, project(at(90)), [moved, back]).text).toBe(at(40));
  for (const from of [40, 90, 150])
    expect(pageNow(FILE, project(at(from)), [moved, wrote, back]).text).toBe(at(150));
});

// witness: packages/shared/src/design/ops.ts | if (op.op === "undo" || saysNothing(op)) return; → if (op.op === "undo") return;
it("DSG-OPS-EMPTYLOOK: A look of Ben's that writes and takes away nothing, on a box Ana put in, is no work of his: her undo takes the box away and nobody is told of a loss; breaks: Ana's box stays though nobody changed it, or Ben is told a change of his was lost", () => {
  const base = project(page("<p>A</p>"));
  const made = step("juno", 1, {
    op: "insert",
    id: "s:juno:1:0",
    parent: "body",
    after: null,
    html: "<div>Card</div>",
  });
  const nothing = step("mira", 2, {
    op: "style",
    id: "s:juno:1:0",
    prop: "left",
    to: null,
    from: null,
    add: [],
    drop: [],
  });
  const steps = [made, nothing];
  const undone = undoOf(made, { steps, ids: pageNow(FILE, base, steps).ids }, 3);
  if ("refused" in undone) throw new Error("the undo was refused");
  expect(undone.told).toEqual([]);
  expect(undone.step.ops).toEqual([{ op: "undo", of: { seat: "juno", clock: 1 } }]);
  const now = pageNow(FILE, base, [...steps, undone.step]);
  expect(now.text).toBe(base.text);
  expect(now.lost).toEqual([]);
});

// witness: packages/shared/src/design/ops.ts | .replace(/<([a-z][\w:-]*)\b([^>]*?)\s*\/>/giu, "<$1$2></$1>") → .replace(/^$/u, "")
it("DSG-OPS-SLASHCLOSED: A whole write whose elements are closed with a slash (`<br />`, an svg `<path … />`, as generators write them) is said thing by thing, every unchanged thing keeping its id; breaks: a helper's script rewrites the page nearly as it was and every section is deleted and put in anew, so what a person changed meanwhile goes with them", () => {
  const path = (d: string) => `<path class="ink" d="${d}" />`;
  const before = project(
    page(
      '<section data-name="Intro"><h1 class="hero">A sauna</h1></section>',
      `<section data-name="Bring"><span><svg viewBox="0 0 9 9">${path("M0")}</svg>Towels</span></section>`,
    ),
  );
  const after = page(
    '<section data-name="Intro"><h1 class="hero">A<br />sauna</h1></section>',
    `<section data-name="Bring"><span><svg viewBox="0 0 9 9">${path("M0")}${path("M1")}</svg>Towels</span></section>`,
  );
  const ops = fileOps(FILE, before, after, { seat: "juno", clock: 9 });
  expect(ops.map((op) => op.op)).toEqual(["runs", "insert"]);
});

// witness: packages/shared/src/design/ops.ts |   rsquo: 0x2019, →   rsquo: 0x2018,
it("DSG-OPS-SAMESPELLING: Spellings HTML itself reads alike mean the same to the guard (an entity and its sign, a value with or without quotes, a style's declarations in any order and spacing, space between an svg's tags), while space between two inline elements is a change; breaks: a helper's page with a nonbreaking space as an entity is said anew whole, and what a person changed meanwhile goes", () => {
  const alike: ReadonlyArray<readonly [string, string]> = [
    ["<p>8&nbsp;AM</p>", "<p>8\u00a0AM</p>"],
    ["<p>She&rsquo;s</p>", "<p>She\u2019s</p>"],
    ["<p>She&#8217;s</p>", "<p>She\u2019s</p>"],
    ['<x-hour state=taken sky="h9"></x-hour>', '<x-hour sky="h9" state="taken"></x-hour>'],
    ["<div class='box'></div>", '<div class="box"></div>'],
    ['<div style="top: 1px; --a:mix(a, b)"></div>', '<div style="--a: mix(a, b);top:1px"></div>'],
    [
      '<svg><path d="a"></path> <path d="b"></path></svg>',
      '<svg><path d="a"></path><path d="b"></path></svg>',
    ],
  ];
  for (const [a, b] of alike) expect(meaningOf(page(a))).toBe(meaningOf(page(b)));
  expect(meaningOf(page("<p><b>a</b> <b>c</b></p>"))).not.toBe(
    meaningOf(page("<p><b>a</b><b>c</b></p>")),
  );
  expect(meaningOf(page("<p>a &lt;b&gt;</p>"))).not.toBe(meaningOf(page("<p>a <b></p>")));
});

// witness: packages/shared/src/design/ops.ts |   let anew = innermost(missed); →   let anew = new Set([now.body]);
it("DSG-OPS-SMALLANEW: A whole write the ops miss in two places says only the smallest element around each anew, every other thing keeping its id; breaks: two small changes in two sections say the whole page anew, and what a person changed anywhere on it goes", () => {
  const section = (name: string, gap: string) =>
    `<section data-name="${name}"><h2>${name}</h2><svg></svg>${gap}<x-a></x-a></section>`;
  const written = (gap: string) =>
    page("<h1>Title</h1>", section("One", gap), section("Two", gap), "<p>End</p>");
  const before = project(written(""));
  const ops = fileOps(FILE, before, written(" "), { seat: "juno", clock: 9 });
  const gone = ops.flatMap((op) => (op.op === "delete" ? [op.id] : []));
  // Each section is said anew by itself; the title and the end keep theirs.
  expect(gone).toHaveLength(2);
  const ids = [...before.ids.values()];
  for (const kept of [ids[0], ids.at(-1)]) expect(gone).not.toContain(kept);
  expect(meaningOf(applyOps(FILE, before.text, before.ids, ops).text)).toBe(
    meaningOf(written(" ")),
  );
});

// witness: packages/shared/src/design/ops.ts |     unsaid: `its ops on the page before do not give the page after (${file})`, →     unsaid: undefined,
it("DSG-OPS-ANEWENDS: Saying a write's misses anew ends for any page written, an emptied one, a cut one, one with no body or two, and an element said anew never swings back and forth with its sibling; a write the ops cannot give is answered as not said; breaks: an agent's script opens the page and dies, the empty file hangs the Mate's take, and nothing more is ever saved", () => {
  const before = project(
    page("<h1>Title</h1>", '<section data-name="A"><p>one</p><p>two</p></section>'),
  );
  // A cut-off write whose two misses, each said anew, made the other missed again.
  const swing =
    '<div class="x"><span class="x"></span><span class="x"><label data-name="x" class="x"><input type="x" name="x" value="1" class="x" aria-label="x" /><svg viewBox="x" class="x" fill="x" stroke="x" stroke-width="x" aria-hidden="x"><path d="x" /></label><label data-name="x" class="x"><div data-name="x" class="x" aria-live="x"><p class="x">';
  const written = [
    "",
    "\n",
    "only words",
    "<!-- a note -->",
    "<!doctype html>\n<title>T</title>",
    page("<p>a</p>") + page("<p>b</p>"),
    page('<section data-name="A"><p>one'),
    page(Array.from({ length: 60 }, () => "<p>same</p>").join("")),
    swing,
  ];
  for (const from of [before, project(""), project(swing)])
    for (const after of written) {
      const ops = fileOps(FILE, from, after, { seat: "juno", clock: 9 });
      const said = meaningOf(applyOps(FILE, from.text, from.ids, ops).text) === meaningOf(after);
      expect(said || ops.unsaid !== undefined).toBe(true);
    }
});

// witness: packages/shared/src/design/ops.ts |   return standing === null || standing === "before" ? standing : standing.stamp; →   return standing === null ? null : "before";
it("DSG-OPS-PAGEMADE: Which make a page is, as the steps leave it: the same step while it is written over, even whole, and while a drop of it is taken back; another step where it was taken away and made anew, in one save or two; before every step known where the project held it; none where it stands nowhere; breaks: a page an agent rewrote whole reads as deleted at every canvas, and its press puts the old page beside the new one", () => {
  const was = page("<p>One</p>");
  const make = step("juno", 1, { op: "make", file: FILE, text: was });
  const over = step(
    "juno",
    2,
    ...fileOps(
      FILE,
      { text: was, ids: madeIds(was, { seat: "juno", clock: 1 }) },
      page("<main><h1>New</h1></main>"),
      { seat: "juno", clock: 2 },
    ),
  );
  const drop = step("ana", 3, {
    op: "drop",
    file: FILE,
    was,
    ids: [...madeIds(was, { seat: "juno", clock: 1 }).values()],
  });
  const again = step("mira", 4, { op: "make", file: FILE, text: page("<p>Two</p>") });
  const undone = step("ana", 5, { op: "undo", of: { seat: "ana", clock: 3 } });
  expect(pageMade(FILE, null, [make, over])).toEqual({ seat: "juno", clock: 1 });
  expect(pageMade(FILE, null, [make, drop, again])).toEqual({ seat: "mira", clock: 4 });
  expect(pageMade(FILE, null, [make, drop, undone])).toEqual({ seat: "juno", clock: 1 });
  expect(pageMade(FILE, project(was), [over])).toBe("before");
  expect(pageMade(FILE, null, [make, drop])).toBeNull();
});

// witness: packages/shared/src/design/ops.ts |       const indent = emptied.get(parent) ?? lineIndentOf(doc, parent) + doc.unit; →       const indent = lineIndentOf(doc, parent) + doc.unit;
it("DSG-OPS-EMPTIEDINDENT: A parent every child of which a fold takes out and lays back keeps the indentation its children stood at, so an undo gives the page back byte for byte; breaks: Ana pulls each of three items in a row once, undoing each, and the third pull writes the row at the file's own step, a change to everybody and to Git that its undo keeps", () => {
  const text = `<title>Steps</title>\n<body>\n  <section data-name="Row">\n      <div>One</div>\n      <div>Two</div>\n      <div>Three</div>\n  </section>\n  <section data-name="Next">\n    <p>After</p>\n  </section>\n</body>\n`;
  const start = project(text);
  const [row, one, two, three] = ["c:p0:0", "c:p0:1", "c:p0:2", "c:p0:3"];
  const pull = (clock: number, id: string, after: string | null, from: string | null): OpStep =>
    step("juno", clock, { op: "move", id, parent: row, after, from: { parent: row, after: from } });
  const undo = (clock: number) =>
    step("juno", clock + 1, { op: "undo", of: { seat: "juno", clock } });
  const pulls = [pull(1, three, null, two), undo(1), pull(3, one, two, null), undo(3)];
  const last = pull(5, two, null, one);
  expect(pageNow(FILE, start, [...pulls, last]).text).toBe(
    text.replace(
      "      <div>One</div>\n      <div>Two</div>",
      "      <div>Two</div>\n      <div>One</div>",
    ),
  );
  expect(pageNow(FILE, start, [...pulls, last, undo(5)]).text).toBe(text);
});

// witness: packages/shared/src/design/ops.ts |             takenOff.length > 1 && →             takenOff.length > 99 &&
it("DSG-OPS-ATTRORDER: Attributes a fold takes off an element and puts back stand again in their own order, so an undo gives the page back byte for byte; breaks: Ana changes a card's component from one of its uses (its name, price and tone go into the component) and takes it back, and the use stands with its attributes the other way round, a change to everybody and to Git that its undo keeps", () => {
  const text = `<title>Shop</title>\n<body>\n  <x-card name="Snake plant" price="32" tone="sand"></x-card>\n</body>\n`;
  const start = project(text);
  const card = "c:p0:0";
  const off = (name: string, from: string) => ({
    op: "attr" as const,
    id: card,
    name,
    to: null,
    from,
  });
  // One step an attribute, as the canvas writes them; one undo takes the three back, last first.
  const pushed = [
    step("juno", 1, off("name", "Snake plant")),
    step("juno", 2, off("price", "32")),
    step("juno", 3, off("tone", "sand")),
  ];
  const back = (clock: number) => ({ op: "undo" as const, of: { seat: "juno", clock } });
  expect(pageNow(FILE, start, pushed).text).toContain("<x-card></x-card>");
  expect(pageNow(FILE, start, [...pushed, step("juno", 4, back(3), back(2), back(1))]).text).toBe(
    text,
  );
});

// witness: packages/shared/src/design/tree.ts | const BLANKS = /[ \t\n\f\r]+/gu; → const BLANKS = /\s+/gu;
it("DSG-OPS-NOBREAK: An agent's write of an element's words keeps the no-break and thin spaces it wrote, at its edges too; only the page's own white space reads as one blank; breaks: “Friday 8 January” written with no-break spaces breaks over two lines once the Mate has made its step", () => {
  const start = project(page("<p>Monday 4 January, 10:00</p>"));
  const after = page("<p>Friday&nbsp;8&nbsp;January,  16:00&thinsp;h&nbsp;</p>");
  const now = pageNow(FILE, start, [
    step("juno", 1, ...fileOps(FILE, start, after, { seat: "juno", clock: 1 })),
  ]);
  expect(readScreen(now.text).nodes.get(elementOrder(readScreen(now.text))[0]!)?.text).toBe(
    "Friday\u00a08\u00a0January, 16:00\u2009h\u00a0",
  );
});

describe("a section an agent writes again under its name is that section, wherever it stands", () => {
  const juno = { seat: "juno", clock: 8 };
  // Ana's look on an element of the page as it stood before the agent's write.
  const recolour = (id: string, from: string, to: string, clock = 4) =>
    step(
      "ana",
      clock,
      { op: "class", id, name: to, to: true, from: false },
      { op: "class", id, name: from, to: false, from: true },
    );
  const folded = (base: IdText, ...steps: ReadonlyArray<OpStep>) => fileNow(FILE, base, steps);
  const written = (base: IdText, text: string, stamp = juno) =>
    step(stamp.seat, stamp.clock, ...fileOps(FILE, base, text, stamp));
  const times = (text: string, name: string) => text.split(`data-name="${name}"`).length - 1;
  const outline = project(
    page(
      '<section data-name="Day and hour" style="min-height:700px" class="bg-paper"></section>',
      '<section data-name="Your details" class="bg-surface"></section>',
    ),
  );
  const [day] = [...outline.ids.values()];
  const wrapped = page(
    '<form data-name="Booking">',
    '  <section data-name="Day and hour"><h1>Choose your hour</h1></section>',
    '  <section data-name="Your details"><p>Your name</p></section>',
    "</form>",
  );

  // witness: packages/shared/src/design/tree.ts |         if (one === undefined || pairs.has(one)) continue; →         continue;
  it("DSG-SAMENAME: Juno's agent wraps the page's sections in a form and writes them anew; Ana recoloured Day and hour before that write was taken: one Day and hour stands, in the form, in her colour, with the agent's words; breaks: Day and hour stands twice, or loses her colour", () => {
    const { text } = folded(
      outline,
      recolour(day!, "bg-paper", "bg-[#751734]"),
      written(outline, wrapped),
    ).file!;
    expect([
      times(text, "Day and hour"),
      text.includes("bg-[#751734]"),
      text.includes("Choose your hour"),
    ]).toEqual([1, true, true]);
    expect(text.indexOf('data-name="Booking"')).toBeLessThan(
      text.indexOf('data-name="Day and hour"'),
    );
  });

  // witness: packages/shared/src/design/tree.ts |         if (one === undefined || pairs.has(one)) continue; →         continue;
  it("DSG-SAMENAME-MOVED: the agent writes Day and hour anew below Your details; her colour goes with it; breaks: two Day and hour, or her colour lost", () => {
    const anew = page(
      '<section data-name="Your details" class="bg-surface"><p>Your name</p></section>',
      '<section data-name="Day and hour" class="px-5"><h1>Choose your hour</h1></section>',
    );
    const { text } = folded(
      outline,
      recolour(day!, "bg-paper", "bg-[#751734]"),
      written(outline, anew),
    ).file!;
    expect([
      times(text, "Day and hour"),
      text.includes("bg-[#751734]"),
      text.indexOf("Your name") < text.indexOf("Choose your hour"),
    ]).toEqual([1, true, true]);
  });

  describe("with what Ana did inside it", () => {
    const held = project(
      page(
        '<section data-name="Day and hour" class="bg-paper"><h1>Choose your hour</h1></section>',
        '<section data-name="Your details"></section>',
      ),
    );
    const [section, heading] = [...held.ids.values()];
    const hers = (to: string) =>
      step("ana", 4, { op: "text", id: heading!, to, from: "Choose your hour" });
    const box = step("ana", 5, {
      op: "insert",
      id: "s:ana:5:0",
      html: '<div data-name="Note" class="h-4 bg-[#ff0000]"></div>',
      parent: section!,
      after: heading!,
    });
    const inForm = (h1: string) =>
      page(
        '<form data-name="Booking">',
        `  <section data-name="Day and hour" class="px-5"><h1 class="text-title">${h1}</h1><p>Seven days a week</p></section>`,
        '  <section data-name="Your details"></section>',
        "</form>",
      );

    // witness: packages/shared/src/design/tree.ts |         if (one === undefined || pairs.has(one)) continue; →         continue;
    it("DSG-SAMENAME-INSIDE: her words and the box she drew inside it stand in it, with the agent's new line beside them; breaks: her words or her box stand in a second Day and hour", () => {
      const { text } = folded(
        held,
        hers("Pick your hour"),
        box,
        written(held, inForm("Choose your hour")),
      ).file!;
      const at = text.indexOf('data-name="Day and hour"');
      expect([
        times(text, "Day and hour"),
        text.indexOf("Pick your hour") > at,
        text.indexOf('data-name="Note"') > at,
        text.includes("Seven days a week"),
      ]).toEqual([1, true, true, true]);
    });
  });

  // witness: packages/shared/src/design/tree.ts |           if (inA.length === 1 && inB.length === 1) one = inA[0]; →           void inA;
  it("DSG-SAMENAME-ROWS: a name that repeats (each card's Title) is found inside its card once the card is found: the agent writes the cards anew in a grid, each Title below its line, and Ana's underline stays on Tea's Title; breaks: her colour goes with the old Title", () => {
    const cards = project(
      page(
        '<div data-name="Tea"><h3 data-name="Title" class="text-xl">Tea</h3><p>Hot</p></div>',
        '<div data-name="Cake"><h3 data-name="Title" class="text-xl">Cake</h3><p>Sweet</p></div>',
      ),
    );
    const [, title] = [...cards.ids.values()];
    const anew = page(
      '<div data-name="Menu" class="grid">',
      '  <div data-name="Tea" class="p-4"><p>Hot</p><h3 data-name="Title" class="text-2xl">Green tea</h3></div>',
      '  <div data-name="Cake" class="p-4"><p>Sweet</p><h3 data-name="Title" class="text-2xl">Lemon cake</h3></div>',
      "</div>",
    );
    const { text } = folded(
      cards,
      step("ana", 4, { op: "class", id: title!, name: "underline", to: true, from: false }),
      written(cards, anew),
    ).file!;
    expect(text.indexOf("underline")).toBeLessThan(text.indexOf("Green tea"));
    expect(text.indexOf("underline")).toBeGreaterThan(text.indexOf('data-name="Tea"'));
  });

  // witness: packages/shared/src/design/tree.ts | return name === undefined || CANVAS_NAME.test(name) ? null : `${node.tag}\u0000${name}`; → return name === undefined ? null : `${node.tag}\u0000${name}`;
  it("DSG-SAMENAME-NOT: a card taken out and another made with a Title of its own, or a drawn Rectangle deleted and another drawn, are other things: Ana's changes never jump onto them; breaks: her red stands on the new card's Title, or her round corners on the new Rectangle", () => {
    const cards = project(
      page(
        '<div data-name="Cake"><h3 data-name="Title" class="text-xl">Cake</h3></div>',
        '<div data-name="Rectangle" class="h-10 w-10 bg-[#0000ff]"></div>',
        '<p data-name="Note">x</p>',
      ),
    );
    const [, title, rectangle] = [...cards.ids.values()];
    const anew = page(
      '<p data-name="Note">x</p>',
      '<div data-name="Pie"><h3 data-name="Title" class="text-2xl">Pie</h3></div>',
      '<section data-name="Hold"><div data-name="Rectangle" class="h-20 w-20 bg-[#00ff00]"></div></section>',
    );
    const { text } = folded(
      cards,
      recolour(title!, "text-xl", "text-[#ff0000]"),
      step("ana", 5, { op: "class", id: rectangle!, name: "rounded-full", to: true, from: false }),
      written(cards, anew),
    ).file!;
    expect([text.includes("text-[#ff0000]"), text.includes("rounded-full")]).toEqual([
      false,
      false,
    ]);
  });
});

describe("design.json's notes, as people change them at once", () => {
  const LIST = "design.json";
  const note = (id: string, text: string) => ({
    id,
    text,
    by: "Ana",
    at: "2026-12-28T09:00:00.000Z",
    screen: null,
    done: false,
    color: null,
    picture: null,
    x: 0,
    y: 0,
    replies: [] as Array<{ by: string; at: string; text: string }>,
  });
  type Note = ReturnType<typeof note>;
  const fileOf = (notes: ReadonlyArray<Note>) =>
    `${JSON.stringify({ name: "Shop", notes }, null, 2)}\n`;
  /** A write of design.json on `on`, its notes changed by `change`, said as its ops. */
  const wrote = (
    seat: string,
    clock: number,
    on: string,
    change: (notes: ReadonlyArray<Note>) => ReadonlyArray<Note>,
  ): OpStep => ({
    seat,
    clock,
    file: LIST,
    ops: fileOps(LIST, { text: on, ids: new Map() }, fileOf(change(JSON.parse(on).notes)), {
      seat,
      clock,
    }),
  });
  const notesOf = (on: string, steps: ReadonlyArray<OpStep>): ReadonlyArray<Note> =>
    JSON.parse(fileNow(LIST, { text: on, ids: new Map() }, steps).file!.text).notes ?? [];
  const onNote = (id: string, change: (one: Note) => Note) => (notes: ReadonlyArray<Note>) =>
    notes.map((one) => (one.id === id ? change(one) : one));
  const replied = (by: string, text: string) =>
    onNote("n", (one) => ({
      ...one,
      replies: [...one.replies, { by, at: "2026-12-28T10:00:00Z", text }],
    }));

  // witness: packages/shared/src/design/ops.ts | item ? fieldsOf(earliest.op, standing) : op.to → op.to
  it("DSG-OPS-NOTEFIELDS: Ana writes on in a note while Ben ticks it Done, in either order: her words and his Done both stand; breaks: only the later of the two stays, the other person's change gone without a word", () => {
    const base = fileOf([note("n", "Bigger logo")]);
    const words = wrote(
      "juno.a",
      5,
      base,
      onNote("n", (one) => ({ ...one, text: "Bigger logo, and blue" })),
    );
    const done = wrote(
      "mira.b",
      6,
      base,
      onNote("n", (one) => ({ ...one, done: true })),
    );
    expect(
      [notesOf(base, [words, done]), notesOf(base, [done, words])].map((notes) =>
        notes.map((one) => [one.text, one.done]),
      ),
    ).toEqual([[["Bigger logo, and blue", true]], [["Bigger logo, and blue", true]]]);
  });

  // witness: packages/shared/src/design/ops.ts |   return named ? { ...now, notes } : now; →   return now;
  it("DSG-OPS-REPLYNAMED: Two agents each reply to a note in one write of design.json by hand, at the same minute: both replies stand; breaks: one agent's reply is gone, two replies of one time being one", () => {
    const base = fileOf([note("n", "Bigger logo")]);
    const steps = [
      wrote("juno", 5, base, replied("Juno", "Juno did it")),
      wrote("mira", 6, base, replied("Mira", "Mira did it")),
    ];
    expect(
      notesOf(base, steps)[0]!
        .replies.map((one) => one.text)
        .toSorted(),
    ).toEqual(["Juno did it", "Mira did it"]);
  });

  // witness: packages/shared/src/design/ops.ts |         const into = keys.find((other) => →         const into = keys[0] ?? keys.find((other) =>
  it("DSG-OPS-REPLYKEEPSNOTE: Ana deletes a note while Ben replies to it, another note beside it: the note stands again with his reply, and the other note has none; breaks: his reply lands under the other note, answering what nobody asked there", () => {
    const base = fileOf([note("n", "Bigger logo"), note("o", "Other thing")]);
    const steps = [
      wrote("juno.a", 5, base, (notes) => notes.filter((one) => one.id !== "n")),
      wrote("mira.b", 6, base, replied("Ben", "Done, 20 % bigger")),
    ];
    expect(
      notesOf(base, steps)
        .map((one) => [one.id, one.replies.map((reply) => reply.text)] as const)
        .toSorted(),
    ).toEqual([
      ["n", ["Done, 20 % bigger"]],
      ["o", []],
    ]);
  });
});

// witness: packages/shared/src/design/ops.ts |     const [was, now] = [tokensOf(op.from ?? ""), tokensOf(op.to ?? "")]; →     const [was, now] = [tokensOf(""), tokensOf(op.to ?? "")];
it("DSG-OPS-WHOLEKEYS: A theme or design.json written whole changes only the tokens or entries it changed: Ana's colour, set before it, between two of them or after it in the order, stands, as does her design's name, and the write's own colours, comments and order stand beside it; taken back, the write's colours go and hers stays; breaks: Juno's agent adds its own colours to the theme by a script while Ana drags the sky to pink, and the sky is blue again", () => {
  const T = "theme.css";
  const at = (seat: string, clock: number, file: string, ...ops: ReadonlyArray<Op>): OpStep => ({
    seat,
    clock,
    file,
    ops,
  });
  const base = "@theme {\n  --color-sky: #3b82f6;\n  --color-ink: #111111;\n}\n";
  const script = (moss: string) =>
    `@theme {\n  --color-sky: #3b82f6;\n  --color-ink: #111111;\n\n  /* the agent's own colours */\n  --color-moss: ${moss};\n}\n`;
  const agents = (clock: number, from: string, to: string) =>
    at("juno", clock, T, { op: "whole", file: T, from, to });
  const pink = (clock: number) =>
    at("mira.ana", clock, T, { op: "token", id: "t:--color-sky", to: "#ec4899", from: "#3b82f6" });
  const theme = (steps: ReadonlyArray<OpStep>) => {
    const text = fileNow(T, { text: base, ids: new Map() }, steps).file!.text;
    return [
      /--color-sky: ([^;]+);/u.exec(text)?.[1],
      /--color-moss: ([^;]+);/u.exec(text)?.[1] ?? null,
      text.includes("the agent's own"),
    ];
  };
  const one = agents(5, base, script("#4d7c0f"));
  const two = agents(8, script("#4d7c0f"), script("#365314"));
  const back = at("juno", 9, T, { op: "undo", of: { seat: "juno", clock: 5 } });
  const D = "design.json";
  const json = (name: string, pages: string) => `{\n  "name": "${name}",\n  "pages": ${pages}\n}\n`;
  const rename = at("mira.ana", 4, D, {
    op: "entry",
    id: "/name",
    to: "Spring shop",
    from: "Shop",
  });
  const pages = at("juno", 5, D, {
    op: "whole",
    file: D,
    from: json("Shop", "[]"),
    to: `{"pages": [{"name": "Main"}], "name": "Shop"}\n`,
  });
  const design = fileNow(D, { text: json("Shop", "[]"), ids: new Map() }, [rename, pages]).file!
    .text;
  expect([
    theme([pink(4), one]),
    theme([one, pink(6)]),
    theme([one, pink(6), two]),
    theme([pink(4), one, back]),
    [JSON.parse(design).name, JSON.parse(design).pages.length],
  ]).toEqual([
    ["#ec4899", "#4d7c0f", true],
    ["#ec4899", "#4d7c0f", true],
    ["#ec4899", "#365314", true],
    ["#ec4899", null, false],
    ["Spring shop", 1],
  ]);
});

// witness: packages/shared/src/design/tree.ts |   tag === "pre" || →   tag === "code" ||
it("DSG-OPS-KEPTBLANKS: A write that changes only the blanks or line breaks of words that keep them (a pre, a textarea, a class that says so) is said as a change of those words, which keep their element, and gives the page after; breaks: an agent's new indentation of a code listing is dropped without a word", () => {
  const page = (inner: string) =>
    `<title>Home</title>\n<body>\n  <h1>Hi</h1>\n  ${inner}\n</body>\n`;
  for (const [was, now] of [
    ["<pre>if (a) {\nb();\n}</pre>", "<pre>if (a) {\n    b();\n}</pre>"],
    ["<pre>One two</pre>", "<pre>One\ntwo</pre>"],
    ["<textarea>One  two</textarea>", "<textarea>One   two</textarea>"],
    ['<p class="whitespace-pre-wrap">One two</p>', '<p class="whitespace-pre-wrap">One   two</p>'],
  ] as const) {
    const before = { text: page(was), ids: idsOf(page(was), "p0") };
    const ops = fileOps(FILE, before, page(now), { seat: "eva", clock: 1 });
    expect(ops.unsaid).toBeUndefined();
    expect(ops.map(({ op }) => op)).toEqual(["text"]);
    expect(pageNow(FILE, before, [step("eva", 1, ...ops)]).text).toBe(page(now));
  }
});

const MADE = "s9.html";
const madeStep = (seat: string, clock: number, ...ops: ReadonlyArray<Op>): OpStep => ({
  seat,
  clock,
  file: MADE,
  ops,
});
const anasPage = madeStep("juno.ana", 1, { op: "make", file: MADE, text: page("<h1>New</h1>") });
const anasBox = madeStep("juno.ana", 2, {
  op: "insert",
  id: "s:juno.ana:2:0",
  parent: "body",
  after: null,
  html: '<div class="p-4">Box</div>',
});
const anasUndo = madeStep("juno.ana", 5, { op: "undo", of: { seat: "juno.ana", clock: 1 } });

// witness: packages/shared/src/design/ops.ts |       if (onPage) for (const making of pages.get(step.file) ?? []) hold(step, making); →       if (onPage) for (const making of pages.get(stepKey(step)) ?? []) hold(step, making);
it("DSG-OPS-HELDPAGESAVED: A page Ana made and takes back stands while Ben's saved colour on a thing in it stands: a save's fold reads that colour whole; breaks: Ana's undo of her new page takes the page with Ben's colour away for everybody, though her Mate told her it stays", () => {
  const bens = madeStep("mira.ben", 3, {
    op: "style",
    id: "s:juno.ana:2:0",
    prop: "color",
    to: "red",
    from: null,
    add: ["text-red-500"],
    drop: [],
  });
  const known = [anasPage, anasBox, bens];
  const saved = fileNow(MADE, null, known).file!;
  const holds: OpHolds = new Map([
    ["juno.ana", new Map([[MADE, 2]])],
    ["mira.ben", new Map([[MADE, 3]])],
  ]);
  const put = designOps({
    project: new Map([[MADE, saved]]),
    holds,
    known,
    seat: "juno",
    mine: [anasUndo],
    theirs: [],
  });
  expect([put.see.get(MADE)?.text.includes("text-red-500"), put.save.has(MADE)]).toEqual([
    true,
    true,
  ]);
});

// witness: packages/shared/src/design/ops.ts |       const holds = [...(holding.get(key) ?? [])].some((making) => keys.has(making)); →       const holds = false;
it("DSG-OPS-HELDPAGEKEPT: Ben's words on Ana's page, which keep it standing since she took its making back, stay in the log as long as the making does, however old; breaks: the next day a title added and taken back on that page takes it away with Ben's words", () => {
  const bens = madeStep("mira.ben", 3, {
    op: "text",
    id: "s:juno.ana:2:0",
    from: "Box",
    to: "Ben's words",
  });
  const log = [
    { step: anasPage, at: 0 },
    { step: anasBox, at: 0 },
    { step: bens, at: 1 },
    { step: anasUndo, at: 2 },
    ...[10, 11].map((clock) => ({ step: step("juno.ana", clock), at: clock })),
  ];
  const saved = fileNow(
    MADE,
    null,
    log.map(({ step: one }) => one),
  ).file!;
  const kept = keptAfter(log, 5).map(({ step: one }) => one);
  expect(fileNow(MADE, saved, kept, { holds: () => true }).file?.text.includes("Ben's words")).toBe(
    true,
  );
});

const THEME_CSS = "theme.css";
const THEME = "@theme {\n  --color-brand: #111111;\n}\n";

// witness: packages/shared/src/design/ops.ts |     const text = whole === undefined ? written.op.from : written.op.to; →     const text = written.op.to;
it("DSG-OPS-WHOLEBACK: A file written whole and saved, then taken back, is what stood before the write, never the text its save holds; breaks: Ana takes back the font she added to the theme after the save, and the font stays", () => {
  const withFont = `@font-face {\n  font-family: "Inter";\n  src: url("assets/inter.woff2");\n}\n${THEME}`;
  const write: OpStep = {
    seat: "juno.ana",
    clock: 1,
    file: THEME_CSS,
    ops: [{ op: "whole", file: THEME_CSS, to: withFont, from: THEME }],
  };
  const back: OpStep = {
    seat: "juno.ana",
    clock: 2,
    file: THEME_CSS,
    ops: [{ op: "undo", of: { seat: "juno.ana", clock: 1 } }],
  };
  expect(
    fileNow(THEME_CSS, { text: withFont, ids: new Map() }, [write, back], {
      holds: (one) => one === write,
    }).file?.text,
  ).toBe(THEME);
});

// witness: packages/shared/src/design/ops.ts |   return same && back === before.text ? ops : whole; →   return same ? ops : whole;
it("DSG-OPS-TOKENSBACK: A theme write whose tokens taken back would not give back the text before it (a dark value where there was no dark theme) is one whole write, so its undo after the save gives back the theme as it was; breaks: Ana takes back her first dark value after the save and an empty dark block stays in the theme", () => {
  const dark = `${THEME}\n[data-theme="dark"] {\n  --color-brand: #eeeeee;\n}\n`;
  const ops = fileOps(THEME_CSS, { text: THEME, ids: new Map() }, dark, {
    seat: "juno.ana",
    clock: 1,
  });
  const write: OpStep = { seat: "juno.ana", clock: 1, file: THEME_CSS, ops };
  const back: OpStep = {
    seat: "juno.ana",
    clock: 2,
    file: THEME_CSS,
    ops: [{ op: "undo", of: { seat: "juno.ana", clock: 1 } }],
  };
  expect(
    fileNow(THEME_CSS, { text: dark, ids: new Map() }, [write, back], {
      holds: (one) => one === write,
    }).file?.text,
  ).toBe(THEME);
});

// witness: packages/shared/src/design/edit.ts | export const blockOf = (raw: string, inDrawing = drawnPiece(raw)): string => { → export const blockOf = (raw: string, inDrawing = false): string => {
it("DSG-OPS-DRAWNGROUP: Things put into a drawing whose shapes close themselves (a group of `<path … />`, as a script writes them) are one insert that gives the page after, read as the drawing reads them; breaks: an agent's small replace adds three huts to a picture and the whole page is deleted and put in anew, so a word a person changed meanwhile stands twice", () => {
  const hut = (x: number) =>
    `<g transform="translate(${String(x)} 9)"><path class="wall" d="M0 0h4v3H0z"/><path class="roof" d="M0 0 2-2l2 2z"/></g>`;
  const hills = '<svg viewBox="0 0 99 30">\n  <path class="hill" d="M0 9h99"/>\n</svg>';
  const before = project(
    page(
      '<x-site-header data-name="Header"></x-site-header>',
      `<section data-name="Hero">${hills}<h1>Sleep above the clouds</h1></section>`,
    ),
  );
  const huts = `<g data-name="Huts">${[9, 40, 70].map(hut).join("")}</g>`;
  const after = before.text.replace('99 30">\n', `99 30">\n  ${huts}\n`);
  const ops = fileOps(FILE, before, after, { seat: "opal", clock: 21 });
  expect(ops.unsaid).toBeUndefined();
  expect(ops.map(({ op }) => op)).toEqual(["insert"]);
  expect(pageNow(FILE, before, [step("opal", 21, ...ops)]).text).toBe(after);
});

/** Two agents' writes of one page, each said on a page without the other's: `saw` what its page held. */
const wholeRace = (frame: string) => {
  const start = project(page(...(frame === "" ? [] : [frame])));
  const after = frame === "" ? null : "c:p0:0";
  const write = (seat: string, clock: number, words: string, saw?: OpStep["saw"]): OpStep => ({
    ...step(seat, clock, {
      op: "insert",
      id: `s:${seat}:${String(clock)}:0`,
      html: `<section data-name="Photos"><h2>${words}</h2></section>`,
      parent: "body",
      after,
    }),
    ...(saw === undefined ? {} : { saw }),
  });
  const words = (steps: ReadonlyArray<OpStep>) =>
    [...pageNow(FILE, start, steps).text.matchAll(/<h2>([^<]*)<\/h2>/gu)].map((m) => m[1]);
  return { write, words };
};

// witness: packages/shared/src/design/ops.ts |   const anew = steps.filter((step) => step.saw !== undefined); →   const anew: ReadonlyArray<OpStep> = [];
it("DSG-OPS-ONEWHOLE: Of two agents' writes that say one page anew, each on a page without the other's, the later stands alone, in whichever order they came, on an empty page and beside an empty header both kept; a person's step between them stands; the later one taken back brings the earlier back; breaks: two helpers write the phone's photos page at once and it stands twice, each then deletes the other's and writes again", () => {
  for (const frame of ["", '<header data-name="Header"></header>']) {
    const { write, words } = wholeRace(frame);
    const opal = write("opal", 5, "Opal's photos", []);
    const juno = write("juno", 6, "Juno's photos", []);
    expect([words([opal, juno]), words([juno, opal])]).toEqual([
      ["Juno's photos"],
      ["Juno's photos"],
    ]);
    const back = step("juno", 7, { op: "undo", of: { seat: "juno", clock: 6 } });
    expect(words([opal, juno, back])).toEqual(["Opal's photos"]);
  }
  const { write, words } = wholeRace('<header data-name="Header"></header>');
  const typed = step("juno.t1", 6, { op: "text", id: "c:p0:0", to: "Photos", from: "" });
  const both = [
    write("opal", 5, "Opal's photos", []),
    typed,
    write("juno", 7, "Juno's photos", []),
  ];
  expect(words(both)).toEqual(["Juno's photos"]);
  expect(pageNow(FILE, project(page('<header data-name="Header"></header>')), both).text).toContain(
    '<header data-name="Header">Photos</header>',
  );
});

// witness: packages/shared/src/design/ops.ts |         if (worked) continue; →         if (false) continue;
it("DSG-OPS-WHOLEKEEPS: A write that says the page anew takes away only the agent steps its page lacked: two writes without the mark both stand, an edit without it stands beside one with it, one whose page held the other's leaves it, and an earlier write a person has worked in since stays beside it with her words; breaks: a helper's new page takes away what Ana typed in the other helper's section", () => {
  const { write, words } = wholeRace("");
  const opal = write("opal", 5, "Opal's photos");
  expect(words([opal, write("juno", 6, "Juno's photos")]).toSorted()).toEqual([
    "Juno's photos",
    "Opal's photos",
  ]);
  expect(words([opal, write("juno", 6, "Juno's photos", [["opal", "5"]])]).toSorted()).toEqual([
    "Juno's photos",
    "Opal's photos",
  ]);
  expect(words([opal, write("juno", 6, "Juno's photos", [])]).toSorted()).toEqual([
    "Juno's photos",
    "Opal's photos",
  ]);
  const ana = step("juno.t1", 6, {
    op: "runs",
    id: "s:opal:5:1",
    to: ["Ana's photos"],
    from: ["Opal's photos"],
  });
  expect(
    words([
      write("opal", 5, "Opal's photos", []),
      ana,
      write("juno", 7, "Juno's photos", []),
    ]).toSorted(),
  ).toEqual(["Ana's photos", "Juno's photos"]);
});

describe("what an agent writes after the body's end", () => {
  const doc = (inBody: string, after = "") =>
    `<!doctype html>\n<html>\n<head><title>Home</title></head>\n<body class="bg-white">\n${inBody}</body>\n</html>\n${after}`;
  const base = project(doc("<h1>Shop</h1>\n"));
  /** The page an agent's write from `base` leaves, folded after `before` (a person's steps). */
  const taken = (written: string, before: ReadonlyArray<OpStep> = []) =>
    fileNow(FILE, base, [
      ...before,
      step("a", 9, ...fileOps(FILE, base, written, { seat: "a", clock: 9 })),
    ]).file!.text;
  /** Its body's own words, and whether nothing but white space stands after `</html>`. */
  const read = (text: string) => ({
    body: text.slice(text.indexOf("<body"), text.indexOf("</body>")),
    tail: text.slice(text.indexOf("</html>") + "</html>".length).trim(),
  });

  // witness: packages/shared/src/design/tree.ts |       const trailing = parent.id === bodyId && location.startOffset >= bodyRange.range[1]; →       const trailing = false;
  it("DSG-AFTERBODY: Words an agent writes after </body> or </html> are the end of the body, as HTML reads them: taken as its addition, in order, beside a person's change it never saw, into a page that stays well formed; breaks: an agent's `cat >>` onto a page is dropped at the next put-in, and nobody is told", () => {
    const hers = step(
      "ana",
      5,
      ...fileOps(FILE, base, doc("<h1>Our shop</h1>\n"), { seat: "ana", clock: 5 }),
    );
    const rows = [
      taken(doc("<h1>Shop</h1>\n", "<p>Aside words</p>\n")),
      taken(
        doc("<h1>Shop</h1>\n").replace("</body>\n</html>", "</body>\n<p>Aside words</p>\n</html>"),
      ),
      taken(doc("<h1>Shop</h1>\n", "<p>Aside words</p>\n<p>More words</p>\n")),
      taken(doc("<h1>Shop</h1>\n", "<p>Aside words</p>\n"), [hers]),
      taken(doc("<h1>Shop</h1>\n").replace("</body>\n</html>\n", "<p>Aside words</p>\n")),
    ].map(read);
    expect(rows.map(({ body }) => body.includes("<p>Aside words</p>"))).toEqual([
      true,
      true,
      true,
      true,
      true,
    ]);
    expect(rows.map(({ tail }) => tail)).toEqual(["", "", "", "", ""]);
    expect([
      rows[2]!.body.indexOf("Aside words") < rows[2]!.body.indexOf("More words"),
      rows[3]!.body.includes("<h1>Our shop</h1>"),
    ]).toEqual([true, true]);
  });

  // witness: packages/shared/src/design/ops.ts |           const pastEnd = id === tree.body && where.endOffset > content.range[1]; →           const pastEnd = false;
  it("DSG-AFTERBODYWORDS: Words an agent writes after </html> with no element round them are the body's last words, as HTML reads them; breaks: an appended line of words is dropped at the next put-in without a word to anybody", () => {
    const { body, tail } = read(taken(doc("<h1>Shop</h1>\n", "Aside words\n")));
    expect([body.includes("Aside words"), tail]).toEqual([true, ""]);
    // A page that writes no end tag: its last words are its own, once, before and after a step.
    const bare =
      "<!doctype html>\n<html>\n<head><title>Home</title></head>\n<body>\n<h1>Shop</h1>\nLast words\n";
    const plain = { text: bare, ids: idsOf(bare, "b0") };
    const stepped = fileNow(FILE, plain, [
      step(
        "a",
        3,
        ...fileOps(FILE, plain, bare.replace(">Shop<", ">Shops<"), { seat: "a", clock: 3 }),
      ),
    ]).file!.text;
    expect([
      fileNow(FILE, plain, []).file?.text,
      stepped.split("Last words").length - 1,
      stepped.includes(">Shops<"),
    ]).toEqual([bare, 1, true]);
  });

  // witness: packages/shared/src/design/ops.ts |         const trailing = id === tree.body && where.startOffset >= content.range[1]; →         const trailing = false;
  it("DSG-AFTERBODYPARTS: A style or a script an agent writes after </html> is one of the body's own, as one inside it is, and stands there once; breaks: an agent's appended style or script is dropped at the next put-in", () => {
    const rows = [
      taken(doc("<h1>Shop</h1>\n", "<style>p { color: red }</style>\n")),
      taken(doc("<h1>Shop</h1>\n", "<script>let shown = 1;</script>\n")),
    ].map(read);
    expect(
      rows.map(
        ({ body }) =>
          body.includes("<style>p { color: red }</style>") ||
          body.includes("<script>let shown = 1;</script>"),
      ),
    ).toEqual([true, true]);
    expect(rows.map(({ tail }) => tail)).toEqual(["", ""]);
  });
});

// witness: packages/shared/src/design/ops.ts |   if (placed.length === 0) return { file: project, lost: [] }; →   void placed;
it("DSG-FOLDSAVE: A page folded with no steps is its save, byte for byte, whatever its text: a component file a stray `<body>` was written into, a component file, a page with and without its end tags, words and elements after </html>, a fragment, stray end tags; breaks: a malformed component file grows its body again at every fold", () => {
  const saves = [
    '<body prop><temp proplate>\n  <div class="absolute left-[250px] top-[30px] flex flex-col" data-name="Stat"><p class="shrink-0 text-base">Text</p><p class="shrink-0 text-base">Text</p></div>\n</template>\n',
    '<body prop><temp proplate>\n  <div class="card"><h3>Card</h3></div>\n</template>\n<style>.card { padding: 8px }</style>\n',
    '<!-- a tile -->\n<template tone="warm | cool" label="Stat">\n  <style>.tile { padding: 8px }</style>\n  <div class="tile">{label}</div>\n</template>\n',
    "<!doctype html>\n<html>\n<head><title>Home</title></head>\n<body>\n<h1>Shop</h1>\n</body>\n</html>\n",
    "<!doctype html>\n<html>\n<head><title>Home</title></head>\n<body>\n<h1>Shop</h1>\n",
    "<!doctype html>\n<html>\n<head><title>Home</title></head>\n<body>\n<h1>Shop</h1>\n</body>\n</html>\n<p>Aside words</p>\n",
    "<!doctype html>\n<html>\n<head><title>Home</title></head>\n<body>\n<h1>Shop</h1>\n</body>\n<p>Between</p>\n</html>\n",
    "<!doctype html>\n<html>\n<body>\n<h1>Shop</h1>\n</body>\n</html>\nLoose words\n",
    '<div class="box"><p>Just a fragment</p></div>\n<p>and another</p>\n',
    '<body class="bg-white">\n<h1>Shop</h1>\n</div></section>\n',
    "<h1>Shop</h1>\n</body>\n<p>After a stray end</p>\n",
    "<body>\n<template><p>Inside</p></template>\n<p>Beside</p>\n",
  ];
  expect(
    saves.filter(
      (save) => fileNow(FILE, { text: save, ids: idsOf(save, "s0") }, []).file?.text !== save,
    ),
  ).toEqual([]);
});

// witness: packages/shared/src/design/tree.ts |   let end = Math.max(location.endOffset ?? startTag[1], startTag[1], lastEndIn(element)); →   let end = Math.max(location.endOffset ?? startTag[1], startTag[1]);
it("DSG-FOLDSTRAY: A component file a stray `<body>` was written into, with no </body>, is read as it was before anything after a body's end was read: a step on it leaves it whole, its words at most changed, never written twice; breaks: what follows the stray `<body>` is read as written after the body's end and written a second time at every fold", () => {
  const save =
    '<body prop><temp proplate>\n  <div class="flex flex-col" data-name="Stat"><p class="text-base">Text</p></div>\n</template>\n';
  const changed = save.replace(">Text<", ">Value<");
  const base = { text: save, ids: idsOf(save, "s0") };
  const now = fileNow(FILE, base, [
    step("a", 3, ...fileOps(FILE, base, changed, { seat: "a", clock: 3 })),
  ]);
  expect([save, changed]).toContain(now.file?.text);
});

// witness: packages/shared/src/design/ops.ts | new Set(["make", "drop", "undo", "delete"]) → new Set(["make", "drop", "undo"])
it("DSG-OPS-PAGEDELETEGOES: Ana makes a page with a box, Ben deletes the box, Ana takes her page back: the page goes, in whichever order they come, as what Ben deleted goes with it; a change of Ben's to the box keeps the page as before; breaks: Ana's undo of her page is not taken because Ben deleted a box on it, the empty page stands, and she is told he deleted what she made", () => {
  const P = "two.html";
  const made = page('<div class="rect">Box</div>');
  const make: OpStep = {
    seat: "juno.a",
    clock: 146,
    file: P,
    ops: [{ op: "make", file: P, text: made }],
  };
  const box = madeIds(made, make).get(0)!;
  const del: OpStep = {
    seat: "mira.b",
    clock: 151,
    file: P,
    ops: [
      {
        op: "delete",
        id: box,
        was: '<div class="rect">Box</div>',
        ids: [box],
        parent: "body",
        after: null,
      },
    ],
  };
  const recolour: OpStep = {
    seat: "mira.b",
    clock: 151,
    file: P,
    ops: [{ op: "class", id: box, name: "rounded", to: true, from: false }],
  };
  const back: OpStep = {
    seat: "juno.a",
    clock: 155,
    file: P,
    ops: [{ op: "undo", of: { seat: "juno.a", clock: 146 } }],
  };
  expect([
    fileNow(P, null, [make, del, back]).file,
    fileNow(P, null, [make, back, del]).file,
    fileNow(P, null, [make, recolour, back]).file === null,
  ]).toEqual([null, null, false]);
});

// witness: packages/shared/src/design/tree.ts |   let end = Math.max(location.endOffset ?? startTag[1], startTag[1], lastEndIn(element)); →   let end = Math.max(location.endOffset ?? startTag[1], startTag[1]);
it("DSG-OPS-TITLEFIRST: A page an agent wrote with its title, a meta or a comment before `<html>`, or `<html>` twice, and no end tags, is read as a browser reads it: an insert into its body, a word changed in its line, a class on its body and an undo of the insert all land; breaks: the page refuses every insert into its body, and the agent's box is lost without a word", () => {
  const bodies = {
    title:
      '<!doctype html>\n<title>Clear</title>\n<html>\n<body class="bg-white">\n<p>Hi there</p>',
    meta: '<!doctype html>\n<meta charset="utf-8">\n<html>\n<body class="bg-white">\n<p>Hi there</p>',
    comment:
      '<!doctype html>\n<!-- made by Juno -->\n<title>Clear</title>\n<html>\n<body class="bg-white">\n<p>Hi there</p>',
    twice:
      '<!doctype html>\n<html>\n<title>Clear</title>\n<html>\n<body class="bg-white">\n<p>Hi there</p>',
  };
  const step = (clock: number, ops: ReadonlyArray<Op>): OpStep => ({
    seat: "juno",
    clock,
    file: "a.html",
    ops,
  });
  const put = step(1, [
    { op: "insert", id: "s:juno:1:0", html: "<h1>Its b</h1>", parent: "body", after: null },
  ]);
  const word = step(2, [{ op: "text", id: "c:c0:0", from: "Hi there", to: "Hi here" }]);
  const look = step(3, [{ op: "class", id: "body", name: "p-4", to: true, from: false }]);
  const back = step(4, [{ op: "undo", of: { seat: "juno", clock: 1 } }]);
  for (const text of Object.values(bodies)) {
    const fold = (steps: ReadonlyArray<OpStep>) => {
      const out = fileNow("a.html", { text, ids: idsOf(text, "c0") }, steps);
      return [out.file?.text.slice(text.indexOf("<body")), out.lost.length];
    };
    expect([fold([put]), fold([word]), fold([look]), fold([put, back])]).toEqual([
      ['<body class="bg-white">\n<h1>Its b</h1>\n<p>Hi there</p>', 0],
      ['<body class="bg-white">\n<p>Hi here</p>', 0],
      ['<body class="bg-white p-4">\n<p>Hi there</p>', 0],
      ['<body class="bg-white">\n<p>Hi there</p>', 0],
    ]);
  }
});

/** A page an agent's script wrote in two bursts: its first text, then the rest, as the take folds them. */
const twoBursts = (first: string, rest: string, base: "none" | "held" = "none", undone = false) => {
  const made: OpStep = {
    seat: "id-Mira",
    clock: 1,
    file: FILE,
    ops: [{ op: "make", file: FILE, text: first }],
  };
  const cut = fileNow(FILE, null, [made]).file!;
  const ops = fileOps(FILE, cut, `${first}${rest}`, { seat: "id-Mira", clock: 2 });
  if (!Array.isArray(ops)) throw new Error("not a page's ops");
  const steps: Array<OpStep> = [made, { seat: "id-Mira", clock: 2, file: FILE, ops }];
  if (undone)
    steps.push({
      seat: "id-Mira",
      clock: 3,
      file: FILE,
      ops: [{ op: "undo", of: { seat: "id-Mira", clock: 2 } }],
    });
  const on = base === "held" ? fileNow(FILE, null, steps).file! : null;
  return fileNow(FILE, on, steps).file!.text;
};
const TOP = '<!doctype html>\n<html>\n<head><title>Half</title></head>\n<body class="relative">\n';

// witness: packages/shared/src/design/ops.ts |       if (at + 2 < holder.kids.length) closeBefore(doc, kid); →       if (false) closeBefore(doc, kid);
it("DSG-OPS-ENDFIRST: A page an agent's script wrote in two bursts, cut inside its heading's words, takes the rest after the heading: the heading's end tag, and that of the section it stands in, are written before what follows; breaks: the paragraph after the heading lands inside it, and the page is saved broken", () => {
  const rest = '  <p class="top-[180px]">Rest Mira2</p>\n</body>\n</html>\n';
  expect(twoBursts(`${TOP}  <h1 class="text-5xl">Half Mi`, `ra2</h1>\n${rest}`)).toBe(
    `${TOP}  <h1 class="text-5xl">Half Mira2</h1>\n${rest}`,
  );
  expect(twoBursts(`${TOP}  <section>\n    <h1>Half Mi`, `ra2</h1>\n  </section>\n${rest}`)).toBe(
    `${TOP}  <section>\n    <h1>Half Mira2</h1></section>\n${rest}`,
  );
});

// witness: packages/shared/src/design/ops.ts |     if ((body && !bodyNow) || (html && !htmlNow)) →     if (false)
it("DSG-OPS-PAGEEND: A page an agent's script wrote in two bursts, cut between two elements, has its end tags once a later text of it writes them, on any base and with that write taken back; one written without them stays as it was written; breaks: the page is saved for good without `</body></html>`", () => {
  const first = `${TOP}  <h1>Half Mira2</h1>\n`;
  const rest = "  <p>Rest Mira2</p>\n</body>\n</html>\n";
  expect([twoBursts(first, rest), twoBursts(first, rest, "held")]).toEqual([
    `${first}${rest}`,
    `${first}${rest}`,
  ]);
  const ended = `${first}</body>\n</html>\n`;
  expect([twoBursts(first, rest, "none", true), twoBursts(first, rest, "held", true)]).toEqual([
    ended,
    ended,
  ]);
  const bare = `${TOP}  <h1>One</h1>`;
  expect(twoBursts(bare, "\n  <p>Two</p>")).toBe(`${bare}\n  <p>Two</p>`);
});

// witness: packages/shared/src/design/ops.ts |     one.op.op === "runs" && [...keptIn(one.op.to), ...keptIn(one.op.from)].some(unmade) →     false
it("DSG-OPS-WORDSUNMADE: Ben's word typed in Ana's bold stands in the heading without her look where her bold's step stands nowhere (her Mate gone before it saved, its step let go), and in her bold where her bold and its undo are here; breaks: his word stands nowhere, his Mate's save holds no byte of it, and nobody is told", () => {
  const start = project(page("<h1>Plants to swap near you</h1>"));
  const [h1, span] = ["c:p0:0", "s:juno.a:54:0"];
  const bold = step(
    "juno.a",
    54,
    {
      op: "insert",
      id: span,
      html: '<span class="font-normal">you</span>',
      parent: h1,
      after: null,
      among: { chars: 16, spaceBefore: true, spaceAfter: false },
    },
    {
      op: "runs",
      id: h1,
      to: ["Plants to swap near ", { node: span, runs: ["you"] }],
      from: ["Plants to swap near you"],
    },
  );
  const typed = step("mira.b", 55, {
    op: "runs",
    id: h1,
    to: ["Plants to swap near ", { node: span, runs: ["you fern"] }],
    from: ["Plants to swap near ", { node: span, runs: ["you"] }],
  });
  const back = step("juno.a", 56, { op: "undo", of: { seat: "juno.a", clock: 54 } });
  const heading = (steps: ReadonlyArray<OpStep>) =>
    /<h1>(.*)<\/h1>/u.exec(fileNow(FILE, start, steps).file!.text)?.[1];
  expect([heading([typed]), heading([bold, typed, back])]).toEqual([
    "Plants to swap near you fern",
    'Plants to swap near <span class="font-normal">you fern</span>',
  ]);
});

describe("a line's words at rest: a saved typing is never laid again (A25, the letters table of 30 Dec)", () => {
  const H = "c:p0:0";
  const lineOf = (text: string | undefined) => /<h1>([\s\S]*?)<\/h1>/u.exec(text ?? "")?.[1];
  type Act = {
    seat: string;
    clock: number;
    from?: string;
    to?: string;
    undo?: number;
    after?: number;
    /** The line's words written whole, as an agent's write of the file does. */
    whole?: true;
  };
  const stepOf = (act: Act): OpStep => ({
    seat: act.seat,
    clock: act.clock,
    file: FILE,
    ops:
      act.undo !== undefined
        ? [{ op: "undo", of: { seat: act.seat, clock: act.undo } }]
        : act.whole
          ? [{ op: "text", id: H, from: act.from!, to: act.to! }]
          : [{ op: "runs", id: H, from: [act.from!], to: [act.to!] }],
  });
  const mate = (seat: string) => seat.split(".")[0]!;
  /**
   * Two Mates on one line: the steps arrive in `order`, each heard live at the other Mate, then saved by its own; the
   * line at the end, and who was told (her seat ← whose step).
   */
  const played = (base: string, acts: ReadonlyArray<Act>, order: ReadonlyArray<number>) => {
    const text = `<title>Home</title>\n<body>\n  <h1>${base}</h1>\n</body>\n`;
    let project: ReadonlyMap<string, IdText> = new Map([[FILE, { text, ids: idsOf(text, "p0") }]]);
    let known: ReadonlyArray<OpStep> = [];
    const told = new Set<string>();
    const all = acts.map(stepOf);
    const made: Array<OpStep> = [];
    const save = (seat: string) => {
      const open = made.filter((one) => !known.includes(one));
      const put = designOps({
        project,
        holds: new Map(),
        known,
        seat,
        mine: open.filter((one) => mate(one.seat) === seat),
        theirs: open.filter((one) => mate(one.seat) !== seat),
      });
      for (const one of put.lost) told.add(`${one.step.seat}←${one.by?.seat ?? "?"}`);
      project = put.save;
      known = [...known, ...put.ready];
    };
    for (const at of order) {
      made.push(all[at]!);
      save(mate(all[at]!.seat) === "juno" ? "mira" : "juno");
      save(mate(all[at]!.seat));
    }
    for (const seat of ["juno", "mira", "juno"]) save(seat);
    // The page folded again at each Mate later (something live on the page): what it tells then.
    for (const seat of ["juno", "mira"]) {
      const touch = step(`${seat}.zz`, 99, {
        op: "class",
        id: "body",
        name: "zz",
        to: true,
        from: false,
      });
      for (const one of designOps({
        project,
        holds: new Map(),
        known,
        seat,
        mine: [touch],
        theirs: [],
      }).lost)
        if (one.op.op === "undo") told.add(`${one.step.seat}←${one.by?.seat ?? "?"}`);
    }
    return [lineOf(project.get(FILE)?.text), [...told].toSorted().join(" ")];
  };
  /** Every order that keeps each Mate's steps in its own order and a step after the one it names. */
  const orders = (acts: ReadonlyArray<Act>): ReadonlyArray<ReadonlyArray<number>> => {
    const out: Array<Array<number>> = [];
    const go = (rest: ReadonlyArray<number>, done: ReadonlyArray<number>) => {
      if (rest.length === 0) return void out.push([...done]);
      for (const at of rest) {
        const act = acts[at]!;
        const waits = rest.some(
          (other) =>
            other !== at &&
            ((mate(acts[other]!.seat) === mate(act.seat) && acts[other]!.clock < act.clock) ||
              act.after === other),
        );
        if (!waits)
          go(
            rest.filter((one) => one !== at),
            [...done, at],
          );
      }
    };
    go(
      acts.map((_, at) => at),
      [],
    );
    return out;
  };
  const everyOrder = (base: string, acts: ReadonlyArray<Act>) =>
    [...new Set(orders(acts).map((order) => JSON.stringify(played(base, acts, order))))].map(
      (one) => JSON.parse(one) as [string, string],
    );
  const [A, B] = ["juno.ana", "mira.ben"];
  const pic = "By picture";
  const us = "Plants to swap near us";

  // witness: packages/shared/src/design/ops.ts |       if (saved !== undefined && (op.op === "runs" || op.op === "text")) { →       if (false) {
  it("DSG-WORDS-ATREST: A line whose typings are all saved stands as its save holds it at every fold, whatever a rule says of them since: Ben's words over Ana's, her undo held, read the same at a touch; breaks: at the next touch the line reads “By Ben1 picture benheadline1”, laid again from its first words", () => {
    const a0 = "Ana0 anaheadline0";
    const acts: ReadonlyArray<OpStep> = [
      stepOf({ seat: A, clock: 3, from: pic, to: a0 }),
      stepOf({ seat: B, clock: 4, from: a0, to: "Ben1 benheadline1" }),
      stepOf({ seat: A, clock: 5, undo: 3 }),
    ];
    const text = `<title>Home</title>\n<body>\n  <h1>Ben1 benheadline1</h1>\n</body>\n`;
    const page = { text, ids: idsOf(text, "p0") };
    const touch = step("zz.t", 9, { op: "class", id: "body", name: "zz", to: true, from: false });
    const seen = designOps({
      project: new Map([[FILE, page]]),
      holds: new Map(),
      known: acts,
      seat: "zz",
      mine: [touch],
      theirs: [],
    }).see.get(FILE)?.text;
    expect(lineOf(seen)).toBe("Ben1 benheadline1");
  });

  // witness: packages/shared/src/design/ops.ts |     if (back.met.length === 0 && !inside) { →     if (true) {
  it("DSG-WORDS-UNDOWHOLE: An undo of her typing on a line another wrote in since goes back whole or not at all: where his later change met a word of hers, all of hers stands with his and she is told; where it met none, all of hers goes; breaks: Ana's undo tears the line into “By Ben1 picture benheadline1”, or takes back her other word under his", () => {
    const a0 = "Ana0 anaheadline0";
    expect([
      everyOrder(pic, [
        { seat: A, clock: 3, from: pic, to: a0 },
        { seat: B, clock: 4, from: a0, to: "Ben1 benheadline1", after: 0 },
        { seat: A, clock: 5, undo: 3, after: 1 },
      ]),
      everyOrder(us, [
        { seat: A, clock: 3, from: us, to: "Herbs to swap near me" },
        {
          seat: B,
          clock: 4,
          from: "Herbs to swap near me",
          to: "Herbs to swap near you",
          after: 0,
        },
        { seat: A, clock: 5, undo: 3, after: 1 },
      ]),
      everyOrder(pic, [
        { seat: A, clock: 3, from: pic, to: "By nice picture" },
        { seat: B, clock: 4, from: "By nice picture", to: "By nice photo", after: 0 },
        { seat: A, clock: 5, undo: 3, after: 1 },
      ]),
    ]).toEqual([
      [["Ben1 benheadline1", "juno.ana←mira.ben"]],
      [["Herbs to swap near you", "juno.ana←mira.ben"]],
      [["By photo", ""]],
    ]);
  });

  // witness: packages/shared/src/design/words.ts |         const stood: "mine" | "theirs" = within(mineOnes, theirOnes) →         const stood: "mine" | "theirs" = within(theirOnes, mineOnes)
  it("DSG-WORDS-OUTER: Of two typings that did not see each other, one strictly inside the words the other replaced gives way to it whichever came later, in every order of arrival, and its maker is told; breaks: Ben's “all” stays inside Ana's new “by you”, “by all you”", () => {
    for (const [ana, ben] of [
      [3, 4],
      [4, 3],
    ] as const)
      expect(
        everyOrder(us, [
          { seat: A, clock: ana, from: us, to: "Plants to swap by you" },
          { seat: B, clock: ben, from: us, to: "Plants to swap near all us" },
        ]),
      ).toEqual([["Plants to swap by you", "mira.ben←juno.ana"]]);
  });

  // witness: packages/shared/src/design/words.ts |             : theirsLater(meeting) →             : false
  it("DSG-WORDS-LATER: Two typings that change the same word give the later's word in every order of arrival, and the earlier's maker is told; their other words stand; breaks: whoever saved last wins, so the two Mates end apart from the order", () => {
    expect([
      everyOrder(us, [
        { seat: A, clock: 3, from: us, to: "Plants to swap near me" },
        { seat: B, clock: 4, from: us, to: "Plants to swap near you" },
      ]),
      everyOrder(pic, [
        { seat: A, clock: 4, from: pic, to: "By photo" },
        { seat: B, clock: 3, from: pic, to: "By pictures" },
      ]),
      everyOrder(us, [
        { seat: A, clock: 3, from: us, to: "Herbs to swap near me" },
        { seat: B, clock: 4, from: us, to: "Plants to swap near you" },
      ]),
    ]).toEqual([
      [["Plants to swap near you", "juno.ana←mira.ben"]],
      [["By photo", "mira.ben←juno.ana"]],
      [["Herbs to swap near you", "juno.ana←mira.ben"]],
    ]);
  });

  // witness: packages/shared/src/design/words.ts |           emit(later ? others : ours); →           ;
  it("DSG-WORDS-BESIDE: A new word beside another's change meets nothing and stands: two words put in at one place both stand, the earlier first, one blank each; a word added to a line another emptied stays; breaks: of “fern” and “moss” typed at the end at once, one is gone", () => {
    expect([
      everyOrder(us, [
        { seat: A, clock: 3, from: us, to: `${us} fern` },
        { seat: B, clock: 4, from: us, to: `${us} moss` },
      ]),
      everyOrder(us, [
        { seat: A, clock: 3, from: us, to: "" },
        { seat: B, clock: 4, from: us, to: `${us} fern` },
      ]),
    ]).toEqual([[[`${us} fern moss`, ""]], [["fern", ""]]]);
  });

  // witness: packages/shared/src/design/ops.ts |           takeBack(held, held.one.undoneBy, false); →           ;
  it("DSG-WORDS-REOPEN: An undo that takes back the typing that held another's undo lets that undo take back its own: Ben writes over Ana's words, she undoes and is told, he undoes his, and the line is as before both; breaks: Ana's words come back for good though she took them back", () => {
    const a0 = "Ana0 anaheadline0";
    expect(
      everyOrder(pic, [
        { seat: A, clock: 3, from: pic, to: a0 },
        { seat: B, clock: 4, from: a0, to: "Ben1 benheadline1", after: 0 },
        { seat: A, clock: 5, undo: 3, after: 1 },
        { seat: B, clock: 6, undo: 4, after: 2 },
      ]),
    ).toEqual([[pic, "juno.ana←mira.ben"]]);
  });

  // witness: packages/shared/src/design/ops.ts |       if (again.met.length === 0) now = again.runs; →       now = again.runs;
  it("DSG-WORDS-REDOHELD: A redo of an undo that did not take changes nothing: Ana's undo held by Ben's words over hers, her redo leaves his words; breaks: her redo writes her words over his, his lost", () => {
    const a0 = "Ana0 anaheadline0";
    expect(
      played(
        pic,
        [
          { seat: A, clock: 3, from: pic, to: a0 },
          { seat: B, clock: 4, from: a0, to: "Ben1 benheadline1" },
          { seat: A, clock: 5, undo: 3 },
          { seat: A, clock: 6, undo: 5 },
        ],
        [0, 1, 2, 3],
      ),
    ).toEqual(["Ben1 benheadline1", "juno.ana←mira.ben"]);
  });

  // witness: packages/shared/src/design/ops.ts |     if (by !== undefined && undo !== undefined) tell(undo, by); →     ;
  it("DSG-WORDS-UNDOFIRST: Ana's undo saved before Ben's typing over her words, made before he heard it, comes: his words stand and she is told, as in the other order; breaks: the two Mates end on “By picture” at one order and “Ben1 benheadline1” at the other", () => {
    const a0 = "Ana0 anaheadline0";
    expect(
      everyOrder(pic, [
        { seat: A, clock: 3, from: pic, to: a0 },
        { seat: A, clock: 4, undo: 3 },
        { seat: B, clock: 5, from: a0, to: "Ben1 benheadline1", after: 0 },
      ]),
    ).toEqual([["Ben1 benheadline1", "juno.ana←mira.ben"]]);
  });

  // witness: packages/shared/src/design/ops.ts |     if (!agent.whole || person.whole) return false; →     return false;
  it("DSG-WORDS-UNSEEN: An agent's write of the line's words whole that never saw a person's typing gives way to it, in every order of arrival, saved between or not, even where the agent's stamp is the later; the agent is told; breaks: Ana's “Ana3 anapara3” is gone under the agent's “Body Mira8”, and nobody is told", () => {
    const juno = "Body Juno7";
    expect(
      everyOrder(juno, [
        { seat: A, clock: 4, from: juno, to: "Ana3 anapara3" },
        { seat: "mira", clock: 4, from: juno, to: "Body Mira8", whole: true },
      ]),
    ).toEqual([["Ana3 anapara3", "mira←juno.ana"]]);
  });

  // witness: packages/shared/src/design/ops.ts |         [...other.added].some((word) => !saw.has(word)), →         true,
  it("DSG-WORDS-UNSEENTOLD: Where an agent's write of the line gives way to her typing, the agent is told, not the writer of the words she typed on: Juno's agent writes the line, Ana types on it, Mira's agent writes over Juno's words before it hears hers; breaks: Juno's agent is named instead, and as her own Mate's it is told nothing, so nobody is", () => {
    const juno = "Body Juno7";
    expect(
      everyOrder("Two rooms", [
        { seat: "juno", clock: 3, from: "Two rooms", to: juno, whole: true },
        { seat: A, clock: 4, from: juno, to: "Ana3 anapara3", after: 0 },
        { seat: "mira", clock: 4, from: juno, to: "Body Mira8", whole: true, after: 0 },
      ]),
    ).toEqual([["Ana3 anapara3", "mira←juno.ana"]]);
  });

  // witness: packages/shared/src/design/ops.ts |       for (const word of [...back.removed, ...back.added]) of.add(word); →       continue;
  it("DSG-WORDS-CHAIN: A word she types in several steps is one change from her first words to her last: an agent's write that saw one of them and not her last gives way to her last, the agent told; breaks: the line reads “t0x t0xxx”, a word she replaced herself back beside the one she ended on (breaker-fRhggg)", () => {
    // Her three typings live, the agent's write over what it saw of them (“t0xx”) saved.
    const typed = (clock: number, from: string, to: string): OpStep => ({
      seat: A,
      clock,
      file: FILE,
      ops: [{ op: "runs", id: H, from: [from], to: [to] }],
    });
    const hers = [typed(3, "h1", "t0x"), typed(4, "t0x", "t0xx"), typed(5, "t0xx", "t0xxx")];
    const write: OpStep = {
      seat: "mira",
      clock: 6,
      file: FILE,
      ops: [{ op: "text", id: H, from: "t0xx", to: "aw1 words" }],
    };
    const text = "<title>Home</title>\n<body>\n  <h1>aw1 words</h1>\n</body>\n";
    const project = new Map([[FILE, { text, ids: idsOf(text, "p0") }]]);
    const at = (seat: string) =>
      designOps({
        project,
        holds: new Map(),
        known: [write],
        seat,
        mine: seat === "juno" ? hers : [],
        theirs: seat === "juno" ? [] : hers,
      });
    const [juno, mira] = [at("juno"), at("mira")];
    expect([
      lineOf(juno.see.get(FILE)?.text),
      lineOf(mira.see.get(FILE)?.text),
      mira.lost.map((one) => `${one.step.seat}←${one.by?.seat ?? "?"}`),
    ]).toEqual(["t0xxx", "t0xxx", ["mira←juno.ana"]]);
  });

  // witness: packages/shared/src/design/ops.ts |           const last = chainOf(other).findLast((one) => one.saved || laid.has(one)) ?? other; →           const last = other;
  it("DSG-WORDS-TOLDLAST: Her word typed in steps that gives way to another's is told by the step she ended on: Ben, who read her first state, changes it after her last; breaks: the fold names her first step, followed by her own later one, so it tells nobody", () => {
    const typed = (clock: number, from: string, to: string, seat = A): OpStep => ({
      seat,
      clock,
      file: FILE,
      ops: [{ op: "runs", id: H, from: [from], to: [to] }],
    });
    const text = "<title>Home</title>\n<body>\n  <h1>t0xx</h1>\n</body>\n";
    const put = designOps({
      project: new Map([[FILE, { text, ids: idsOf(text, "p0") }]]),
      holds: new Map(),
      known: [typed(3, "h1", "t0x"), typed(4, "t0x", "t0xx")],
      seat: "juno",
      mine: [typed(5, "t0xx", "t0xxx")],
      theirs: [typed(6, "t0x", "bw1", B)],
    });
    expect([
      lineOf(put.see.get(FILE)?.text),
      put.lost.map((one) => `${one.step.seat}:${String(one.step.clock)}←${one.by?.seat ?? "?"}`),
    ]).toEqual(["bw1", ["juno.ana:5←mira.ben"]]);
  });

  // witness: packages/shared/src/design/ops.ts |               ...typedOn(step, op), →               ...[],
  it("DSG-WORDS-TYPEDON: A typing on words another's unsaved typing made waits for it: saved first, it would lay its words on a line without theirs, and a save is never laid again; breaks: Mira saves Ben's “bw1” over Ana's unsaved “t0x” as “bw1 h1”", () => {
    const text = "<title>Home</title>\n<body>\n  <h1>h1</h1>\n</body>\n";
    const hers: OpStep = {
      seat: A,
      clock: 3,
      file: FILE,
      ops: [{ op: "runs", id: H, from: ["h1"], to: ["t0x"] }],
    };
    const his: OpStep = {
      seat: B,
      clock: 6,
      file: FILE,
      ops: [{ op: "runs", id: H, from: ["t0x"], to: ["bw1"] }],
    };
    const put = designOps({
      project: new Map([[FILE, { text, ids: idsOf(text, "p0") }]]),
      holds: new Map(),
      known: [],
      seat: "mira",
      mine: [his],
      theirs: [hers],
    });
    expect([put.waiting, lineOf(put.save.get(FILE)?.text)]).toEqual([[his], "h1"]);
  });
});
