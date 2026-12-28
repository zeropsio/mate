import { it, expect } from "vite-plus/test";
import type { DesignBy } from "@t3tools/contracts";
import { fileNow, fileOps, type IdText, idsOf, madeIds, type Op, type OpStep } from "@t3tools/shared/design/ops";
import { addFontFace } from "@t3tools/shared/design/fonts";
import { type Standing, withSave } from "./designOneSave.ts";
import { idListOf, laidOf, prunedLog, EMPTY_RECORD, type Mine } from "./designRecord.ts";
import { packSteps, saveMessage } from "./designSave.ts";
import { putTogether, undoneAgain, lostNotes } from "./designSteps.ts";

const P = "s9.html";
const HOME = "home.html";
const DAY = 24 * 60 * 60_000;
const ana: DesignBy = { kind: "person", id: "u-ana", name: "Ana", mate: "juno" };
const ben: DesignBy = { kind: "person", id: "u-ben", name: "Ben", mate: "mira" };
const page = (...body: string[]) =>
  `<!doctype html>\n<html>\n<body>\n${body.map((b) => "  " + b).join("\n")}\n</body>\n</html>\n`;
const homeText = page("<h1>Home</h1>");
const by = (step: OpStep) => (step.seat.startsWith("juno") ? ana : ben);
const mine = (...steps: OpStep[]): Mine[] => steps.map((step) => ({ step, by: by(step) }));
const start = (): Standing => ({
  project: new Map([
    [HOME, { text: homeText, ids: idsOf(homeText, "p0") }],
    ["theme.css", { text: THEME, ids: new Map() }],
  ]),
  mine: [], theirs: [], log: [], clock: 0,
});
const THEME = "@theme {\n  --color-brand: #111111;\n}\n";
const putAt = (of: Standing, seat: string, now = 1000) =>
  putTogether({ seat, project: of.project, mine: of.mine, theirs: of.theirs, log: laidOf(of.log), now, within: 45_000 });
let n = 0;
/** What Mate `seat` with `steps` of its own saves, taken in by it: the record after. */
const saves = (of: Standing, seat: string, steps: OpStep[], now: number): Standing => {
  const with_ = { ...of, mine: [...of.mine, ...mine(...steps)], clock: Math.max(of.clock, ...steps.map((s) => s.clock)) };
  const { ready, save } = putAt(with_, seat, now);
  const changed = new Map<string, string | null>();
  for (const f of new Set([...save.keys(), ...of.project.keys()])) {
    const [a, b] = [of.project.get(f)?.text ?? null, save.get(f)?.text ?? null];
    if (a !== b) changed.set(f, b);
  }
  if (changed.size === 0) return with_;
  const holds: Record<string, Record<string, number>> = {};
  for (const { step } of ready) (holds[step.seat] ??= {})[step.file] = step.clock;
  const message = saveMessage({ design: "Shop", name: "shop", screens: [], record: {
    by: [ana], files: [...changed.keys()], mate: seat, steps: packSteps(ready), holds,
    ids: Object.fromEntries([...changed].flatMap(([f, t]) => t === null || !f.endsWith(".html") ? [] : [[f, idListOf(save.get(f)!.ids)]])),
  } });
  const next = withSave(with_, { sha: String(++n).padStart(40, "a"), message, changed }, { now, pastAt: now });
  expect(next.unlike).toEqual([]);
  return next;
};
const sent = (of: Standing, step: OpStep) => {
  const known = [...laidOf(of.log), ...of.mine.map((m) => m.step)];
  const now = fileNow(step.file, of.project.get(step.file) ?? null, known.filter((s) => s.file === step.file), {
    holds: (s) => laidOf(of.log).includes(s) }).file;
  return undoneAgain(step, known, of.project.get(step.file) ?? null);
};
const s = (seat: string, clock: number, file: string, ...ops: Op[]): OpStep => ({ seat, clock, file, ops });
const undo = (seat: string, clock: number, file: string, of: number): OpStep =>
  s(seat, clock, file, { op: "undo", of: { seat, clock: of } });
