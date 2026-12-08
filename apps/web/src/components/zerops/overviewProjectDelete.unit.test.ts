import { expect, it } from "vite-plus/test";

import { projectDeleteOnOverview } from "./projects/emptyApps.logic";

// witness: apps/web/src/components/zerops/projects/emptyApps.logic.ts | mayDelete: offer !== "refused" → mayDelete: true
it("MN97: Overview offers a project's Delete where no Mate is in it or coming, pressable once HQ allows deleting the project, drawn and waiting while HQ has not said, and absent where HQ refuses, whatever HQ says the project holds; breaks: a project whose contents HQ has not described has no Delete on Overview while the menu offers it", () => {
  expect(projectDeleteOnOverview(true, "allowed")).toBe("pressable");
  expect(projectDeleteOnOverview(true, "refused")).toBeUndefined();
  expect(projectDeleteOnOverview(true, "unknown")).toBe("waits");
  for (const withoutMate of [false, undefined]) {
    expect(projectDeleteOnOverview(withoutMate, "allowed")).toBeUndefined();
    expect(projectDeleteOnOverview(withoutMate, "refused")).toBeUndefined();
    expect(projectDeleteOnOverview(withoutMate, "unknown")).toBeUndefined();
  }
});
