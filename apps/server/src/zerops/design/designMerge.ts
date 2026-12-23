/**
 * What a design becomes when the project's saved copy and this Mate's folder both moved on from
 * the save they last shared: decided file by file, so two people on two screens never meet. Pure:
 * `ProjectDesigns` reads the files and asks these.
 */

import { readTokens, setToken } from "@t3tools/shared/design/tokens";

/** A design's files by name, each named by its exact contents. */
export type DesignFiles = ReadonlyMap<string, string>;

export type FileMerge =
  | { readonly file: string; readonly take: "ours" | "theirs"; readonly id: string | null }
  /** Both sides wrote the file since `base`, each its own way; `base` null: they never shared one. */
  | {
      readonly file: string;
      readonly take: "both";
      readonly base: string | null;
      readonly ours: string;
      readonly theirs: string;
    };

/**
 * Each file's side. A file one side left alone is the other's, deletions included; one both made
 * the same is settled. A deletion against an edit keeps the edit: work is never lost to a removal.
 */
export const mergeFiles = (input: {
  readonly base: DesignFiles;
  readonly ours: DesignFiles;
  readonly theirs: DesignFiles;
}): ReadonlyArray<FileMerge> => {
  const { base, ours, theirs } = input;
  return [...new Set([...ours.keys(), ...theirs.keys()])].toSorted().map((file): FileMerge => {
    const before = base.get(file) ?? null;
    const mine = ours.get(file) ?? null;
    const saved = theirs.get(file) ?? null;
    if (mine === saved || mine === before) return { file, take: "theirs", id: saved };
    if (saved === before) return { file, take: "ours", id: mine };
    if (mine === null) return { file, take: "theirs", id: saved };
    if (saved === null) return { file, take: "ours", id: mine };
    return { file, take: "both", base: before, ours: mine, theirs: saved };
  });
};

/** Where the project's saved design stands to the one its merged files hold. */
export type DesignAgainstMain =
  /** Main never held it. */
  | "new"
  | "same"
  /** Main holds an older state of it. */
  | "ahead"
  /** Main moved on: it holds what this design never was. */
  | "behind"
  /** Both moved on, each its own way. */
  | "apart";

/**
 * Told file by file from what each side ever held, since a merge into main is one new commit that
 * names none of the saves it carried: a file main holds and the design once was is an older one.
 */
export const againstMain = (input: {
  readonly saved: DesignFiles;
  readonly main: DesignFiles;
  /** Every content the design's saves, and main, ever held. */
  readonly everSaved: ReadonlySet<string>;
  readonly everOnMain: ReadonlySet<string>;
}): DesignAgainstMain => {
  const { saved, main, everSaved, everOnMain } = input;
  if (main.size === 0) return "new";
  let ahead = false;
  let behind = false;
  for (const file of new Set([...saved.keys(), ...main.keys()])) {
    const [mine, theirs] = [saved.get(file), main.get(file)];
    if (mine === theirs) continue;
    // Not there on one side: removed there when it once was, else not made yet.
    const older = theirs === undefined ? !everOnMain.has(mine!) : everSaved.has(theirs);
    const newer = mine === undefined ? !everSaved.has(theirs!) : everOnMain.has(mine);
    if (newer && !older) behind = true;
    else if (older && !newer) ahead = true;
    // Each side once was what the other is now: the design's own last word stands.
    else if (older) ahead = true;
    else return "apart";
  }
  return ahead && behind ? "apart" : behind ? "behind" : ahead ? "ahead" : "same";
};

type Json = Readonly<Record<string, unknown>>;
const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A list of things that carry an `id` (notes, live pages) as an object by it, else null. */
const byId = (value: unknown): Json | null => {
  if (!Array.isArray(value)) return null;
  const items: Record<string, unknown> = {};
  for (const item of value) {
    if (!isObject(item) || typeof item.id !== "string") return null;
    items[item.id] = item;
  }
  return items;
};

/** Three sides of one value: each key's own side, ours where both moved the same thing. */
const mergeValue = (base: unknown, ours: unknown, theirs: unknown): unknown => {
  if (same(ours, theirs) || same(ours, base)) return theirs;
  if (same(theirs, base)) return ours;
  if (isObject(ours) && isObject(theirs)) {
    const before = isObject(base) ? base : {};
    const merged: Record<string, unknown> = {};
    for (const key of new Set([...Object.keys(theirs), ...Object.keys(ours)])) {
      const value = mergeValue(before[key], ours[key], theirs[key]);
      if (value !== undefined) merged[key] = value;
    }
    return merged;
  }
  const [mine, saved] = [byId(ours), byId(theirs)];
  if (mine !== null && saved !== null)
    return Object.values(mergeValue(byId(base) ?? {}, mine, saved) as Json);
  // An edit against a removal keeps the edit.
  return ours === undefined ? theirs : ours;
};

/**
 * `design.json` both sides wrote: every place, note and live page by itself, so two people moving
 * two screens both keep their move. Null where a side is not a manifest that reads.
 */
export const mergeManifest = (base: string | null, ours: string, theirs: string): string | null => {
  const read = (text: string | null): unknown => {
    if (text === null) return {};
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  };
  const [mine, saved] = [read(ours), read(theirs)];
  if (!isObject(mine) || !isObject(saved)) return null;
  return `${JSON.stringify(mergeValue(read(base), mine, saved), null, 2)}\n`;
};

/** A theme file's variables, each by its name in its theme; the base's stand under no theme. */
const variablesOf = (css: string) => {
  const found = new Map<string, { name: string; theme: string | null; value: string }>();
  for (const { name, value, themes } of readTokens(css).tokens) {
    if (value !== "") found.set(name, { name, theme: null, value });
    for (const [theme, themed] of Object.entries(themes))
      found.set(`${theme} ${name}`, { name, theme, value: themed });
  }
  return found;
};

/**
 * `theme.css` both sides wrote: every variable by its name, so two people adding two colours at the
 * same place both keep theirs. `joined` is the text both wrote put together, ours where the same
 * lines met; what it lost of either side's variables is put back.
 */
export const mergeTheme = (base: string, ours: string, theirs: string, joined: string): string => {
  const [before, mine, saved] = [base, ours, theirs].map(variablesOf);
  let text = joined;
  for (const key of new Set([...mine!.keys(), ...saved!.keys(), ...before!.keys()])) {
    const at = (side: ReturnType<typeof variablesOf>) => side.get(key)?.value;
    const wanted = mergeValue(at(before!), at(mine!), at(saved!)) as string | undefined;
    const known = (mine!.get(key) ?? saved!.get(key) ?? before!.get(key))!;
    if (variablesOf(text).get(key)?.value === wanted) continue;
    text = setToken(text, { name: known.name, theme: known.theme, value: wanted ?? null });
  }
  return text;
};

/** The first free name for another version of a screen, as the canvas names them: `home.v2.html`. */
export const versionFile = (screen: string, taken: ReadonlySet<string>): string => {
  const stem = screen.replace(/\.html?$/iu, "").replace(/\.v\d+$/u, "");
  for (let n = 2; ; n++) {
    const file = `${stem}.v${n}.html`;
    if (!taken.has(file)) return file;
  }
};
