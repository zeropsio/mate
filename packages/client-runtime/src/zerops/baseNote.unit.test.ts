import { expect, it } from "vite-plus/test";
import { baseNote, mergeNotes } from "./baseNote.ts";
import { baseStandingLiterals as L } from "./standingLiterals.ts";

// witness: packages/client-runtime/src/zerops/baseNote.ts | if (base !== undefined) notes.push({ kind: "built-on", numbers: [base.number] }); → if (base !== undefined && base.behind === true) notes.push({ kind: "built-on", numbers: [base.number] });
it("ZV301: A declared base is named even when it has no newer version; breaks: a current stack reads as work from main", () => {
  expect(baseNote(L.baseFirst)).toEqual([{ kind: "built-on", numbers: [6] }]);
});

// witness: packages/client-runtime/src/zerops/baseNote.ts | if (base?.behind === true) → if (base?.behind === false)
it("ZV302: A newer accepted base version is named alongside the declared base; breaks: the review hides a newer version the draft can bring in", () => {
  expect(baseNote(L.baseNewer)).toEqual([
    { kind: "built-on", numbers: [6] },
    { kind: "base-newer", numbers: [6] },
  ]);
});

// witness: packages/client-runtime/src/zerops/baseNote.ts | notes.push({ kind: "without", numbers: without }) → notes.push({ kind: "includes", numbers: without })
it("ZV303: An excluded accepted change is named as absent; breaks: the Preview says it contains work it leaves out", () => {
  expect(baseNote(L.without)).toEqual([{ kind: "without", numbers: [6] }]);
});

// witness: packages/client-runtime/src/zerops/baseNote.ts | .map(({ number }) => number); → .slice(0, 1).map(({ number }) => number);
it("ZV304: A combination names all of its admitted changes in HQ's order; breaks: the review hides some of the drafts it will include", () => {
  expect(baseNote(L.combinedDraft)).toEqual([{ kind: "includes", numbers: [21, 22, 23, 24] }]);
});

// witness: packages/client-runtime/src/zerops/baseNote.ts | notes.push({ kind: "part-of", numbers: [heldBy] }) → notes.push({ kind: "built-on", numbers: [heldBy] })
it("ZV305: A held draft names the combination it is part of; breaks: the draft appears to depend on the combination as a base", () => {
  expect(baseNote(L.combinedChildren[0]!)).toEqual([{ kind: "part-of", numbers: [25] }]);
});

// witness: packages/client-runtime/src/zerops/baseNote.ts | if (base !== undefined) notes.push({ kind: "built-on", numbers: [base.number] }); → if (base !== undefined) notes.push({ kind: "built-on", numbers: [base.number] }); else notes.push({ kind: "built-on", numbers: [] });
it("ZV306: A change with no relation evidence has no note; breaks: ordinary work shows a base change", () => {
  expect(baseNote(L.noNote)).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/baseNote.ts | admitted === "combined" → admitted !== "base"
it("ZV307: Unadmitted held work is excluded from the combination note; breaks: the sheet says blocked work is part of the combination", () => {
  expect(baseNote(L.holdsOtherWork)).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/baseNote.ts | return notes.filter(({ kind }) => kind !== "without"); → return notes.filter(({ kind }) => kind !== "includes");
it('ZV538: A change\'s sheet names under its merge what the change is built on, carries or is part of, and never the accepted changes it leaves out, which its merge does not move; breaks: the Merge step reads "Leaves out 3 accepted changes" with nothing the person can do about it', () => {
  expect(mergeNotes(baseNote(L.without))).toEqual([]);
  expect(mergeNotes(baseNote(L.combinedDraft))).toEqual([
    { kind: "includes", numbers: [21, 22, 23, 24] },
  ]);
});

// witness: packages/client-runtime/src/zerops/baseNote.ts | if (base === undefined && landed !== undefined) → if (base !== undefined && landed !== undefined)
it("ZV-MOVEDON: A change HQ moved onto main once the change it was built on merged says so where Built on stood, by that change; breaks: Built on vanishes from the sheet and nothing says why its diff shrank", () => {
  const corePush = { landed: 12 };
  expect([
    baseNote({ repos: [{ repo: "api" }, { repo: "web", corePush }] }),
    baseNote({ base: { number: 12, version: 1 }, repos: [{ repo: "web", corePush }] }),
    baseNote({ repos: [{ repo: "web" }] }),
  ]).toEqual([[{ kind: "moved-on", numbers: [12] }], [{ kind: "built-on", numbers: [12] }], []]);
});
