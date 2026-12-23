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
}

const FILE = "Design-File: ";
const BY = "Design-By: ";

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
    screens.length === 0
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
    "",
  ].join("\n");
};

/** What {@link saveMessage} wrote, from a commit's whole message; empty for another's commit. */
export const readSave = (message: string): DesignSaveRecord => {
  const by: Array<DesignBy> = [];
  const files: Array<string> = [];
  for (const line of message.split("\n")) {
    if (line.startsWith(FILE)) files.push(line.slice(FILE.length));
    const match = /^Design-By: (person|mate) (\S+) (.+)$/u.exec(line);
    if (match !== null)
      by.push({ kind: match[1] === "person" ? "person" : "mate", id: match[2]!, name: match[3]! });
  }
  return { by, files };
};

/** What a person is told where HQ refused a design, with HQ's own answer: pressing again seldom helps. */
export const refusedWords = (reason: string): string =>
  `HQ refused the design (“${reason.replaceAll("_", " ")}”): contact Zerops support with that answer if it continues`;

/** Another Mate's save got in first, before this one or in the same instant: HQ's words, and git's own. */
const BEHIND = /non_fast_forward|\bstale\b|ref_conflict|non-fast-forward|fetch first/iu;
/** HQ has no room for the push now. */
const BUSY = /workspace is (?:full|out of)/iu;

/** What HQ's reason for not taking a push means: make the save again on the newer one, wait, or no. */
export const refusalOf = (reason: string): "behind" | "busy" | "refused" =>
  BEHIND.test(reason) ? "behind" : BUSY.test(reason) ? "busy" : "refused";

/** How long a design rests before drawing it again is another sitting. */
const SITTING_PAUSE_MS = 30 * 60_000;

interface SittingSave extends DesignSaveRecord {
  readonly sha: string;
  readonly at: string;
  /** Off the line the design went: work that did not stand. */
  readonly beside: boolean;
}

/**
 * A design's saves, newest first, folded into the sittings they were made in: saves close together
 * in time by hands that met. One that names nobody drew nothing (the server placing a screen, the
 * project's own commits), so it is part of what the sitting before it left. Work that did not stand
 * is a sitting of its own, where it was made.
 */
export const sittingsOf = (saves: ReadonlyArray<SittingSave>): ReadonlyArray<DesignSitting> => {
  const sittings: Array<{ -readonly [K in keyof DesignSitting]: DesignSitting[K] }> = [];
  const besides: Array<DesignSitting> = [];
  let open: (typeof sittings)[number] | undefined;
  let left: string | null = null;
  for (const { sha, at, by, files, beside } of saves) {
    if (beside) {
      if (by.length > 0) besides.push({ id: sha, at, from: at, by, files, beside: true });
      continue;
    }
    const near = open !== undefined && Date.parse(open.from) - Date.parse(at) <= SITTING_PAUSE_MS;
    if (by.length === 0) {
      if (!near) left ??= sha;
      continue;
    }
    if (open !== undefined && near && by.some(({ id }) => open!.by.some((one) => one.id === id))) {
      open.from = at;
      open.files = [...new Set([...open.files, ...files])];
      open.by = [...new Map([...open.by, ...by].map((one) => [one.id, one])).values()];
      continue;
    }
    open = { id: left ?? sha, at, from: at, by, files };
    left = null;
    sittings.push(open);
  }
  return [...sittings, ...besides].toSorted((a, b) => b.at.localeCompare(a.at));
};

/** The last save that touched each file: a drawing somebody made, not the server's placing of a screen. */
export const lastTouched = (saves: ReadonlyArray<SittingSave>): DesignHistory["last"] => {
  const last = new Map<string, DesignHistory["last"][number]>();
  for (const { at, by, files, beside } of saves)
    if (!beside && by.length > 0)
      for (const file of files) if (!last.has(file)) last.set(file, { file, at, by });
  return [...last.values()];
};
