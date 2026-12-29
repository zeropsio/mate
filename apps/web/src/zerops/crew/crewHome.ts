/**
 * The crew editors' adapter over the crew home format (`@t3tools/shared/crewHome`,
 * the one parser): a crewmate as the editor's form holds it and back, and a
 * definition with one crewmate or the brief changed. What the form does not
 * show — env, the shared database, migrations, context, rotation — is carried
 * over from the crewmate as it was, and dropped with its copy of the code when
 * it becomes read only.
 */
import type { Crewmate, CrewMemberKind, MatePersona } from "@t3tools/contracts";
import type { MateTintId } from "@t3tools/shared/brand";
import {
  CREWMATES_FILE,
  parseBrief,
  renderCrewHome,
  type CrewDefinition,
  type CrewMemberSpec,
  type MateCrewmate,
} from "@t3tools/shared/crewHome";

/** The login a crewmate runs on unless its *Runs on* names another (the Mate's default). */
const DEFAULT_LOGIN = "claudeAgent";

/** A zcp lease alias is <pool>-<number>. Service hostnames cannot contain a dash. */
export const isCrewLeaseAlias = (host: string): boolean =>
  /^[a-z][a-z0-9]{0,39}-[0-9]+$/u.test(host);

export interface CrewmateDraft {
  readonly displayName: string;
  readonly handle: string;
  readonly tint: MateTintId | undefined;
  /** The job's first line: what the crewmate's row says (`crewJobSentence`). */
  readonly job: string;
  /** The job past its first line: what the crewmate is told, under More. */
  readonly howItWorks: string;
  readonly login: string;
  /** `null`: the login's default. */
  readonly model: string | null;
  /** `null`: the model's default. */
  readonly effort: string | null;
  /** How it works and talks, said after its job; `null`: none. */
  readonly persona: MatePersona | null;
  readonly readOnly: boolean;
  readonly host: string;
  readonly pool: string;
  /** Works in its host or pool alone (the builder of that part); `false`: Anywhere. */
  readonly pinned: boolean;
  readonly setup: string;
  readonly check: string;
  readonly run: string;
  readonly restartAfterMerge: boolean;
  readonly afterLandRestart: boolean;
}

export const emptyCrewmateDraft = (lead: boolean): CrewmateDraft => ({
  displayName: lead ? "Lead" : "",
  handle: lead ? "lead" : "",
  tint: undefined,
  job: "",
  howItWorks: "",
  login: DEFAULT_LOGIN,
  model: null,
  effort: null,
  persona: null,
  readOnly: lead,
  host: "",
  pool: "",
  pinned: false,
  setup: "",
  check: "",
  run: "",
  restartAfterMerge: false,
  afterLandRestart: false,
});

/** A job as its first line and the rest, split where the line ends (`crewmateSpecOf` joins them). */
const jobParts = (job: string): { readonly job: string; readonly howItWorks: string } => {
  const end = job.indexOf("\n");
  return end === -1
    ? { job, howItWorks: "" }
    : { job: job.slice(0, end), howItWorks: job.slice(end + 1) };
};

/** A job's first line and the rest as one file again: a job file ends its line, as the templates' do. */
const jobOf = (line: string, howItWorks: string): string =>
  line === "" && howItWorks === "" ? "" : `${line}\n${howItWorks}`;

/**
 * A job with its first line written in place (the crewmate's page): what it is told past that
 * line stays as it was, and a line break pasted into the line reads as a space.
 */
export const crewJobWithLine = (job: string, line: string): string =>
  jobOf(line.replace(/\s*[\r\n]+\s*/gu, " ").trim(), jobParts(job).howItWorks);

