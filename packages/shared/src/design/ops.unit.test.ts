import { describe, expect, it } from "vite-plus/test";

import { designOps, diffOps, fileNow, idsOf, pageNow, type Op, type OpStep } from "./ops.ts";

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

  it("OPS-UNDOWITHOUT: An undo sets each value back to what stands without its step: the latest other op on it, whoever made it, else what stood before; breaks: Ben's undo of his move puts Ana's move, made at the same time, back to the start", () => {
    const ana = move("juno", 2, "top: 469px", "top: 200px");
    const ben = move("mira", 2, "top: 300px", "top: 200px");
    expect(tops(pageNow(FILE, start, [ana, ben]).text)).toEqual([300]);
    const undo = step("mira", 3, { op: "undo", of: { seat: "mira", clock: 2 } });
    expect(tops(pageNow(FILE, start, [ana, ben, undo]).text)).toEqual([469]);
    const alone = step("juno", 3, { op: "undo", of: { seat: "juno", clock: 2 } });
    expect(tops(pageNow(FILE, start, [ana, alone]).text)).toEqual([200]);
  });

  it("OPS-REDO: Redo is an undo of the undo: the step stands again, and undoing the redo takes it back again; breaks: a redone move stays taken back because the first undo still counts", () => {
    const ana = move("juno", 2, "top: 469px", "top: 200px");
    const undo = step("juno", 3, { op: "undo", of: { seat: "juno", clock: 2 } });
    const redo = step("juno", 4, { op: "undo", of: { seat: "juno", clock: 3 } });
    const again = step("juno", 5, { op: "undo", of: { seat: "juno", clock: 4 } });
    expect(tops(pageNow(FILE, start, [redo, ana, undo]).text)).toEqual([469]);
    expect(tops(pageNow(FILE, start, [again, ana, undo, redo]).text)).toEqual([200]);
  });

  it("OPS-PERVALUE: The order decides each value by its own op, equal counters by the seat, whatever the file already holds; breaks: a later colour gives way because the other's save also holds a later size", () => {
    const ana = move("juno", 2, "top: 469px", "top: 200px");
    const ben = move("mira", 2, "top: 300px", "top: 200px");
    // Juno's save already holds Ana's move: Ben's, equal and of the later seat, still stands.
    const saved = { text: pageNow(FILE, start, [ana]).text, ids: start.ids };
    expect(tops(pageNow(FILE, saved, [ana, ben]).text)).toEqual([300]);
    expect(tops(pageNow(FILE, start, [ben, ana]).text)).toEqual([300]);
  });

  it("OPS-UNDOADDED: Undoing an addition takes away exactly what that step added, never another's put beside it at the same moment; two put after one neighbour stand in the same order on every base; breaks: my undo takes away a colleague's shape", () => {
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

  it("OPS-DELETE: A deleted element stays deleted against a change made on it, which is lost; the deletion taken back brings it back with its ids, and the change that waited on them finds its place again; breaks: an undone delete comes back as a new element that others' changes no longer find", () => {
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

  it("OPS-WAITS: My step with an op on an element another seat made in a step the project does not hold waits whole, with every later step of mine in that file, and still shows; once their save holds it, mine goes; if theirs is taken out unsaved, my op is lost and told; breaks: a save counts a later step of mine as held while an earlier one still waits, and it is never saved", () => {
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
    // A later step of mine in that file waits behind it, never saved ahead of it.
    const later = step("mira", 6, { op: "attr", id: "c:p0:1", name: "title", to: "x", from: null });
    const behind = designOps({
      project: new Map([[FILE, start]]),
      holds: new Map(),
      known: [],
      seat: "mira",
      mine: [later, ben],
      theirs: [ana],
    });
    expect(behind.waiting.map(({ clock }) => clock)).toEqual([5, 6]);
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

  it("OPS-FILES: A page made, taken back, dropped against a change on it, a theme token and a place in design.json each go by the same order, the latest standing per value; breaks: a page deleted under a colleague's change comes back, or two people's places of two screens overwrite each other", () => {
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

  it("OPS-OUTSIDE: A page written anew from an old copy is diffed once against that copy: what it changed goes on, what a person drew since stands; diffed and put back on its own copy it gives the page as written; breaks: an agent's rewrite takes away what a person drew meanwhile", () => {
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
});
