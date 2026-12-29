/**
 * crewHome — the crew home: its file format, its parser and its validation.
 * Pure: the caller reads and writes the files. The server and the client's
 * editors share it, so both read and write the same format.
 *
 * ## The crew home
 *
 * A Mate has several crews, each in one directory on the zcp container, next to
 * the Mate's own tree and outside every dev service, beside the Mate's one record
 * of each crewmate:
 *
 * ```
 * <workspaceRoot>/.mate/crew/             workspaceRoot = ServerConfig.cwd (/var/www)
 *   crewmates.yaml                        each crewmate once: who it is and what it runs on
 *   <crew>/
 *     crew.yaml                           the team: name, brief title, its seats
 *     brief.md                            the brief's body (at most 16,000 characters)
 *     jobs/<handle>.md                    one job per crewmate, in this crew
 * ```
 *
 * `<crew>` is the crew's id; it follows `CREW_ID_PATTERN` because it names
 * `refs/t3/crew-state/<crew>`, the crew's engine owner and every stint thread
 * key. A crewmate may sit in several crews: one record in `crewmates.yaml`, a
 * seat and a job in each crew. A crew's files and `crewmates.yaml` are what
 * `zerops.crew.files.get`/`put` carry, keyed by the relative paths above
 * (`crewmates.yaml` as it is); a write of `crewmates.yaml` adds or replaces
 * the records it names and keeps the others (`mergeCrewmates`). A crewmate
 * lives while a crew seats it: taken off its last crew, or with its last crew
 * removed, its record goes (`seatedCrewmates`).
 *
 * ### crewmates.yaml
 *
 * ```yaml
 * crewmates:
 *   - handle: backend               # required; CREW_HANDLE_PATTERN; unique; fixed after Apply
 *     displayName: Backend          # required; free to rename
 *     tint: sky                     # one of MATE_TINT_IDS; unset = the first nobody wears (crewTints)
 *     login: claudeAgent            # provider instance id; unset = the Mate's default
 *     model: claude-opus-5-6        # unset = the login's default
 *     effort: high                  # unset = the login's default
 *     context: 200000               # context window, 100,000–1,000,000
 *     rotateAfter: 3                # compactions before a fresh conversation; 0 = never
 *     persona:                      # unset = none; the Mate's own persona shape (MatePersona)
 *       name: Careful engineer      # 1–40 characters
 *       instructions: …             # 1–3,000 characters, said after its job
 *       template: { source: premade, id: careful, revision: 2 }   # the template it came from
 * ```
 *
 * ### crew.yaml
 *
 * ```yaml
 * name: Game team                   # the crew's display name
 * briefTitle: Space shooter MVP     # the brief's title (brief.md holds only its body)
 * ask: 1x9k2b                       # the crew card it was set up from (`askKeyOf`); unset otherwise
 * leadAsksFirst: true               # its lead's plan waits for the person's Accept; unset = it starts
 * members:
 *   - handle: backend               # required; a crewmate of crewmates.yaml; unique in the crew
 *     kind: writer                  # writer (default) | reader | lead
 *     readOnly: false               # the editor's switch; true makes a writer a reader
 *     host: appdev                  # writers choose a dev service (host) or a dev pool (pool)
 *     pinned: true                  # Works in: its host or pool alone, the crewmate of that part; unset = Anywhere
 *     setup: npm ci                 # run in its copy at Apply and when the lockfile moves
 *     check: npm run build          # run in its copy on the tree that will land
 *     run: npm run dev -- --port $CREW_PORT   # its own app on its crew port
 *     restartAfterMerge: false      # restart its app after a merge-in or a landing
 *     afterLandRestart: false       # after landing, restart the dev server from the tree
 *     env: { DATABASE_URL: … }      # writers on a service with a database: env or …
 *     database: shared              # … this, never neither
 *     migrations: [migrations/**]   # paths only this crewmate may write (globs, repo-relative)
 * ```
 *
 * `kind` and `readOnly` are one fact written two ways: `readOnly: true` on a
 * member without a kind makes a reader, a lead is always read-only, and a
 * contradiction (`kind: writer` with `readOnly: true`) is an issue.
 *
 * ### brief.md
 *
 * Markdown. Two optional sections are read back out of it: `## Binding
 * decisions` (kept as written) and `## Done when` (one item per non-empty line,
 * list markers dropped). The whole file is the brief's text.
 *
 * ## Validation
 *
 * `parseCrewHome` reports what the files alone can tell (shape, handles, at
 * most one lead, no host on a read-only crewmate, the brief's length, a job per
 * crewmate); a write is refused on any of them. `validateCrewTopology` adds
 * what needs the project: a writer has a host or a pool, its host is a dev
 * service, and a writer on a service with a database declares `env:` or
 * `database: shared` (PRD §5.1). Apply needs both to be empty. A draft may
 * hold a writer with nowhere for its copy yet — the setup can draft a crew
 * before the Mate's dev services are read, or the project has several places
 * — and `withBuildersPlaced` places it where the project has one place only;
 * among several the person picks.
 *
 * @module crewHome
 */
