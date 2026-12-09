import { expect, it } from "vite-plus/test";

import type { HqWork } from "@t3tools/shared/hqWork";

import {
  releaseChoose,
  releaseSelection,
  releaseSheetOf,
  type ReleaseSheetRead,
} from "../../zerops/work/releaseSheet.ts";

const release = (fields: Partial<HqWork["release"]>): HqWork["release"] => ({
  candidate: "k1",
  carries: [],
  gate: "open",
  reason: null,
  tag: "v0.1.6",
  inFlight: null,
  outside: 0,
  ...fields,
});
const NO_ROWS = () => undefined;
const known = (sheet: ReleaseSheetRead) => {
  if (sheet.s !== "known") throw new Error("sheet not known");
  return sheet;
};
// One repository's A, B and C in main's order, and one change in a second repository.
const CHANGES = {
  state: "known" as const,
  changes: [
    { repo: "app", number: 4, title: "A" },
    { repo: "app", number: 7, title: "C" },
    { repo: "app", number: 5, title: "B" },
    { repo: "api", number: 2, title: "D" },
  ],
};
const NEEDS = {
  "c:app:4": [],
  "c:app:5": ["c:app:4"],
  "c:app:7": ["c:app:4", "c:app:5"],
  "c:api:2": [],
};
const CARRIES = ["c:app:4", "c:app:5", "c:app:7", "c:api:2"];

// witness: packages/client-runtime/src/zerops/work/releaseSheet.ts |   for (const { repo, number, title } of changes.changes) { →   for (const { repo, number, title } of changes.changes.filter(({ repo, number }) => factsOf(changeWorkKey(repo, number)) !== undefined)) {
it("PJ354: The release sheet lists every change HQ says the release carries, with HQ's title, a change Work has no row of included, each repository's newest merge first; breaks: a carried change goes out unlisted or reads 'Work details unavailable', or main's order is lost", () => {
  const sheet = known(
    releaseSheetOf(CHANGES, release({ carries: CARRIES, needs: NEEDS }), NO_ROWS),
  );
  expect(sheet.count).toBe(4);
  expect(
    sheet.repos.map((repo) => [repo.repo, repo.changes.map((change) => change.title)]),
  ).toEqual([
    ["app", ["C", "B", "A"]],
    ["api", ["D"]],
  ]);
  expect(sheet.choosable).toBe(true);
  expect(releaseSheetOf({ state: "pending" }, release({}), NO_ROWS)).toEqual({ s: "reading" });
});

// witness: packages/client-runtime/src/zerops/work/releaseSheet.ts |     for (const change of changes) if (change.needs.includes(key)) goes.delete(change.key); →     for (const change of changes) if (change.key === key) goes.delete(change.key);
it("PJ355: Choosing a merge takes every earlier merge of its repository with it, leaving one out leaves every later merge in Merged, other repositories go whole, and everything chosen again is the whole release with no selection; breaks: HQ refuses the release for a missing earlier merge, or a later merge goes out that the person left in Merged", () => {
  const sheet = known(
    releaseSheetOf(CHANGES, release({ carries: CARRIES, needs: NEEDS }), NO_ROWS),
  );
  const withoutB = releaseChoose(sheet, { c: "all" }, "c:app:5", false);
  expect(releaseSelection(sheet, withoutB)).toEqual(["c:app:4", "c:api:2"]);
  const onlyB = releaseChoose(sheet, { c: "some", goes: new Set() }, "c:app:5", true);
  expect(releaseSelection(sheet, onlyB)).toEqual(["c:app:5", "c:app:4"]);
  const all = releaseChoose(sheet, withoutB, "c:app:7", true);
  expect(all).toEqual({ c: "all" });
  expect(releaseSelection(sheet, all)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/work/releaseSheet.ts |       needs !== undefined && →       true &&
it("PJ356: Part of main can be chosen only where HQ names what each carried change needs and the release carries more than one change; breaks: the sheet offers a choice HQ cannot cut, and the release is refused after the press", () => {
  expect(known(releaseSheetOf(CHANGES, release({ carries: CARRIES }), NO_ROWS)).choosable).toBe(
    false,
  );
  const one = { state: "known" as const, changes: [{ repo: "app", number: 4, title: "A" }] };
  expect(
    known(releaseSheetOf(one, release({ carries: ["c:app:4"], needs: { "c:app:4": [] } }), NO_ROWS))
      .choosable,
  ).toBe(false);
});
