import { expect, it } from "vite-plus/test";

import { memberProjectCount } from "./people.logic";

// witness: apps/web/src/components/settings/teamSettings.logic.ts | reach.projects.length + reach.unnamed → reach.projects.length
it("SNPE1: A People row counts projects whose names the viewer cannot see and leaves the count open while access is being read.", () => {
  const orchard = { key: "orchard", name: "Orchard", groupId: "orchard" };
  expect(memberProjectCount({ kind: "projects", projects: [orchard], unnamed: 2 })).toBe(3);
  expect(memberProjectCount({ kind: "projects", projects: [], unnamed: 0 })).toBe(0);
  expect(memberProjectCount({ kind: "everything" })).toBe("all");
  expect(memberProjectCount(null)).toBeNull();
});
