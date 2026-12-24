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
import { MANIFEST_FILE } from "@t3tools/shared/design/format";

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
  /** Per file, the latest of that Mate's steps it holds, by their counter (`designSaves.ts`). */
  readonly clocks?: Readonly<Record<string, number>>;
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
const CLOCK = "Design-Clock: ";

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
    ...by.map((one) => `${BY}${one.kind} ${one.id} ${oneLine(one.name)}`),
    ...files.map((file) => `${FILE}${file}`),
    ...(input.record.back === undefined ? [] : [`${BACK}${input.record.back}`]),
    ...(input.record.drew ?? []).map((id) => `${DREW}${id}`),
    ...(input.record.mate === undefined ? [] : [`${MATE}${input.record.mate}`]),
    ...Object.entries(input.record.clocks ?? {}).map(
      ([file, clock]) => `${CLOCK}${String(clock)} ${file}`,
    ),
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
  const clocks: Record<string, number> = {};
  for (const line of message.split("\n")) {
    if (line.startsWith(MATE)) mate = line.slice(MATE.length);
    const clock = /^Design-Clock: (\d+) (.+)$/u.exec(line);
    if (clock !== null) clocks[clock[2]!] = Number(clock[1]);
    if (line.startsWith(FILE)) files.push(line.slice(FILE.length));
    if (line.startsWith(BACK)) back = line.slice(BACK.length);
    if (line.startsWith(DREW)) drew.push(line.slice(DREW.length));
    const match = /^Design-By: (person|mate) (\S+) (.+)$/u.exec(line);
    if (match !== null)
      by.push({ kind: match[1] === "person" ? "person" : "mate", id: match[2]!, name: match[3]! });
  }
  return {
    // A person's hand came through the Mate that made the save.
    by: mate === undefined ? by : by.map((one) => (one.kind === "person" ? { ...one, mate } : one)),
    files,
    ...(back === undefined ? {} : { back }),
    ...(drew.length === 0 ? {} : { drew }),
    ...(mate === undefined ? {} : { mate }),
    ...(Object.keys(clocks).length === 0 ? {} : { clocks }),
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
