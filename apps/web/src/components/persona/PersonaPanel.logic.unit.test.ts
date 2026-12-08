import { DEFAULT_SERVER_SETTINGS, type MatePersona } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { personaFromTemplate, personaSheet, writtenPersonaWrite } from "./PersonaPanel.logic";

const template = {
  id: "house",
  name: "New house style",
  description: "How we write",
  instructions: "Cite the sources.",
  revision: 3,
};
const copied = {
  name: "House style",
  instructions: "Keep every answer short.",
  template: { source: "org", id: template.id, revision: 2 },
} satisfies MatePersona;
const org = { orgName: "KRLS", templates: [], failure: null, mayWrite: false };
const input = {
  mate: "Amos",
  automated: false,
  reading: { persona: copied, written: null },
  writable: true,
  premade: [],
} as const;

// witness: apps/web/src/components/persona/PersonaPanel.logic.ts | if (missingHere) { → if (missingHere && org.state === "ready") {
it("PS+1: The selected Persona row keeps the Mate's saved name and text as templates load, fail, change or disappear.", () => {
  for (const [result, removed] of [
    [{ ...org, state: "loading" }, false],
    [{ ...org, state: "failed", failure: "HQ was unavailable" }, false],
    [{ ...org, state: "ready", failure: "HQ was unavailable" }, false],
    [{ ...org, state: "ready" }, true],
  ] as const) {
    const model = personaSheet({ ...input, org: result });
    expect(model.activeKey).toBe("org:house");
    expect(model.groups[0]?.rows).toEqual([
      expect.objectContaining({ key: "org:house", name: copied.name, persona: copied }),
    ]);
    expect(model.groups[0]?.rows[0]?.missing).toBe(removed || undefined);
  }
  const model = personaSheet({ ...input, org: { ...org, state: "ready", templates: [template] } });
  expect(model.activeKey).toBe("org:house");
  expect(model.groups[0]?.rows[0]?.missing).toBeUndefined();
  expect(model.groups[0]?.rows).toEqual([
    expect.objectContaining({
      name: copied.name,
      persona: copied,
      newer: personaFromTemplate("org", template),
    }),
  ]);

  const written = { name: "Direct", instructions: "Say what changed." };
  const handwritten = personaSheet({
    ...input,
    org: { ...org, state: "ready" },
    reading: { persona: written, written: null },
  });
  expect(handwritten.own).toMatchObject({ key: handwritten.activeKey, persona: written });
});

// witness: apps/web/src/components/persona/PersonaPanel.logic.ts | personaPatch: ownInUse ? { writtenPersona: text, persona: text } : { writtenPersona: text }, → personaPatch: { writtenPersona: text, persona: text },
it("PS+2: Keeping or deleting the Mate's written persona moves the persona in use only while it is that text.", () => {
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
