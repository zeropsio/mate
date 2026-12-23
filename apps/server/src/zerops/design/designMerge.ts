/**
 * What a design becomes when the project's saved copy and this Mate's folder both moved on from
 * the save they last shared: decided file by file, so two people on two screens never meet. Pure:
 * `ProjectDesigns` reads the files and asks these.
 */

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

const firstFree = (name: (n: number) => string, taken: ReadonlySet<string>): string => {
  for (let n = 2; ; n++) {
    const file = name(n);
    if (!taken.has(file)) return file;
  }
};

/** The first free name for another version of a screen, as the canvas names them: `home.v2.html`. */
export const versionFile = (screen: string, taken: ReadonlySet<string>): string => {
  const stem = screen.replace(/\.html?$/iu, "").replace(/\.v\d+$/u, "");
  return firstFree((n) => `${stem}.v${n}.html`, taken);
};

/**
 * The first free name for a screen made under one another person's took: a screen of its own
 * (`cart-2.html`), and only what was made as a version the next version.
 */
export const freeScreen = (screen: string, taken: ReadonlySet<string>): string => {
  if (/\.v\d+\.html?$/iu.test(screen)) return versionFile(screen, taken);
  const stem = screen.replace(/\.html?$/iu, "");
  return firstFree((n) => `${stem}-${n}.html`, taken);
};
