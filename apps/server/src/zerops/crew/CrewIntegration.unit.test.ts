import { expect, it } from "vite-plus/test";

import { foreignCommits } from "./CrewIntegration.ts";

// witness: apps/server/src/zerops/crew/CrewIntegration.ts | return sha === "" || committer === CREW_GIT_IDENTITY.email ? [] : [sha]; → return [];
it("CM-FOREIGN: A landing finds the commits a copy holds that the crew did not make, another branch's work that would go in with the piece, and only those; breaks: a piece lands a Draft's code nobody accepted onto the tree", () => {
  expect(
    foreignCommits([
      `${"a".repeat(40)} crew@zerops.io`,
      `${"b".repeat(40)} mate@example.com`,
      `${"c".repeat(40)} crew@zerops.io`,
      "",
    ]),
  ).toEqual(["b".repeat(40)]);
});
