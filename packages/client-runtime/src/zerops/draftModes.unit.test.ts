import { expect, it } from "vite-plus/test";

import { draftModeLiterals } from "./__fixtures__/draftModes.ts";
import { draftModeRows } from "./draftModes.ts";
import { newWorkStartLiteral } from "./standingLiterals.ts";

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
