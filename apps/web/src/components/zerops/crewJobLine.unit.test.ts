import { expect, it } from "vite-plus/test";

import { crewJobWithLine } from "../../zerops/crew/crewHome";
import { crewJobLinePut } from "../../zerops/crew/useCrewJobLine";

// witness: apps/web/src/zerops/crew/crewHome.ts | jobOf(line.replace(/\s*[\r\n]+\s*/gu, " ").trim(), jobParts(job).howItWorks); → jobOf(line.replace(/\s*[\r\n]+\s*/gu, " ").trim(), "");
it("MN344: A crewmate's job written in place on its page replaces only the job's first line, a line break in it read as a space, and keeps what the crewmate is told past that line; breaks: a quick edit of the job wipes its How it works, or a pasted line break moves half the job into it.", () => {
  expect(
    crewJobWithLine(
      "You review every change to the world's rules.\n\nNothing may break a saved world.\n",
      "You review each finished section\nagainst the goal.",
    ),
  ).toBe(
    "You review each finished section against the goal.\n\nNothing may break a saved world.\n",
  );
});

// witness: apps/web/src/zerops/crew/useCrewJobLine.ts | presses: [{ _tag: "jobSave", handle, apply: "nextTurn" }], → presses: [],
it("MN-JOBSAVE: Saving a job sends the edited file and its next-turn instruction together so closing the tab cannot separate them", () => {
  const files = [{ path: "jobs/writer.md", content: "Build.\nKeep the checks green.\n" }];
  expect(crewJobLinePut("crew2", files, "writer", "Review.")).toEqual({
    crewId: "crew2",
    files: [{ path: "jobs/writer.md", content: "Review.\nKeep the checks green.\n" }],
    presses: [{ _tag: "jobSave", handle: "writer", apply: "nextTurn" }],
  });
});
