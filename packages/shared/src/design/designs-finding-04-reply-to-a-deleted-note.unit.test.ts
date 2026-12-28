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

const R1 = "2026-12-28T10:00:00.123Z", R0 = "2026-12-28T09:30:00.000Z";
for (const [name, list] of [["replies", [reply("Cy", R0, "older")]], ["no replies", []]] as const)
  for (const order of ["delete first", "reply first"] as const) {
    const [d, r] = order === "delete first" ? [5, 6] : [6, 5];
    it("row 03 other note with " + name + ", " + order + ": Ben's reply to N never lands under O", () => {
      const base = file([note("n", "Bigger logo"), note("o", "Other thing", { replies: [...list] })]);
      const steps = [wrote("juno.ana", d, base, (ns) => ns.filter((n) => n.id !== "n")), wrote("mira.ben", r, base, on1("n", (n) => ({ ...n, replies: [...n.replies, reply("Ben", R1, "Done, 20 % bigger")] })))];
      const got = said(base, steps);
      expect({ got, lost: now(base, steps).lost.length }).toEqual({ got: expect.not.arrayContaining([expect.stringMatching(/^o .*20 %/u)]), lost: 0 });
    });
  }
for (const order of ["delete first", "reply first"] as const)
  it("row 03 alone, " + order + ": the note answered meanwhile is still there, or somebody is told", () => {
    const [d, r] = order === "delete first" ? [5, 6] : [6, 5];
    const base = file([note("n", "Bigger logo")]);
    const steps = [wrote("juno.ana", d, base, () => []), wrote("mira.ben", r, base, on1("n", (n) => ({ ...n, replies: [reply("Ben", R1, "Done, 20 % bigger")] })))];
    const put = now(base, steps);
    expect({ got: said(base, steps), raw: JSON.parse(put.file!.text).notes, lost: put.lost.length }).toEqual({ got: ["n / Bigger logo / false / Done, 20 % bigger"], raw: expect.anything(), lost: 0 });
  });
it("row 03 undo of the deletion gives the note back with the reply, and takes it from O", () => {
  const base = file([note("n", "Bigger logo"), note("o", "Other thing")]);
  const steps = [wrote("juno.ana", 5, base, (ns) => ns.filter((n) => n.id !== "n")), wrote("mira.ben", 6, base, on1("n", (n) => ({ ...n, replies: [reply("Ben", R1, "Done")] }))), undo("juno.ana", 7, 5)];
  expect(said(base, steps)).toEqual(["n / Bigger logo / false / Done", "o / Other thing / false / "]);
});
it("row 03 the join keeps N with its reply", () => {
  const base = file([note("n", "Bigger logo"), note("o", "Other thing")]);
  const a = file([note("o", "Other thing")]);
  const b = file([note("n", "Bigger logo", { replies: [reply("Ben", R1, "Done")] }), note("o", "Other thing")]);
  const j = mergeManifest(base, a, b)!;
  expect({ notes: readManifest(j.text).notes.map((n) => n.id + ":" + n.replies.length).toSorted(), met: j.met.length }).toEqual({ notes: ["n:1", "o:0"], met: 1 });
});

it("row 03 saved, then the deletion taken back: the reply stands once, on N", () => {
  const base = file([note("n", "Bigger logo"), note("o", "Other thing")]);
  const steps = [wrote("juno.ana", 5, base, (ns) => ns.filter((n) => n.id !== "n")), wrote("mira.ben", 6, base, on1("n", (n) => ({ ...n, replies: [reply("Ben", R1, "Done")] })))];
  const saved = now(base, steps).file!.text;
  expect(said(saved, [...steps, undo("juno.ana", 7, 5)])).toEqual(["n / Bigger logo / false / Done", "o / Other thing / false / "]);
});
it("row 03 alone, saved, then the deletion taken back: N with its reply", () => {
  const base = file([note("n", "Bigger logo")]);
  const steps = [wrote("juno.ana", 5, base, () => []), wrote("mira.ben", 6, base, on1("n", (n) => ({ ...n, replies: [reply("Ben", R1, "Done")] })))];
  const saved = now(base, steps).file!.text;
  expect(said(saved, [...steps, undo("juno.ana", 7, 5)])).toEqual(["n / Bigger logo / false / Done"]);
});
it("row 03 delete against an edit of the words and against Done: gone, nobody told (as today)", () => {
  const base = file([note("n", "Bigger logo"), note("o", "Other")]);
  const del = wrote("juno.ana", 5, base, (ns) => ns.filter((n) => n.id !== "n"));
  const w = wrote("mira.ben", 6, base, on1("n", (n) => ({ ...n, text: "Much bigger" })));
  expect({ got: said(base, [del, w]), lost: now(base, [del, w]).lost.length, order2: said(base, [{ ...del, clock: 7 }, w]) }).toEqual({ got: "?", lost: 0, order2: "?" });
});
