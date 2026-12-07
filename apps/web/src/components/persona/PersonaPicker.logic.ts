import type { MatePersona } from "@t3tools/contracts";
import { PREMADE_PERSONA_TEMPLATES } from "@t3tools/shared/personaTemplates";

import {
  PERSONA_WORDS,
  personaFromTemplate,
  personaTemplateGroups,
  samePersona,
  type OrgPersonaTemplatesInput,
  type PersonaGroupNote,
} from "./PersonaPanel.logic";

export const NO_PERSONA = "No persona";

export function personaScope(mate: string, automated: boolean) {
  return automated
    ? `Every conversation with ${mate} follows it, for everyone who writes to it.`
    : `Every conversation with ${mate} follows it, from its next message.`;
}

export function composerPersonaPresentation(input: {
  readonly persona: MatePersona | null | undefined;
  readonly mayChange: boolean;
  readonly automated: boolean;
}) {
  if (input.mayChange) return "control";
  return input.automated && input.persona != null ? "words" : "hidden";
}

interface PersonaChoice {
  readonly id: string;
  readonly persona: MatePersona | null;
  readonly detail?: string;
}

interface PersonaChoiceGroup {
  readonly id: string;
  readonly title: string;
  readonly choices: readonly PersonaChoice[];
  readonly note?: PersonaGroupNote | null;
  readonly total?: number;
}

const NONE = { id: "none", persona: null } satisfies PersonaChoice;
const ACTIVE = "in-use";
const MENU_ORG_LIMIT = 5;

/** The saved persona supplies the checked row, including when its template can no longer be read. */
export function personaChoices(
  mate: string,
  persona: MatePersona | null,
  org: OrgPersonaTemplatesInput,
) {
  const groups = personaTemplateGroups(PREMADE_PERSONA_TEMPLATES, org, persona?.template);
  const templateInUse = groups.flatMap((group) => group.rows).find((row) => row.current !== null);
  const active = persona === null ? NONE : { id: templateInUse?.key ?? ACTIVE, persona };
  const [withYou, onWork, organization] = groups;
  const toChoices = (group: (typeof groups)[number]) =>
    group.rows.map((row): PersonaChoice =>
      row.key === active.id
        ? active
        : { id: row.key, persona: personaFromTemplate(row.source, row.template) },
    );
  const orgChoices = toChoices(organization);
  if (persona?.template?.source === "org" && templateInUse === undefined) {
    orgChoices.push({
      ...active,
      ...(org.state === "ready" && org.failure === null
        ? {
            detail:
              org.orgName === null ? "Template removed" : `No longer in ${org.orgName}'s templates`,
          }
        : {}),
    });
  }
  orgChoices.sort((a, b) => {
    if (a.id === active.id) return -1;
    if (b.id === active.id) return 1;
    return (a.persona?.name ?? NO_PERSONA).localeCompare(b.persona?.name ?? NO_PERSONA);
  });
  const list: PersonaChoiceGroup[] = [{ id: "none", title: "", choices: [NONE] }];
  if (persona !== null && persona.template === undefined) {
    list.push({ id: "written", title: PERSONA_WORDS.writtenFor(mate), choices: [active] });
  }
  const orgNote = organization.note;
  if (orgChoices.length > 0 || (orgNote !== null && orgNote.kind !== "empty")) {
    list.push({
      id: "org",
      title: PERSONA_WORDS.orgTemplates(org.orgName),
      choices: orgChoices.slice(0, MENU_ORG_LIMIT),
      note: orgNote,
      ...(orgChoices.length > MENU_ORG_LIMIT ? { total: organization.rows.length } : {}),
    });
  }
  const premadeChoices = toChoices(withYou);
  if (persona?.template?.source === "premade" && templateInUse === undefined) {
    premadeChoices.unshift({ ...active, detail: "Built-in template removed" });
  }
  list.push(
    { id: "you", title: "With you", choices: premadeChoices },
    { id: "work", title: "On the work", choices: toChoices(onWork) },
  );
  return {
    active,
    groups: list,
    // Until the Mate has a slot for its own text, only a matching source can keep this text.
    requiresConfirmation:
      persona !== null &&
      (templateInUse === undefined ||
        !samePersona(persona, personaFromTemplate(templateInUse.source, templateInUse.template))),
  };
}
