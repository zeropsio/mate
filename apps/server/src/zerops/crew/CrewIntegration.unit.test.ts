import { expect, it } from "vite-plus/test";

import { foreignCommits, otherLanesByRef } from "./CrewIntegration.ts";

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

// witness: apps/server/src/zerops/crew/CrewIntegration.ts | lane.crew !== own.crew || lane.lane !== own.lane → lane.lane !== own.lane
it("CM-POLICECREWS: Another crew's copy whose crewmate has the same handle is another's; breaks: its crewmate's own commit is reported as this turn's", () => {
  const lane = (crew: string, handle: string) =>
    ({ crew, lane: handle, branch: `crew/${crew}-${handle}` }) as never;
  const onHost = [lane("tea", "builder"), lane("ops", "builder"), lane("tea", "reviewer")];
  expect([...otherLanesByRef({ crew: "tea", lane: "builder" }, onHost).keys()]).toEqual([
    "refs/heads/crew/ops-builder",
    "refs/heads/crew/tea-reviewer",
  ]);
});
