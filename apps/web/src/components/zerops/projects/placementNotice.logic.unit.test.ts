import { expect, it } from "vite-plus/test";
import { placementWait } from "./placementNotice.logic";

// witness: apps/web/src/components/zerops/projects/placementNotice.logic.ts | hq.capped || hq.unreachable → hq.capped
it("ARR-PLACEMENT-HQ-UNREACHABLE: The cards stop standing in for HQ's placement and say they are not loaded yet once HQ failing its first answer is unreachable past its grace, as the menu says it; breaks: the cards stay a loading stand-in until HQ's retries cap.", () => {
  const status = { complete: false, reconnecting: false };
  const hq = { capped: false, unreachable: false };
  expect(placementWait(status, hq)).toEqual({ notice: "Loading your projects…", reading: true });
  expect(placementWait(status, { ...hq, unreachable: true })).toEqual({
    notice: "Projects not loaded yet — trying again",
    reading: false,
  });
  expect(placementWait(status, { ...hq, capped: true })).toEqual({
    notice: "Projects not loaded yet — trying again",
    reading: false,
  });
  expect(placementWait({ complete: true, reconnecting: false }, hq)).toEqual({
    notice: undefined,
    reading: false,
  });
  expect(placementWait({ ...status, unavailableReason: "refused" }, hq)).toEqual({
    notice: "Projects not loaded — they couldn't be read",
    reading: false,
  });
});
