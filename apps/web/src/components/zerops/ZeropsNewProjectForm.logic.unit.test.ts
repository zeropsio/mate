import { expect, it } from "vite-plus/test";

import { fastestLocation, locationsError } from "./ZeropsNewProjectForm.logic.ts";

// witness: apps/web/src/components/zerops/ZeropsNewProjectForm.logic.ts | if (locations.some(({ latencyMs }) => latencyMs === undefined)) return undefined; → if (false) return undefined;
it("MN-FASTEST: New project marks the nearest region Fastest only once every region is measured, and never a region that is the only one", () => {
  const prague = { id: "prg", latencyMs: 18 };
  const frankfurt = { id: "fra", latencyMs: 9 };
  const singapore = { id: "sin", latencyMs: 210 };
  const unmeasured: { id: string; latencyMs?: number } = { id: "fra" };
  expect(fastestLocation([prague, frankfurt, singapore])?.id).toBe("fra");
  expect(fastestLocation([prague, unmeasured, singapore])).toBeUndefined();
  expect(fastestLocation([frankfurt])).toBeUndefined();
});

// witness: apps/web/src/components/zerops/ZeropsNewProjectForm.logic.ts | status === "failed" && !known → status === "failed"
it("MN-PLACESKEPT: Locations that fail to be read again keep Create on with the ones known, and hold it only while none is; breaks: a lost connection during the form leaves Create off", () => {
  expect(locationsError("failed", true)).toBeNull();
  expect(locationsError("failed", false)).toBe("Couldn't load the locations.");
  expect(locationsError("loading", false)).toBeNull();
});
