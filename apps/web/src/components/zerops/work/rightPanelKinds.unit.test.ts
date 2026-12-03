import { expect, it } from "vite-plus/test";

import { launcherActions, resolveRightPanelAvailability } from "~/rightPanelKinds";

// witness: apps/web/src/rightPanelKinds.ts | availability: (input) => (input.workApp === true ? "available" : "hidden"), → availability: () => "hidden",
it("WK33: Work leads the launcher in a conversation that belongs to an app", () => {
  const input = {
    crewStatus: null,
    gitRepo: true,
    matePersona: null,
    projectOpen: true,
    serverThread: true,
    zeropsPanel: "available",
  } as const;
  const work = launcherActions(resolveRightPanelAvailability({ ...input, workApp: true }));
  expect(work[0]).toMatchObject({ kind: "work", available: true });
  expect(launcherActions(resolveRightPanelAvailability(input))).not.toContainEqual(
    expect.objectContaining({ kind: "work" }),
  );
});
