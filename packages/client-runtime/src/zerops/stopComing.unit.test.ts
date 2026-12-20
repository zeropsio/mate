import { expect, it } from "vite-plus/test";

import { stageBeingMade, STAGE_SETTING_UP } from "./stopComing.ts";

const born = { ended: false } as const;

// witness: packages/client-runtime/src/zerops/stopComing.ts |   if (!beingBorn(stop.birth)) return undefined; →   if (false) return undefined;
it("ZV-STAGE-BEING-MADE: A Stage is being made from the press until it runs, and says how far: its import's step, else its first build or its address, while HQ still brings it up; one HQ brought up, or one that failed, is not; breaks: the project row reads Checking what runs here… and the chip Unknown · weather Creating while a Stage is set up", () => {
  const at = (stop: Partial<Parameters<typeof stageBeingMade>[0]>) =>
    stageBeingMade({ deploying: false, deployed: false, ...stop });
  expect(at({ firstDeploy: { kind: "setting-up", step: "app" } })).toEqual({
    step: "adding the app",
  });
  expect(at({ birth: born })).toEqual({ step: undefined });
  expect(at({ birth: born, firstDeploy: { kind: "on-its-way" } })).toEqual({
    step: "first deploy on its way",
  });
  expect(at({ birth: born, deploying: true })).toEqual({ step: "building the app" });
  expect(at({ birth: born, deployed: true })).toEqual({ step: "turning its address on" });
  expect(at({ birth: { ended: true } })).toBeUndefined();
  expect(at({})).toBeUndefined();
  expect(at({ birth: born, firstDeploy: { kind: "failed" } })).toBeUndefined();
  expect(STAGE_SETTING_UP).toBe("Setting up Stage…");
});
