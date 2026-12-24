import { assert, describe, it } from "@effect/vitest";
import { applyOps, idsOf } from "@t3tools/shared/design/ops";

import { readSave, saveMessage } from "./designSave.ts";
import { putTogether, resolvedNames, takeSave } from "./designSteps.ts";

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

  // witness: apps/server/src/zerops/design/designSteps.ts | return named(put.ids, (id) => id.startsWith(`s:${seat}:0:`)); → return named(put.ids, () => true);
  it("DG-SAVECARRY: A commit that names no ids keeps the names of what it holds again and names only what it made, by its own commit, so an op on the way still finds its element; one Mate that read it first there names it so too, and finds what another calls it by the commit that name gives; breaks: somebody's git commit between two saves loses every change on its way", () => {
    const first = page("one");
    const named = takeSave({
      project: new Map(),
      save: { sha: K1, changed: new Map([[HOME, first]]) },
      steps: [],
      log: [],
      clock: 1,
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
});