import {
  CREW_HANDLE_PATTERN,
  CREW_ID_PATTERN,
  type CrewHandle,
  type CrewMemberKind,
  MATE_PERSONA_INSTRUCTIONS_MAX_LENGTH,
  MATE_PERSONA_NAME_MAX_LENGTH,
  MatePersona,
} from "@t3tools/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";

import { MATE_TINT_IDS, type MateTintId } from "./brand.ts";
import { failureWords } from "./failureWords.ts";

export const CREW_HOME_FILE = "crew.yaml";
/** The Mate's one record of each crewmate, beside its crews' homes. */
export const CREWMATES_FILE = "crewmates.yaml";
export const CREW_BRIEF_FILE = "brief.md";
export const CREW_BRIEF_MAX_CHARS = 16_000;
export const CREW_CONTEXT_MIN = 100_000;
export const CREW_CONTEXT_MAX = 1_000_000;

export const crewJobFile = (handle: string): string => `jobs/${handle}.md`;

/** Where a Mate's crews live under the zcp container's workspace root: a home each. */
export const crewsDir = (workspaceRoot: string): string =>
  `${workspaceRoot.replace(/\/+$/u, "")}/.mate/crew`;

/** The crew home directory for crew `crew` under the zcp container's workspace root. */
export const crewHomeDir = (workspaceRoot: string, crew: string): string =>
  `${crewsDir(workspaceRoot)}/${crew}`;

export interface CrewHomeFile {
  readonly path: string;
  readonly content: string;
}

export interface CrewBrief {
  readonly title: string;
  readonly text: string;
  readonly bindingDecisions?: string;
  readonly doneWhen: ReadonlyArray<string>;
}

export interface CrewMemberSpec {
  readonly handle: CrewHandle;
  readonly displayName: string;
  readonly kind: CrewMemberKind;
  readonly readOnly: boolean;
  readonly tint?: MateTintId;
  readonly host?: string;
  /** Filled at Apply from zcp's lease for this pool writer. */
  readonly leaseId?: string;
  readonly pool?: string;
  /**
   * Works in its host or pool alone: the builder of that part, whose own conversation takes the
   * part's work. Absent: Anywhere.
   */
  readonly pinned?: true;
  readonly setup?: string;
  readonly check?: string;
  readonly run?: string;
  readonly restartAfterMerge: boolean;
  readonly afterLandRestart: boolean;
  readonly login?: string;
  readonly model?: string;
  readonly effort?: string;
  readonly env: Readonly<Record<string, string>>;
  readonly database?: "shared";
  readonly migrations: ReadonlyArray<string>;
  readonly context?: number;
  readonly rotateAfter?: number;
  /** How it works and talks, said after its job; absent: none. */
  readonly persona?: MatePersona;
  readonly job: string;
}

export interface CrewDefinition {
  readonly crew: string;
  readonly name: string;
  /** The crew card (a `crew-ask` fence's key) whose press set this crew up; absent otherwise. */
  readonly ask?: string;
  /**
   * `true`: the pieces its lead plans wait for the person's Accept. Absent: they start as planned,
   * the crew's default; a run reads it as it starts.
   */
  readonly leadAsksFirst?: true;
  readonly brief: CrewBrief;
  readonly members: ReadonlyArray<CrewMemberSpec>;
}

export type CrewDefinitionIssueCode =
  | "crew-id"
  | "crewmate-missing"
  | "file-missing"
  | "yaml"
  | "field-type"
  | "field-missing"
  | "field-unknown"
  | "handle-pattern"
  | "handle-duplicate"
  | "lead-multiple"
  | "kind-conflict"
  | "host-and-pool"
  | "host-missing"
  | "host-on-read-only"
  | "host-unknown"
  | "database-undeclared"
  | "database-and-env"
  | "brief-too-long"
  | "context-range";

export interface CrewDefinitionIssue {
  readonly code: CrewDefinitionIssueCode;
  /** The file the issue is in, relative to the crew home. */
  readonly path: string;
  readonly handle?: string;
  readonly message: string;
}

export interface CrewHomeParse {
  /** Present when the files could be read into a definition, even with issues. */
  readonly definition: CrewDefinition | undefined;
  readonly issues: ReadonlyArray<CrewDefinitionIssue>;
}

/** A seat's fields in a crew's `crew.yaml`: how the crewmate works in that crew. */
const MEMBER_FIELDS = new Set([
  "handle",
  "kind",
  "readOnly",
  "host",
  "pool",
  "pinned",
  "setup",
  "check",
  "run",
  "restartAfterMerge",
  "afterLandRestart",
  "env",
  "database",
  "migrations",
]);
/** A crewmate's own fields in `crewmates.yaml`: the same in every crew it sits in. */
const CREWMATE_FIELDS = new Set([
  "handle",
  "displayName",
  "tint",
  "login",
  "model",
  "effort",
  "context",
  "rotateAfter",
  "persona",
]);
/** A crewmate's persona's fields: the Mate's own persona's. */
const PERSONA_FIELDS = new Set(["name", "instructions", "template"]);
const CREW_FIELDS = new Set(["name", "briefTitle", "ask", "leadAsksFirst", "members"]);
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/u;

type Issues = Array<CrewDefinitionIssue>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The tints a crew takes, in turn: the lead violet, the builders sky and coral — the setup's
 * three faces — and on.
 */
