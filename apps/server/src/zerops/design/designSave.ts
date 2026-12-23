/**
 * How a save of a design reads in git: whose it was and which screens it touched, in words a person
 * reads in the project's history and in trailers the Mate reads back. Pure.
 */
import type { DesignBy, DesignSaved } from "@t3tools/contracts";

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

/** Whether two standings say the same to a person. */
export const sameSaved = (a: DesignSaved | undefined, b: DesignSaved | undefined): boolean => {
  if (a === undefined || b === undefined) return a === b;
  if (a._tag === "waiting" && b._tag === "waiting") return a.why === b.why;
  if (a._tag === "saved" && b._tag === "saved")
    return (
      a.at === b.at &&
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
 * titles, none where only a component, the style or a picture changed.
 */
export const saveMessage = (input: {
  readonly design: string;
  readonly screens: ReadonlyArray<string>;
  readonly record: DesignSaveRecord;
}): string => {
  const { by, files } = input.record;
  const shown = input.screens.slice(0, 3).map(oneLine);
  const more = input.screens.length - shown.length;
  const what =
    input.screens.length === 0
      ? "its details"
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
