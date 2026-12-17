import { expect, it } from "vite-plus/test";

import { draftSettingLiterals, newWorkStartLiteral } from "./__fixtures__/draftSettings.ts";
import { draftSettingRows } from "./draftSettings.ts";

// witness: packages/client-runtime/src/zerops/draftSettings.ts | newWorkStart: newWorkStart?.value, → newWorkStart: newWorkStart?.value ?? "ask",
it("ZV314: The new work setting shows the value HQ holds and stays absent until HQ supplies one; breaks: the page offers a setting an older HQ cannot save", () => {
  const { dropDeletesBranch } = draftSettingLiterals.all;
  expect(draftSettingRows(undefined, dropDeletesBranch)?.newWorkStart).toBeUndefined();
  expect(draftSettingRows(newWorkStartLiteral, undefined)?.newWorkStart).toBe("ask");
  expect(draftSettingRows({ value: "main" }, undefined)?.newWorkStart).toBe("main");
});

// witness: packages/client-runtime/src/zerops/draftSettings.ts | .every((row) => row === undefined)) → .every((row) => row === null))
it("ZV-DRAFT-SETTINGS-NONE: A project HQ sends no draft setting for has none to show; breaks: the merging section offers empty draft settings", () => {
  expect(draftSettingRows(undefined, undefined)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/draftSettings.ts |             offered: dropDeletesBranch.may, →             offered: true,
it("ZV-DROP-BRANCH: Drop's GitHub branch setting is off unless HQ holds it on, and changeable only where HQ offers it to this reader", () => {
  const { all, limited } = draftSettingLiterals;
  expect(draftSettingRows(undefined, all.dropDeletesBranch)?.dropBranch).toEqual({
    deletes: false,
    offered: true,
    line: "A dropped change's pull request closes; its branch on GitHub stays.",
  });
  expect(draftSettingRows(undefined, limited.dropDeletesBranch)?.dropBranch).toEqual({
    deletes: true,
    offered: false,
    line: "A dropped change's pull request closes and its branch on GitHub is deleted. Only the organization's Owner and Admins change this.",
  });
  expect(draftSettingRows(newWorkStartLiteral, undefined)?.dropBranch).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/draftSettings.ts |             follows: previewsFollowMain.value, →             follows: true,
it("ZV-PREVIEWS-FOLLOW: Keep Previews on today's main is off unless HQ holds it on, says what each choice costs, and is changeable only where HQ offers it; breaks: the switch shows Previews following main while HQ leaves them behind", () => {
  const { all, following, limited } = draftSettingLiterals;
  expect(draftSettingRows(undefined, undefined, all.previewsFollowMain)?.previews).toEqual({
    follows: false,
    offered: true,
    line: "When main moves, an accepted change shows Behind main until someone updates its Preview. On, each move costs one build per accepted change.",
  });
  expect(
    draftSettingRows(undefined, undefined, following.previewsFollowMain)?.previews?.follows,
  ).toBe(true);
  expect(
    draftSettingRows(undefined, undefined, limited.previewsFollowMain)?.previews?.offered,
  ).toBe(false);
  expect(draftSettingRows(newWorkStartLiteral, undefined)?.previews).toBeUndefined();
});
