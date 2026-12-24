import { assert, describe, it } from "@effect/vitest";

import { designNow, type DesignHolds, type Step } from "./designSaves.ts";

const HOME = "home.html";
/** A page with one rectangle at `top`, and more of them by name. */
const page = (top: number, ...more: ReadonlyArray<string>) =>
  `<!doctype html>\n<html>\n<head>\n<title>Guestbook</title>\n</head>\n<body>\n  <main class="p-8">\n    <h1>Guestbook</h1>\n  </main>\n  <div class="absolute" style="left: 100px; top: ${String(top)}px" data-name="Card"></div>\n${more.map((name) => `  <div class="absolute rounded-full" data-name="${name}"></div>\n`).join("")}</body>\n</html>\n`;
const topOf = (text: string | undefined) => Number(/top: (\d+)px/u.exec(text ?? "")?.[1]);

const step = (before: string, after: string, clock: number, seat: string): Step => ({
  before,
  after,
  clock,
  seat,
});
const files = (...steps: ReadonlyArray<Step>) => new Map([[HOME, steps]]);
const NONE = new Map<string, ReadonlyArray<Step>>();

/** A save as HQ takes it: the project's file and what it holds of each seat. */
interface Project {
  readonly text: string;
  readonly holds: DesignHolds;
}
const saved = (
  project: Project,
  seat: string,
  mine: ReadonlyArray<Step>,
  theirs: ReadonlyArray<Step>,
) => {
  const put = designNow({
    project: new Map([[HOME, project.text]]),
    holds: project.holds,
    mine: files(...mine),
    theirs: files(...theirs),
  });
  const holds = new Map(project.holds);
  const top = Math.max(...mine.map(({ clock }) => clock), holds.get(seat)?.get(HOME) ?? -Infinity);
  holds.set(seat, new Map([[HOME, top]]));
  return { text: put.save.get(HOME)!, holds };
};
/** What a person at a seat sees once the project stands so. */
const seen = (project: Project, mine: ReadonlyArray<Step>, theirs: ReadonlyArray<Step>) =>
  designNow({
    project: new Map([[HOME, project.text]]),
    holds: project.holds,
    mine: files(...mine),
    theirs: files(...theirs),
  }).see.get(HOME);