export const CREW_TINTS: ReadonlyArray<MateTintId> = [
  "violet",
  "sky",
  "coral",
  "olive",
  "rose",
  "sand",
  "slate",
  "amber",
];

/**
 * Each crewmate's tint, in the crew's order: the one it wears (its crew.yaml's, or the one it was
 * given before), else the first of {@link CREW_TINTS} no other crewmate wears — of this crew, nor
 * of the Mate's other crews (`elsewhere`, the tints they wear) — never its Mate's own: one colour
 * per crewmate, the same wherever it is drawn, for a hand-written crew too. With more crewmates
 * than tints, they take them again from the first.
 */
export const crewTints = (
  members: ReadonlyArray<{ readonly handle: string; readonly tint?: string | null | undefined }>,
  mateTint?: MateTintId,
  elsewhere: ReadonlyArray<string | null | undefined> = [],
): ReadonlyMap<string, MateTintId> => {
  const named = (tint: string | null | undefined): MateTintId | undefined =>
    MATE_TINT_IDS.find((id) => id === tint);
  const offered = CREW_TINTS.filter((tint) => tint !== mateTint);
  const worn = new Set(
    [...members.map((member) => member.tint), ...elsewhere].flatMap((tint) => named(tint) ?? []),
  );
  const tints = new Map<string, MateTintId>();
  let again = 0;
  for (const member of members) {
    const tint =
      named(member.tint) ??
      offered.find((id) => !worn.has(id)) ??
      offered[again++ % offered.length]!;
    worn.add(tint);
    tints.set(member.handle, tint);
  }
  return tints;
};

/** Read `brief.md`'s two optional sections out of its markdown. */
export const parseBrief = (title: string, text: string): CrewBrief => {
  const sections = new Map<string, Array<string>>();
  let current: Array<string> | undefined;
  for (const line of text.split(/\r?\n/u)) {
    const heading = /^##\s+(.+?)\s*$/u.exec(line);
    if (heading) {
      current = [];
      sections.set(heading[1]!.toLowerCase(), current);
    } else {
      current?.push(line);
    }
  }
  const binding = sections.get("binding decisions")?.join("\n").trim();
  const doneWhen = (sections.get("done when") ?? [])
    .map((line) => line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/u, "").trim())
    .filter((line) => line.length > 0);
  return {
    title,
    text,
    ...(binding ? { bindingDecisions: binding } : {}),
    doneWhen,
  };
};

const readString = (
  source: Record<string, unknown>,
  field: string,
  path: string,
  issues: Issues,
  handle?: string,
): string | undefined => {
  const value = source[field];
  if (value === undefined || value === null) return undefined;
  if (typeof value === "string") return value;
  issues.push({
    code: "field-type",
    path,
    ...(handle ? { handle } : {}),
    message: `${field} must be text.`,
  });
  return undefined;
};

const readBoolean = (
  source: Record<string, unknown>,
  field: string,
  path: string,
  issues: Issues,
  handle?: string,
): boolean | undefined => {
  const value = source[field];
  if (value === undefined || value === null) return undefined;
  if (typeof value === "boolean") return value;
  issues.push({
    code: "field-type",
    path,
    ...(handle ? { handle } : {}),
    message: `${field} must be true or false.`,
  });
  return undefined;
};

const readInteger = (
  source: Record<string, unknown>,
  field: string,
  path: string,
  issues: Issues,
  handle: string,
): number | undefined => {
  const value = source[field];
  if (value === undefined || value === null) return undefined;
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) return value;
  issues.push({ code: "field-type", path, handle, message: `${field} must be a whole number.` });
  return undefined;
};

const decodePersona = Schema.decodeUnknownOption(MatePersona);

/** A crewmate's persona as `crewmates.yaml` writes it, within the Mate's own persona's limits. */
const readPersona = (
  source: Record<string, unknown>,
  path: string,
  issues: Issues,
  handle: string,
): MatePersona | undefined => {
  const value = source.persona;
  if (value === undefined || value === null) return undefined;
  if (isRecord(value)) {
    for (const field of Object.keys(value)) {
      if (!PERSONA_FIELDS.has(field)) {
        issues.push({
          code: "field-unknown",
          path,
          handle,
          message: `Unknown field persona.${field}.`,
        });
      }
    }
  }
  const persona = decodePersona(value);
  if (Option.isSome(persona)) return persona.value;
  issues.push({
    code: "field-type",
    path,
    handle,
    message:
      `persona must have a name of at most ${MATE_PERSONA_NAME_MAX_LENGTH} characters ` +
      `and instructions of at most ${MATE_PERSONA_INSTRUCTIONS_MAX_LENGTH}.`,
  });
  return undefined;
};

const resolveKind = (
  kind: string | undefined,
  readOnly: boolean | undefined,
  path: string,
  handle: string,
  issues: Issues,
): CrewMemberKind => {
  if (kind !== undefined && kind !== "writer" && kind !== "reader" && kind !== "lead") {
    issues.push({
      code: "field-type",
      path,
      handle,
      message: "kind must be writer, reader or lead.",
    });
    return readOnly ? "reader" : "writer";
  }
  const resolved: CrewMemberKind = kind ?? (readOnly ? "reader" : "writer");
  if (readOnly !== undefined && readOnly !== (resolved !== "writer")) {
    issues.push({
      code: "kind-conflict",
      path,
      handle,
      message: `${handle} is a ${resolved} but says readOnly: ${readOnly}.`,
    });
  }
  return resolved;
};

