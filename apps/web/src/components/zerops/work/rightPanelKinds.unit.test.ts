import { expect, it } from "vite-plus/test";

import { launcherActions, resolveRightPanelAvailability } from "~/rightPanelKinds";

// witness: apps/web/src/rightPanelKinds.ts | availability: () => "hidden", → availability: () => "available",
it("WK33: Work is hidden from the panel launcher before the sidebar mounts", () => {
  const availability = resolveRightPanelAvailability({
    crewStatus: null,
    gitRepo: true,
    matePersona: null,
    projectOpen: true,
    serverThread: true,
    zeropsPanel: "available",
  });
  expect(availability.work).toBe("hidden");
  expect(launcherActions(availability)).not.toContainEqual(
    expect.objectContaining({ kind: "work" }),
  );
});
