import { expect, it } from "vite-plus/test";

import { crewDiffScript } from "./CrewReads.ts";

// witness: apps/server/src/zerops/crew/CrewReads.ts | ${git({ lane: seat }, ["add", "-A"])} && → true &&
it("CM-DIFFNOW: A crewmate's changes are read with the edits and new files of the turn it is in, through an index of the read's own; breaks: a builder waiting for another's new file is told there are no changes", () => {
  const script = crewDiffScript({ crew: "crew1", handle: "ada" }, "src/arm.ts");
  const taken = script.indexOf("add -A");
  expect(script.indexOf('GIT_INDEX_FILE="$scratch/index"')).toBeGreaterThan(0);
  expect(taken).toBeGreaterThan(script.indexOf('GIT_INDEX_FILE="$scratch/index"'));
  expect(script.indexOf("diff --cached")).toBeGreaterThan(taken);
});
