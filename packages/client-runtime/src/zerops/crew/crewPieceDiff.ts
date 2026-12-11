/**
 * A builder's piece as its sheet's Review draws it: the Mate's `pieceDiff` answer (files with
 * their hunks) read as the files the commit view draws (`GitCommitFile`), each with the patch git
 * would write for it, so the piece reads as a commit does.
 *
 * Pure: the answer arrives from the Mate.
 */
import type { CrewDiffFile, CrewPieceDiff } from "@t3tools/contracts";
import type { GitCommitFile } from "@t3tools/shared/hqGitBrowse/commit";

/** The patch git writes for one file: its header lines, then each hunk's header and lines. */
const patchOf = (file: CrewDiffFile): string => {
  const from = file.status === "added" ? "/dev/null" : `a/${file.oldPath ?? file.path}`;
  const to = file.status === "deleted" ? "/dev/null" : `b/${file.path}`;
  return [
    `diff --git a/${file.oldPath ?? file.path} b/${file.path}`,
    `--- ${from}`,
    `+++ ${to}`,
    ...file.hunks.flatMap((hunk) => [hunk.header, ...hunk.lines]),
  ].join("\n");
};

/** Each file the piece changes, as the commit view draws it; a renamed file reads as changed. */
export function crewPieceFiles(diff: CrewPieceDiff): ReadonlyArray<GitCommitFile> {
  return diff.files.map((file) => ({
    path: file.path,
    status: file.status === "renamed" ? "modified" : file.status,
    additions: file.insertions,
    deletions: file.deletions,
    binary: file.binary,
    hunks: file.binary || file.hunks.length === 0 ? null : patchOf(file),
    loadable: false,
  }));
}
