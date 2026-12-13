/**
 * The Persona page's model (the side panel's page) and the Persona sheet's (Mate Settings' page):
 * the persona the Mate follows and the one it keeps written, the templates it can start from, and
 * the settings write each press sends.
 *
 * A template is copied with a reference `{source, id, revision}`; any edit drops the reference, so
 * a persona that still carries one is an unedited copy, and only such a copy is offered its
 * template's newer revision.
 */
import {
  MATE_PERSONA_INSTRUCTIONS_MAX_LENGTH,
  MATE_PERSONA_NAME_MAX_LENGTH,
  type MatePersona,
  type MatePersonaTemplateRef,
  type ServerPersonaPatch,
  type ServerSettings,
  type ServerSettingsPatch,
} from "@t3tools/contracts";
import {
  ORG_PERSONA_TEMPLATES_MAX,
  type PersonaTemplate,
  type PremadePersonaTemplate,
} from "@t3tools/shared/personaTemplates";

export type PersonaTemplateSource = MatePersonaTemplateRef["source"];

/** The organization's templates as the page and the sheet read them (`useOrgPersonaTemplates`). */
export interface OrgPersonaTemplatesInput {
  readonly state: "loading" | "ready" | "failed";
  /** Why the read failed, or why the list shown may be out of date; `null` while it holds. */
  readonly failure: string | null;
  readonly templates: readonly PersonaTemplate[];
  readonly orgName: string | null;
  /** Owner or Admin: may save the organization's templates. */
  readonly mayWrite: boolean;
}

/** The Mate's name; `null` while the directory has not named it, said as "this Mate". */
export type MateName = string | null;
/** The Mate inside a sentence. */
export const mateIn = (mate: MateName) => mate ?? "this Mate";
/** The Mate starting one. */
export const mateLeads = (mate: MateName) => mate ?? "This Mate";
export const matePossessive = (mate: MateName) => {
  const name = mateIn(mate);
  return `${name}${name.endsWith("s") ? "’" : "’s"}`;
};

export const NO_PERSONA = "No persona";
const NONE = "none";
export const WRITTEN_PERSONA_KEY = "written";

export interface PersonaTemplateRow {
  readonly key: string;
  readonly source: PersonaTemplateSource;
  readonly template: PersonaTemplate;
  /**
   * The persona came from this template: `same` at this revision, so choosing it writes nothing
   * new; `older` at an earlier one. `null` for every other template.
   */
  readonly current: "same" | "older" | null;
}

export type PersonaGroupNote =
  | { readonly kind: "loading" }
  | { readonly kind: "empty" | "failed" | "stale"; readonly text: string };

export interface PersonaTemplateGroup {
  /** `you` and `work` split Zerops's templates; `org` holds the organization's. */
  readonly key: "you" | "work" | "org";
  readonly source: PersonaTemplateSource;
  readonly title: string;
  readonly rows: readonly PersonaTemplateRow[];
  readonly note: PersonaGroupNote | null;
}

export const PERSONA_WORDS = {
  fromZerops: "From Zerops",
  fromZeropsTemplate: (name: string) => `From Zerops: ${name}`,
  fromOrg: (org: string | null) =>
    org === null ? "From your organization's templates" : `From ${org}'s templates`,
  useFor: (mate: MateName) => `Use for ${mateIn(mate)}`,
  save: "Save",
  aboutYou: "How it works with you",
  aboutWork: "What it focuses on",
  orgTemplates: (org: string | null) =>
    org === null ? "Your organization's templates" : `${org}'s templates`,
  writtenFor: (mate: MateName) => `Written for ${mateIn(mate)}`,
  /** What no persona means: the line under "No persona". */
  noneLine: (mate: MateName) => `${mateLeads(mate)} answers as its agent does`,
  noTemplates: "No templates yet",
  orgStale: (failure: string) => `This list may be out of date: ${failure}`,
  orgFailed: (org: string | null, cause: string) =>
    `Couldn't read ${org === null ? "your organization's" : `${org}'s`} templates: ${cause}`,
  nameRequired: "Give it a name.",
  nameTooLong: `Keep the name to ${String(MATE_PERSONA_NAME_MAX_LENGTH)} characters.`,
  instructionsRequired: "Write how it works and talks.",
  instructionsTooLong: `Keep the instructions to ${MATE_PERSONA_INSTRUCTIONS_MAX_LENGTH.toLocaleString("en-US")} characters.`,
} as const;