const parseMember = (
  raw: unknown,
  index: number,
  jobs: ReadonlyMap<string, string>,
  crewmates: ReadonlyMap<string, Record<string, unknown>>,
  issues: Issues,
): CrewMemberSpec | undefined => {
  const path = CREW_HOME_FILE;
  if (!isRecord(raw)) {
    issues.push({ code: "field-type", path, message: `members[${index}] must be a mapping.` });
    return undefined;
  }
  const handle = readString(raw, "handle", path, issues);
  if (handle === undefined) {
    issues.push({ code: "field-missing", path, message: `members[${index}] has no handle.` });
    return undefined;
  }
  for (const field of Object.keys(raw)) {
    if (!MEMBER_FIELDS.has(field)) {
      issues.push({ code: "field-unknown", path, handle, message: `Unknown field ${field}.` });
    }
  }
  if (!CREW_HANDLE_PATTERN.test(handle)) {
    issues.push({
      code: "handle-pattern",
      path,
      handle,
      message: `Handle "${handle}" must be 1–20 lowercase letters, digits or dashes.`,
    });
  }
  const own = crewmates.get(handle);
  if (own === undefined) {
    issues.push({
      code: "crewmate-missing",
      path: CREWMATES_FILE,
      handle,
      message: `${handle} sits in the crew but is not a crewmate of ${CREWMATES_FILE}.`,
    });
  }
  const who = own ?? {};
  const whoPath = CREWMATES_FILE;
  const displayName = readString(who, "displayName", whoPath, issues, handle);
  if (own !== undefined && (displayName === undefined || displayName.trim() === "")) {
    issues.push({
      code: "field-missing",
      path: whoPath,
      handle,
      message: `${handle} has no displayName.`,
    });
  }
  const readOnly = readBoolean(raw, "readOnly", path, issues, handle);
  const kind = resolveKind(
    readString(raw, "kind", path, issues, handle),
    readOnly,
    path,
    handle,
    issues,
  );

  const tint = readString(who, "tint", whoPath, issues, handle);
  if (tint !== undefined && !(MATE_TINT_IDS as ReadonlyArray<string>).includes(tint)) {
    issues.push({
      code: "field-type",
      path: whoPath,
      handle,
      message: `tint must be one of ${MATE_TINT_IDS.join(", ")}.`,
    });
  }

  const envRaw = raw.env;
  const env: Record<string, string> = {};
  if (envRaw !== undefined && envRaw !== null) {
    if (!isRecord(envRaw)) {
      issues.push({ code: "field-type", path, handle, message: "env must be a mapping." });
    } else {
      for (const [name, value] of Object.entries(envRaw)) {
        if (!ENV_NAME.test(name) || (typeof value !== "string" && typeof value !== "number")) {
          issues.push({
            code: "field-type",
            path,
            handle,
            message: `env ${name} must be a variable name with a text value.`,
          });
        } else {
          env[name] = String(value);
        }
      }
    }
  }

  const database = readString(raw, "database", path, issues, handle);
  if (database !== undefined && database !== "shared") {
    issues.push({ code: "field-type", path, handle, message: "database can only be shared." });
  }
  if (database === "shared" && Object.keys(env).length > 0) {
    issues.push({
      code: "database-and-env",
      path,
      handle,
      message: `${handle} declares both env and database: shared; keep one.`,
    });
  }

  const migrationsRaw = raw.migrations;
  const migrations: Array<string> = [];
  if (migrationsRaw !== undefined && migrationsRaw !== null) {
    if (
      !Array.isArray(migrationsRaw) ||
      !migrationsRaw.every((entry) => typeof entry === "string")
    ) {
      issues.push({
        code: "field-type",
        path,
        handle,
        message: "migrations must be a list of paths.",
      });
    } else {
      migrations.push(...migrationsRaw);
    }
  }

  const context = readInteger(who, "context", whoPath, issues, handle);
  if (context !== undefined && (context < CREW_CONTEXT_MIN || context > CREW_CONTEXT_MAX)) {
    issues.push({
      code: "context-range",
      path: whoPath,
      handle,
      message: `context must be between ${CREW_CONTEXT_MIN} and ${CREW_CONTEXT_MAX}.`,
    });
  }

  const host = readString(raw, "host", path, issues, handle);
  const pool = readString(raw, "pool", path, issues, handle);
  if (pool !== undefined && !/^[a-z0-9]{1,40}$/u.test(pool)) {
    issues.push({
      code: "field-type",
      path,
      handle,
      message: "pool must be 1–40 lowercase letters or digits.",
    });
  }
  if (host !== undefined && pool !== undefined) {
    issues.push({
      code: "host-and-pool",
      path,
      handle,
      message: `${handle} declares both host and pool. Choose one for its copy.`,
    });
  }
  if (kind !== "writer" && (host !== undefined || pool !== undefined)) {
    issues.push({
      code: "host-on-read-only",
      path,
      handle,
      message: `${handle} is read-only and has no copy of the code; remove its ${pool === undefined ? "host" : "pool"}.`,
    });
  }
  const pinned = readBoolean(raw, "pinned", path, issues, handle) === true ? true : undefined;
  if (pinned !== undefined && kind !== "writer") {
    issues.push({
      code: "host-on-read-only",
      path,
      handle,
      message: `${handle} is read-only and works in no place; remove its pinned.`,
    });
  }

  const job = jobs.get(handle);
  if (job === undefined) {
    issues.push({
      code: "file-missing",
      path: crewJobFile(handle),
      handle,
      message: `${handle} has no job: ${crewJobFile(handle)} is missing.`,
    });
  }

  const optional = {
    tint: tint as MateTintId | undefined,
    host,
    pool,
    pinned,
    setup: readString(raw, "setup", path, issues, handle),
    check: readString(raw, "check", path, issues, handle),
    run: readString(raw, "run", path, issues, handle),
    login: readString(who, "login", whoPath, issues, handle),
    model: readString(who, "model", whoPath, issues, handle),
    effort: readString(who, "effort", whoPath, issues, handle),
    database: database === "shared" ? ("shared" as const) : undefined,
    context,
    rotateAfter: readInteger(who, "rotateAfter", whoPath, issues, handle),
    persona: readPersona(who, whoPath, issues, handle),
  };
  return {
    handle,
    displayName: displayName ?? handle,
    kind,
    readOnly: kind !== "writer",
    ...Object.fromEntries(Object.entries(optional).filter(([, value]) => value !== undefined)),
    restartAfterMerge: readBoolean(raw, "restartAfterMerge", path, issues, handle) ?? false,
    afterLandRestart: readBoolean(raw, "afterLandRestart", path, issues, handle) ?? false,
    env,
    migrations,
    job: job ?? "",
  };
};

