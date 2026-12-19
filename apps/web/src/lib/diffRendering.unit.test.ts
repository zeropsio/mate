import { expect, it } from "vite-plus/test";

import { getRenderablePatch, resolveFileDiffPath } from "./diffRendering.ts";

// Headers as git 2.50 writes them: a quote and a tab stay quoted under core.quotePath=false,
// and a git without it writes UTF-8 bytes as octal escapes.
const patch = [
  'diff --git "a/a\\"b.md" "b/a\\"b.md"',
  "new file mode 100644",
  "index 0000000..975fbec",
  "--- /dev/null",
  '+++ "b/a\\"b.md"',
  "@@ -0,0 +1 @@",
  "+y",
  'diff --git "a/p\\305\\231ehled.md" "b/p\\305\\231ehled.md"',
  "new file mode 100644",
  "index 0000000..587be6b",
  "--- /dev/null",
  '+++ "b/p\\305\\231ehled.md"',
  "@@ -0,0 +1 @@",
  "+x",
  'diff --git "a/t\\tab.md" "b/t\\tab.md"',
  "new file mode 100644",
  "index 0000000..cc628cc",
  "--- /dev/null",
  '+++ "b/t\\tab.md"',
  "@@ -0,0 +1 @@",
  "+w",
  'diff --git "a/ř\\"x.md" "b/ž\\"y.md"',
  "similarity index 100%",
  'rename from "ř\\"x.md"',
  'rename to "ž\\"y.md"',
  "",
].join("\n");

// witness: apps/web/src/lib/diffRendering.ts | const name = unquoteGitPath(file.name); → const name = file.name;
it("WL-GITNAMES: What changed names a file git quoted in its patch as it is on disk, a quote, a tab, a non-ASCII letter and a renamed file's both names included; breaks: přehled.md reads p\\305\\231ehled.md", () => {
  const rendered = getRenderablePatch(patch);
  const files = rendered?.kind === "files" ? rendered.files : [];
  expect(
    files.map((file) => ({ path: resolveFileDiffPath(file), previous: file.prevName })),
  ).toEqual([
    { path: 'a"b.md', previous: undefined },
    { path: "přehled.md", previous: undefined },
    { path: "t\tab.md", previous: undefined },
    { path: 'ž"y.md', previous: 'ř"x.md' },
  ]);
});
