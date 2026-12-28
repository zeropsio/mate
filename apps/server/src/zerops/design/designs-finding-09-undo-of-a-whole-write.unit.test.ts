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

const T = "theme.css";
const face = (t: string) => addFontFace(t, { family: "Inter", weight: "400", style: "normal", file: "assets/inter.woff2" } as never);
const wrote = (seat: string, clock: number, before: string, after: string) => s(seat, clock, T, ...fileOps(T, { text: before, ids: new Map() }, after, { seat, clock }));
it("row 07 a font added to the theme and taken back before the save goes", () => {
  const add = wrote("juno.ana", 1, THEME, face(THEME));
  const r = { ...start(), mine: mine(add, undo("juno.ana", 2, T, 1)) };
  expect({ ops: add.ops.map((o) => o.op), face: putAt(r, "juno").see.get(T)!.text.includes("@font-face") }).toEqual({ ops: ["whole"], face: false });
});
it("row 07 the same taken back after the save goes too", () => {
  const add = wrote("juno.ana", 1, THEME, face(THEME));
  const r = saves(start(), "juno", [add], 1000);
  const back = sent(r, undo("juno.ana", 2, T, 1));
  const put = shownWith(r, "juno", back.step);
  expect({ saved: r.project.get(T)!.text.includes("@font-face"), undoOps: back.step.ops.length, told: back.told.length + put.lost.length, face: put.see.get(T)!.text.includes("@font-face") })
    .toEqual({ saved: true, undoOps: 1, told: 0, face: false });
});
it("row 07 a font taken out and that taken back after the save: the font is back", () => {
  const one = face(THEME);
  let r = saves({ ...start(), project: new Map([[T, { text: one, ids: new Map() }]]) }, "juno", [wrote("juno.ana", 1, one, THEME)], 1000);
  const put = shownWith(r, "juno", sent(r, undo("juno.ana", 2, T, 1)).step);
  expect({ saved: r.project.get(T)!.text.includes("@font-face"), back: put.see.get(T)!.text.includes("@font-face") }).toEqual({ saved: false, back: true });
});
it("row 07 a second Mate reads the save and sees the undo live", () => {
  const add = wrote("juno.ana", 1, THEME, face(THEME));
  const r = saves(start(), "juno", [add], 1000);
  const u = undo("juno.ana", 2, T, 1);
  const put = putAt({ ...r, theirs: [{ step: u, at: 1000, from: "x", by: ana }] as never }, "mira", 1000);
  expect(put.see.get(T)!.text.includes("@font-face")).toBe(false);
});
it("row 07 taking back a colour's value after the save works (control)", () => {
  const add = wrote("juno.ana", 1, THEME, THEME.replace("#111111", "#222222"));
  const r = saves(start(), "juno", [add], 1000);
  const put = shownWith(r, "juno", undo("juno.ana", 2, T, 1));
  expect({ ops: add.ops.map((o) => o.op), text: put.see.get(T)!.text }).toEqual({ ops: ["token"], text: THEME });
});

import { addTheme, removeTheme, renameToken, setToken } from "@t3tools/shared/design/tokens";
import { removeFontFamily } from "@t3tools/shared/design/fonts";
const DARK = THEME + '\n[data-theme="dark"] {\n  --color-brand: #eeeeee;\n}\n';
const acts: Record<string, [string, (t: string) => string]> = {
  "new variable": [THEME, (t) => setToken(t, { name: "--color-ink", theme: null, value: "#000000" })],
  "delete a variable": [THEME, (t) => setToken(t, { name: "--color-brand", theme: null, value: null })],
  "dark value where there is no dark theme": [THEME, (t) => setToken(t, { name: "--color-brand", theme: "dark", value: "#eeeeee" })],
  "add an empty theme": [THEME, (t) => addTheme(t, "dark")],
  "remove a theme": [DARK, (t) => removeTheme(t, "dark")],
  "rename a variable": [THEME, (t) => renameToken(t, "--color-brand", "--color-main")],
  "add a font": [THEME, face],
  "remove a font": [face(THEME), (t) => removeFontFamily(t, "Inter").theme],
};
for (const [name, [before, act]] of Object.entries(acts))
  it("row 07 act: " + name, () => {
    const after = act(before);
    const add = wrote("juno.ana", 1, before, after);
    const r = saves({ ...start(), project: new Map([[T, { text: before, ids: new Map() }]]) }, "juno", [add], 1000);
    const put = shownWith(r, "juno", undo("juno.ana", 2, T, 1)).see.get(T)!.text;
    expect({ changed: before !== after, ops: add.ops.map((o) => o.op).join(","), undone: put === before ? "as before" : put === after ? "NOTHING TAKEN BACK" : put }).toEqual({ changed: true, ops: expect.any(String), undone: "as before" });
  });
it("row 07 a script file replaced whole and taken back after the save", () => {
  const J = "motion.js";
  const w = (c: number, b: string | null, a: string) => s("juno.ana", c, J, ...fileOps(J, b === null ? null : { text: b, ids: new Map() }, a, { seat: "juno.ana", clock: c }));
  let r = saves(start(), "juno", [w(1, null, "one()")], 1000);
  r = saves(r, "juno", [w(2, "one()", "two()")], 2000);
  expect(shownWith(r, "juno", undo("juno.ana", 3, J, 2)).see.get(J)!.text).toBe("one()");
});
it("row 07 two fonts added, the second taken back after both were saved: only the first stays", () => {
  const one = face(THEME);
  const two = addFontFace(one, { family: "Lora", weight: "400", style: "normal", file: "assets/lora.woff2" } as never);
  let r = saves(start(), "juno", [wrote("juno.ana", 1, THEME, one)], 1000);
  r = saves(r, "juno", [wrote("juno.ana", 2, one, two)], 2000);
  const got = shownWith(r, "juno", undo("juno.ana", 3, T, 2)).see.get(T)!.text;
  expect([got.includes("Inter"), got.includes("Lora")]).toEqual([true, false]);
});
