import { expect, it } from "vite-plus/test";

import { projectShownInScope } from "./mateScope";

// witness: apps/web/src/zerops/mateScope.ts | project.mates > 0 → project.mates >= 0
it("CDS+1: Under Mine a project holding none of the viewer's Mates and none they are making is absent from the menu, while Everyone stands it", () => {
  expect(projectShownInScope("mine", { mates: 0, active: false })).toBe(false);
  expect(projectShownInScope("everyone", { mates: 0, active: false })).toBe(true);
});

// witness: apps/web/src/zerops/mateScope.ts | project.mates > 0 → project.mates > 1
it("CDS+2: Under Mine a project holding one of the viewer's Mates, or one they are making, stands in the menu", () => {
  expect(projectShownInScope("mine", { mates: 1, active: false })).toBe(true);
});
