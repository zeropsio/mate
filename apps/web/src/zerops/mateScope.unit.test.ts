import { expect, it } from "vite-plus/test";

import { projectShownInScope } from "./mateScope";

// witness: apps/web/src/zerops/mateScope.ts | project.mates > 0 → project.mates >= 0
it("CDS13: Under Mine a project holding only Mates not the viewer's is absent from the menu, while Everyone stands it", () => {
  expect(projectShownInScope("mine", { mates: 0, held: true, active: false })).toBe(false);
  expect(projectShownInScope("everyone", { mates: 0, held: true, active: false })).toBe(true);
});

// witness: apps/web/src/zerops/mateScope.ts | project.mates > 0 → project.mates > 1
it("CDS14: Under Mine a project holding one of the viewer's Mates, or one they are making, stands in the menu", () => {
  expect(projectShownInScope("mine", { mates: 1, held: true, active: false })).toBe(true);
});

// witness: apps/web/src/zerops/mateScope.ts | || !project.held → (removed)
it("CDS-UNHELD: Under Mine a project no Mate holds, such as a production left after its Mate was deleted, stands in the menu and on the overview", () => {
  expect(projectShownInScope("mine", { mates: 0, held: false, active: false })).toBe(true);
});