export const crewmateDraftOf = (member: CrewMemberSpec): CrewmateDraft => ({
  displayName: member.displayName,
  handle: member.handle,
  tint: member.tint,
  ...jobParts(member.job),
  login: member.login ?? DEFAULT_LOGIN,
  model: member.model ?? null,
  effort: member.effort ?? null,
  persona: member.persona ?? null,
  readOnly: member.readOnly,
  host: member.host && !member.pool && !isCrewLeaseAlias(member.host) ? member.host : "",
  pool: member.pool ?? "",
  pinned: member.pinned === true,
  setup: member.setup ?? "",
  check: member.check ?? "",
  run: member.run ?? "",
  restartAfterMerge: member.restartAfterMerge,
  afterLandRestart: member.afterLandRestart,
});

/**
 * A crewmate of a standing crew as its page draws it before the crew's files are read: what the
 * crew's feed says of it. Its job past the first line and what its copy runs stand in the files
 * alone, and nothing is written before those are read (`useCrewHome`).
 */
export const crewmateDraftOfStanding = (
  crewmate: Pick<
    Crewmate,
    | "handle"
    | "displayName"
    | "tint"
    | "jobFirstLine"
    | "login"
    | "model"
    | "effort"
    | "persona"
    | "readOnly"
    | "part"
  >,
  devHosts: ReadonlyArray<string>,
): CrewmateDraft => {
  const onHost = crewmate.part !== undefined && devHosts.includes(crewmate.part);
  return {
    ...emptyCrewmateDraft(false),
    displayName: crewmate.displayName,
    handle: crewmate.handle,
    tint: crewmate.tint,
    job: crewmate.jobFirstLine,
    login: crewmate.login.id,
    model: crewmate.model,
    effort: crewmate.effort,
    persona: crewmate.persona ?? null,
    readOnly: crewmate.readOnly,
    host: onHost ? crewmate.part : "",
    pool: onHost ? "" : (crewmate.part ?? ""),
    pinned: crewmate.part !== undefined,
  };
};

const optional = (value: string) => (value.trim() === "" ? undefined : value.trim());

/** The form back as a crewmate; `before` is the crewmate as it was, for what the form does not show. */
export function crewmateSpecOf(
  draft: CrewmateDraft,
  lead: boolean,
  before: CrewMemberSpec | undefined,
): CrewMemberSpec {
  const writes = !lead && !draft.readOnly;
  const pool = writes ? optional(draft.pool) : undefined;
  const host = writes && pool === undefined ? optional(draft.host) : undefined;
  const setup = writes ? optional(draft.setup) : undefined;
  const check = writes ? optional(draft.check) : undefined;
  const run = writes ? optional(draft.run) : undefined;
  return {
    handle: draft.handle,
    displayName: draft.displayName.trim(),
    kind: lead ? "lead" : writes ? "writer" : "reader",
    readOnly: !writes,
    ...(draft.tint === undefined ? {} : { tint: draft.tint }),
    ...(host === undefined ? {} : { host }),
    ...(pool === undefined ? {} : { pool }),
    ...(writes && draft.pinned && (host !== undefined || pool !== undefined)
      ? { pinned: true as const }
      : {}),
    ...(setup === undefined ? {} : { setup }),
    ...(check === undefined ? {} : { check }),
    ...(run === undefined ? {} : { run }),
    restartAfterMerge: writes && draft.restartAfterMerge,
    afterLandRestart: writes && draft.afterLandRestart,
    login: draft.login,
    ...(draft.model === null ? {} : { model: draft.model }),
    ...(draft.effort === null ? {} : { effort: draft.effort }),
    ...(draft.persona === null ? {} : { persona: draft.persona }),
    env: writes ? (before?.env ?? {}) : {},
    ...(writes && pool === undefined && before?.database !== undefined
      ? { database: before.database }
      : {}),
    migrations: writes ? (before?.migrations ?? []) : [],
    ...(before?.context === undefined ? {} : { context: before.context }),
    ...(before?.rotateAfter === undefined ? {} : { rotateAfter: before.rotateAfter }),
    job: jobOf(draft.job, draft.howItWorks),
  };
}