const sameRef = (
  ref: MatePersonaTemplateRef | undefined,
  source: PersonaTemplateSource,
  id: string,
) => ref !== undefined && ref.source === source && ref.id === id;

function orgNote(org: OrgPersonaTemplatesInput): PersonaGroupNote | null {
  switch (org.state) {
    case "loading":
      return { kind: "loading" };
    case "failed":
      return {
        kind: "failed",
        text: PERSONA_WORDS.orgFailed(org.orgName, org.failure ?? "HQ did not answer."),
      };
    case "ready":
      if (org.failure !== null) return { kind: "stale", text: PERSONA_WORDS.orgStale(org.failure) };
      return org.templates.length === 0 ? { kind: "empty", text: PERSONA_WORDS.noTemplates } : null;
  }
}

/**
 * The templates a persona can start from: Zerops's by what they shape, then the organization's.
 * `ref` marks the template the persona came from.
 */
export function personaTemplateGroups(
  premade: readonly PremadePersonaTemplate[],
  org: OrgPersonaTemplatesInput,
  ref?: MatePersonaTemplateRef,
): [PersonaTemplateGroup, PersonaTemplateGroup, PersonaTemplateGroup] {
  const rowsOf = (source: PersonaTemplateSource, templates: readonly PersonaTemplate[]) =>
    templates.map((template): PersonaTemplateRow => ({
      key: `${source}:${template.id}`,
      source,
      template,
      current: !sameRef(ref, source, template.id)
        ? null
        : ref !== undefined && ref.revision >= template.revision
          ? "same"
          : "older",
    }));
  const premadeAbout = (about: "you" | "work", title: string): PersonaTemplateGroup => ({
    key: about,
    source: "premade",
    title,
    rows: rowsOf(
      "premade",
      premade.filter((template) => template.about === about),
    ),
    note: null,
  });
  return [
    premadeAbout("you", PERSONA_WORDS.aboutYou),
    premadeAbout("work", PERSONA_WORDS.aboutWork),
    {
      key: "org",
      source: "org",
      title: PERSONA_WORDS.orgTemplates(org.orgName),
      rows: rowsOf("org", org.state === "ready" ? org.templates : []),
      note: orgNote(org),
    },
  ];
}

/** Choosing a template copies its text, with the reference that offers its later revisions. */
export function personaFromTemplate(
  source: PersonaTemplateSource,
  template: PersonaTemplate,
): MatePersona {
  return {
    name: template.name,
    instructions: template.instructions,
    template: { source, id: template.id, revision: template.revision },
  };
}

function orgPossessive(orgName: string | null) {
  return orgName === null ? "Your organization’s" : `${orgName}’s`;
}

export interface PersonaRow {
  readonly key: string;
  readonly name: string;
  readonly description?: string;
  readonly persona: MatePersona | null;
  readonly newer?: MatePersona;
  readonly missing?: true;
}

interface PersonaGroup {
  readonly key: PersonaTemplateGroup["key"];
  readonly title: string;
  readonly rows: readonly PersonaRow[];
  readonly note: "loading" | "failed" | null;
}

/** The Mate's own written persona: `null` when none is written, absent on a Mate without the slot. */
type WrittenPersona = ServerSettings["writtenPersona"];

/** What the Mate's settings say: the persona it follows and the one it keeps written. */
export interface PersonaReading {
  readonly persona: MatePersona | null;
  readonly written: WrittenPersona;
}

export interface PersonaSheetInput {
  readonly mate: MateName;
  readonly automated: boolean;
  readonly reading: PersonaReading | null;
  readonly premade: readonly PremadePersonaTemplate[];
  readonly org: OrgPersonaTemplatesInput;
  readonly writable: boolean;
}

