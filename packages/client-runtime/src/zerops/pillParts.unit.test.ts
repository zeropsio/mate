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
  open: { kind: "change", repo: "t1", number: 2 },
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

// witness: packages/client-runtime/src/zerops/pillParts.ts | const ORDER = ["mate", "board", "project", "release"] as const; → const ORDER = ["board", "mate", "project", "release"] as const;
it("ZV549: A project's pill stands its parts in one order, the Mate, the Board, the project and Release, and ends with them: the side panel press is no part of it; breaks: the Board stands before the Mate", () => {
  expect(ids(pillParts({ here: "mate", mate: "Ugo", project: "t1", bar: bar() }))).toEqual([
    "mate",
    "board",
    "project",
    "release",
  ]);
});

// witness: packages/client-runtime/src/zerops/pillParts.ts | project: "go", → project: "unfold",
it("ZV550: The pill lights the one level the person stands on; there the Mate's press unfolds its work, the Board's does nothing and the project's goes to its Overview, while every other level's press goes there; breaks: on the project's page its press opens a popover instead of its Overview, or the Board's press on the Board goes elsewhere", () => {
  const table: ReadonlyArray<
    readonly [PillHere, Record<"mate" | "board" | "project", readonly [boolean, string]>]
  > = [
    ["mate", { mate: [true, "unfold"], board: [false, "go"], project: [false, "go"] }],
    ["board", { mate: [false, "go"], board: [true, "none"], project: [false, "go"] }],
    ["project", { mate: [false, "go"], board: [false, "go"], project: [true, "go"] }],
    [null, { mate: [false, "go"], board: [false, "go"], project: [false, "go"] }],
  ];
  for (const [here, expected] of table) {
    const levels = Object.fromEntries(
      pillParts({ here, mate: "Ugo", project: "t1", bar: bar() }).flatMap((part) =>
        "here" in part ? [[part.id, [part.here, part.press]]] : [],
      ),
    );
    expect(levels, String(here)).toEqual(expected);
  }
});

// witness: packages/client-runtime/src/zerops/pillParts.ts | return mate === null ? [] : [level("mate", mateSlots(mate, bar))]; → return [level("mate", mateSlots(mate ?? "", bar))];
it("ZV551: A project with no Mate yet stands no Mate part: the Board, the project's name, and no version and no Release; breaks: a pill with no Mate stands an empty Mate part ahead of the Board", () => {
  const parts = pillParts({ here: "project", mate: null, project: "p2-empty", bar: bar() });
  expect(words(parts)).toEqual([
    ["board", ["board-word: Board"]],
    ["project", ["project-mark: p2-empty", "project-name: p2-empty"]],
    ["release", []],
  ]);
});

// witness: packages/client-runtime/src/zerops/pillParts.ts |     ...figure("in-review-count", inReview), →     slot("in-review-count", String(inReview), null),
it("ZV564: While a Mate's first build runs, its pill names the Mate, In progress with its one work and In review with no figure, and the project ends at its name: nothing runs on production yet; breaks: In review shows a 0, or the project's part draws a version's chip holding its name", () => {
  const parts = pillParts({
    here: "mate",
    mate: "Ugo",
    project: "t1",
    bar: bar({ inProgress: [row(1)] }),
  });
  expect(words(parts)).toEqual([
    [
      "mate",
      [
        "mate-name: Ugo",
        "in-progress: In progress",
        "in-progress-count: 1",
        "in-review: In review",
      ],
    ],
    ["board", ["board-word: Board"]],
    ["project", ["project-mark: t1", "project-name: t1"]],
    ["release", []],
  ]);
});

// witness: packages/client-runtime/src/zerops/pillParts.ts |     ...figure("in-progress-count", inProgress), →     ...figure("in-progress-count", inProgress + inReview),
it("ZV565: A Draft ready to accept counts once, at the stop its standing places it, and the other stop stands bare; breaks: a Draft at In review also lights In progress with a figure", () => {
  const parts = pillParts({
    here: "mate",
    mate: "Ugo",
    project: "t1",
    bar: bar({ inReview: [row(2, true)] }),
  });
  expect(words(parts)[0]).toEqual([
    "mate",
    ["mate-name: Ugo", "in-progress: In progress", "in-review: In review", "in-review-count: 1"],
  ]);
});

// witness: packages/client-runtime/src/zerops/pillParts.ts | if (bar.version === null) return [mark, named]; → if (bar.version === null) return [mark, named, slot("version", name, "version")];
it("ZV566: A project with no Production version yet has no version slot: its part holds its name, and its mark in the name's place once the name gives way; breaks: the version's round chip stands at the pill's end holding the project's name", () => {
  const parts = pillParts({ here: "project", mate: "Ugo", project: "t1", bar: bar({ board: 1 }) });
  expect(projectSlots(parts).map((slot) => [slot.id, slot.words, slot.comes, slot.goes])).toEqual([
    ["project-mark", "t1", "project-name", null],
    ["project-name", "t1", null, "project-name"],
  ]);
});