describe("a design's save, put together of the project and the steps not saved yet", () => {
  // witness: apps/server/src/zerops/design/designSaves.ts | a.clock > b.clock || (a.clock === b.clock && a.seat > b.seat); → a.clock > b.clock || a.clock === b.clock;
  it("DG-SAVEUNSEEN: Two presses on the same value made without seeing each other end as one value everywhere, whichever saves first and whether or not either's live step arrived; breaks: two people look at two pages and neither knows", () => {
    const start: Project = { text: page(40), holds: new Map() };
    const ana = step(page(40), page(50), 5, "opal");
    const ben = step(page(40), page(60), 5, "wade");
    for (const [first, second] of [
      [
        ["opal", ana],
        ["wade", ben],
      ],
      [
        ["wade", ben],
        ["opal", ana],
      ],
    ] as const)
      for (const arrived of [true, false]) {
        const other = (one: Step) => (arrived ? [one === ana ? ben : ana] : []);
        const one = saved(start, first[0], [first[1]], other(first[1]));
        const both = saved(one, second[0], [second[1]], other(second[1]));
        const everywhere = [
          topOf(both.text),
          topOf(seen(both, [], [])),
          topOf(seen(both, [ana], arrived ? [ben] : [])),
          topOf(seen(both, [ben], arrived ? [ana] : [])),
        ];
        assert.deepStrictEqual(
          everywhere,
          [60, 60, 60, 60],
          `${first[0]} first, live ${String(arrived)}`,
        );
      }
  });

  // witness: apps/server/src/zerops/design/designSaves.ts | const newer = (step: Step) => (later(step, stamp) ? "step" : "file"); → const newer = (_: Step) => "step" as const;
  it("DG-SAVERUN: A run of presses saved late against one press saved meanwhile: the press made after seeing the whole run stands, one made after seeing a part of it gives way to the run's later presses; breaks: an old unsaved run puts a value back that somebody changed after seeing it", () => {
    const run = Array.from({ length: 10 }, (_, at) =>
      step(page(40 + at * 10), page(50 + at * 10), at + 1, "opal"),
    );
    // Ben saw the fourth press, or all ten, and pressed once.
    for (const [clock, wins] of [
      [5, 140],
      [11, 999],
    ] as const) {
      const ben = saved(
        { text: page(40), holds: new Map() },
        "wade",
        [step(page(80 + (clock === 11 ? 60 : 0)), page(999), clock, "wade")],
        [],
      );
      const ana = saved(ben, "opal", run, []);
      assert.strictEqual(topOf(ana.text), wins);
      assert.strictEqual(topOf(seen(ana, [], [])), wins);
    }
  });

  // witness: apps/server/src/zerops/design/designSaves.ts | (input.holds.get(step.seat)?.get(file) ?? -Infinity) >= step.clock; → false;
  it("DG-SAVEONCE: A step the project's saves hold already is never put in again, also after a save that went through and was not marked as done, and also where the thing it made was changed since; breaks: a shape tried again after a failed save stands twice", () => {
    const made = step(page(40), page(40, "Ellipse"), 3, "opal");
    const changed = page(40, "Ellipse").replace("rounded-full", "rounded-full bg-red-500");
    const project: Project = { text: changed, holds: new Map([["opal", new Map([[HOME, 3]])]]) };
    const put = designNow({
      project: new Map([[HOME, project.text]]),
      holds: project.holds,
      mine: files(made),
      theirs: NONE,
    });
    assert.strictEqual(put.save.get(HOME), changed);
    assert.strictEqual(put.see.get(HOME), changed);
    assert.strictEqual(put.mine.size, 0);
  });

  // witness: packages/shared/src/design/steps.ts | if (after === null) return { text: null, lost: [] }; → if (after === null) return { text: now, lost: [] };
  it("DG-SAVEDELETE: A page deleted after seeing a colleague's unsaved change to it stays deleted for everyone, whichever saves first, and the colleague whose change went with it is told; breaks: a deleted page comes back and nobody is told", () => {
    const PLANS = "plans.html";
    const plans = page(10, "p1", "p2");
    const recoloured = plans.replace('data-name="p1"', 'data-name="p1" style="color: red"');
    const home = page(20, "h3");
    const recolour = step(plans, recoloured, 1, "juno");
    const deletePage: Step = { before: recoloured, after: null, clock: 2, seat: "mira" };
    const deleteH3 = step(home, page(20), 3, "juno");
    const project = new Map([
      [PLANS, plans],
      [HOME, home],
    ]);
    const mira = designNow({
      project,
      holds: new Map(),
      mine: new Map([[PLANS, [deletePage]]]),
      theirs: new Map([
        [PLANS, [recolour]],
        [HOME, [deleteH3]],
      ]),
    });
    assert.isFalse(mira.save.has(PLANS));
    assert.isFalse(mira.see.has(PLANS));
    const juno = designNow({
      project: mira.save,
      holds: new Map([["mira", new Map([[PLANS, 2]])]]),
      mine: new Map([
        [PLANS, [recolour]],
        [HOME, [deleteH3]],
      ]),
      theirs: new Map([[PLANS, [deletePage]]]),
    });
    assert.isFalse(juno.save.has(PLANS));
    assert.strictEqual(juno.save.get(HOME), page(20));
    assert.deepStrictEqual(
      juno.lost.map(({ file, removal }) => [file, removal]),
      [[PLANS, true]],
    );
  });

  // witness: apps/server/src/zerops/design/designSaves.ts | if (put.made || [...before.values()].some((one) => standsOn(name, step, one))) from = one.at; → if (put.made) from = one.at;
  it("DG-SAVEWAITS: A step on something another made and has not saved waits for their save, and goes with nothing of theirs; where their thing goes unsaved, mine on it has no place and is told; breaks: a page deleted under a colleague's unsaved page comes back, or their unsaved drawing is saved as mine", () => {
    const S6 = "s6.html";
    const made = { before: null, after: page(10), clock: 1, seat: "juno" };
    const deleted = { before: page(10), after: null, clock: 2, seat: "mira" };
    const waits = designNow({
      project: new Map([[HOME, page(40)]]),
      holds: new Map(),
      mine: new Map([[S6, [deleted]]]),
      theirs: new Map([[S6, [made]]]),
    });
    assert.deepStrictEqual(
      [waits.save.has(S6), waits.see.has(S6), waits.waiting.get(S6)],
      [false, false, 0],
    );
    // Juno saved the page: the deletion goes now.
    const after = designNow({
      project: new Map([
        [HOME, page(40)],
        [S6, page(10)],
      ]),
      holds: new Map([["juno", new Map([[S6, 1]])]]),
      mine: new Map([[S6, [deleted]]]),
      theirs: new Map([[S6, [made]]]),
    });
    assert.deepStrictEqual([after.save.has(S6), after.waiting.size], [false, 0]);
    // Fern's k10, never saved: Ana deleted it and put it back; neither goes with her save.
    const k10 = step(page(40), page(40, "k10"), 1, "hull");
    const del = step(page(40, "k10"), page(40), 2, "juno");
    const back = step(page(40), page(40, "k10"), 3, "juno");
    const gone = designNow({
      project: new Map([[HOME, page(40)]]),
      holds: new Map(),
      mine: files(del, back),
      theirs: NONE,
      dropped: files(k10),
    });
    assert.strictEqual(gone.save.get(HOME), page(40));
    assert.strictEqual(gone.mine.size, 0);
    assert.strictEqual(gone.lost.length, 2);
  });
});
