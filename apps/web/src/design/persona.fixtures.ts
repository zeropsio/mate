import type { ComponentProps } from "react";

import type { PersonaPanelBody } from "~/components/persona/PersonaPanel";

import type mateStates from "./mate-persona.states";
import type states from "./persona.states";

export type PersonaPanelProps = ComponentProps<typeof PersonaPanelBody>;
type Persona = NonNullable<NonNullable<PersonaPanelProps["reading"]>["persona"]>;

const house = {
  id: "acme-house",
  name: "Acme house style",
  description: "How Acme writes and ships client work.",
  revision: 3,
  instructions: `Work the way Acme's team does.
- Write commit messages and change titles in plain English, present tense.
- Keep pull requests small; one concern each.
- Before calling something done, check it on the preview at phone and desktop widths.
- Ask before adding a new dependency.`,
};

const org = {
  state: "ready",
  templates: [
    house,
    {
      id: "support-desk",
      name: "Support desk",
      description: "Answers customers' questions about their projects, kindly.",
      revision: 1,
      instructions:
        "Explain what you find in the customer's own terms, and never change Production.",
    },
  ],
  orgName: "Acme",
  mayWrite: false,
  failure: null,
} satisfies PersonaPanelProps["org"];

// The Mate stores the copied text and revision independently of the template catalogue.
const reviewer = {
  name: "Reviewer",
  instructions: `Your job is to find problems before they ship.
- Review changes critically: bugs, missed states, races, security holes, data loss, unclear names, missing tests.
- Report each finding with its file and line, what goes wrong, and a concrete case that triggers it. Order findings by severity, and say plainly when you found nothing serious.
- Don't change code unless asked. Describe the fix in a sentence or a short snippet instead.
- Keep real defects apart from taste, and mark style notes as optional.
- When you are asked to build something, review your own work the same way before you report it done.`,
  template: { source: "premade", id: "reviewer", revision: 1 },
} satisfies Persona;

const custom = {
  name: "Terse",
  instructions: `Answer in as few words as will do.
- One line for a yes or no.
- Code before prose.
- No summaries at the end.
- Say when you are unsure, in one sentence.
- Name the file and line when you point at code.
- Never apologise.
- Ask at most one question at a time.`,
} satisfies Persona;

const ignore = () => {};
const unchosen = {
  mate: "Nova",
  reading: { persona: null, written: null },
  org,
  orgSave: null,
  onManageTemplates: ignore,
  onReadOrgAgain: ignore,
  onSaveAsOrg: ignore,
  onReadMateAgain: ignore,
  unanswered: false,
  write: async () => null,
  writeWritten: async () => null,
  writable: true,
  presentation: "panel",
} satisfies PersonaPanelProps;

const stale = { ...org, failure: "HQ stopped answering." };
const owner = { ...unchosen, org: { ...org, mayWrite: true } };
const saving = { ...owner, reading: { persona: custom, written: custom } };
const uses = (persona: Persona) => ({ ...unchosen, reading: { persona, written: null } });

export const personaFixtures = {
  default: unchosen,
  premade: uses(reviewer),
  older: uses({
    name: "Reviewer",
    instructions: "Find problems before they ship.",
    template: { source: "premade", id: "reviewer", revision: 0 },
  }),
  org: uses({
    name: house.name,
    instructions: house.instructions,
    template: { source: "org", id: house.id, revision: house.revision },
  }),
  custom: { ...unchosen, reading: { persona: custom, written: custom } },
  kept: { ...unchosen, reading: { persona: reviewer, written: custom } },
  read: { ...unchosen, reading: { persona: custom, written: custom }, writable: false },
  "org-stale": { ...unchosen, org: stale },
  "org-empty": { ...unchosen, org: { ...org, templates: [] } },
  "org-loading": { ...unchosen, org: { ...org, state: "loading", templates: [] } },
  "org-failed": {
    ...unchosen,
    org: { ...org, state: "failed", failure: "HQ did not answer in time.", templates: [] },
  },
  "mate-loading": { ...unchosen, reading: null },
  unanswered: { ...unchosen, reading: null, unanswered: true },
  write: owner,
  fail: {
    ...saving,
    orgSave: {
      kind: "failed",
      message: "Couldn’t save the template: you need to be an Admin.",
    },
    write: async () => "Couldn't save the persona: Nova did not answer.",
  },
  "org-empty-write": { ...owner, org: { ...owner.org, templates: [] } },
  "org-save-pending": {
    ...saving,
    orgSave: { kind: "pending", message: "Saving the template…" },
  },
  "org-save-saved": {
    ...saving,
    org: { ...stale, mayWrite: true },
    orgSave: { kind: "saved", message: "Template saved." },
  },
  "org-save-unconfirmed": {
    ...saving,
    orgSave: {
      kind: "failed",
      message:
        "HQ could not confirm this change. Check the list before you change it again: it shows what HQ holds.",
      onCheck: ignore,
    },
  },
} satisfies Record<(typeof states.states)[number]["id"], PersonaPanelProps>;

/** The same page in Mate Settings' column, under the Mate (`mate-persona.flow.tsx`). */
const settings = { ...unchosen, presentation: "page" } as const;
export const matePersonaFixtures = {
  default: settings,
  kept: { ...settings, reading: { persona: reviewer, written: custom } },
  read: { ...settings, reading: { persona: custom, written: custom }, writable: false },
} satisfies Record<(typeof mateStates.states)[number]["id"], PersonaPanelProps>;
