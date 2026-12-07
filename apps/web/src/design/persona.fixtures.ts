import type { MatePersona } from "@t3tools/contracts";

import type { PersonaSheetViewProps } from "~/components/persona/PersonaSheetView";

import type states from "./persona.states";

const house = {
  id: "house",
  name: "House style",
  description: "Plain words, short answers, cite the source",
  instructions: "Use plain words. Keep answers short, and point to the source for every claim.",
  revision: 3,
};
const org = {
  state: "ready",
  templates: [
    house,
    {
      id: "support",
      name: "Support voice",
      description: "How we answer customers",
      instructions: "Answer in the customer's own terms and include their next step.",
      revision: 1,
    },
  ],
  orgName: "KRLS",
  mayWrite: false,
  failure: null,
} satisfies PersonaSheetViewProps["org"];

const written = {
  name: "Short, Czech, no small talk, cite files",
  instructions:
    "Answer in Czech. Keep every answer under ten lines. Name the file and line for each claim. If a number is a guess, call it a guess.",
};
const own = { persona: written, written };
const older = {
  name: "House style",
  instructions: "Keep it short.",
  template: { source: "org" as const, id: house.id, revision: 2 },
};
const houseKey = "org:house";
const ignore = () => {};

const ready = {
  automated: false,
  mate: "Amos",
  offline: false,
  onClearTemplateNotice: ignore,
  onClose: ignore,
  onRetryMate: ignore,
  onRetryOrg: ignore,
  onSaveAsTemplate: ignore,
  org,
  reading: { persona: null, written: null },
  templateNotice: null,
  writable: true,
  write: async () => null,
  writeWritten: async () => null,
} satisfies PersonaSheetViewProps;

export const teacherPersona = {
  name: "Teacher",
  instructions: "Explain why you make a change as you build with the person.",
  template: { source: "premade", id: "teacher", revision: 1 },
} satisfies MatePersona;

export const personaFixtures = {
  default: ready,
  written: { ...ready, reading: own, startExpanded: "written" },
  older: { ...ready, reading: { persona: older, written }, startExpanded: houseKey },
  removed: {
    ...ready,
    org: { ...org, templates: [] },
    reading: { persona: older, written: null },
    startExpanded: houseKey,
  },
  "org-loading": {
    ...ready,
    org: { ...org, state: "loading", templates: [] },
    reading: { persona: older, written: null },
  },
  "org-failed": {
    ...ready,
    org: { ...org, state: "failed", failure: "HQ did not answer", templates: [] },
    reading: { persona: older, written: null },
  },
  "org-stale": { ...ready, org: { ...org, failure: "HQ stopped answering" } },
  "mate-loading": { ...ready, reading: null },
  "mate-failed": { ...ready, reading: null, offline: true },
  offline: { ...ready, reading: own, offline: true, startExpanded: "written" },
  reader: { ...ready, reading: own, writable: false, startExpanded: "written" },
  "org-admin": {
    ...ready,
    org: { ...org, mayWrite: true },
    reading: own,
    startExpanded: "written",
  },
  "write-failed": { ...ready, reading: own, write: async () => "Amos did not answer." },
} satisfies Record<(typeof states.states)[number]["id"], PersonaSheetViewProps>;
