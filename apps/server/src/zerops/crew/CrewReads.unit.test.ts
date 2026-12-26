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

// witness: apps/server/src/zerops/crew/CrewReads.ts | if (tip !== undefined) { → if (tip === "") {
it("CM-DIFFVERSION: A piece's version is read as its commit stands, against the branch it lands into, whatever its copy holds since; breaks: a reviewer names a version and judges edits made after it", () => {
  const tip = "a".repeat(40);
  const script = crewDiffScript({ crew: "crew1", handle: "ada" }, undefined, {
    base: "draft",
    tip,
  });
  expect([
    script.includes("GIT_INDEX_FILE"),
    script.includes("refs/heads/draft"),
    script.split(tip).length - 1,
  ]).toEqual([false, true, 2]);
});
