import { expect, it } from "vite-plus/test";

import { crewSessionContext, type CrewPromptInput } from "./crewPrompt.ts";
import { claimAnswerCard } from "./engine/cards.ts";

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

/** Words that send an agent to run the tests in its own turn: the repository's CI runs them. */
const TESTS_IN_TURN =
  /npm test|run the tests|full build passes|build, type-check, tests|builds and tests run in/i;

// witness: apps/server/src/zerops/crew/crewPrompt.ts | "- A Done when says what the code does, never a test run: the repository's CI runs the tests on the Draft's pull request, and a writer's check runs on its tree as it lands.", → "- A piece that changes shared fixtures or build config is done only when the full build passes in its owner's copy, every app that uses them included: say so in its Done when, and accept it only on that result.",
it("CM-CITESTS: No crewmate's rules, the lead's and a reader's included, and no ending of a request to show a copy on dev send an agent to build or run the tests in its turn: the repository's CI runs the tests on the Draft's pull request; breaks: crewmates spend their turns on test runs CI repeats, and the lead holds pieces until a full build passes in a copy", () => {
  const rules = (kind: "lead" | "reader") =>
    crewSessionContext({
      member: { handle: kind, kind },
      brief: { title: "Guestbook", text: "Ship the guestbook.", doneWhen: [] },
      briefVersion: 1,
      job: JOB,
      jobVersion: 1,
      memory: false,
    });
  const endings = (["no-server", "unreadable", "declined", "timed-out"] as const).map(
    (ending) => claimAnswerCard("appdev", ending).text,
  );
  const said = [rules("lead"), rules("reader"), ...endings];
  expect([
    said.filter((text) => TESTS_IN_TURN.test(text)),
    said.every((text) => text.includes("CI")),
  ]).toEqual([[], true]);
});