export function personaSheet({
  mate,
  automated,
  reading,
  premade,
  org,
  writable,
}: PersonaSheetInput) {
  const who = mateIn(mate);
  const title = mate === null ? "Persona" : `${matePossessive(mate)} persona`;
  const description = automated
    ? `Every conversation with ${who} follows it, for everyone who writes to it.`
    : `Every conversation with ${who} follows it, from its next message.`;
  const active = reading?.persona ?? null;
  const ref = active?.template;
  const kept = reading?.written ?? null;
  const written =
    active !== null && ref === undefined
      ? active
      : kept === null
        ? null
        : { name: kept.name, instructions: kept.instructions };
  const activeKey =
    active === null ? NONE : ref === undefined ? WRITTEN_PERSONA_KEY : `${ref.source}:${ref.id}`;
  const none: PersonaRow = {
    key: NONE,
    name: NO_PERSONA,
    description: PERSONA_WORDS.noneLine(mate),
    persona: null,
  };
  const own: PersonaRow | null =
    written === null ? null : { key: WRITTEN_PERSONA_KEY, name: written.name, persona: written };
  const [you, work, organization] = personaTemplateGroups(premade, org, ref);
  const groups = [
    { ...organization, title: orgPossessive(org.orgName) },
    { ...you, title: "With you" },
    { ...work, title: "On the work" },
  ];
  const templateInUse = groups.flatMap((group) => group.rows).find((row) => row.current !== null);
  const sourceContainsActive = templateInUse !== undefined;
  const missingActive =
    active !== null &&
    ref !== undefined &&
    !sourceContainsActive &&
    (ref.source === "premade" || (org.state === "ready" && org.failure === null));
  return {
    title,
    description,
    activeKey: reading === null ? null : activeKey,
    none,
    own,
    canSaveAsTemplate:
      writable &&
      org.mayWrite &&
      org.state === "ready" &&
      org.failure === null &&
      org.templates.length < ORG_PERSONA_TEMPLATES_MAX,
    saveAsTemplate: `Save as ${orgPossessive(org.orgName)} template`,
    orgUnread: `${orgPossessive(org.orgName)} templates could not be read.`,
    losesTextOnSwitch: switchLosesText(active, reading?.written, templateInUse),
    groups: groups.flatMap((group): PersonaGroup[] => {
      const isOrg = group.key === "org";
      const rows = group.rows.map(({ key, source, template }): PersonaRow => {
        const candidate = personaFromTemplate(source, template);
        if (key !== activeKey || active === null || ref === undefined)
          return {
            key,
            name: template.name,
            description: template.description,
            persona: candidate,
          };
        return {
          key,
          name: active.name,
          description: template.description,
          persona: active,
          ...(ref.revision < template.revision && { newer: candidate }),
        };
      });
      const missingHere =
        active !== null &&
        ref !== undefined &&
        !sourceContainsActive &&
        (ref.source === "org" ? isOrg : group.key === "you");
      if (missingHere) {
        rows.unshift({
          key: activeKey,
          name: active.name,
          persona: active,
          ...(missingActive && {
            missing: true,
            description: isOrg
              ? `No longer in ${orgPossessive(org.orgName)} templates`
              : "No longer in the built-in templates",
          }),
        });
      }
      const note = isOrg && org.state !== "ready" ? org.state : null;
      if (isOrg && rows.length === 0 && note === null) return [];
      return [
        {
          key: group.key,
          rows,
          note,
          title:
            isOrg && org.state === "ready" && org.failure !== null
              ? `${group.title} · could not be refreshed`
              : group.title,
        },
      ];
    }),
  };
}

export interface PersonaDraft {
  readonly name: string;
  readonly instructions: string;
}

export interface PersonaDraftErrors {
  readonly name?: string | undefined;
  readonly instructions?: string | undefined;
}

/** Saving from a template creates the Mate's own text, including when its text is unchanged. */
export function personaFromEditor(draft: PersonaDraft) {
  const name = draft.name.trim();
  const instructions = draft.instructions.trim();
  const errors: { name?: string; instructions?: string } = {};
  if (name.length === 0) errors.name = PERSONA_WORDS.nameRequired;
  else if (name.length > MATE_PERSONA_NAME_MAX_LENGTH) errors.name = PERSONA_WORDS.nameTooLong;
  if (instructions.length === 0) errors.instructions = PERSONA_WORDS.instructionsRequired;
  else if (instructions.length > MATE_PERSONA_INSTRUCTIONS_MAX_LENGTH)
    errors.instructions = PERSONA_WORDS.instructionsTooLong;
  if (errors.name !== undefined || errors.instructions !== undefined)
    return { ok: false, errors } as const;
  return { ok: true, persona: { name, instructions } } as const;
}

/**
 * The settings write that puts `persona` in use. A persona with no template reference is the
 * Mate's own text, so it is kept as its written persona in the same write; a Mate whose settings
 * carry no `writtenPersona` key has no such slot and takes the persona alone.
 */