/** A crewmate's own record as `crewmates.yaml` holds it, every field at its default left out. */
const crewmateRecord = (member: CrewMemberSpec): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries({
      handle: member.handle,
      displayName: member.displayName,
      tint: member.tint,
      login: member.login,
      model: member.model,
      effort: member.effort,
      context: member.context,
      rotateAfter: member.rotateAfter,
      persona: member.persona,
    }).filter(([, value]) => value !== undefined),
  );

/**
 * Write a definition as crew home files, leaving out every field at its default: its crew's files,
 * and `crewmates.yaml` with the records of its crewmates alone, which a write adds to the Mate's
 * (`mergeCrewmates`).
 */
export const renderCrewHome = (definition: CrewDefinition): ReadonlyArray<CrewHomeFile> => {
  const members = definition.members.map((member) =>
    Object.fromEntries(
      Object.entries({
        handle: member.handle,
        kind: member.kind === "writer" ? undefined : member.kind,
        host: member.pool === undefined ? member.host : undefined,
        pool: member.pool,
        pinned: member.pinned,
        setup: member.setup,
        check: member.check,
        run: member.run,
        restartAfterMerge: member.restartAfterMerge || undefined,
        afterLandRestart: member.afterLandRestart || undefined,
        env: Object.keys(member.env).length > 0 ? member.env : undefined,
        database: member.database,
        migrations: member.migrations.length > 0 ? member.migrations : undefined,
      }).filter(([, value]) => value !== undefined),
    ),
  );
  return [
    {
      path: CREWMATES_FILE,
      content: stringifyYaml({ crewmates: definition.members.map(crewmateRecord) }),
    },
    {
      path: CREW_HOME_FILE,
      content: stringifyYaml({
        name: definition.name,
        briefTitle: definition.brief.title,
        ...(definition.ask === undefined ? {} : { ask: definition.ask }),
        ...(definition.leadAsksFirst === true ? { leadAsksFirst: true } : {}),
        members,
      }),
    },
    { path: CREW_BRIEF_FILE, content: definition.brief.text },
    ...definition.members.map((member) => ({
      path: crewJobFile(member.handle),
      content: member.job,
    })),
  ];
};

/** What `validateCrewTopology` needs to know about the project. */
export interface CrewTopology {
  /** The Mate's dev services: where a writer's copy may live. */
  readonly devHosts: ReadonlyArray<string>;
  /** Dev services whose ssh environment reaches a database. */
  readonly databaseHosts: ReadonlyArray<string>;
}

/**
 * A writer on a service with a database that says neither how it reaches its own (`env:`) nor
 * that it shares the service's (`database: shared`): Apply refuses it.
 */
const undeclaredOnDatabase = (
  member: CrewMemberSpec,
  databaseHosts: ReadonlyArray<string>,
): boolean =>
  member.kind === "writer" &&
  member.host !== undefined &&
  databaseHosts.includes(member.host) &&
  member.database !== "shared" &&
  Object.keys(member.env).length === 0;

