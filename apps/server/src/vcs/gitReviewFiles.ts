import * as Effect from "effect/Effect";
import { GitCommandError, type ReviewDiffFileContentsInput } from "@t3tools/contracts";
import { REVIEW_DIFF_FILE_MAX_OUTPUT_BYTES } from "./gitDriverLimits.ts";
import type { GitProcess } from "./gitProcess.ts";

/** One reviewed file's contents on either side of the review diff. */
export const makeGitReviewFiles = (git: GitProcess) => {
  const { executeGit, fileSystem, path, runGitStdout } = git;
  const reviewDiffFileError = (
    input: ReviewDiffFileContentsInput,
    detail: string,
    cause?: unknown,
  ) =>
    new GitCommandError({
      operation: "GitVcsDriver.getReviewDiffFileContents",
      command: "git",
      cwd: input.cwd,
      detail,
      ...(cause === undefined ? {} : { cause }),
    });
  const isPathWithinRoot = (root: string, candidate: string) => {
    const relative = path.relative(root, candidate);
    return (
      relative === "" ||
      (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
    );
  };
  const readReviewFileAtRevision = Effect.fn("readReviewFileAtRevision")(function* (
    input: ReviewDiffFileContentsInput,
    revision: string,
    relativePath: string,
  ) {
    const result = yield* executeGit(
      "GitVcsDriver.getReviewDiffFileContents.revision",
      input.cwd,
      ["show", `${revision}:${relativePath}`],
      { maxOutputBytes: REVIEW_DIFF_FILE_MAX_OUTPUT_BYTES },
    );
    if (result.stdout.includes("\0")) {
      return yield* reviewDiffFileError(input, `Cannot expand binary file '${relativePath}'.`);
    }
    return result.stdout;
  });
  const readWorkingTreeReviewFile = Effect.fn("readWorkingTreeReviewFile")(function* (
    input: ReviewDiffFileContentsInput,
    repositoryRoot: string,
  ) {
    const fileError = (stage: string, detail: string, cause?: unknown) =>
      new GitCommandError({
        operation: `GitVcsDriver.getReviewDiffFileContents.workingTree.${stage}`,
        command: stage,
        cwd: input.cwd,
        detail,
        ...(cause === undefined ? {} : { cause }),
      });
    const requestedPath = path.resolve(repositoryRoot, input.newPath);
    if (!isPathWithinRoot(repositoryRoot, requestedPath)) {
      return yield* fileError(
        "path.resolve",
        `Diff file '${input.newPath}' resolves outside the review workspace.`,
      );
    }

    const [realRepositoryRoot, realTarget] = yield* Effect.all([
      fileSystem.realPath(repositoryRoot),
      fileSystem.realPath(requestedPath),
    ]).pipe(
      Effect.mapError((cause) =>
        fileError("fs.realPath", `Could not resolve diff file '${input.newPath}'.`, cause),
      ),
    );
    if (!isPathWithinRoot(realRepositoryRoot, realTarget)) {
      return yield* fileError(
        "fs.realPath",
        `Diff file '${input.newPath}' resolves outside the review workspace.`,
      );
    }

    // The working-tree diff shows tracked files and untracked ones Git does not ignore, so a file
    // outside that set (an ignored .env, a credential) is no file of the diff and is not read.
    const realRelativePath = path
      .relative(realRepositoryRoot, realTarget)
      .split(path.sep)
      .join("/");
    const listed = yield* runGitStdout(
      "GitVcsDriver.getReviewDiffFileContents.workingTree.listed",
      repositoryRoot,
      [
        "ls-files",
        "-z",
        "--cached",
        "--others",
        "--exclude-standard",
        "--",
        `:(top,literal)${realRelativePath}`,
      ],
    );
    if (!listed.split("\0").includes(realRelativePath)) {
      return yield* fileError("ls-files", `Diff file '${input.newPath}' is not part of the diff.`);
    }

    const info = yield* fileSystem
      .stat(realTarget)
      .pipe(
        Effect.mapError((cause) =>
          fileError("fs.stat", `Could not inspect diff file '${input.newPath}'.`, cause),
        ),
      );
    if (info.type !== "File") {
      return yield* fileError("fs.stat", `Diff path '${input.newPath}' is not a file.`);
    }
    if (info.size > BigInt(REVIEW_DIFF_FILE_MAX_OUTPUT_BYTES)) {
      return yield* fileError(
        "fs.stat",
        `Diff file '${input.newPath}' exceeds the 1 MB expansion limit.`,
      );
    }

    const bytes = yield* fileSystem
      .readFile(realTarget)
      .pipe(
        Effect.mapError((cause) =>
          fileError("fs.readFile", `Could not read diff file '${input.newPath}'.`, cause),
        ),
      );
    if (bytes.includes(0)) {
      return yield* fileError("fs.readFile", `Cannot expand binary file '${input.newPath}'.`);
    }
    return new TextDecoder("utf-8").decode(bytes);
  });
  const getReviewDiffFileContents = Effect.fn("getReviewDiffFileContents")(function* (
    input: ReviewDiffFileContentsInput,
  ) {
    // Each side asks git only for what it reads: on a Zerops service every git call is an ssh
    // round trip, so a deleted file never asks for the root and a new one never for the base.
    if (input.sourceKind === "working-tree") {
      const readNewContents = Effect.gen(function* () {
        const repositoryRoot = yield* runGitStdout(
          "GitVcsDriver.getReviewDiffFileContents.repositoryRoot",
          input.cwd,
          ["rev-parse", "--show-toplevel"],
        ).pipe(Effect.map((value) => value.trim()));
        if (repositoryRoot.length === 0) {
          return yield* reviewDiffFileError(input, "Could not resolve the Git repository root.");
        }
        return yield* readWorkingTreeReviewFile(input, repositoryRoot);
      });
      const [oldContents, newContents] = yield* Effect.all(
        [
          input.changeType === "new"
            ? Effect.succeed("")
            : readReviewFileAtRevision(input, input.baseRef ?? "HEAD", input.oldPath),
          input.changeType === "deleted" ? Effect.succeed("") : readNewContents,
        ],
        { concurrency: 2 },
      );
      return { oldContents, newContents };
    }

    if (!input.baseRef || !input.headRef) {
      return yield* reviewDiffFileError(
        input,
        "Branch diff file expansion requires both base and head refs.",
      );
    }
    const { baseRef, headRef } = input;
    const readOldContents = Effect.gen(function* () {
      const mergeBase = yield* runGitStdout(
        "GitVcsDriver.getReviewDiffFileContents.mergeBase",
        input.cwd,
        ["merge-base", baseRef, headRef],
      ).pipe(Effect.map((value) => value.trim()));
      if (mergeBase.length === 0) {
        return yield* reviewDiffFileError(input, "Could not resolve the branch comparison base.");
      }
      return yield* readReviewFileAtRevision(input, mergeBase, input.oldPath);
    });
    const [oldContents, newContents] = yield* Effect.all(
      [
        input.changeType === "new" ? Effect.succeed("") : readOldContents,
        input.changeType === "deleted"
          ? Effect.succeed("")
          : readReviewFileAtRevision(input, headRef, input.newPath),
      ],
      { concurrency: 2 },
    );
    return { oldContents, newContents };
  });
  return { getReviewDiffFileContents };
};
