import { expect, it } from "vite-plus/test";

import { crewPieceFiles } from "./crewPieceDiff.ts";

// witness: packages/client-runtime/src/zerops/crew/crewPieceDiff.ts |   const from = file.status === "added" ? "/dev/null" : `a/${file.oldPath ?? file.path}`; →   const from = `a/${file.oldPath ?? file.path}`;
it("CA-PIECEDIFF: A builder's piece reads in Review as the files it changes, each with the patch git writes for it: an added file from nothing, a renamed one from its old path, a binary one with no lines; breaks: Review draws an added file as a change to a file that never was, or a binary file as an empty diff", () => {
  const hunk = { header: "@@ -0,0 +1,2 @@", oldStart: 0, newStart: 1, lines: ["+a", "+b"] };
  const files = crewPieceFiles({
    truncated: false,
    files: [
      {
        path: "src/hint.ts",
        oldPath: null,
        status: "added",
        binary: false,
        insertions: 2,
        deletions: 0,
        hunks: [hunk],
      },
      {
        path: "src/form.ts",
        oldPath: "src/old-form.ts",
        status: "renamed",
        binary: false,
        insertions: 1,
        deletions: 1,
        hunks: [{ header: "@@ -1 +1 @@", oldStart: 1, newStart: 1, lines: ["-x", "+y"] }],
      },
      {
        path: "logo.png",
        oldPath: null,
        status: "modified",
        binary: true,
        insertions: 0,
        deletions: 0,
        hunks: [],
      },
    ],
  });
  expect(files.map((file) => [file.path, file.status, file.hunks])).toEqual([
    [
      "src/hint.ts",
      "added",
      "diff --git a/src/hint.ts b/src/hint.ts\n--- /dev/null\n+++ b/src/hint.ts\n@@ -0,0 +1,2 @@\n+a\n+b",
    ],
    [
      "src/form.ts",
      "modified",
      "diff --git a/src/old-form.ts b/src/form.ts\n--- a/src/old-form.ts\n+++ b/src/form.ts\n@@ -1 +1 @@\n-x\n+y",
    ],
    ["logo.png", "modified", null],
  ]);
});
