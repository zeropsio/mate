import { expect, it } from "vite-plus/test";

import type { HqJob } from "./hq/environments.ts";
import {
  firstDeploy,
  stageBeingMade,
  stageMadeCount,
  stageMadeSaid,
  STAGE_SETTING_UP,
} from "./stopComing.ts";

const born = { ended: false } as const;

// witness: packages/client-runtime/src/zerops/stopComing.ts |   if (stop.deploying) return madeAt("build"); →   if (false) return madeAt("build");
it("ZV-STAGE-BEING-MADE: A Stage is being made from the press until it runs, and says how far as a step of four: its import's step, else its first build or its address while HQ still brings it up, and its first deploy after HQ brought it up while nothing runs yet; one that runs, or one that failed, is not; breaks: the project row reads building main, or Checking what runs here…, while a Stage is set up", () => {
  const at = (stop: Partial<Parameters<typeof stageBeingMade>[0]>) =>
    stageBeingMade({ deploying: false, deployed: false, ...stop });
  expect(at({ firstDeploy: { kind: "setting-up", step: "project" } })).toEqual({
    step: "making the project",
    at: 0,
  });
  expect(at({ firstDeploy: { kind: "setting-up", step: "app" } })).toEqual({
    step: "adding the app",
    at: 1,
  });
  expect(at({ birth: born })).toEqual({ step: undefined, at: undefined });
  expect(at({ birth: born, firstDeploy: { kind: "on-its-way" } })).toEqual({
    step: "first deploy on its way",
    at: 2,
  });
  expect(at({ birth: born, deploying: true })).toEqual({ step: "building the app", at: 2 });
  expect(at({ birth: born, deployed: true })).toEqual({ step: "turning its address on", at: 3 });
  // HQ ended bringing it up and its first deploy builds: still being made, never "building main".
  expect(at({ birth: { ended: true }, deploying: true })).toEqual({
    step: "building the app",
    at: 2,
  });
  expect(at({ birth: { ended: true }, firstDeploy: { kind: "on-its-way" } })?.at).toBe(2);
  expect(at({ birth: { ended: true } })).toBeUndefined();
  expect(at({ birth: { ended: true }, deploying: true, deployed: true })).toBeUndefined();
  expect(at({})).toBeUndefined();
  expect(at({ birth: born, firstDeploy: { kind: "failed" } })).toBeUndefined();
  expect(STAGE_SETTING_UP).toBe("Being created");
});

// witness: packages/client-runtime/src/zerops/stopComing.ts |   if (made.at === undefined) return made.step; →   if (true) return made.step;
it("ZV-STAGE-MADE-SAID: How far a Stage being made has got is said the same on every surface, its step of four first; breaks: a row says the step's words with no count, or a count with no words", () => {
  expect(stageMadeSaid({ step: "adding the app", at: 1 })).toBe("2 of 4 · adding the app");
  expect(stageMadeSaid({ step: undefined, at: 0 })).toBe("1 of 4");
  expect(stageMadeSaid({ step: undefined, at: undefined })).toBeUndefined();
  expect(stageMadeCount({ step: "adding the app", at: 1 })).toBe("2 of 4");
});

// witness: packages/client-runtime/src/zerops/stopComing.ts | ({ state }) => state === "unresolved" || state === "unknown", → ({ state }) => state === "unresolved",
it("ZV-FIRST-NEWWORD: A Stage's first deploy in a state newer than this build says it can't be read; breaks: the row says nothing is under way while HQ deploys", () => {
  const deploy = { state: "unknown", reason: null } as HqJob;
  expect(firstDeploy({ deploys: [deploy], keyGap: false })).toEqual({
    kind: "unresolved",
    reason:
      "How this deploy stands could not be read by this version of Mate. Reload to update it.",
  });
});
