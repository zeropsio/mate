import { expect, it } from "vite-plus/test";

import { fastestLocation } from "./ZeropsNewProjectForm.logic.ts";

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
