import { expect, it } from "vite-plus/test";

import {
  type FileCommentLineAnnotation,
  keepUnchangedFileComments,
  restoreFileCommentAnnotations,
} from "./files/fileCommentAnnotations";
import { buildFileReviewComment, fileLines } from "~/reviewCommentContext";

const before = "one\ntwo\nthree\nfour\n";
const comment = (id: string, line: number) =>
  buildFileReviewComment({
    id,
    filePath: "src/a.ts",
    startLine: line,
    endLine: line,
    text: "why?",
    contents: before,
  });
const ids = (annotations: ReadonlyArray<FileCommentLineAnnotation>) =>
  annotations.flatMap((annotation) => annotation.metadata.entries.map((entry) => entry.id));

// witness: apps/web/src/components/files/fileCommentAnnotations.ts | .every((line, index) => line === linesAfter[start + index]); → .every((line, index) => line === linesAfter[index]);
it("RPB-COMMENTKEPT: A file comment still in the prompt is shown again when its file opens, unless its code changed, and after the file is read again with other text only the comments whose lines kept their code stay in view, so the next edit cannot requote one from other code; breaks: a comment sends the agent code it was never made on, or vanishes from a file whose other lines changed", () => {
  const shown = restoreFileCommentAnnotations(
    [comment("kept", 2), comment("edited", 3), { ...comment("other", 2), sectionId: "file:b.ts" }],
    "src/a.ts",
    "one\ntwo\nTHREE\nfour\n",
  );
  expect(ids(shown)).toEqual(["kept"]);

  const both = restoreFileCommentAnnotations(
    [comment("kept", 2), comment("rewritten", 3)],
    "src/a.ts",
    before,
  );
  const after = "one\ntwo\nthe agent's line\nfour\nfive\n";
  expect(ids(keepUnchangedFileComments(both, before, after))).toEqual(["kept"]);
});

// witness: apps/web/src/components/files/fileCommentAnnotations.ts | endLine: entry.endLine, contents: before }, → endLine: entry.endLine, contents: after },
it("RPB-COMMENTDRAFT: A comment still being written stays open when the file is read again with other text on its lines, on the nearest line that still exists, and keeps the lines and code it was opened on; breaks: an agent's write wipes the words a person is typing in a file comment, or sends them with code they never saw", () => {
  const opened = "one\ntwo\nthree\n";
  const draft: FileCommentLineAnnotation[] = [
    {
      lineNumber: 3,
      metadata: { entries: [{ id: "d", kind: "draft", startLine: 3, endLine: 3, text: "" }] },
    },
  ];
  const [kept] = keepUnchangedFileComments(draft, opened, "zero\n");
  const entry = kept?.metadata.entries[0];
  expect(kept?.lineNumber).toBe(2);
  expect(entry?.openedOn?.startLine).toBe(3);
  expect(fileLines(entry?.openedOn?.contents ?? "", 3, 3)).toEqual(["three"]);
});
