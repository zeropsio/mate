/**
 * How a change's page lists the files it changed: what was built first, its pictures next, the
 * files that set it up last, and a long list folded by folder. Pure.
 */

/** The three groups, in the order a page shows them. */
export type ChangeFileGroupKind = "built" | "pictures" | "setup";

/** Each group's heading. */
export const FILE_GROUP_WORDS = {
  built: "The app",
  pictures: "Pictures",
  setup: "Setup",
} as const satisfies Record<ChangeFileGroupKind, string>;

const PICTURE = /\.(?:png|jpe?g|gif|webp|avif|svg|ico|bmp)$/iu;
/** Files that set the app up rather than make it: its Zerops setup, its agents' notes, its tools'. */
const SETUP_NAME =
  /^(?:zerops(?:[-.][\w.-]+)?\.ya?ml|front-door\.ya?ml|agents\.md|claude\.md|\.gitignore|\.gitattributes|\.nvmrc|\.node-version|\.tool-versions|\.editorconfig|\.npmrc|\.dockerignore|\.env\.example|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|go\.sum|dockerfile)$/iu;
const SETUP_FOLDER = /^(?:\.zcp|\.github|\.vscode|\.devcontainer|\.claude|\.cursor)\//u;

/** Which group a file stands in, by its path. */
export function changeFileKind(path: string): ChangeFileGroupKind {
  const name = path.slice(path.lastIndexOf("/") + 1);
  if (SETUP_FOLDER.test(path) || SETUP_NAME.test(name)) return "setup";
  if (PICTURE.test(name)) return "pictures";
  return "built";
}

/** Past this many files, a list stands folded by folder. */
export const FILES_UNFOLDED = 12;

interface ChangedFile {
  readonly path: string;
  readonly additions: number;
  readonly deletions: number;
}

/** A row of the list: one file, or a folder of several, folded, with what they add and take. */
export type FileEntry<F extends ChangedFile> =
  | { readonly kind: "file"; readonly file: F }
  | {
      readonly kind: "folder";
      /** Its path from the repository's root, ending in `/`. */
      readonly path: string;
      readonly files: ReadonlyArray<F>;
      readonly additions: number;
      readonly deletions: number;
    };

const sums = (files: ReadonlyArray<ChangedFile>) => ({
  additions: files.reduce((total, file) => total + file.additions, 0),
  deletions: files.reduce((total, file) => total + file.deletions, 0),
});

/**
 * The rows of files under a folder (`prefix`, "" for the root): each file while there are at most
 * `FILES_UNFOLDED`, else one row per next folder, folders first, a folder of one file standing as that file; a
 * folder that would be the only row stands open, its own folders the rows, unless it holds only
 * files.
 */
export function fileEntries<F extends ChangedFile>(
  files: ReadonlyArray<F>,
  prefix = "",
): ReadonlyArray<FileEntry<F>> {
  if (files.length <= FILES_UNFOLDED) return files.map((file) => ({ kind: "file", file }));
  const order: string[] = [];
  const byFolder = new Map<string, F[]>();
  for (const file of files) {
    const rest = file.path.slice(prefix.length);
    const slash = rest.indexOf("/");
    const key = slash === -1 ? file.path : `${prefix}${rest.slice(0, slash + 1)}`;
    const held = byFolder.get(key);
    if (held === undefined) {
      order.push(key);
      byFolder.set(key, [file]);
    } else held.push(file);
  }
  const [only] = order;
  if (order.length === 1 && only !== undefined && only.endsWith("/")) {
    // One folder holds them all: its own folders are the rows, or, holding none, it is the row.
    const inner = fileEntries(files, only);
    if (inner.some((entry) => entry.kind === "folder")) return inner;
    return [{ kind: "folder", path: only, files, ...sums(files) }];
  }
  const entries = order.map((key): FileEntry<F> => {
    const held = byFolder.get(key)!;
    return key.endsWith("/") && held.length > 1
      ? { kind: "folder", path: key, files: held, ...sums(held) }
      : { kind: "file", file: held[0]! };
  });
  // Folders first, then the files beside them, each in the order HQ lists them.
  return [
    ...entries.filter((entry) => entry.kind === "folder"),
    ...entries.filter((entry) => entry.kind === "file"),
  ];
}

/** One group of a change's files, with its rows and what its files add and take. */
export interface FileGroup<F extends ChangedFile> {
  readonly kind: ChangeFileGroupKind;
  readonly files: ReadonlyArray<F>;
  readonly entries: ReadonlyArray<FileEntry<F>>;
  readonly additions: number;
  readonly deletions: number;
}

/** A change's files in their groups, built, pictures, setup, each in the order HQ lists them. */
export function changeFileGroups<F extends ChangedFile>(
  files: ReadonlyArray<F>,
): ReadonlyArray<FileGroup<F>> {
  return (["built", "pictures", "setup"] as const).flatMap((kind) => {
    const held = files.filter((file) => changeFileKind(file.path) === kind);
    return held.length === 0
      ? []
      : [{ kind, files: held, entries: fileEntries(held), ...sums(held) }];
  });
}
