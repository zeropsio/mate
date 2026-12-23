import { expect, it } from "vite-plus/test";

import { placementsOf } from "../hq/placement.ts";
import { takenBotNames } from "./candidates.ts";

// witness: packages/client-runtime/src/zerops/hq/placement.ts | project.mate != null && project.name !== undefined → project.name !== undefined
it("TKN-TAKEN-NAMES: A new Mate's name is judged by the Mates HQ holds, before any project is read; breaks: Create waits on Zerops' search, or a stage's name counts as a Mate's", () => {
  const placements = placementsOf({
    apps: [
      {
        id: "shop",
        name: "Shop",
        projects: [
          { projectId: "ada", kind: "mate", name: "Shop - Ada", mate: {} },
          { projectId: "stage", kind: "stage", name: "Shop - stage", mate: null },
        ],
      },
    ],
    ungrouped: [{ projectId: "bo", mate: {}, name: "Bo" }],
  });
  expect(takenBotNames(placements)).toEqual({ names: ["Ada", "Bo"], complete: true });
  expect(takenBotNames(null)).toEqual({ names: [], complete: false });
});