/**
 * Whether a writer must state its database stance before it is saved, by where its copy lives:
 * on a dev service, when that service is known to reach a database; from a pool, always, since its
 * copy is a lease read only after the setup is saved, and a copy reaching a database without a
 * stance is refused there (`validateCrewTopology` on the leased copy). A writer not placed yet
 * states it once placed; one that already says how it reaches its own (`env:`) or that it
 * shares (`database: shared`) has stated it.
 */
const owesDatabaseStance = (
  member: CrewMemberSpec,
  databaseHosts: ReadonlyArray<string>,
): boolean => {
  if (member.kind !== "writer" || member.database === "shared") return false;
  if (Object.keys(member.env).length > 0) return false;
  if (member.pool !== undefined) return true;
  return member.host !== undefined && databaseHosts.includes(member.host);
};

/**
 * The definition with every writer that owes its database stance (`owesDatabaseStance`) sharing
 * its place's database: the one place the setup states it, for a builder on a dev service and one
 * from a pool alike, never a service of its own (an own env per builder adds services and costs).
 * The same definition when nothing needs it.
 */
export const withSharedDatabase = (
  definition: CrewDefinition,
  databaseHosts: ReadonlyArray<string>,
): CrewDefinition =>
  definition.members.some((member) => owesDatabaseStance(member, databaseHosts))
    ? {
        ...definition,
        members: definition.members.map((member) =>
          owesDatabaseStance(member, databaseHosts)
            ? { ...member, database: "shared" as const }
            : member,
        ),
      }
    : definition;

/** Where a crew's builders can work: its dev services and its dev pools, each a place. */
export interface CrewPlaces {
  /** The Mate's dev services. */
  readonly devHosts: ReadonlyArray<string>;
  /** Those of them known to reach a database: a builder there shares it (`withSharedDatabase`). */
  readonly databaseHosts?: ReadonlyArray<string>;
  /** Its dev pools: a builder there takes a copy of its own from the pool. */
  readonly pools?: ReadonlyArray<string>;
}

/** The one place a builder can work, where the project has exactly one; `null` otherwise. */
export const onlyCrewPlace = (
  places: CrewPlaces,
): { readonly host: string } | { readonly pool: string } | null => {
  const pools = places.pools ?? [];
  if (places.devHosts.length + pools.length !== 1) return null;
  return places.devHosts[0] === undefined ? { pool: pools[0]! } : { host: places.devHosts[0] };
};

/** A writer with neither a host nor a pool: nowhere for its copy of the code. */
const unplaced = (member: CrewMemberSpec): boolean =>
  member.kind === "writer" && member.host === undefined && member.pool === undefined;

/**
 * The definition with each writer that has nowhere for its copy placed on the project's one place
 * (`onlyCrewPlace`), and each writer on a service with a database sharing it
 * (`withSharedDatabase`): what the setup writes for a builder, whenever the project is read. A
 * writer already placed keeps its place. Among several places it stays unplaced until the person
 * picks one, and with none Apply refuses it. The same definition when nothing needs it.
 */
export const withBuildersPlaced = (
  definition: CrewDefinition,
  places: CrewPlaces,
): CrewDefinition => {
  const only = onlyCrewPlace(places);
  const placed =
    only !== null && definition.members.some(unplaced)
      ? {
          ...definition,
          members: definition.members.map((member): CrewMemberSpec =>
            unplaced(member) ? { ...member, ...only } : member,
          ),
        }
      : definition;
  return withSharedDatabase(placed, places.databaseHosts ?? []);
};

/** The writers with nowhere for their copy yet: among several places, the person picks each one's. */
export const unplacedBuilders = (definition: CrewDefinition): ReadonlyArray<CrewMemberSpec> =>
  definition.members.filter(unplaced);

/** The checks that need the project's services (PRD §5.1, CONCEPT §3.3 *The shared database*). */
export const validateCrewTopology = (
  definition: CrewDefinition,
  topology: CrewTopology,
): ReadonlyArray<CrewDefinitionIssue> =>
  definition.members.flatMap((member): ReadonlyArray<CrewDefinitionIssue> => {
    if (unplaced(member)) {
      return [
        {
          code: "host-missing",
          path: CREW_HOME_FILE,
          handle: member.handle,
          message: `${member.handle} changes files, so it needs a host or pool for its copy of the code.`,
        },
      ];
    }
    if (member.kind !== "writer" || member.host === undefined) return [];
    if (!topology.devHosts.includes(member.host)) {
      return [
        {
          code: "host-unknown",
          path: CREW_HOME_FILE,
          handle: member.handle,
          message: `${member.handle}'s host ${member.host} is not a dev service of this Mate.`,
        },
      ];
    }
    if (undeclaredOnDatabase(member, topology.databaseHosts)) {
      return [
        {
          code: "database-undeclared",
          path: CREW_HOME_FILE,
          handle: member.handle,
          message:
            `${member.handle} works on ${member.host}, which reaches a database: ` +
            "give it its own env: or say database: shared.",
        },
      ];
    }
    return [];
  });