export function personaSettingsWrite(
  persona: MatePersona | null,
  settings: ServerSettings | null,
):
  | { readonly patch: Pick<ServerSettingsPatch, "persona"> }
  | { readonly personaPatch: typeof ServerPersonaPatch.Type } {
  if (
    persona === null ||
    persona.template !== undefined ||
    settings?.writtenPersona === undefined
  ) {
    return { patch: { persona } };
  }
  const written = { name: persona.name, instructions: persona.instructions };
  return { personaPatch: { writtenPersona: written, persona: written } };
}

/**
 * The settings write that keeps `written` as the Mate's written persona, `null` to delete it. The
 * persona in use follows it only while it is that text; a Mate without the slot keeps its own text
 * only as the persona in use.
 */
export function writtenPersonaWrite(
  written: { readonly name: string; readonly instructions: string } | null,
  settings: ServerSettings | null,
):
  | { readonly patch: Pick<ServerSettingsPatch, "persona"> }
  | { readonly personaPatch: typeof ServerPersonaPatch.Type } {
  const persona = settings?.persona ?? null;
  const ownInUse = persona !== null && persona.template === undefined;
  const text = written === null ? null : { name: written.name, instructions: written.instructions };
  if (settings?.writtenPersona === undefined) return { patch: { persona: text } };
  return {
    personaPatch: ownInUse ? { writtenPersona: text, persona: text } : { writtenPersona: text },
  };
}

/** A switch away from `persona` loses its text unless a template or the written persona keeps it. */
function switchLosesText(
  persona: MatePersona | null,
  written: WrittenPersona,
  templateInUse: PersonaTemplateRow | undefined,
): boolean {
  return (
    persona !== null &&
    !(written != null && samePersona(persona, written)) &&
    (templateInUse === undefined ||
      !samePersona(persona, personaFromTemplate(templateInUse.source, templateInUse.template)))
  );
}

/** Whether the Mate shows the persona a write sent: the write is done only once it does. */
export function samePersona(written: MatePersona | null, shown: MatePersona | null): boolean {
  if (written === null || shown === null) return written === shown;
  const a = written.template;
  const b = shown.template;
  return (
    written.name === shown.name &&
    written.instructions === shown.instructions &&
    (a === undefined || b === undefined
      ? a === b
      : a.source === b.source && a.id === b.id && a.revision === b.revision)
  );
}

export interface PersonaPageInput {
  readonly mate: MateName;
  /** What the Mate's settings say; `null` until they are read. */
  readonly reading: PersonaReading | null;
  readonly premade: readonly PremadePersonaTemplate[];
  readonly org: OrgPersonaTemplatesInput;
}

export interface PersonaSummary {
  readonly name: string;
  readonly instructions: string;
  /**
   * Where it came from: "From Zerops" ("From Zerops: Reviewer" once the template is named otherwise),
   * "From Acme's templates", "Written for Nova".
   */
  readonly origin: string;
  /** Its template now has a higher revision: the copy it would take. */
  readonly newer: {
    readonly source: PersonaTemplateSource;
    readonly template: PersonaTemplate;
  } | null;
  /** Owners and Admins may keep it as one of the organization's templates. */
  readonly saveAsOrg: boolean;
}

export type PersonaPageModel =
  | { readonly kind: "loading" }
  | {
      readonly kind: "ready";
      readonly persona: PersonaSummary | null;
      /** The Mate's written persona while another, or none, is in use: the text to come back to. */
      readonly kept: PersonaDraft | null;
      readonly groups: readonly PersonaTemplateGroup[];
    };

