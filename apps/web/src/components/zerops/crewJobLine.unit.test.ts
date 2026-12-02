import { expect, it } from "vite-plus/test";

import { crewJobWithLine } from "../../zerops/crew/crewHome";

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