/** `crewmates.yaml`'s records by handle, each a mapping; what it cannot tell, in `issues`. */
const parseCrewmates = (
  text: string | undefined,
  issues: Issues,
): ReadonlyMap<string, Record<string, unknown>> => {
  const records = new Map<string, Record<string, unknown>>();
  if (text === undefined) return records;
  let doc: unknown;
  try {
    doc = parseYaml(text);
  } catch (error) {
    issues.push({
      code: "yaml",
      path: CREWMATES_FILE,
      message: `${CREWMATES_FILE} is not valid YAML: ${failureWords(error, String(error))}`,
    });
    return records;
  }
  if (doc === null || doc === undefined) return records;
  const list = isRecord(doc) ? doc.crewmates : undefined;
  if (!isRecord(doc) || !Array.isArray(list ?? [])) {
    issues.push({
      code: "yaml",
      path: CREWMATES_FILE,
      message: `${CREWMATES_FILE} must hold a list of crewmates.`,
    });
    return records;
  }
  for (const field of Object.keys(doc)) {
    if (field !== "crewmates") {
      issues.push({
        code: "field-unknown",
        path: CREWMATES_FILE,
        message: `Unknown field ${field}.`,
      });
    }
  }
  for (const raw of (list ?? []) as ReadonlyArray<unknown>) {
    if (!isRecord(raw) || typeof raw.handle !== "string") {
      issues.push({
        code: "field-type",
        path: CREWMATES_FILE,
        message: "Each crewmate must be a mapping with a handle.",
      });
      continue;
    }
    for (const field of Object.keys(raw)) {
      if (!CREWMATE_FIELDS.has(field)) {
        issues.push({
          code: "field-unknown",
          path: CREWMATES_FILE,
          handle: raw.handle,
          message: `Unknown field ${field}.`,
        });
      }
    }
    if (records.has(raw.handle)) {
      issues.push({
        code: "handle-duplicate",
        path: CREWMATES_FILE,
        handle: raw.handle,
        message: `Two crewmates use the handle @${raw.handle}.`,
      });
    }
    records.set(raw.handle, raw);
  }
  return records;
};

/** A crewmate of the Mate as `crewmates.yaml` records it: who it is, in whichever crews it sits. */
export type MateCrewmate = Pick<
  CrewMemberSpec,
  | "handle"
  | "displayName"
  | "tint"
  | "login"
  | "model"
  | "effort"
  | "context"
  | "rotateAfter"
  | "persona"
>;

/**
 * The Mate's crewmates in `crewmates.yaml`'s order, as a crew's files carry it: each record with a
 * handle and a name, its other fields where they read; a record that does not read is left out.
 */
export const mateCrewmates = (files: ReadonlyArray<CrewHomeFile>): ReadonlyArray<MateCrewmate> => {
  const issues: CrewDefinitionIssue[] = [];
  const text = files.find((file) => file.path === CREWMATES_FILE)?.content;
  return [...parseCrewmates(text, issues).values()].flatMap((who): ReadonlyArray<MateCrewmate> => {
    const handle = readString(who, "handle", CREWMATES_FILE, issues);
    const displayName = readString(who, "displayName", CREWMATES_FILE, issues);
    if (handle === undefined || displayName === undefined) return [];
    const tint = readString(who, "tint", CREWMATES_FILE, issues, handle);
    const optional = {
      tint:
        tint !== undefined && (MATE_TINT_IDS as ReadonlyArray<string>).includes(tint)
          ? (tint as MateTintId)
          : undefined,
      login: readString(who, "login", CREWMATES_FILE, issues, handle),
      model: readString(who, "model", CREWMATES_FILE, issues, handle),
      effort: readString(who, "effort", CREWMATES_FILE, issues, handle),
      context: readInteger(who, "context", CREWMATES_FILE, issues, handle),
      rotateAfter: readInteger(who, "rotateAfter", CREWMATES_FILE, issues, handle),
      persona: readPersona(who, CREWMATES_FILE, issues, handle),
    };
    return [
      {
        handle,
        displayName,
        ...Object.fromEntries(Object.entries(optional).filter(([, value]) => value !== undefined)),
      },
    ];
  });
};

/** What of the Mate's `crewmates.yaml` does not read: a write over it would drop that text. */
export const crewmatesIssues = (text: string | undefined): ReadonlyArray<CrewDefinitionIssue> => {
  const issues: Issues = [];
  parseCrewmates(text, issues);
  return issues;
};

/**
 * The Mate's `crewmates.yaml` with the records `incoming` names added or replaced, in place, and
 * every other kept: a crew's write never drops a crewmate another crew seats. What of
 * `current` does not read (`crewmatesIssues`) is not carried over.
 */
export const mergeCrewmates = (current: string | undefined, incoming: string): string => {
  const records = (text: string | undefined) => [...parseCrewmates(text, []).values()];
  const next = records(incoming);
  const byHandle = new Map(next.map((record) => [record.handle as string, record]));
  const kept = records(current).map((record) => byHandle.get(record.handle as string) ?? record);
  const added = next.filter((record) => !kept.some((old) => old.handle === record.handle));
  return stringifyYaml({ crewmates: [...kept, ...added] });
};

/**
 * The Mate's `crewmates.yaml` with only the crewmates some crew seats (`seated`: every crew's
 * handles), and whom it drops: a crewmate lives while a crew seats it and goes with its last seat.
 * `undefined` where nobody goes, or where the text does not read cleanly as crewmates: nothing is
 * dropped on a guess.
 */