// witness: packages/client-runtime/src/zerops/pillParts.ts | slot("version", bar.version, "version") → slot("version", name, "version")
it("ZV567: A project whose Production runs a version shows its name and then that version in the version slot, which gives way at the version's fold, and Release says the gate's word; breaks: the version slot holds the project's name", () => {
  const parts = pillParts({
    here: "mate",
    mate: "Rw",
    project: "p2-team",
    bar: bar({
      board: 3,
      inProgress: [row(1), row(1)],
      version: "v0.1.1",
      release: {
        pill: { word: "Release v0.1.2", tone: "neutral", pulse: false, press: "release" },
        said: null,
        progress: null,
      },
    }),
  });
  expect(words(parts).slice(1)).toEqual([
    ["board", ["board-word: Board", "board-count: 3"]],
    ["project", ["project-mark: p2-team", "project-name: p2-team", "version: v0.1.1"]],
    ["release", ["release-word: Release v0.1.2"]],
  ]);
  expect(projectSlots(parts).at(-1)?.goes).toBe("version");
});

// witness: packages/client-runtime/src/zerops/pillParts.ts | const mark = slot("project-mark", name, null, "project-name"); → const mark = slot("project-mark", "", null, "project-name");
it("ZV569: In a project with several Mates the pill names the current Mate in its part and the project in the project's, and the project's mark (its Mates' faces) stands for the project's name; breaks: the mark says nothing to a reader who cannot see the faces", () => {
  const parts = pillParts({
    here: "board",
    mate: "Rw",
    project: "p2-team",
    bar: bar({ board: 3, version: "v0.1.1" }),
  });
  expect(parts[0]?.id).toBe("mate");
  expect(parts[0]?.slots[0]).toMatchObject({ id: "mate-name", words: "Rw" });
  expect(projectSlots(parts)[0]).toMatchObject({ id: "project-mark", words: "p2-team" });
});

// witness: packages/client-runtime/src/zerops/pillParts.ts | slot("project-mark", name, null, "project-name") → slot("project-mark", name, null, "version")
it("ZV570: However narrow the pill, the project's part holds its name or its mark, and after it the version or nothing: never an empty part and never a version alone; breaks: on a 390 phone with no version yet the project's part folds to an empty capsule cut by the pill's end", () => {
  const folds: ReadonlyArray<PillFoldId | null> = [null, ...PILL_FOLDS];
  const noVersion = projectSlots(
    pillParts({ here: "project", mate: "Ugo", project: "t1", bar: bar() }),
  );
  const withVersion = projectSlots(
    pillParts({ here: "project", mate: "Rw", project: "p2-team", bar: bar({ version: "v0.1.1" }) }),
  );
  expect(folds.map((at) => standing(noVersion, at).join(" "))).toEqual([
    "project-name",
    "project-name",
    ...PILL_FOLDS.slice(1).map(() => "project-mark"),
  ]);
  expect(folds.map((at) => standing(withVersion, at).join(" "))).toEqual([
    "project-name version",
    "project-name version",
    ...PILL_FOLDS.slice(1, PILL_FOLDS.indexOf("version")).map(() => "project-mark version"),
    ...PILL_FOLDS.slice(PILL_FOLDS.indexOf("version")).map(() => "project-mark"),
  ]);
});

// witness: packages/client-runtime/src/zerops/pillParts.ts | const inReview = bar.inReview?.length ?? 0; → const inReview = bar.inReview?.length ?? 0; if (inProgress + inReview + bar.queued === 0) return [slot("mate-name", name, "mate-name")];
it("ZV591: A Mate's pill draws its two stops from its first frame, bare while its work is read or there is none, and work that comes fills them; breaks: the pill widens and its centre moves when the Mate's work arrives", () => {
  const stops = (over: Partial<MateBar>) =>
    words(pillParts({ here: "project", mate: "Yves", project: "Address", bar: bar(over) }))[0];
  expect(stops({ inProgress: null, inReview: null })).toEqual([
    "mate",
    ["mate-name: Yves", "in-progress: In progress", "in-review: In review"],
  ]);
  expect(stops({})).toEqual([
    "mate",
    ["mate-name: Yves", "in-progress: In progress", "in-review: In review"],
  ]);
  expect(stops({ inReview: [row(2)] })).toEqual([
    "mate",
    ["mate-name: Yves", "in-progress: In progress", "in-review: In review", "in-review-count: 1"],
  ]);
});
