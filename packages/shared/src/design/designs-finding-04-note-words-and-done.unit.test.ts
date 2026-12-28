import { describe, expect, it } from "vite-plus/test";
import { fileNow, fileOps, undoOf, type OpStep } from "./ops.ts";
import { readManifest, writeManifest } from "./format.ts";
import { mergeManifest } from "./join.ts";
import type { DesignNote } from "./model.ts";
const F = "design.json";
const note = (id: string, text: string, more: Partial<DesignNote> = {}): DesignNote => ({
  id, text, by: "Ana", at: "2026-12-28T09:00:00.000Z", screen: null, done: false, color: null, picture: null, x: 0, y: 0, replies: [], ...more });
const reply = (by: string, at: string, text: string) => ({ by, at, text });
const file = (notes: DesignNote[]) => writeManifest('{\n  "name": "Shop"\n}\n', { ...readManifest('{"name":"Shop"}'), notes });
/** A person's change of the notes as their canvas makes it (`changeManifest`, then `fileOps`). */
const wrote = (seat: string, clock: number, on: string, change: (notes: ReadonlyArray<DesignNote>) => ReadonlyArray<DesignNote>): OpStep => ({
  seat, clock, file: F,
  ops: fileOps(F, { text: on, ids: new Map() }, writeManifest(on, { ...readManifest(on), notes: change(readManifest(on).notes) }), { seat, clock }) });
const now = (on: string, steps: OpStep[]) => fileNow(F, { text: on, ids: new Map() }, steps);
const said = (on: string, steps: OpStep[]) => readManifest(now(on, steps).file!.text).notes.map((n) => [n.id, n.text, n.done, n.replies.map((r) => r.text).join("|")].join(" / "));
const undo = (seat: string, clock: number, of: number): OpStep => ({ seat, clock, file: F, ops: [{ op: "undo", of: { seat, clock: of } }] });
const on1 = (id: string, f: (n: DesignNote) => DesignNote) => (notes: ReadonlyArray<DesignNote>) => notes.map((n) => (n.id === id ? f(n) : n));

const base = file([note("n", "Bigger logo")]);
const words = (clock: number, on = base, seat = "juno.ana") => wrote(seat, clock, on, on1("n", (n) => ({ ...n, text: "Bigger logo, and blue" })));
const done = (clock: number, on = base, seat = "mira.ben") => wrote(seat, clock, on, on1("n", (n) => ({ ...n, done: true })));
const text = (on: string, steps: OpStep[]) => now(on, steps).file!.text;
const both = ["n / Bigger logo, and blue / true / "];
it("row 04 at once, Done later: her words and Done both stand", () => { expect(said(base, [words(5), done(6)])).toEqual(both); });
it("row 04 at once, words later: her words and Done both stand", () => { expect(said(base, [done(5), words(6)])).toEqual(both); });
it("row 04 one after the other: both stand (control)", () => { const a = words(5); expect(said(base, [a, done(6, text(base, [a]))])).toEqual(both); });
it("row 04 one after the other, then Ana takes her words back: her words go, Done stays", () => {
  const a = words(5); const steps = [a, done(6, text(base, [a])), undo("juno.ana", 7, 5)];
  expect({ got: said(base, steps), lost: now(base, steps).lost.length, undo: "refused" in undoOf(a, { steps: steps.slice(0, 2), ids: new Map() }, 7) }).toEqual({ got: ["n / Bigger logo / true / "], lost: 0, undo: false });
});
it("row 04 Ben ticks Done, Ana then writes on, Ben takes Done back: the note is open again", () => {
  const d = done(5); const steps = [d, words(6, text(base, [d])), undo("mira.ben", 7, 5)];
  expect(said(base, steps)).toEqual(["n / Bigger logo, and blue / false / "]);
});
it("row 04 one person alone: moves a note, recolours it, takes the move back by picking it in History", () => {
  const m = wrote("juno.ana", 5, base, on1("n", (n) => ({ ...n, x: 300 })));
  const c = wrote("juno.ana", 6, text(base, [m]), on1("n", (n) => ({ ...n, color: "rose" })));
  const n = readManifest(text(base, [m, c, undo("juno.ana", 7, 5)])).notes[0]!;
  expect([n.x, n.color]).toEqual([0, "rose"]);
});
it("row 04 Ana drags the note while Ben writes in it: both stand", () => {
  const m = wrote("juno.ana", 6, base, on1("n", (n) => ({ ...n, x: 300 })));
  const n = readManifest(text(base, [words(5, base, "mira.ben"), m])).notes[0]!;
  expect([n.x, n.text]).toEqual([300, "Bigger logo, and blue"]);
});
it("row 04 a reply while Ana writes on: both stand (control)", () => {
  expect(said(base, [words(5), wrote("mira.ben", 6, base, on1("n", (n) => ({ ...n, replies: [reply("Ben", "2026-12-28T10:00:00.000Z", "ok")] })))])).toEqual(["n / Bigger logo, and blue / false / ok"]);
});
it("row 04 the join keeps both", () => {
  const j = mergeManifest(base, text(base, [words(5)]), text(base, [done(6)]))!;
  const n = readManifest(j.text).notes[0]!; expect([n.text, n.done, j.met.length]).toEqual(["Bigger logo, and blue", true, 0]);
});