export const seatedCrewmates = (
  current: string | undefined,
  seated: ReadonlySet<string>,
): { readonly text: string; readonly dropped: ReadonlyArray<string> } | undefined => {
  const issues: Issues = [];
  const handles = [...parseCrewmates(current, issues).keys()];
  if (issues.length > 0) return undefined;
  const dropped = handles.filter((handle) => !seated.has(handle));
  if (dropped.length === 0) return undefined;
  const records = [...parseCrewmates(current, []).values()];
  return {
    text: stringifyYaml({
      crewmates: records.filter((record) => seated.has(record.handle as string)),
    }),
    dropped,
  };
};

/**
 * Read a crew home's files into a definition. `crew` is the directory name;
 * `files` are keyed by their path relative to the crew home, `crewmates.yaml`
 * among them.
 */
export const parseCrewHome = (crew: string, files: ReadonlyArray<CrewHomeFile>): CrewHomeParse => {
  const issues: Issues = [];
  if (!CREW_ID_PATTERN.test(crew)) {
    issues.push({
      code: "crew-id",
      path: ".",
      message: `Crew id "${crew}" must be 1–12 lowercase letters or digits.`,
    });
  }
  const byPath = new Map(files.map((file) => [file.path, file.content]));
  const yamlText = byPath.get(CREW_HOME_FILE);
  const briefText = byPath.get(CREW_BRIEF_FILE);
  if (yamlText === undefined) {
    issues.push({ code: "file-missing", path: CREW_HOME_FILE, message: "crew.yaml is missing." });
  }
  if (briefText === undefined) {
    issues.push({ code: "file-missing", path: CREW_BRIEF_FILE, message: "brief.md is missing." });
  }
  if (yamlText === undefined || briefText === undefined) return { definition: undefined, issues };

  let doc: unknown;
  try {
    doc = parseYaml(yamlText);
  } catch (error) {
    issues.push({
      code: "yaml",
      path: CREW_HOME_FILE,
      message: `crew.yaml is not valid YAML: ${failureWords(error, String(error))}`,
    });
    return { definition: undefined, issues };
  }
  if (!isRecord(doc)) {
    issues.push({ code: "yaml", path: CREW_HOME_FILE, message: "crew.yaml must be a mapping." });
    return { definition: undefined, issues };
  }
  for (const field of Object.keys(doc)) {
    if (!CREW_FIELDS.has(field)) {
      issues.push({
        code: "field-unknown",
        path: CREW_HOME_FILE,
        message: `Unknown field ${field}.`,
      });
    }
  }
  const name = readString(doc, "name", CREW_HOME_FILE, issues);
  if (name === undefined || name.trim() === "") {
    issues.push({ code: "field-missing", path: CREW_HOME_FILE, message: "crew.yaml has no name." });
  }
  const briefTitle = readString(doc, "briefTitle", CREW_HOME_FILE, issues);
  const ask = readString(doc, "ask", CREW_HOME_FILE, issues)?.trim();
  const leadAsksFirst = readBoolean(doc, "leadAsksFirst", CREW_HOME_FILE, issues);
  if (briefTitle === undefined || briefTitle.trim() === "") {
    issues.push({
      code: "field-missing",
      path: CREW_HOME_FILE,
      message: "crew.yaml has no briefTitle.",
    });
  }
  if (briefText.length > CREW_BRIEF_MAX_CHARS) {
    issues.push({
      code: "brief-too-long",
      path: CREW_BRIEF_FILE,
      message: `The brief has ${briefText.length} characters; at most ${CREW_BRIEF_MAX_CHARS} fit.`,
    });
  }

  const crewmates = parseCrewmates(byPath.get(CREWMATES_FILE), issues);
  const jobs = new Map<string, string>();
  for (const [path, content] of byPath) {
    const match = /^jobs\/(.+)\.md$/u.exec(path);
    if (match) jobs.set(match[1]!, content);
  }

  const membersRaw = doc.members ?? [];
  const members: Array<CrewMemberSpec> = [];
  if (!Array.isArray(membersRaw)) {
    issues.push({ code: "field-type", path: CREW_HOME_FILE, message: "members must be a list." });
  } else {
    membersRaw.forEach((raw, index) => {
      const member = parseMember(raw, index, jobs, crewmates, issues);
      if (member) members.push(member);
    });
  }

  const seen = new Set<string>();
  for (const member of members) {
    if (seen.has(member.handle)) {
      issues.push({
        code: "handle-duplicate",
        path: CREW_HOME_FILE,
        handle: member.handle,
        message: `Two crewmates use the handle @${member.handle}.`,
      });
    }
    seen.add(member.handle);
  }
  if (members.filter((member) => member.kind === "lead").length > 1) {
    issues.push({
      code: "lead-multiple",
      path: CREW_HOME_FILE,
      message: "A crew has at most one lead.",
    });
  }

  return {
    definition: {
      crew,
      name: name ?? "",
      ...(ask === undefined || ask === "" ? {} : { ask }),
      ...(leadAsksFirst === true ? { leadAsksFirst: true } : {}),
      brief: parseBrief(briefTitle ?? "", briefText),
      members,
    },
    issues,
  };
};
