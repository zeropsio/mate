import { DEFAULT_SERVER_SETTINGS, type MatePersona } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { personaSettingsWrite } from "../persona/PersonaPanel.logic";
import { personaChoices } from "../persona/PersonaPicker.logic";

// witness: apps/web/src/components/persona/PersonaPicker.logic.ts | if (persona?.template?.source === "org" && templateInUse === undefined) { → if (persona?.template?.source === "org" && templateInUse === undefined && org.state === "ready") {
it("CS25: The composer list keeps the Mate's saved organization persona picked while the organization's templates are unread; breaks: the list opens with no persona picked until HQ answers", () => {
  const saved = {
    name: "House style",
    instructions: "Prefer short answers and include a reproduction.",
    template: { source: "org", id: "house-style", revision: 3 },
  } satisfies MatePersona;
  const list = personaChoices("Amos", saved, null, {
    state: "loading",
    orgName: "KRLS",
    templates: [],
    failure: null,
    mayWrite: false,
  });

  const organization = list.groups.find((group) => group.id === "org");
  expect(organization?.choices[0]).toEqual(list.active);
  expect(list.active.persona).toEqual(saved);
});

// witness: apps/web/src/components/persona/PersonaPanel.logic.ts | persona.template !== undefined || → false ||
it("CS26: A hand-written persona put in use is kept as the Mate's written persona in the same write, and a template's copy leaves the written one alone; breaks: a later switch away and back restores an older text than the one last saved", () => {
  const own = { name: "Short and Czech", instructions: "Answer in Czech." } satisfies MatePersona;
  const copy = {
    ...own,
    template: { source: "premade", id: "terse", revision: 1 },
  } satisfies MatePersona;
  const older = { ...DEFAULT_SERVER_SETTINGS };
  delete (older as { writtenPersona?: unknown }).writtenPersona;

  expect(personaSettingsWrite(own, DEFAULT_SERVER_SETTINGS)).toEqual({
    personaPatch: { writtenPersona: own, persona: own },
  });
  expect(personaSettingsWrite(copy, DEFAULT_SERVER_SETTINGS)).toEqual({ patch: { persona: copy } });
  expect(personaSettingsWrite(null, DEFAULT_SERVER_SETTINGS)).toEqual({ patch: { persona: null } });
  expect(personaSettingsWrite(own, older)).toEqual({ patch: { persona: own } });
});

// witness: apps/web/src/components/persona/PersonaPanel.logic.ts | !(written != null && samePersona(persona, written)) && → true &&
it("CS27: The composer list keeps the Mate's written persona as its own row while another is in use, and a switch away from a kept text asks nothing; breaks: a two-press switch asks first or the person's own text has no row to come back to", () => {
  const own = { name: "Short and Czech", instructions: "Answer in Czech." } satisfies MatePersona;
  const teacher = {
    name: "Teacher",
    instructions: "Explain why.",
    template: { source: "premade", id: "teacher", revision: 1 },
  } satisfies MatePersona;
  const org = {
    state: "ready",
    orgName: "KRLS",
    templates: [],
    failure: null,
    mayWrite: false,
  } as const;

  const beside = personaChoices("Amos", teacher, own, org);
  const written = beside.groups.find((group) => group.id === "written");
  expect(written?.choices.map((choice) => choice.persona)).toEqual([own]);
  expect(personaChoices("Amos", own, own, org).requiresConfirmation).toBe(false);
  expect(personaChoices("Amos", own, null, org).requiresConfirmation).toBe(true);
  expect(personaChoices("Amos", own, undefined, org).requiresConfirmation).toBe(true);
});

// witness: apps/web/src/components/persona/PersonaPicker.logic.ts | const said = row.template.description === "" ? {} : { detail: row.template.description }; → const said = {};
it("CS+1: Every persona in the composer list says what it does under its name, the one in use too, and No persona says what having none means; breaks: a person picks Direct or Reviewer from bare names, not knowing what either does", () => {
  const teacher = {
    name: "Teacher",
    instructions: "Explain why.",
    template: { source: "premade", id: "teacher", revision: 1 },
  } satisfies MatePersona;
  const list = personaChoices("Amos", teacher, null, {
    state: "ready",
    orgName: "KRLS",
    templates: [],
    failure: null,
    mayWrite: false,
  });
  const choices = list.groups.flatMap((group) => group.choices);
  const detailOf = (name: string | null) =>
    choices.find((choice) => (choice.persona?.name ?? null) === name)?.detail;

  expect(detailOf(null)).toBe("Amos answers as its agent does");
  expect(detailOf("Teacher")).toBe("Builds with you and explains why, so you learn as you go.");
  expect(choices.every((choice) => choice.detail !== undefined)).toBe(true);
});
