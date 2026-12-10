import { expect, it } from "vite-plus/test";

import type { MateBar, MateBarRelease, MateBarRow } from "./mateBar.ts";
import { PILL_FOLDS, type PillFoldId } from "./pillFold.ts";
import { pillParts, type PillHere, type PillSlot } from "./pillParts.ts";

const ids = (parts: ReturnType<typeof pillParts>) => parts.map((part) => part.id);

/** Each part's slots as `id: words`, in the pill's order. */
const words = (parts: ReturnType<typeof pillParts>) =>
  parts.map((part) => [part.id, part.slots.map((slot) => `${slot.id}: ${slot.words}`)]);

const row = (stop: 1 | 2, waits = false): MateBarRow => ({
  key: `work-${String(stop)}`,
  title: "Jednoduchý dashboard s počasím",
  stop,
  waits,
  number: 2,
  open: { kind: "change", number: 2 },
});

const NONE: MateBarRelease = { pill: null, said: null, progress: null };

/** A bar as `mateBar` answers it, read whole. */
const bar = (over: Partial<MateBar> = {}): MateBar => ({
  board: 0,
  inProgress: [],
  inReview: [],
  queued: 0,
  crew: null,
  version: null,
  release: NONE,
  ...over,
});

/** The slots that stand at a fold, as the pill draws them. */
const standing = (slots: ReadonlyArray<PillSlot>, at: PillFoldId | null) => {
  const folded = at === null ? 0 : PILL_FOLDS.indexOf(at) + 1;
  const gone = (fold: PillFoldId | null) => fold !== null && PILL_FOLDS.indexOf(fold) < folded;
  return slots
    .filter((slot) => (slot.comes === null || gone(slot.comes)) && !gone(slot.goes))
    .map((slot) => slot.id);
};

const projectSlots = (parts: ReturnType<typeof pillParts>) =>
  parts.find((part) => part.id === "project")?.slots ?? [];

// witness: packages/client-runtime/src/zerops/pillParts.ts | const ORDER = ["project", "mate"] as const; → const ORDER = ["mate", "project"] as const;
it("ZV549: A project's pill stands its parts in one order, the project and then its current Mate, as the project holds the Mate; breaks: the Mate stands before the project it belongs to", () => {
  expect(ids(pillParts({ here: "mate", mate: "Ugo", project: "t1", bar: bar() }))).toEqual([
    "project",
    "mate",
  ]);
});

// witness: packages/client-runtime/src/zerops/pillParts.ts |                 here: here === "project" || here === "board", →                 here: here === "project",
it("ZV550: The pill lights the one part the person stands on: the project's on its pages and on its Board, the Mate's in its conversation, and none anywhere else; breaks: on the Board no part stands lit, so the bar names no place the person is on", () => {
  const table: ReadonlyArray<readonly [PillHere, Record<"mate" | "project", boolean>]> = [
    ["mate", { project: false, mate: true }],
    ["board", { project: true, mate: false }],
    ["project", { project: true, mate: false }],
    [null, { project: false, mate: false }],
  ];
  for (const [here, expected] of table) {
    const lit = Object.fromEntries(
      pillParts({ here, mate: "Ugo", project: "t1", bar: bar() }).map((part) => [
        part.id,
        part.here,
      ]),
    );
    expect(lit, String(here)).toEqual(expected);
  }
});

// witness: packages/client-runtime/src/zerops/pillParts.ts |         return mate === null ? [] : [{ id, here: here === "mate", slots: mateSlots(mate, bar) }]; →         return [{ id, here: here === "mate", slots: mateSlots(mate ?? "", bar) }];
it("ZV551: A project with no Mate yet stands no Mate part, only the project's name; breaks: a pill with no Mate stands an empty Mate part after the project", () => {
  const parts = pillParts({ here: "project", mate: null, project: "p2-empty", bar: bar() });
  expect(words(parts)).toEqual([["project", ["project-mark: p2-empty", "project-name: p2-empty"]]]);
});

