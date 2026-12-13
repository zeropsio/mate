import { parsePatchFiles } from "@pierre/diffs/utils/parsePatchFiles";
import { expect, it } from "vite-plus/test";

import { buildDiffReviewComment } from "./reviewCommentContext";

const patch = [
  "diff --git a/src/app.ts b/src/app.ts",
  "--- a/src/app.ts",
  "+++ b/src/app.ts",
  "@@ -10,2 +10,2 @@",
  " const a = 1;",
  "-const b = 2;",
  "+const b = 3;",
  "@@ -50,2 +50,2 @@",
  " const y = 1;",
  "-const z = 2;",
  "+const z = 3;",
].join("\n");

// witness: apps/web/src/reviewCommentContext.ts | runs.push([line]); → run ? run.push(line) : runs.push([line]);
it("RP-REVIEW-HUNKS: A diff comment whose lines span two hunks quotes each hunk under its own @@ header; breaks: the agent is told the second hunk's lines sit right after the first's, at the wrong line numbers", () => {
  const fileDiff = parsePatchFiles(patch, "review-hunks")[0]!.files[0]!;
  const comment = buildDiffReviewComment({
    id: "comment",
    sectionId: "section",
    sectionTitle: "Changes",
    filePath: "src/app.ts",
    fileDiff,
    range: { start: 10, side: "additions", end: 50, endSide: "additions" },
    text: "Why both?",
  });
  expect(comment?.diff).toBe(
    [
      "@@ -10,2 +10,2 @@",
      " const a = 1;",
      "-const b = 2;",
      "+const b = 3;",
      "@@ -50,1 +50,1 @@",
      " const y = 1;",
    ].join("\n"),
  );
});
