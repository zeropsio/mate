/**
 * What a design becomes when the project's saved copy and this Mate's folder both moved on from
 * the save they last shared: decided file by file, so two people on two screens never meet. Pure:
 * `ProjectDesigns` reads the files and asks these.
 */

import { designFileKind, MANIFEST_FILE } from "@t3tools/shared/design/format";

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

/** The first free name for another version of a screen, as the canvas names them: `home.v2.html`. */
export const versionFile = (screen: string, taken: ReadonlySet<string>): string => {
  const stem = screen.replace(/\.html?$/iu, "").replace(/\.v\d+$/u, "");
  return freeName((n) => `${stem}.v${n}.html`, 2, taken);
};

const freeName = (name: (n: number) => string, from: number, taken: ReadonlySet<string>) => {
  for (let n = from; ; n++) {
    const file = name(n);
    if (!taken.has(file)) return file;
  }
};

/**
 * Screens both sides made under one name are two screens: the names ours take instead, the next
 * free of their kind (`screen-3.html` → `screen-4.html`, `cart.html` → `cart-2.html`), and only what
 * was made as a version the next version. `older`: contents theirs held before, which is no second
 * screen.
 */
export const newNames = (input: {
  readonly base: DesignFiles;
  readonly ours: DesignFiles;
  readonly theirs: DesignFiles;
  readonly older: ReadonlySet<string>;
}): ReadonlyMap<string, string> => {
  const { base, ours, theirs, older } = input;
  const taken = new Set([...ours.keys(), ...theirs.keys()]);
  const names = new Map<string, string>();
  for (const [file, id] of ours) {
    const other = theirs.get(file);
    if (designFileKind(file) !== "screen" || base.has(file) || other === undefined) continue;
    if (other === id || older.has(id)) continue;
    const stem = file.replace(/\.html?$/iu, "");
    const [, word = stem, n = "1"] = /^(.*)-(\d+)$/u.exec(stem) ?? [];
    const name = /\.v\d+$/u.test(stem)
      ? versionFile(file, taken)
      : freeName((at) => `${word}-${at}.html`, Number(n) + 1, taken);
    taken.add(name);
    names.set(file, name);
  }
  return names;
};

/** A file's text with those screens called by their new names: places and lists, links and presses. */
export const calledAnew = (
  file: string,
  text: string,
  names: ReadonlyMap<string, string>,
): string => {
  if (file !== MANIFEST_FILE)
    return text.replace(
      /(=\s*["'])([\w.-]+\.html?)(?=["'#?])/giu,
      (whole, before: string, screen: string) =>
        names.has(screen) ? `${before}${names.get(screen)!}` : whole,
    );
  const anew = (value: unknown): unknown =>
    typeof value === "string"
      ? (names.get(value) ?? value)
      : Array.isArray(value)
        ? value.map(anew)
        : typeof value === "object" && value !== null
          ? Object.fromEntries(
              Object.entries(value).map(([key, one]) => [names.get(key) ?? key, anew(one)]),
            )
          : value;
  try {
    return `${JSON.stringify(anew(JSON.parse(text)), null, 2)}\n`;
  } catch {
    return text;
  }
};
