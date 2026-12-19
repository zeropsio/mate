import { expect, it } from "vite-plus/test";

import { parsePieceDiff } from "./crewPieceDiff.ts";

/**
 * Recorded from git 2.50: a repo whose base holds src.ts, old.md, gone.txt and a binary logo.bin;
 * branch crew/main-backend edits src.ts, renames old.md to new.md, deletes gone.txt, adds
 * added.txt without a final newline and changes logo.bin;
 * `git diff --no-color --no-ext-diff -M main...refs/heads/crew/main-backend`.
 */
const RECORDED = [
  "diff --git a/added.txt b/added.txt",
  "new file mode 100644",
  "index 0000000..12d2511",
  "--- /dev/null",
  "+++ b/added.txt",
  "@@ -0,0 +1,2 @@",
  "+fresh",
  "+line two",
  "\\ No newline at end of file",
  "diff --git a/gone.txt b/gone.txt",
  "deleted file mode 100644",
  "index 286c5f5..0000000",
  "--- a/gone.txt",
  "+++ /dev/null",
  "@@ -1 +0,0 @@",
  "-gone",
  "diff --git a/logo.bin b/logo.bin",
  "index 8352675..c5793f9 100644",
  "Binary files a/logo.bin and b/logo.bin differ",
  "diff --git a/old.md b/new.md",
  "similarity index 100%",
  "rename from old.md",
  "rename to new.md",
  "diff --git a/src.ts b/src.ts",
  "index 47f8a5f..564717f 100644",
  "--- a/src.ts",
  "+++ b/src.ts",
  "@@ -1,3 +1,3 @@",
  " const a = 1;",
  "-const b = 2;",
  "+const b = 3;",
  " export { a, b };",
  "",
].join("\n");

// witness: apps/server/src/zerops/crew/crewPieceDiff.ts | else if (line.startsWith("deleted file mode")) file.status = "deleted"; → else if (line.startsWith("deleted file mode")) file.status = "modified";
it("CM-PIECEFILES: A piece's diff reads as its files, each added, deleted, renamed or modified with its hunks and counts, a binary file without hunks; breaks: Review shows a deleted file as edited, or a rename as a new file", () => {
  const diff = parsePieceDiff(RECORDED, false);
  expect([
    diff.truncated,
    diff.files.map((file) => [
      file.path,
      file.oldPath,
      file.status,
      file.binary,
      file.insertions,
      file.deletions,
    ]),
    diff.files.at(-1)?.hunks,
  ]).toEqual([
    false,
    [
      ["added.txt", null, "added", false, 2, 0],
      ["gone.txt", null, "deleted", false, 0, 1],
      ["logo.bin", null, "modified", true, 0, 0],
      ["new.md", "old.md", "renamed", false, 0, 0],
      ["src.ts", null, "modified", false, 1, 1],
    ],
    [
      {
        header: "@@ -1,3 +1,3 @@",
        oldStart: 1,
        newStart: 1,
        lines: [" const a = 1;", "-const b = 2;", "+const b = 3;", " export { a, b };"],
      },
    ],
  ]);
});

// witness: apps/server/src/zerops/crew/crewPieceDiff.ts | const whole = cut ? files.slice(0, -1) : files; → const whole = files;
it("CM-PIECECUT: A diff cut at its limit leaves out its last file, which may stop mid-way, and says it is cut; breaks: Review shows half a file as the whole change", () => {
  const cut = RECORDED.slice(0, RECORDED.indexOf("-const b = 2;"));
  const diff = parsePieceDiff(cut, true);
  expect([diff.truncated, diff.files.map((file) => file.path)]).toEqual([
    true,
    ["added.txt", "gone.txt", "logo.bin", "new.md"],
  ]);
});

/**
 * Recorded from git 2.50: a repo whose base holds `say "hi".md` and `back\slash.md`; branch
 * crew/main-backend edits the first and renames the second to `přehled "nový".md`;
 * `git -c core.quotePath=false diff --no-color --no-ext-diff -M main...refs/heads/crew/main-backend`,
 * as the crew's shell runs git.
 */
const RECORDED_QUOTED = [
  'diff --git "a/back\\\\slash.md" "b/přehled \\"nový\\".md"',
  "similarity index 100%",
  'rename from "back\\\\slash.md"',
  'rename to "přehled \\"nový\\".md"',
  'diff --git "a/say \\"hi\\".md" "b/say \\"hi\\".md"',
  "index 5626abf..f719efd 100644",
  '--- "a/say \\"hi\\".md"\t',
  '+++ "b/say \\"hi\\".md"\t',
  "@@ -1 +1 @@",
  "-one",
  "+two",
  "",
].join("\n");

// witness: apps/server/src/zerops/crew/crewPieceDiff.ts | const path = unquoteGitPath(rest.replace(/\t$/u, "")); → const path = rest.replace(/\t$/u, "");
it("CM-QUOTEDNAMES: A file whose name git quotes, holding a quote or a backslash, reads by its name on disk, edited or renamed; breaks: Review lists it as git writes it, quotes and escapes and all", () => {
  const diff = parsePieceDiff(RECORDED_QUOTED, false);
  expect(diff.files.map((file) => [file.path, file.oldPath, file.status])).toEqual([
    ['přehled "nový".md', "back\\slash.md", "renamed"],
    ['say "hi".md', null, "modified"],
  ]);
});