const shownWith = (of: Standing, seat: string, step: OpStep) => putAt({ ...of, mine: [...of.mine, ...mine(step)] }, seat);

const A = "juno.ana", B = "mira.ben";
const make = s(A, 1, P, { op: "make", file: P, text: page("<h1>New</h1>") });
const box = s(A, 2, P, { op: "insert", id: "s:juno.ana:2:0", parent: "body", after: null, html: '<div class="p-4">Box</div>' });
const looks: Record<string, Op> = {
  attr: { op: "attr", id: "s:juno.ana:2:0", name: "title", to: "b", from: null },
  class: { op: "class", id: "s:juno.ana:2:0", name: "underline", to: true, from: false },
  style: { op: "style", id: "s:juno.ana:2:0", prop: "color", to: "red", from: null, add: ["text-red-500"], drop: [] },
  words: { op: "text", id: "s:juno.ana:2:0", from: "Box", to: "Ben" },
  madeAttr: { op: "attr", id: "s:juno.ana:1:0", name: "title", to: "b", from: null },
};
for (const [name, op] of Object.entries(looks))
  it("row 01 " + name + ": Ana's undo of her page keeps the page Ben worked on", () => {
    let r = saves(start(), "juno", [make, box], 1000);
    r = saves(r, "mira", [s(B, 3, P, op)], 2000);
    const boxBack = sent(r, undo(A, 4, P, 2));
    const back = sent(r, undo(A, 5, P, 1));
    const put = shownWith(r, "juno", back.step);
    const full = fileNow(P, null, [make, box, s(B, 3, P, op), back.step]).file;
    // Next: she saves it, then anybody draws on.
    const after = saves(r, "juno", [back.step], 3000);
    expect({ boxUndoOps: boxBack.step.ops.length, boxTold: boxBack.told.length, toldAna: back.told.length,
      full: full !== null, see: put.see.has(P), save: put.save.has(P), lost: put.lost.length, projectAfterSave: after.project.has(P) })
      .toMatchObject({ toldAna: 1, full: true, see: true, save: true, lost: expect.any(Number), projectAfterSave: true });
  });
it("row 01 back: redo after the loss was saved gives the page back with Ben's work", () => {
  let r = saves(start(), "juno", [make, box], 1000);
  r = saves(r, "mira", [s(B, 3, P, looks.attr!)], 2000);
  r = saves(r, "juno", [sent(r, undo(A, 5, P, 1)).step], 3000);
  const redo = shownWith(r, "juno", undo(A, 6, P, 5));
  expect({ gone: !r.project.has(P), redo: redo.see.get(P)?.text.includes('title="b"') }).toEqual({ gone: false, redo: true });
});

it("row 01 the two undos as Ana's canvas sends them, each made again by her Mate as it does, whoever's fold", () => {
  let r = saves(start(), "juno", [make, box], 1000);
  r = saves(r, "mira", [s(B, 3, P, looks.style!)], 2000);
  const one = sent(r, undo(A, 4, P, 2));
  const r2 = { ...r, mine: mine(one.step) };
  const two = sent(r2, undo(A, 5, P, 1));
  const put = shownWith(r2, "juno", two.step);
  const atBen = putAt({ ...r, theirs: [one.step, two.step].map((step) => ({ step, at: 3000, from: "x", by: ana })) as never }, "mira", 3000);
  // The same while Ben's colour is not saved yet: it is kept.
  let live = saves(start(), "juno", [make, box], 1000);
  const unsaved = putAt({ ...live, mine: mine(one.step, two.step), theirs: [{ step: s(B, 3, P, looks.style!), at: 3000, from: "x", by: ben }] as never }, "juno", 3000);
  expect({ first: one.step.ops, second: two.step.ops, told: [one.told.length, two.told.length], anaSees: put.see.has(P), saved: put.save.has(P), benSees: atBen.see.has(P), whileUnsaved: unsaved.see.has(P) })
    .toEqual({ first: [], second: [{ op: "undo", of: { seat: A, clock: 1 } }], told: [1, 1], anaSees: true, saved: true, benSees: true, whileUnsaved: true });
});
