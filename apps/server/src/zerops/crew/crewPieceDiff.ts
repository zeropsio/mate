/**
 * crewPieceDiff — a builder's piece as *Review* shows it: git's unified diff of its copy's branch
 * against your tree, read into files and hunks.
 *
 * The read is bounded twice: the patch is cut at {@link PIECE_DIFF_MAX_BYTES} before it is read,
 * and at most {@link PIECE_DIFF_MAX_FILES} files are kept. A cut patch drops its last file, which
 * may have been cut mid-way, and says so (`truncated`).
 *
 * Pure: the caller runs git.
 *
 * @module crewPieceDiff
 */
import type { CrewDiffFile, CrewDiffHunk, CrewPieceDiff } from "@t3tools/contracts";
import { unquoteGitPath } from "@t3tools/shared/git";

/** The most of a patch the read takes. */
export const PIECE_DIFF_MAX_BYTES = 256 * 1024;

/** The most files a piece's diff carries. */
const PIECE_DIFF_MAX_FILES = 300;

const HUNK = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/u;

type Hunk = { -readonly [K in keyof CrewDiffHunk]: K extends "lines" ? string[] : CrewDiffHunk[K] };
type File = {
  -readonly [K in keyof CrewDiffFile]: K extends "hunks" ? Hunk[] : CrewDiffFile[K];
};

/**
 * A `---`/`+++` side's path as it is on disk: `null` for `/dev/null`, git's trailing tab, its
 * quotes and escapes (a name holding a quote, a backslash or a control character) and its
 * `a/`/`b/` gone.
 */
const sidePath = (rest: string): string | null => {
  const path = unquoteGitPath(rest.replace(/\t$/u, ""));
  return path === "/dev/null" ? null : path.replace(/^[ab]\//u, "");
};

/** Reads `patch`, the output of `git diff`; `cut` says the read stopped at its limit. */
export const parsePieceDiff = (patch: string, cut: boolean): CrewPieceDiff => {
  const files: File[] = [];
  let file: File | undefined;
  let hunk: Hunk | undefined;
  for (const line of patch.split("\n")) {
    if (line.startsWith("diff --git ")) {
      // The header's own path stands until a ---/+++ or a rename names it exactly.
      const named = line.slice("diff --git ".length).split(" b/").at(-1) ?? "";
      file = {
        path: named,
        oldPath: null,
        status: "modified",
        binary: false,
        insertions: 0,
        deletions: 0,
        hunks: [],
      };
      hunk = undefined;
      files.push(file);
      continue;
    }
    if (file === undefined) continue;
    if (hunk !== undefined && /^[ +\-\\]/u.test(line)) {
      hunk.lines.push(line);
      if (line.startsWith("+")) file.insertions += 1;
      else if (line.startsWith("-")) file.deletions += 1;
      continue;
    }
    const start = HUNK.exec(line);
    if (start !== null) {
      hunk = { header: line, oldStart: Number(start[1]), newStart: Number(start[2]), lines: [] };
      file.hunks.push(hunk);
    } else if (line.startsWith("new file mode")) file.status = "added";
    else if (line.startsWith("deleted file mode")) file.status = "deleted";
    else if (line.startsWith("rename from ")) {
      file.status = "renamed";
      file.oldPath = unquoteGitPath(line.slice("rename from ".length));
    } else if (line.startsWith("rename to "))
      file.path = unquoteGitPath(line.slice("rename to ".length));
    else if (line.startsWith("--- ")) {
      const old = sidePath(line.slice(4));
      if (old !== null) file.path = old;
    } else if (line.startsWith("+++ ")) {
      const next = sidePath(line.slice(4));
      if (next !== null) file.path = next;
    } else if (line.startsWith("Binary files ")) file.binary = true;
  }
  // A cut patch's last file may stop mid-way: it is left out rather than shown half.
  const whole = cut ? files.slice(0, -1) : files;
  return {
    files: whole.slice(0, PIECE_DIFF_MAX_FILES),
    truncated: cut || whole.length > PIECE_DIFF_MAX_FILES,
  };
};
