import { expect, it } from "vite-plus/test";

import { appStillUnmerged, type FirstMerge } from "./firstMerge.logic";

// witness: apps/web/src/zerops/firstMerge.logic.ts |   (held.changes?.length === 0 && →   (held.changes?.length !== 0 &&
it("CDS-FIRST-MERGE: Put live leads to the open change where nothing is merged, and where only the project's setup is, HQ refuses to release that and the app waits in a change; breaks: a new project's owner is told to have a Mate repair a file that comes with the change they have not merged", () => {
  const ready: FirstMerge = { kind: "ready", changes: [{ number: 1, title: "Build the shop" }] };
  const nothing: FirstMerge = { kind: "nothing", mate: undefined, refused: undefined };
  const stands = (
    nothingMerged: boolean,
    changes: ReadonlyArray<string> | undefined,
    findings: ReadonlyArray<string> | undefined,
    first: FirstMerge,
  ) => appStillUnmerged({ nothingMerged, changes, findings, first });
  expect(stands(true, undefined, undefined, nothing)).toBe(true);
  expect(stands(false, [], ["no setup for app"], ready)).toBe(true);
  // The code is on main without a change of its own, and it can go out.
  expect(stands(false, [], [], ready)).toBe(false);
  expect(stands(false, [], undefined, ready)).toBe(false);
  // No change to merge: what HQ found is the Mate's to fix.
  expect(stands(false, [], ["no setup for app"], nothing)).toBe(false);
  // The app is merged, and what HQ found is about it.
  expect(stands(false, ["Build the shop"], ["no setup for app"], ready)).toBe(false);
  expect(stands(false, undefined, ["no setup for app"], ready)).toBe(false);
});
