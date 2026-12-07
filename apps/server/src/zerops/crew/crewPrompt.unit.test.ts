import { expect, it } from "vite-plus/test";

import { crewSessionContext, type CrewPromptInput } from "./crewPrompt.ts";

const JOB = "Review every change to the guestbook.";
const INSTRUCTIONS = "Work in small steps and say what you checked.";

const prompt = (persona?: CrewPromptInput["persona"]): string =>
  crewSessionContext({
    member: { handle: "reviewer", kind: "reader" },
    brief: { title: "Guestbook", text: "Ship the guestbook.", doneWhen: [] },
    briefVersion: 1,
    job: JOB,
    jobVersion: 2,
    memory: false,
    ...(persona === undefined ? {} : { persona }),
  });

// witness: apps/server/src/zerops/crew/crewPrompt.ts | ...(input.persona === undefined ? [] : [personaInstructions(input.persona), ""]), → ...(input.persona === undefined ? [] : [""]),
it("CM80: A crewmate's persona is said in its prompt after its job; breaks: a crewmate never hears the persona the person gave it", () => {
  const said = prompt({ name: "Careful engineer", instructions: INSTRUCTIONS });
  expect([said.indexOf(JOB) > -1, said.indexOf(INSTRUCTIONS) > said.indexOf(JOB)]).toEqual([
    true,
    true,
  ]);
});

// witness: apps/server/src/zerops/crew/crewPrompt.ts | ...(input.persona === undefined ? [] : [personaInstructions(input.persona), ""]), → ...[personaInstructions(input.persona ?? null), ""],
it("CM81: A crewmate with no persona is told nothing of one: its prompt ends with its job; breaks: a crewmate without a persona is told of one that no longer applies", () => {
  expect(prompt().trimEnd().endsWith(JOB)).toBe(true);
});
