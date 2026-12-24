import { assert, describe, it } from "@effect/vitest";
import { applyOps, fileNow, idsOf } from "@t3tools/shared/design/ops";

import { heardSteps } from "./designLive.ts";
import { readSave, saveMessage } from "./designSave.ts";
import { namedApart, putTogether, resolvedNames, takeSave } from "./designSteps.ts";

const HOME = "home.html";
const page = (...cards: ReadonlyArray<string>) =>
  `<!doctype html>\n<html>\n<body>\n  <h1>Guestbook</h1>\n${cards.map((card) => `  <div class="card">${card}</div>\n`).join("")}</body>\n</html>\n`;
const K1 = "1".repeat(40);
const K2 = "2".repeat(40);
const K3 = "3".repeat(40);

describe("a design's steps and saves, as ops on element ids", () => {
  // witness: apps/server/src/zerops/design/designSteps.ts | const late = (one: Theirs) => lastAt.get(key(one.step))! + input.within <= input.now; → const late = (one: Theirs) => one.at + input.within <= input.now;
  it("DG-OPSLATE: Another Mate's live steps in a file go back here together once its own save has not followed the last of them in time, and not before; breaks: a colleague's first shapes vanish while they still draw", () => {
    const text = page("one");
    const ids = idsOf(text, K1);
    const card = [...ids.values()][1]!;
    const by = { kind: "person" as const, id: "u-ben", name: "Ben" };
    const theirs = [1_000, 30_000].map((at, n) => ({
      step: {
        seat: "mira",
        clock: n + 1,
        file: HOME,
        ops: [
          { op: "class" as const, id: card, name: `shade-${String(n)}`, to: true, from: false },
        ],
      },
      at,
      from: "mira\nrun\nshop",
      by,
    }));
    const at = (now: number) =>
      putTogether({
        seat: "juno",
        project: new Map([[HOME, { text, ids }]]),
        mine: [],
        theirs,
        log: [],
        now,
        within: 45_000,
        theme: null,
        gone: new Map(),
      });
    assert.strictEqual(at(50_000).dropped.length, 0);
    assert.match(at(50_000).see.get(HOME)!.text, /shade-0 shade-1/u);
    assert.strictEqual(at(80_000).dropped.length, 2);
    assert.strictEqual(at(80_000).see.get(HOME)!.text, text);
  });

  // witness: apps/server/src/zerops/design/designSave.ts | for (let n = Number(read[3]); n <= Number(read[4] ?? read[3]); n++) → for (let n = Number(read[3]); n < Number(read[4] ?? read[3]); n++)
  it("DG-SAVEIDS: A save names the ids of every page it changes, whole and in order, and reads them back as written, in runs; breaks: a Mate that missed a frame calls a shape otherwise and a colleague's later change to it is lost there", () => {
    const ids = [
      `c:${K1}:0`,
      `c:${K1}:1`,
      `c:${K1}:2`,
      "s:juno.k3f9:41:0",
      "s:juno.k3f9:41:1",
      `c:${K1}:3`,
      "s:juno:7:0",
    ];
    const message = saveMessage({
      design: "Shop",
      screens: ["Home"],
      record: { by: [], files: [HOME], mate: "juno", ids: { [HOME]: ids } },
    });
    assert.deepStrictEqual(readSave(message).ids, { [HOME]: ids });
  });

  // witness: apps/server/src/zerops/design/designSteps.ts | theme: themeBefore, → theme: null,
  it("DG-SAVETHEME: Another Mate's save is read here with the theme its fold wrote it with, so the steps it holds explain it and nothing is logged beside them; breaks: an undo of a colleague's padding leaves it set, beaten by a step nobody made", () => {
    const theme = "@theme {\n  --spacing: 0.5rem;\n  --text-huge: 4rem;\n}\n";
    const text = `<!doctype html>\n<html>\n<body>\n  <div class="text-huge p-2">Hi</div>\n</body>\n</html>\n`;
    const ids = idsOf(text, K1);
    const step = {
      seat: "jade.b",
      clock: 5,
      file: HOME,
      ops: [
        { op: "style" as const, id: ids.get(0)!, prop: "padding", to: "32px", from: "8px" },
        { op: "style" as const, id: ids.get(0)!, prop: "font-size", to: "20px", from: "64px" },
      ],
    };
    const saved = fileNow(HOME, { text, ids }, [step], { theme }).file!;
    const read = takeSave({
      project: new Map([
        [HOME, { text, ids }],
        ["theme.css", { text: theme, ids: new Map() }],
      ]),
      save: {
        sha: K2,
        mate: "jade",
        holds: { "jade.b": { [HOME]: 5 } },
        changed: new Map([[HOME, saved.text]]),
      },
      steps: [step],
      log: [],
      clock: 6,
      gone: new Map(),
    });
    assert.deepStrictEqual(read.logged, [step]);
  });

  // witness: apps/server/src/zerops/design/designSteps.ts | return named(put.ids, (id) => id.startsWith(`s:${seat}:0:`)); → return named(put.ids, () => true);
  it("DG-SAVECARRY: A commit that names no ids keeps the names of what it holds again and names only what it made, by its own commit, so an op on the way still finds its element; one Mate that read it first there names it so too, and finds what another calls it by the commit that name gives; breaks: somebody's git commit between two saves loses every change on its way", () => {
    const first = page("one");
    const named = takeSave({
      project: new Map(),
      save: { sha: K1, changed: new Map([[HOME, first]]) },
      steps: [],
      log: [],
      clock: 1,
      gone: new Map(),
    }).project;
    const card = [...named.get(HOME)!.ids.values()][1]!;
    // Somebody's git adds a card and names nothing.
    const second = page("one", "two");
    const carried = takeSave({
      project: named,
      save: { sha: K2, changed: new Map([[HOME, second]]) },
      steps: [],
      log: [],
      clock: 2,
      gone: new Map(),
    }).project.get(HOME)!;
    assert.deepStrictEqual([...carried.ids.values()], [`c:${K1}:0`, card, `c:${K2}:2`]);
    const recolour = [{ op: "class" as const, id: card, name: "red", to: true, from: false }];
    assert.match(applyOps(HOME, second, carried.ids, recolour).text, /class="card red">one/u);
    // Mira reads the design first at the third commit: she names its elements by it, and finds
    // what is `c:<first>:1` elsewhere as her own.
    const third = page("one", "two", "three");
    const mira = { text: third, ids: idsOf(third, K3) };
    const names = resolvedNames(HOME, mira, new Map([[K1, first]]));
    assert.strictEqual(names.get(card), `c:${K3}:1`);
  });

  // witness: apps/server/src/zerops/design/designSteps.ts | .some((one) => one.step.file === step.file && one.step.ops.some((op) => op.op === "drop")); → .some((one) => one.step.file === step.file && one.step.ops.some((op) => op.op === "make"));
  it("DG-NAMEAPART: A page made here under a name another's save took meanwhile goes, with every step on it, to a free name, so both pages stand; one taken away here first and made again keeps its name; breaks: two people add a page at once and one of them is lost", () => {
    const text = page("one");
    const project = new Map([["page-2.html", { text, ids: idsOf(text, K1) }]]);
    const step = (clock: number, file: string, op: "make" | "drop" | "class") => ({
      step: {
        seat: "juno.k3f9",
        clock,
        file,
        ops: [
          op === "make"
            ? { op, file, text: page("mine") }
            : op === "drop"
              ? { op, file, was: text }
              : { op, id: "s:juno.k3f9:4:1", name: "red", to: true, from: false },
        ],
      },
    });
    const made = namedApart(
      project,
      [step(4, "page-2.html", "make"), step(5, "page-2.html", "class")],
      new Set(["page-2.html", "page-3.html"]),
    );
    assert.deepStrictEqual(made.renamed, new Map([["page-2.html", "page-4.html"]]));
    assert.deepStrictEqual(
      made.mine.map(({ step }) => step.file),
      ["page-4.html", "page-4.html"],
    );
    const again = namedApart(
      project,
      [step(4, "page-2.html", "drop"), step(5, "page-2.html", "make")],
      new Set(["page-2.html"]),
    );
    assert.strictEqual(again.renamed.size, 0);
  });
  // witness: apps/server/src/zerops/design/designLive.ts | ? [{ seat, clock, file, ops }] → ? [{ seat: change.mate, clock, file, ops }]
  it("DG-HEARDSTEPS: A step heard live keeps the seat and counter its canvas made it with: a change here on a card another canvas made and its Mate has not saved waits for that save, and an undo heard live takes the card back here; breaks: a save drops a change on a colleague's new card while it says it holds it, and their undo stands undone here", () => {
    const text = page("one");
    const ids = idsOf(text, K1);
    const card = [...ids.values()][1]!;
    const ben = { kind: "person" as const, id: "u-ben", name: "Ben" };
    const heard = (clock: number, ops: Parameters<typeof applyOps>[3]) =>
      heardSteps({ mate: "jade" }, HOME, [{ seat: "jade.b", clock, ops }]).map((step) => ({
        step,
        at: 1_000,
        from: "jade\nrun\nshop",
        by: ben,
      }));
    const made = `s:jade.b:41:0`;
    const insert = heard(41, [
      { op: "insert", id: made, parent: "body", after: card, html: '<div class="card">two</div>' },
    ]);
    const mine = [
      {
        step: {
          seat: "juno.a",
          clock: 42,
          file: HOME,
          ops: [{ op: "class" as const, id: made, name: "red", to: true, from: false }],
        },
      },
    ];
    const at = (theirs: typeof insert) =>
      putTogether({
        seat: "juno",
        project: new Map([[HOME, { text, ids }]]),
        mine,
        theirs,
        log: [],
        now: 2_000,
        within: 45_000,
        theme: null,
        gone: new Map(),
      });
    const waits = at(insert);
    assert.strictEqual(waits.ready.length, 0);
    assert.strictEqual(waits.save.get(HOME)!.text, text);
    assert.match(waits.see.get(HOME)!.text, /class="card red">two/u);
    const undone = at([
      ...insert,
      ...heard(43, [{ op: "undo", of: { seat: "jade.b", clock: 41 } }]),
    ]);
    assert.notMatch(undone.see.get(HOME)!.text, /two/u);
  });
});
