import { expect, it } from "vite-plus/test";

import { draftSettingLiterals, newWorkStartLiteral } from "./__fixtures__/draftSettings.ts";
import { draftSettingRows, followMainAsk } from "./draftSettings.ts";
import { standingLiterals } from "./standingLiterals.ts";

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

// witness: packages/client-runtime/src/zerops/draftSettings.ts |     copyStanding(change).behind !== undefined && →     true &&
it("ZV-FOLLOW-MAIN-ASK: Turning Previews on today's main asks only about the accepted changes Behind main this reader may update, each at its accepted version; breaks: the dialog offers to rebuild changes that are not behind, or turns on silently while some are", () => {
  const { mainMoved, mainMovedMerger, mergeableSoleMerger, rebuilding } = standingLiterals;
  const behind = (
    number: number,
    version: number,
    literal: typeof mainMoved | typeof mainMovedMerger,
  ) => ({
    number,
    ...literal,
    acceptedVersion: { number: version },
  });
  expect(
    followMainAsk([
      { number: 3, ...mergeableSoleMerger, acceptedVersion: { number: 1 } },
      { number: 4, ...rebuilding, acceptedVersion: { number: 2 } },
      {
        number: 5,
        ...mergeableSoleMerger,
        may: ["review", "rebuild"],
        acceptedVersion: { number: 1 },
      },
    ]),
  ).toBeUndefined();
  expect(followMainAsk([])).toBeUndefined();
  const one = followMainAsk([behind(14, 2, mainMoved)]);
  expect(one?.behind).toEqual([{ number: 14, expectedVersion: 2 }]);
  expect(one?.title).toBe("1 accepted change is behind main. Update its Preview now?");
  const two = followMainAsk([
    behind(14, 2, mainMoved),
    { number: 3, ...mergeableSoleMerger, acceptedVersion: { number: 1 } },
    behind(9, 1, mainMovedMerger),
    { number: 8, ...mainMoved, may: ["review"], acceptedVersion: { number: 1 } },
  ]);
  expect(two?.behind).toEqual([
    { number: 14, expectedVersion: 2 },
    { number: 9, expectedVersion: 1 },
  ]);
  expect(two?.title).toBe("2 accepted changes are behind main. Update their Previews now?");
  expect([two?.confirm, two?.cancel, two?.working]).toEqual([
    "Update all",
    "Not now",
    "Updating 2 Previews…",
  ]);
  expect(one?.working).toBe("Updating the Preview…");
});