/**
 * One of the Mate's crewmates seated from a ghost seat's menu: who it is (its name, face, what it
 * runs on), as the Mate's crewmates record it, in `seat`, with no job in this crew yet. A builder
 * takes the first place there is until it is moved, as its page places one.
 */
export function crewmateSeated(
  from: MateCrewmate,
  seat: CrewMemberKind,
  places: { readonly devHosts: ReadonlyArray<string>; readonly pools: ReadonlyArray<string> },
): CrewMemberSpec {
  const writes = seat === "writer";
  const known: CrewMemberSpec = {
    ...from,
    kind: seat,
    readOnly: !writes,
    restartAfterMerge: false,
    afterLandRestart: false,
    env: {},
    migrations: [],
    job: "",
  };
  const draft = crewmateDraftOf(known);
  const [host] = places.devHosts;
  const [pool] = places.pools;
  const placed = !writes
    ? draft
    : host !== undefined
      ? { ...draft, host }
      : pool !== undefined
        ? { ...draft, pool }
        : draft;
  return crewmateSpecOf({ ...placed, readOnly: !writes }, seat === "lead", known);
}

/**
 * What readies and checks a builder's copy is its place's, not its own, and no page asks for it:
 * one that starts to build takes both from a builder of the crew in the same host or pool.
 */
const withPlaceCommands = (definition: CrewDefinition, spec: CrewMemberSpec): CrewMemberSpec => {
  const place = spec.pool ?? spec.host;
  if (spec.kind !== "writer" || place === undefined) return spec;
  if (spec.setup !== undefined || spec.check !== undefined) return spec;
  const there = definition.members.find(
    (member) =>
      member.kind === "writer" &&
      member.handle !== spec.handle &&
      (member.pool ?? member.host) === place &&
      (member.setup !== undefined || member.check !== undefined),
  );
  if (there === undefined) return spec;
  return {
    ...spec,
    ...(there.setup === undefined ? {} : { setup: there.setup }),
    ...(there.check === undefined ? {} : { check: there.check }),
  };
};

/** The definition with one crewmate replaced (by its handle before the edit) or, for `null`, added. */
export function withMember(
  definition: CrewDefinition,
  handle: string | null,
  spec: CrewMemberSpec,
): CrewDefinition {
  const before = definition.members.find((member) => member.handle === handle);
  const next = before?.kind === "writer" ? spec : withPlaceCommands(definition, spec);
  return {
    ...definition,
    members:
      handle === null
        ? [...definition.members, next]
        : definition.members.map((member) => (member.handle === handle ? next : member)),
  };
}

export function withBrief(definition: CrewDefinition, title: string, text: string): CrewDefinition {
  return { ...definition, brief: parseBrief(title, text) };
}

/**
 * The files an editor's save writes to a crew's home: none while its files are not read (an
 * editor then holds a blank crew, and writing it would put a blank crew over the one there), all
 * of them for a home never written, else the files the change touched.
 */
export const crewHomeWritten = (
  home: { readonly read: boolean; readonly written: boolean },
  next: CrewDefinition,
  paths: ReadonlyArray<string>,
): ReadonlyArray<string> | null =>
  !home.read ? null : home.written ? paths : renderCrewHome(next).map((file) => file.path);

const crewmatesFile = (definition: CrewDefinition) =>
  renderCrewHome(definition).find((file) => file.path === CREWMATES_FILE);

/**
 * `crewmates.yaml` as a save sends it: the crewmates whose record differs from the one `read`
 * holds, none of the others, whose records another crew or the Mate may have written since; nothing
 * where every one is as it was read.
 */
export const crewmatesChanged = (read: CrewDefinition | null, next: CrewDefinition) => {
  const record = (member: CrewMemberSpec) => crewmatesFile({ ...next, members: [member] })?.content;
  const before = new Set(read?.members.map(record));
  const members = next.members.filter((member) => !before.has(record(member)));
  const file =
    read === null || members.length > 0 ? crewmatesFile({ ...next, members }) : undefined;
  return file === undefined ? [] : [file];
};
