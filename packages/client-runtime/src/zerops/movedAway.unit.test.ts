import { expect, it } from "vite-plus/test";

import type { HqStructure } from "./hq/client.ts";
import { groupsHere, movedAwayProjects } from "./movedAway.ts";

const mate = { face: "", elsewhereSince: "2026-12-30T10:00:00.000Z" };
const structure: HqStructure = {
  ungrouped: [{ projectId: "loose", mate }],
  apps: [
    {
      id: "shop",
      name: "Shop",
      projects: [
        { projectId: "rye", kind: "mate", mate },
        { projectId: "site", kind: "stage", mate: null },
      ],
      hiddenEnvironments: [
        { id: "live", tier: "production", elsewhere: true },
        { id: "test", tier: "stage" },
      ],
    },
  ],
};

// witness: packages/client-runtime/src/zerops/movedAway.ts | !moved.has(projectId) → projectId !== ""
it("ZV-GROUPSHERE: What another organization has is named wherever HQ lists it, in an application, outside any or hidden from the reader, and giving access covers only what is here; breaks: adding a person to a project fails because one of its places is no longer this organization's", () => {
  expect([...movedAwayProjects(structure)].toSorted()).toEqual(["live", "loose", "rye"]);
  const groups = [
    { groupId: "shop", projects: ["rye", "site", "live"].map((projectId) => ({ projectId })) },
  ];
  expect(groupsHere(groups, structure)).toEqual([
    { groupId: "shop", projects: [{ projectId: "site" }] },
  ]);
  expect(groupsHere(groups, null)).toBe(groups);
});
