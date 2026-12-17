import { DEFAULT_SERVER_SETTINGS, type MatePersona } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { personaPage, personaSettingsWrite, writtenPersonaWrite } from "./PersonaPanel.logic";

const copied = {
  name: "House style",
  instructions: "Keep every answer short.",
  template: { source: "org", id: "house", revision: 2 },
} satisfies MatePersona;
const org = { orgName: "Acme", templates: [], failure: null, mayWrite: false };

// witness: apps/web/src/components/persona/PersonaPanel.logic.ts | personaPatch: ownInUse ? { writtenPersona: text, persona: text } : { writtenPersona: text }, → personaPatch: { writtenPersona: text, persona: text },
it("PS2: Keeping or deleting the Mate's written persona moves the persona in use only while it is that text.", () => {
  const own = { name: "Short and Czech", instructions: "Answer in Czech." };
  const edited = { name: "Short and Czech", instructions: "Answer in Czech, in ten lines." };
  const settings = (persona: MatePersona | null, writtenPersona: typeof own | null | undefined) => {
    const { writtenPersona: _slot, ...older } = DEFAULT_SERVER_SETTINGS;
    return writtenPersona === undefined
      ? { ...older, persona }
      : { ...DEFAULT_SERVER_SETTINGS, persona, writtenPersona };
  };
  expect(writtenPersonaWrite(edited, settings(copied, own))).toEqual({
    personaPatch: { writtenPersona: edited },
  });
  expect(writtenPersonaWrite(null, settings(copied, own))).toEqual({
    personaPatch: { writtenPersona: null },
  });
  expect(writtenPersonaWrite(edited, settings(own, own))).toEqual({
    personaPatch: { writtenPersona: edited, persona: edited },
  });
  expect(writtenPersonaWrite(null, settings(own, own))).toEqual({
    personaPatch: { writtenPersona: null, persona: null },
  });
  expect(writtenPersonaWrite(null, settings(own, undefined))).toEqual({
    patch: { persona: null },
  });
});

// witness: apps/web/src/components/persona/PersonaPanel.logic.ts | persona.template !== undefined || → false ||
it("PS-WRITTEN: A hand-written persona put in use is kept as the Mate's written persona in the same write, and a template's copy leaves the written one alone; breaks: a later switch away and back restores an older text than the one last saved", () => {
  const own = { name: "Short and Czech", instructions: "Answer in Czech." } satisfies MatePersona;
  const copy = {
    ...own,
    template: { source: "premade", id: "terse", revision: 1 },
  } satisfies MatePersona;
  const { writtenPersona: _slot, ...older } = DEFAULT_SERVER_SETTINGS;

  expect(personaSettingsWrite(own, DEFAULT_SERVER_SETTINGS)).toEqual({
    personaPatch: { writtenPersona: own, persona: own },
  });
  expect(personaSettingsWrite(copy, DEFAULT_SERVER_SETTINGS)).toEqual({ patch: { persona: copy } });
  expect(personaSettingsWrite(null, DEFAULT_SERVER_SETTINGS)).toEqual({ patch: { persona: null } });
  expect(personaSettingsWrite(own, { ...older, persona: null })).toEqual({
    patch: { persona: own },
  });
});

// witness: apps/web/src/components/persona/PersonaPanel.logic.ts | written == null || ownInUse ? null : → written == null ? null :
it("PS-KEPT: The Persona page offers the Mate's written persona to come back to while a template or no persona is in use, and never beside itself while it is the one in use; breaks: the person's own text has no way back after a switch, or it stands twice on the page", () => {
  const own = { name: "Short and Czech", instructions: "Answer in Czech." };
  const page = (persona: MatePersona | null) =>
    personaPage({
      mate: "Amos",
      reading: { persona, written: own },
      premade: [],
      org: { ...org, state: "ready" },
    });

  expect(page(copied)).toMatchObject({ kind: "ready", kept: own });
  expect(page(null)).toMatchObject({ kind: "ready", persona: null, kept: own });
  expect(page(own)).toMatchObject({ kind: "ready", persona: { name: own.name }, kept: null });
});
