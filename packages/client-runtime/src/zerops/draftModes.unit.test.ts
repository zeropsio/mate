import { expect, it } from "vite-plus/test";

import { draftModeLiterals, newWorkStartLiteral } from "./__fixtures__/draftModes.ts";
import { draftModeRows, draftRule, type DraftModeRows } from "./draftModes.ts";

// witness: packages/client-runtime/src/zerops/draftModes.ts | chosen: mode === draftMode.value → chosen: false
it("ZV273: The settings list all four HQ choices in order and mark the one HQ holds, so an available choice is not mistaken for the saved one", () => {
  const { draftMode, automaticSteps } = draftModeLiterals.all;
  expect(draftModeRows(draftMode, automaticSteps)?.rows).toMatchObject([
    { mode: "step-by-step", offered: true, chosen: true },
    { mode: "accept-and-merge", offered: true, chosen: false },
    { mode: "changes-by-themselves", offered: true, chosen: false },
    { mode: "straight-to-main", offered: true, chosen: false },
  ]);
  expect(draftModeRows(undefined, automaticSteps)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/draftModes.ts | offered: may, → offered: true,
it("ZV274: A reader outside the merge limit is offered HQ's two remaining modes, with the merge limit reason on the other two", () => {
  const { draftMode, automaticSteps } = draftModeLiterals.limited;
  expect(draftModeRows(draftMode, automaticSteps)?.rows).toMatchObject([
    { offered: true },
    { offered: false, reasonKey: "not-merger" },
    { offered: true },
    { offered: false, reasonKey: "not-merger" },
  ]);
});

// witness: packages/client-runtime/src/zerops/draftModes.ts | setBy: automaticSteps.setBy → setBy: undefined
it("ZV275: When HQ withholds automatic steps the three withheld modes carry its reason and the person who set Off, and Step by step stays chosen", () => {
  const { draftMode, automaticSteps } = draftModeLiterals.off;
  const answer = draftModeRows(draftMode, automaticSteps);
  expect(answer?.rows).toMatchObject([
    { mode: "step-by-step", chosen: true, offered: true },
    { chosen: false, offered: false, reasonKey: "automatic-off" },
    { chosen: false, offered: false, reasonKey: "automatic-off" },
    { chosen: false, offered: false, reasonKey: "automatic-off" },
  ]);
  expect(answer?.switch).toMatchObject({ value: "off", setBy: "owner" });
});

// witness: packages/client-runtime/src/zerops/draftModes.ts | offered: automaticSteps.may → offered: true
it("ZV276: The switch is changeable only when HQ offers it to this reader", () => {
  const { all, limited } = draftModeLiterals;
  expect(draftModeRows(all.draftMode, all.automaticSteps)?.switch?.offered).toBe(true);
  expect(draftModeRows(limited.draftMode, limited.automaticSteps)?.switch?.offered).toBe(false);
});

// witness: packages/client-runtime/src/zerops/draftModes.ts | draftMode.waiting > 0 && mergesByRule(draftMode.value) → mergesByRule(draftMode.value)
it("ZV277: Lowering is offered only when a choice takes Merge from the rule and this reader has merges waiting", () => {
  const { draftMode, automaticSteps } = draftModeLiterals.waiting;
  const lowers = (answer: Parameters<typeof draftModeRows>[0]) =>
    draftModeRows(answer, automaticSteps)
      ?.rows.filter(({ lowering }) => lowering)
      .map(({ mode }) => mode);
  expect(lowers(draftMode)).toEqual(["step-by-step", "changes-by-themselves"]);
  expect(lowers({ ...draftMode, value: "accept-and-merge" })).toEqual([
    "step-by-step",
    "changes-by-themselves",
  ]);
  expect(lowers({ ...draftMode, waiting: 0 })).toEqual([]);
  expect(lowers({ ...draftMode, value: "changes-by-themselves" })).toEqual([]);
  expect(lowers({ ...draftMode, choices: [{ mode: "step-by-step", may: false }] })).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/draftModes.ts | newWorkStart: newWorkStart?.value, → newWorkStart: newWorkStart?.value ?? "ask",
it("ZV314: The new work setting shows the value HQ holds and stays absent until HQ supplies one; breaks: the page offers a setting an older HQ cannot save", () => {
  const { draftMode, automaticSteps } = draftModeLiterals.all;
  expect(draftModeRows(draftMode, automaticSteps)?.newWorkStart).toBeUndefined();
  expect(draftModeRows(draftMode, automaticSteps, newWorkStartLiteral)?.newWorkStart).toBe("ask");
  expect(draftModeRows(draftMode, automaticSteps, { value: "main" })?.newWorkStart).toBe("main");
});

// witness: packages/client-runtime/src/zerops/draftModes.ts | changeable: structure && open → changeable: open
it("ZV580: How drafts start is changeable only by whoever may change the project's structure, and only while a choice is left to make; breaks: a reader is offered to change how drafts start.", () => {
  const open: DraftModeRows = {
    rows: [{ mode: "step-by-step", chosen: true, offered: true, lowering: false }],
    newWorkStart: "ask",
    switch: undefined,
    dropBranch: undefined,
  };
  const changeable = (structure: boolean, rows: DraftModeRows) => {
    const rule = draftRule({ rows, settled: true, structure });
    return rule.kind === "known" && rule.changeable;
  };
  expect(changeable(true, open)).toBe(true);
  expect(changeable(false, open)).toBe(false);
  expect(changeable(true, { ...open, newWorkStart: undefined })).toBe(false);
});

// witness: packages/client-runtime/src/zerops/draftModes.ts | if (settled || rows !== undefined) → if (rows !== undefined)
it("ZV581: How drafts start waits for its first read, says when draft settings are unavailable, and names the chosen mode once known; breaks: draft settings that failed to read stay Reading.", () => {
  const { draftMode, automaticSteps } = draftModeLiterals.waiting;
  const rows = draftModeRows(draftMode, automaticSteps);
  expect(draftRule({ rows: undefined, settled: false, structure: true })).toEqual({
    kind: "reading",
  });
  expect(draftRule({ rows: undefined, settled: true, structure: true })).toEqual({
    kind: "unavailable",
  });
  expect(draftRule({ rows, settled: true, structure: true })).toMatchObject({
    kind: "known",
    mode: "straight-to-main",
  });
});

// witness: packages/client-runtime/src/zerops/draftModes.ts |             offered: dropDeletesBranch.may, →             offered: true,
it("ZV-DROP-BRANCH: Drop's GitHub branch setting is off unless HQ holds it on, and changeable only where HQ offers it to this reader", () => {
  const { all, limited } = draftModeLiterals;
  expect(
    draftModeRows(all.draftMode, all.automaticSteps, undefined, all.dropDeletesBranch)?.dropBranch,
  ).toEqual({
    deletes: false,
    offered: true,
    line: "A dropped change's pull request closes; its branch on GitHub stays.",
  });
  expect(
    draftModeRows(limited.draftMode, limited.automaticSteps, undefined, limited.dropDeletesBranch)
      ?.dropBranch,
  ).toEqual({
    deletes: true,
    offered: false,
    line: "A dropped change's pull request closes and its branch on GitHub is deleted. Only the organization's Owner and Admins change this.",
  });
  expect(draftModeRows(all.draftMode, all.automaticSteps)?.dropBranch).toBeUndefined();
});