// witness: packages/client-runtime/src/zerops/pillParts.ts |   const count = (bar.inProgress?.length ?? 0) + (bar.inReview?.length ?? 0); →   const count = bar.inProgress?.length ?? 0;
it("ZV565: A Mate's one count is its work In progress and In review together, each work once: a Draft ready to accept with nothing else at work counts 1; breaks: a Draft at In review goes uncounted and the pill says the Mate has no work", () => {
  const count = (over: Partial<MateBar>) =>
    words(pillParts({ here: "mate", mate: "Ugo", project: "t1", bar: bar(over) }))[1];
  expect(count({ inReview: [row(2, true)] })).toEqual([
    "mate",
    ["mate-name: Ugo", "work-count: 1"],
  ]);
  expect(count({ inProgress: [row(1), row(1), row(1)], inReview: [row(2)] })).toEqual([
    "mate",
    ["mate-name: Ugo", "work-count: 4"],
  ]);
});

// witness: packages/client-runtime/src/zerops/pillParts.ts |   if (release.pill === null) return named; →   if (release.pill === null) return [...named, slot("release", name, null)];
it("ZV599: The project's part wears the release's mark only while the Merged gate offers, runs or failed a release, with its steps while one runs; breaks: a rocket stands after the project's name while nothing waits to release", () => {
  const release = (over: Partial<MateBar>) =>
    words(pillParts({ here: "mate", mate: "Rw", project: "p2-team", bar: bar(over) }))[0];
  expect(release({ version: "v0.1.1" })).toEqual([
    "project",
    ["project-mark: p2-team", "project-name: p2-team"],
  ]);
  expect(
    release({
      version: "v0.1.1",
      release: {
        pill: { word: "Release v0.1.2", tone: "neutral", pulse: false, press: "release" },
        said: null,
        progress: null,
      },
    }),
  ).toEqual([
    "project",
    ["project-mark: p2-team", "project-name: p2-team", "release: Release v0.1.2"],
  ]);
  expect(
    release({
      version: "v0.1.1",
      release: {
        pill: { word: "Releasing v0.1.2", tone: "neutral", pulse: true, press: "release" },
        said: null,
        progress: { done: 2, total: 3 },
      },
    }),
  ).toEqual([
    "project",
    [
      "project-mark: p2-team",
      "project-name: p2-team",
      "release: Releasing v0.1.2",
      "release-steps: 2/3",
    ],
  ]);
});

// witness: packages/client-runtime/src/zerops/pillParts.ts |     slot("project-mark", name, null, "project-name"), →     slot("project-mark", "", null, "project-name"),
it("ZV569: In a project with several Mates the pill names the current Mate in its part and the project in the project's, and the project's mark (its Mates' faces) stands for the project's name; breaks: the mark says nothing to a reader who cannot see the faces", () => {
  const parts = pillParts({
    here: "board",
    mate: "Rw",
    project: "p2-team",
    bar: bar({ board: 3, version: "v0.1.1" }),
  });
  expect(parts[1]?.slots[0]).toMatchObject({ id: "mate-name", words: "Rw" });
  expect(projectSlots(parts)[0]).toMatchObject({ id: "project-mark", words: "p2-team" });
});

// witness: packages/client-runtime/src/zerops/pillParts.ts |     slot("project-mark", name, null, "project-name"), →     slot("project-mark", name, null, "mate-name"),
it("ZV570: However narrow the pill, the project's part holds its name or its mark, never neither; breaks: on a 390 phone the project's part folds to an empty capsule beside its Mate", () => {
  const folds: ReadonlyArray<PillFoldId | null> = [null, ...PILL_FOLDS];
  const slots = projectSlots(
    pillParts({ here: "project", mate: "Ugo", project: "t1", bar: bar() }),
  );
  const named = PILL_FOLDS.indexOf("project-name") + 1;
  expect(folds.map((at) => standing(slots, at).join(" "))).toEqual([
    ...folds.slice(0, named).map(() => "project-name"),
    ...folds.slice(named).map(() => "project-mark"),
  ]);
});

// witness: packages/client-runtime/src/zerops/pillParts.ts |     ...(count > 0 ? [slot("work-count", String(count), null)] : []), →     slot("work-count", String(count), null),
it("ZV600: A Mate's count stands only while it counts something, so work that comes opens it in place; breaks: the pill says 0 beside a Mate with no work, or before its work is read", () => {
  const count = (over: Partial<MateBar>) =>
    words(pillParts({ here: "project", mate: "Yves", project: "Address", bar: bar(over) }))[1];
  expect(count({ inProgress: null, inReview: null })).toEqual(["mate", ["mate-name: Yves"]]);
  expect(count({})).toEqual(["mate", ["mate-name: Yves"]]);
  expect(count({ inReview: [row(2)] })).toEqual(["mate", ["mate-name: Yves", "work-count: 1"]]);
});