export function personaPage(input: PersonaPageInput): PersonaPageModel {
  if (input.reading === null) return { kind: "loading" };

  const { org } = input;
  const { persona, written } = input.reading;
  const ref = persona?.template;
  const groups = personaTemplateGroups(input.premade, org, ref);
  const ownInUse = persona !== null && ref === undefined;
  const kept =
    written == null || ownInUse ? null : { name: written.name, instructions: written.instructions };

  if (persona === null) return { kind: "ready", persona: null, kept, groups };

  const orgTemplates = org.state === "ready" ? org.templates : [];
  const source = ref === undefined ? null : ref.source === "premade" ? input.premade : orgTemplates;
  const template =
    ref === undefined ? undefined : source?.find((candidate) => candidate.id === ref.id);
  const origin =
    ref === undefined
      ? PERSONA_WORDS.writtenFor(input.mate)
      : ref.source === "premade"
        ? template === undefined || template.name === persona.name
          ? PERSONA_WORDS.fromZerops
          : PERSONA_WORDS.fromZeropsTemplate(template.name)
        : PERSONA_WORDS.fromOrg(org.orgName);
  const newer =
    ref !== undefined && template !== undefined && template.revision > ref.revision
      ? { source: ref.source, template }
      : null;
  const saveAsOrg =
    org.mayWrite &&
    org.state === "ready" &&
    org.templates.length < ORG_PERSONA_TEMPLATES_MAX &&
    ref?.source !== "org";

  return {
    kind: "ready",
    persona: { name: persona.name, instructions: persona.instructions, origin, newer, saveAsOrg },
    kept,
    groups,
  };
}

/** The editor's live count: what the server keeps, the trimmed text, in UTF-16 units. */
export const personaInstructionsCount = (instructions: string) => instructions.trim().length;

/**
 * What the page's editor saves over `base`, the persona it opened on (`null` when written from
 * nothing). Unchanged text keeps the template reference; any change makes it the Mate's own.
 */
export function personaFromOpening(base: MatePersona | null, draft: PersonaDraft) {
  const read = personaFromEditor(draft);
  if (!read.ok || base?.template === undefined) return read;
  const unchanged =
    base.name === read.persona.name && base.instructions === read.persona.instructions;
  return unchanged
    ? ({ ok: true, persona: { ...read.persona, template: base.template } } as const)
    : read;
}

/**
 * What the editor opens on: the persona itself, a template, its template's newer version, the
 * Mate's kept written persona, nothing.
 */
export type PersonaEditorStart =
  | { readonly kind: "edit" }
  | { readonly kind: "template"; readonly row: PersonaTemplateRow }
  | { readonly kind: "newer" }
  | { readonly kind: "kept" }
  | { readonly kind: "blank" };

export interface PersonaEditorOpening {
  /** What saving the text unchanged writes: the persona, a template's copy; `null` from nothing. */
  readonly base: MatePersona | null;
  readonly draft: PersonaDraft;
  /** The save's label: the persona's own text saves; anything else is used for the Mate. */
  readonly save: string;
}

/**
 * The editor every persona passes through before the Mate takes it, so a template can be changed
 * before it is used. `null` where what it would open on is not there.
 */
export function personaEditorOpening(
  start: PersonaEditorStart,
  input: {
    readonly mate: MateName;
    readonly persona: MatePersona | null;
    readonly page: Extract<PersonaPageModel, { kind: "ready" }>;
  },
): PersonaEditorOpening | null {
  const use = PERSONA_WORDS.useFor(input.mate);
  const copy = (base: MatePersona, save: string): PersonaEditorOpening => ({
    base,
    draft: { name: base.name, instructions: base.instructions },
    save,
  });
  switch (start.kind) {
    case "blank":
      return { base: null, draft: { name: "", instructions: "" }, save: use };
    case "template":
      return copy(
        personaFromTemplate(start.row.source, start.row.template),
        start.row.current === "same" ? PERSONA_WORDS.save : use,
      );
    case "edit":
      return input.persona === null ? null : copy(input.persona, PERSONA_WORDS.save);
    case "kept":
      return input.page.kept === null ? null : copy(input.page.kept, use);
    case "newer": {
      const newer = input.page.persona?.newer;
      return input.persona === null || newer === undefined || newer === null
        ? null
        : copy(personaFromTemplate(newer.source, newer.template), use);
    }
  }
}

/** The draft no longer matches the template it opened on: saving it makes it the Mate's own. */
export function personaLeavesTemplate(base: MatePersona | null, draft: PersonaDraft): boolean {
  return (
    base?.template !== undefined &&
    (draft.name.trim() !== base.name || draft.instructions.trim() !== base.instructions)
  );
}

/**
 * Saving the draft writes the Mate's own text, which takes the written persona's place: said while
 * the Mate keeps another text and the editor did not open on that one.
 */
export function savingReplacesKept(
  start: PersonaEditorStart,
  base: MatePersona | null,
  draft: PersonaDraft,
  kept: PersonaDraft | null,
): boolean {
  return (
    kept !== null &&
    start.kind !== "kept" &&
    (base?.template === undefined || personaLeavesTemplate(base, draft))
  );
}
