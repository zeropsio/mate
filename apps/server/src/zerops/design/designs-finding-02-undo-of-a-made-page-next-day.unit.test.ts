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
const words = s(B, 2, P, { op: "text", id: "s:juno.ana:1:0", from: "New", to: "Ben's words" });
const homeWords = s(A, 4, HOME, { op: "text", id: "c:p0:0", from: "Home", to: "Hello" });
const run = (aged: boolean, who: string, mate: string, withOther = true) => {
  let r = saves(start(), "juno", [make], 1000);
  r = saves(r, "mira", [words], 2000);
  const back = sent(r, undo(A, 3, P, 1));
  // Another page changed too, so a save carries the undo.
  r = saves(r, "juno", withOther ? [back.step, homeWords] : [back.step], 3000);
  const kept = r.project.has(P);
  if (aged) {
    const pruned = prunedLog({ ...EMPTY_RECORD, mine: r.mine, theirs: r.theirs, log: r.log } as never, 3000 + 2 * DAY);
    r = { ...r, log: pruned.log };
  }
  const title = s(who, 10, P, { op: "insert", id: `s:${who}:10:0`, parent: "body", after: null, html: "<h2>Title</h2>" });
  r = saves(r, mate, [title], 3000 + 2 * DAY);
  const withTitle = r.project.get(P)?.text.includes("Title") ?? false;
  const undone = sent(r, undo(who, 11, P, 10));
  const put = shownWith(r, mate, undone.step);
  const after = saves(r, mate, [undone.step], 4000 + 2 * DAY);
  const redo = shownWith(after, mate, undo(who, 12, P, 11));
  return { logOnPage: r.log.filter((l) => l.step.file === P).map((l) => l.step.clock).join(","), toldAna: back.told.length, kept, withTitle,
    see: put.see.get(P)?.text.includes("Ben's words") ?? "gone", save: put.save.has(P), told: undone.told.length + put.lost.length,
    projectAfter: after.project.has(P), redo: redo.see.get(P)?.text.includes("Ben's words") ?? "gone" };
};
for (const [who, mate] of [["juno.ana", "juno"], ["mira.ben", "mira"], ["kilo.cyn", "kilo"]] as const)
  it("row 02 next day, " + who + " adds a title and takes it back: Ben's page stays", () => {
    expect(run(true, who, mate)).toMatchObject({ kept: true, withTitle: true, see: true, save: true, projectAfter: true });
  });
it("row 02 control, same day: stays", () => {
  expect(run(false, "juno.ana", "juno")).toMatchObject({ kept: true, withTitle: true, see: true, save: true, projectAfter: true });
});
it("row 02 the undo alone (no other page changed): stays", () => {
  expect(run(true, "juno.ana", "juno", false)).toMatchObject({ kept: true, withTitle: true, see: true, save: true, projectAfter: true });
});

it("row 02 the agent adds a title and Ana's own edit that stands keeps the page (control)", () => {
  let r = saves(start(), "juno", [make], 1000);
  r = saves(r, "mira", [words], 2000);
  r = saves(r, "juno", [sent(r, undo(A, 3, P, 1)).step, homeWords], 3000);
  r = { ...r, log: prunedLog({ ...EMPTY_RECORD, log: r.log } as never, 3000 + 2 * DAY).log };
  r = saves(r, "juno", [s(A, 10, P, { op: "attr", id: "s:juno.ana:1:0", name: "title", to: "x", from: null })], 3000 + 2 * DAY);
  expect(r.project.get(P)?.text).toContain("Ben's words");
  // A look taken back: no insert, an ordinary colour tried and undone.
  const put = shownWith(r, "juno", sent(r, undo(A, 11, P, 10)).step);
  expect(put.see.get(P)?.text ?? "gone").toContain("Ben's words");
});
