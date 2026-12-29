/**
 * How a save of a design reads in git: whose it was and which screens it touched, in words a person
 * reads in the project's history and in trailers the Mate reads back. Pure.
 */
import type {
  DesignBy,
  DesignHistory,
  DesignPlace,
  DesignSaved,
  DesignSitting,
} from "@t3tools/contracts";
import { DesignBy as DesignByWire, DesignFileName, DesignOpStep } from "@t3tools/contracts";
import { MANIFEST_FILE } from "@t3tools/shared/design/format";
import type { OpStep } from "@t3tools/shared/design/ops";
import * as Schema from "effect/Schema";
import * as NodeZlib from "node:zlib";

/** The branch a design's saves stand on: one per design, every Mate of the project's. */
export const DESIGN_BRANCHES = "design/";
export const designBranch = (name: string): string => `${DESIGN_BRANCHES}${name}`;
/** The design's folder in the project's repository. */
export const designFolder = (name: string): string => `design/${name}`;

/** Whether a folder's name can be a branch's last part, as git and HQ take one. */
export const isDesignName = (name: string): boolean =>
  // oxlint-disable-next-line no-control-regex
  /^[^\s~^:?*[\\\u0000-\u001f\u007f/]{1,100}$/u.test(name) &&
  !/^[.-]|\.\.|@\{|\.$|\.lock$/u.test(name) &&
  name !== "@";

const samePlace = (a: DesignPlace | undefined, b: DesignPlace | undefined): boolean =>
  a?.main === b?.main &&
  a?.landing === b?.landing &&
  a?.draft?.number === b?.draft?.number &&
  a?.draft?.title === b?.draft?.title &&
  a?.draft?.holds === b?.draft?.holds &&
  a?.draft?.newer === b?.draft?.newer;

/** Whether two standings say the same to a person. */
export const sameSaved = (a: DesignSaved | undefined, b: DesignSaved | undefined): boolean => {
  if (a === undefined || b === undefined) return a === b;
  if (a._tag === "waiting" && b._tag === "waiting") return a.why === b.why && a.answer === b.answer;
  if (a._tag === "saved" && b._tag === "saved")
    return (
      a.at === b.at &&
      samePlace(a.place, b.place) &&
      (a.unread ?? []).join("\n") === (b.unread ?? []).join("\n") &&
      a.by.length === b.by.length &&
      a.by.every((one, index) => one.id === b.by[index]!.id && one.name === b.by[index]!.name)
    );
  return a._tag === b._tag;
};

/** One save as the history reads it. */
export interface DesignSaveRecord {
  readonly by: ReadonlyArray<DesignBy>;
  /** The screens, components and styles it touched, by file name. */
  readonly files: ReadonlyArray<string>;
  /** It made the design again what it was: the ISO time of that state. */
  readonly back?: string;
  /** Those of `by` who drew, by id, where others only wrote notes or moved screens beside them. */
  readonly drew?: ReadonlyArray<string>;
  /** The Mate that made it, by its id. */
  readonly mate?: string;
  /** By seat and file, the highest counter of that seat's steps it holds: those up to it are in it. */
  readonly holds?: Readonly<Record<string, Readonly<Record<string, number>>>>;
  /** Per page or part it changed, the ids of its elements in document order (SAVES-OPS.md §1). */
  readonly ids?: Readonly<Record<string, ReadonlyArray<string>>>;
  /**
   * The steps it holds, whole, packed (`packSteps`): whoever reads it knows each by its own stamp,
   * heard live or not. Read as it stands; unpacked only where the steps are taken in.
   */
  readonly steps?: string;
}

/** Whose drawing a save holds: a note, or a screen put elsewhere, is none. */
export const drawersOf = ({ by, files, drew }: DesignSaveRecord): ReadonlyArray<DesignBy> =>
  drew !== undefined
    ? by.filter(({ id }) => drew.includes(id))
    : files.length > 0 && files.every((file) => file === MANIFEST_FILE)
      ? []
      : by;

const FILE = "Design-File: ";
const BY = "Design-By: ";
const BACK = "Design-Back: ";
const DREW = "Design-Drew: ";
const MATE = "Design-Mate: ";
const NAME = "Design-Name: ";
const OPS = "Design-Ops: ";
const IDS = "Design-Ids: ";
const KEY = "Design-Key: ";
const STEPS = "Design-Steps: ";

/** Finds the line that names a page's ids in a save's words, as `git log --grep` reads it. */
export const idsLineOf = (file: string): string =>
  `^${IDS}[^ ]* ${file.replace(/[.*[\]^$\\]/gu, "\\$&")}$`;

/** Finds the line that names a save's design, as `git log --grep` reads it. */
export const nameLineOf = (name: string): string =>
  `^${NAME}${name.replace(/[.*[\]^$\\]/gu, "\\$&")}$`;

/** How many commits' saves are held at once, so a design far behind is brought up in bounded memory. */
const STRETCH = 100;
/**
 * The line of commits after `since` (`line`, oldest first) in stretches read one at a time, which
 * leave none out: a save never read is a page of the project this Mate would write over.
 */
export const stretchesOf = (
  since: string,
  line: ReadonlyArray<string>,
): ReadonlyArray<{ readonly since: string; readonly to: string }> => {
  const ends = line.filter((_, at) => (at + 1) % STRETCH === 0 || at === line.length - 1);
  return ends.map((to, at) => ({ since: ends[at - 1] ?? since, to }));
};

/** Whether a save says it holds a step: by its seat and file, those up to the counter it names. */
export const saveHolds = (
  save: { readonly holds?: DesignSaveRecord["holds"] },
  step: { readonly seat: string; readonly clock: number; readonly file: string },
): boolean => (save.holds?.[step.seat]?.[step.file] ?? -Infinity) >= step.clock;

/** What a save's words name a seat by, to find the saves that hold its steps. */
export const heldLine = (seat: string): string => `${OPS}${seat} `;

/**
 * Whether a commit on a design's line is that design's save: one that names another design is
 * that design's, met here where its branch was merged in; one that names none is read as it stands.
 */
export const savesDesign = (message: string, name: string): boolean => {
  const said = new RegExp(`^${NAME}(.*)$`, "mu").exec(message)?.[1];
  return said === undefined || said === name;
};

/** Whether a commit's whole message is a save that carries its steps. */
export const carriesSteps = (message: string): boolean => message.includes(`\n${STEPS}`);

const CarriedSteps = Schema.Array(
  Schema.Struct({
    ...DesignOpStep.fields,
    file: DesignFileName,
    /** Whose hand it was, where a person's. */
    by: Schema.optionalKey(DesignByWire),
  }),
);
const decodeCarried = Schema.decodeUnknownOption(Schema.fromJsonString(CarriedSteps));

/** A step a save carries, with whose hand it was where a person's. */
export interface CarriedStep {
  readonly step: OpStep;
  readonly by?: DesignBy | undefined;
}

/** A save's steps as one line: their JSON, gzipped, in base64url. */
export const packSteps = (steps: ReadonlyArray<CarriedStep>): string =>
  NodeZlib.gzipSync(
    JSON.stringify(
      steps.map(({ step: { seat, clock, file, ops, saw }, by }) => ({
        seat,
        clock,
        file,
        ops,
        ...(saw === undefined ? {} : { saw }),
        ...(by === undefined ? {} : { by }),
      })),
    ),
  ).toString("base64url");

/** What {@link packSteps} wrote; null where it cannot be read as steps. */
export const unpackSteps = (packed: string): ReadonlyArray<CarriedStep> | null => {
  try {
    const read = decodeCarried(
      NodeZlib.gunzipSync(Buffer.from(packed, "base64url")).toString("utf8"),
    );
    return read._tag === "Some"
      ? read.value.map(({ by, ...step }) => (by === undefined ? { step } : { step, by }))
      : null;
  } catch {
    return null;
  }
};

/** A key of the id tables: a, b, … z, aa, ab, …; letters only, so a counter can follow it. */
const keyAt = (at: number): string =>
  (at >= 26 ? keyAt(Math.floor(at / 26) - 1) : "") + String.fromCharCode(97 + (at % 26));

/**
 * Files' ids as lines: each id is a name and a number, `s:<seat>:<clock>:<n>` or `c:<commit>:<n>`;
 * names by a key (`Design-Key: a s:<seat>`), a run of numbers under one name as one word
 * (`a41.0-2`: seat a, clock 41, 0 to 2; `b.5-31`: commit b, 5 to 31).
 */
const idLines = (files: Readonly<Record<string, ReadonlyArray<string>>>): ReadonlyArray<string> => {
  const keys = new Map<string, string>();
  const keyOf = (name: string) => {
    const known = keys.get(name);
    if (known !== undefined) return known;
    const key = keyAt(keys.size);
    keys.set(name, key);
    return key;
  };
  const lines = Object.entries(files).map(([file, ids]) => {
    const words: Array<{ head: string; from: number; to: number }> = [];
    for (const id of ids) {
      const step = /^(s:.+):(\d+):(\d+)$/u.exec(id);
      const other = step === null ? /^(.+):(\d+)$/u.exec(id) : null;
      const head =
        step !== null
          ? `${keyOf(step[1]!)}${step[2]!}`
          : other !== null
            ? keyOf(other[1]!)
            : `${keyOf(id)}`;
      const n = Number(step?.[3] ?? other?.[2] ?? -1);
      const last = words.at(-1);
      if (last !== undefined && last.head === head && n >= 0 && last.to === n - 1) last.to = n;
      else words.push({ head, from: n, to: n });
    }
    const said = words.map(({ head, from, to }) =>
      from < 0
        ? `${head}!`
        : from === to
          ? `${head}.${String(from)}`
          : `${head}.${String(from)}-${String(to)}`,
    );
    return `${IDS}${said.join(",")} ${file}`;
  });
  return [...[...keys].map(([name, key]) => `${KEY}${key} ${name}`), ...lines];
};

/** What {@link idLines} wrote. */
const readIdLines = (lines: ReadonlyArray<string>): Record<string, ReadonlyArray<string>> => {
  const names = new Map<string, string>();
  for (const line of lines) {
    const key = /^Design-Key: ([a-z]+) (.+)$/u.exec(line);
    if (key !== null) names.set(key[1]!, key[2]!);
  }
  const files: Record<string, ReadonlyArray<string>> = {};
  for (const line of lines) {
    const found = /^Design-Ids: (\S*) (.+)$/u.exec(line);
    if (found === null) continue;
    const ids: Array<string> = [];
    for (const word of found[1]!.split(",").filter(Boolean)) {
      const read = /^([a-z]+)(\d*)(?:!|\.(\d+)(?:-(\d+))?)$/u.exec(word);
      const name = read === null ? undefined : names.get(read[1]!);
      if (read === null || name === undefined) return {};
      const head = read[2] === "" ? name : `${name}:${read[2]!}`;
      if (read[3] === undefined) {
        ids.push(name);
        continue;
      }
      for (let n = Number(read[3]); n <= Number(read[4] ?? read[3]); n++)
        ids.push(`${head}:${String(n)}`);
    }
    files[found[2]!] = ids;
  }
  return files;
};

const list = (words: ReadonlyArray<string>): string =>
  words.length <= 1
    ? (words[0] ?? "")
    : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]!}`;

const oneLine = (text: string) => text.replace(/\s+/gu, " ").trim();

/**
 * `Coffee subscription: Home and Plans, by Dana and Opal`: `screens` are the touched screens' own
 * titles, none where only a component, the style or a picture changed, `all` where the design is
 * carried on whole.
 */
export const saveMessage = (input: {
  readonly design: string;
  /** The design's folder name. */
  readonly name: string;
  readonly screens: ReadonlyArray<string> | "all";
  readonly record: DesignSaveRecord;
}): string => {
  const { by, files } = input.record;
  const screens = input.screens === "all" ? [] : input.screens;
  const shown = screens.slice(0, 3).map(oneLine);
  const more = screens.length - shown.length;
  const what =
    input.record.back !== undefined
      ? "brought back as it was"
      : screens.length === 0
        ? input.screens === "all"
          ? "the whole design"
          : "its details"
        : list(more > 0 ? [...shown, `${String(more)} more`] : shown);
  const who = by.length === 0 ? "" : `, by ${list(by.map((one) => oneLine(one.name)))}`;
  return [
    `${oneLine(input.design)}: ${what}${who}`,
    "",
    // The steps stand apart, before the trailers: a reader of the history takes the subject and
    // the trailers alone (`%(trailers)`), never the steps' bytes.
    ...(input.record.steps === undefined ? [] : [`${STEPS}${input.record.steps}`, ""]),
    ...by.map((one) => `${BY}${one.kind} ${one.id} ${oneLine(one.name)}`),
    ...files.map((file) => `${FILE}${file}`),
    ...(input.record.back === undefined ? [] : [`${BACK}${input.record.back}`]),
    ...(input.record.drew ?? []).map((id) => `${DREW}${id}`),
    ...(input.record.mate === undefined ? [] : [`${MATE}${input.record.mate}`]),
    // On a line two designs share, whose steps it holds (`savesDesign`).
    `${NAME}${input.name}`,
    ...Object.entries(input.record.holds ?? {}).flatMap(([seat, files]) =>
      Object.entries(files).map(([file, clock]) => `${heldLine(seat)}${String(clock)} ${file}`),
    ),
    ...(input.record.ids === undefined ? [] : idLines(input.record.ids)),
    "",
  ].join("\n");
};

/** What {@link saveMessage} wrote, from a commit's whole message; empty for another's commit. */
export const readSave = (message: string): DesignSaveRecord => {
  const by: Array<DesignBy> = [];
  const files: Array<string> = [];
  const drew: Array<string> = [];
  let back: string | undefined;
  let mate: string | undefined;
  const holds: Record<string, Record<string, number>> = {};
  let steps: string | undefined;
  for (const line of message.split("\n")) {
    if (line.startsWith(STEPS)) {
      steps = line.slice(STEPS.length);
      continue;
    }
    if (line.startsWith(MATE)) mate = line.slice(MATE.length);
    const held = /^Design-Ops: (\S+) (\d+) (.+)$/u.exec(line);
    if (held !== null) holds[held[1]!] = { ...holds[held[1]!], [held[3]!]: Number(held[2]) };
    if (line.startsWith(FILE)) files.push(line.slice(FILE.length));
    if (line.startsWith(BACK)) back = line.slice(BACK.length);
    if (line.startsWith(DREW)) drew.push(line.slice(DREW.length));
    const match = /^Design-By: (person|mate) (\S+) (.+)$/u.exec(line);
    if (match !== null)
      by.push({ kind: match[1] === "person" ? "person" : "mate", id: match[2]!, name: match[3]! });
  }
  const ids = readIdLines(message.split("\n"));
  return {
    // A person's hand came through the Mate that made the save.
    by: mate === undefined ? by : by.map((one) => (one.kind === "person" ? { ...one, mate } : one)),
    files,
    ...(back === undefined ? {} : { back }),
    ...(drew.length === 0 ? {} : { drew }),
    ...(mate === undefined ? {} : { mate }),
    ...(Object.keys(holds).length === 0 ? {} : { holds }),
    ...(Object.keys(ids).length === 0 ? {} : { ids }),
    ...(steps === undefined ? {} : { steps }),
  };
};

/** What a person is told where HQ refused a design, with HQ's own answer: pressing again seldom helps. */
export const refusedWords = (reason: string): string =>
  `The design was refused (“${reason.replaceAll("_", " ")}”): contact Zerops support with that answer if it continues`;

/** Another Mate's save got in first, before this one or in the same instant: HQ's words, and git's own. */
const BEHIND = /non_fast_forward|\bstale\b|ref_conflict|non-fast-forward|fetch first/iu;
/** HQ has no room for the push now. */
const BUSY = /workspace is (?:full|out of)/iu;

/** What HQ's reason for not taking a push means: make the save again on the newer one, wait, or no. */
export const refusalOf = (reason: string): "behind" | "busy" | "refused" =>
  BEHIND.test(reason) ? "behind" : BUSY.test(reason) ? "busy" : "refused";

/**
 * How long a design rests before drawing it again is another sitting, and the longest one lasts: a
 * thing asked of the Mate and drawn, or a few minutes' work by hand, is a row to go back to.
 */
const SITTING_PAUSE_MS = 2 * 60_000;
const SITTING_LASTS_MS = 10 * 60_000;

/** What a save changed of a design: each file by its contents before and after, null for none. */
export type SavedChanges = ReadonlyArray<{
  readonly file: string;
  readonly before: string | null;
  readonly after: string | null;
}>;

interface SittingSave extends DesignSaveRecord {
  readonly sha: string;
  readonly at: string;
  readonly changes: SavedChanges;
}

/** A sitting, by what it left different of the design. */
export interface Sitting extends Pick<DesignSitting, "id" | "at" | "from" | "by" | "back"> {
  readonly changes: SavedChanges;
}

/** What two spells of drawing changed together, the later one's first; what came and went is gone. */
const together = (later: SavedChanges, earlier: SavedChanges): SavedChanges => {
  const files = new Map(later.map((change) => [change.file, change]));
  for (const change of earlier)
    files.set(change.file, { ...change, ...files.get(change.file), before: change.before });
  return [...files.values()];
};

/**
 * A design's saves on its own line, newest first, folded into the sittings they were made in: saves
 * close together in time by hands that met, ten minutes at most. One that names nobody drew nothing (the server placing a
 * screen, the project's own commits), so it is part of what the sitting before it left. A bring-back
 * is a sitting of its own and ends the one before it, so what stood until then can be reached again.
 * One that left the design as it found it is none.
 */
export const sittingsOf = (saves: ReadonlyArray<SittingSave>): ReadonlyArray<Sitting> => {
  const sittings: Array<{ -readonly [K in keyof Sitting]: Sitting[K] }> = [];
  let open: (typeof sittings)[number] | undefined;
  let left = undefined as { readonly id: string; readonly changes: SavedChanges } | undefined;
  for (const { sha, at, by, back, changes } of saves) {
    const near = open !== undefined && Date.parse(open.from) - Date.parse(at) <= SITTING_PAUSE_MS;
    const lasts = open !== undefined && Date.parse(open.at) - Date.parse(at) <= SITTING_LASTS_MS;
    if (by.length === 0 && back === undefined) {
      if (near) open!.changes = together(open!.changes, changes);
      else left = { id: left?.id ?? sha, changes: together(left?.changes ?? [], changes) };
      continue;
    }
    const met = near && lasts && by.some(({ id }) => open!.by.some((one) => one.id === id));
    if (met && back === undefined) {
      open!.from = at;
      open!.changes = together(open!.changes, changes);
      open!.by = [...new Map([...open!.by, ...by].map((one) => [one.id, one])).values()];
      continue;
    }
    const sitting = {
      id: left?.id ?? sha,
      at,
      from: at,
      by,
      changes: together(left?.changes ?? [], changes),
      ...(back === undefined ? {} : { back }),
    };
    left = undefined;
    sittings.push(sitting);
    open = back === undefined ? sitting : undefined;
  }
  return sittings
    .map((sitting) => ({
      ...sitting,
      changes: sitting.changes.filter(({ before, after }) => before !== after),
    }))
    .filter(({ changes }) => changes.length > 0);
};

/** The last save that touched each file: a drawing somebody made, not the server's placing of a screen. */
export const lastTouched = (
  saves: ReadonlyArray<DesignSaveRecord & { readonly at: string }>,
): DesignHistory["last"] => {
  const last = new Map<string, DesignHistory["last"][number]>();
  for (const { at, by, files } of saves)
    if (by.length > 0)
      for (const file of files) if (!last.has(file)) last.set(file, { file, at, by });
  return [...last.values()];
};
