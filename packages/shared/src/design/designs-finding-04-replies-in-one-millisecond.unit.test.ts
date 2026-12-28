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
const add = (seat: string, clock: number, at: string, text: string, on = base) => wrote(seat, clock, on, on1("n", (n) => ({ ...n, replies: [...n.replies, reply(seat, at, text)] })));
const T = "2026-12-28T10:00:00.123Z";
it("row 06 two people, one millisecond: both replies stand", () => {
  const steps = [add("juno.ana", 5, T, "from Ana"), add("mira.ben", 6, T, "from Ben")];
  expect({ got: said(base, steps), lost: now(base, steps).lost.length }).toEqual({ got: ["n / Bigger logo / false / from Ana|from Ben"], lost: 0 });
});
it("row 06 the join keeps both", () => {
  const j = mergeManifest(base, file([note("n", "Bigger logo", { replies: [reply("a", T, "from Ana")] })]), file([note("n", "Bigger logo", { replies: [reply("b", T, "from Ben")] })]))!;
  expect(readManifest(j.text).notes[0]!.replies).toHaveLength(2);
});
it("row 06 two agents write whole minutes (10:00:00Z) at once: both replies stand", () => {
  const M = "2026-12-28T10:00:00Z";
  expect(said(base, [add("juno", 5, M, "Juno did it"), add("mira", 6, M, "Mira did it")])).toEqual(["n / Bigger logo / false / Juno did it|Mira did it"]);
});
it("row 06 one after the other with the same minute, the second having seen the first: both stand", () => {
  const M = "2026-12-28T10:00:00Z";
  const a = add("juno", 5, M, "Juno did it"); const on = now(base, [a]).file!.text; const b = add("mira", 6, M, "Mira did it", on);
  expect({ ops: b.ops.map((o) => o.op + " " + ("id" in o ? o.id : "")), got: said(base, [a, b]) }).toEqual({ ops: expect.anything(), got: ["n / Bigger logo / false / Juno did it|Mira did it"] });
});
it("row 06 one after the other with the same minute, then a third reply at the same time as Done: all stand", () => {
  const M = "2026-12-28T10:00:00Z";
  const two = file([note("n", "Bigger logo", { replies: [reply("juno", M, "one"), reply("mira", M, "two")] })]);
  const third = add("juno.ana", 7, T, "three", two);
  const fin = wrote("mira.ben", 8, two, on1("n", (n) => ({ ...n, done: true })));
  expect(said(two, [third, fin])).toEqual(["n / Bigger logo / true / one|two|three"]);
});
