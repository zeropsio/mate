import { expect, it } from "vite-plus/test";

import { crewSessionContext, type CrewPromptInput } from "./crewPrompt.ts";
import { crewLane } from "./CrewDefinition.ts";
import { MATE_CAN } from "./CrewPolicy.ts";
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

const readerPrompt = (crewTools = true): string =>
  crewSessionContext({
    member: { handle: "Wren", kind: "reader" },
    brief: { title: "Pricing", text: "Ship the pricing page.", doneWhen: [] },
    briefVersion: 1,
    job: JOB,
    jobVersion: 1,
    memory: false,
    crewTools,
  });

// witness: apps/server/src/zerops/crew/crewPrompt.ts | A search from the service root finds landed work and skips .crew. → A search from the service root finds all work.
it("CM-SEARCHCOPY: Readers learn that service searches skip .crew and where to search for the changes under review; breaks: a reader reports a file missing after searching only the service", () => {
  for (const crewTools of [true, false]) {
    const rules = readerPrompt(crewTools);
    expect(rules).toContain("service root finds landed work and skips .crew");
    expect(rules).toContain("search inside the copy at the path on your card");
  }
});

const writerPrompt = (runsApp: boolean): string =>
  crewSessionContext({
    member: {
      handle: "Ada",
      kind: "writer",
      lane: crewLane(
        { host: "appdev", mountPath: "/var/www/appdev", remotePath: "/var/www" },
        { crew: "main", handle: "ada" },
      ),
      drawing: { designs: "/var/www/designs", guide: "/var/www/designs/GUIDE.md" },
      runsApp,
    },
    brief: { title: "Pricing", text: "Ship the pricing page.", doneWhen: [] },
    briefVersion: 1,
    job: JOB,
    jobVersion: 1,
    memory: false,
  });

// witness: apps/server/src/zerops/crew/crewPrompt.ts | kind === "writer" ? COMPUTER_OF_A_BUILDER : COMPUTER_OF_OTHERS → COMPUTER_OF_OTHERS
it("CM-COMPUTER: A builder is told how it uses the person's computer itself, a lead and a reader that a builder does it for them, and one without crew tools nothing of it; breaks: a builder times a 3D page in a container, or a reviewer calls a command it does not have", () => {
  const told = (kind: "lead" | "reader", crewTools: boolean) =>
    crewSessionContext({
      member: { handle: kind, kind },
      brief: { title: "Pricing", text: "Ship the pricing page.", doneWhen: [] },
      briefVersion: 1,
      job: JOB,
      jobVersion: 1,
      memory: false,
      crewTools,
    });
  const says = (prompt: string) => [
    prompt.includes("computer copy"),
    prompt.includes("The person's own computer"),
  ];
  expect([
    says(writerPrompt(true)),
    says(told("lead", true)),
    says(told("reader", true)),
    says(told("reader", false)),
  ]).toEqual([
    [true, true],
    [false, true],
    [false, true],
    [false, false],
  ]);
});

// witness: apps/server/src/zerops/crew/crewPrompt.ts | const MATE_GIVES_READER = mateGives(""); → const MATE_GIVES_READER = "";
it("CM-MATEGIVES: A builder and a reader are told their Mate gives them what is closed to them, in the words the refusals use; breaks: a reviewer asks the person for a file its Mate can open", () => {
  const reader = crewSessionContext({
    member: { handle: "Wren", kind: "reader" },
    brief: { title: "Pricing", text: "Ship the pricing page.", doneWhen: [] },
    briefVersion: 1,
    job: JOB,
    jobVersion: 1,
    memory: false,
  });
  expect([writerPrompt(true), reader].map((text) => text.includes(MATE_CAN))).toEqual([true, true]);
});

// witness: apps/server/src/zerops/crew/crewPrompt.ts | ${runsApp ? → ${!runsApp ?
it("CM-APPSTAYS: A builder leaves its app running for a review only where its copy has a port to open it at; breaks: a builder starts an app nobody can open", () => {
  const stays = (runsApp: boolean) => writerPrompt(runsApp).includes("for whoever reviews it");
  expect([stays(true), stays(false)]).toEqual([true, false]);
});
