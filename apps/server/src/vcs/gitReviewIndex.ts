import * as Digest from "effect/crypto/Digest";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Hex from "effect/encoding/Hex";
import * as Option from "effect/Option";
import {
  GitCommandError,
  type ReviewDiffPreviewInput,
  type ReviewDiffPreviewSource,
} from "@t3tools/contracts";
import { HostProcessPlatform } from "@t3tools/shared/hostProcess";
import { parseReviewNumstat } from "./gitOutputParsing.ts";
import {
  PATCH_RENDER_PREFIX_ARGS,
  PATH_RENDER_CONFIG_ARGS,
  REVIEW_DIFF_FILE_MAX_OUTPUT_BYTES,
  REVIEW_DIFF_PATCH_MAX_OUTPUT_BYTES,
  REVIEW_METADATA_MAX_OUTPUT_BYTES,
} from "./gitDriverLimits.ts";
import type { GitProcess } from "./gitProcess.ts";

/** The review diff's inputs: a temporary index of the working tree, and one commit's diff. */
export const makeGitReviewIndex = (git: GitProcess) => {
  const { digest, executeGit, fileSystem, path, random, runGitStdout, runGitStdoutWithOptions } =
    git;
  // Use the same temporary index for patch and statistics so unstaged renames agree. No
  // environment: nothing to add, the real index serves. `untracked-changed`: the listed untracked
  // files changed before they could be added.
  const prepareReviewIndex = Effect.fn("prepareReviewIndex")(function* (
    cwd: string,
    untrackedPaths: ReadonlyArray<string>,
  ) {
    const [stagedDeletionsStdout, indexValue] = yield* Effect.all(
      [
        runGitStdoutWithOptions(
          "GitVcsDriver.readUnifiedWorkingTreeReviewDiff.stagedDeletions",
          cwd,
          ["diff", "--cached", "--name-only", "--diff-filter=D", "-z", "HEAD", "--"],
          { allowNonZeroExit: true, maxOutputBytes: REVIEW_METADATA_MAX_OUTPUT_BYTES },
        ),
        runGitStdout("GitVcsDriver.readUnifiedWorkingTreeReviewDiff.indexPath", cwd, [
          "rev-parse",
          "--git-path",
          "index",
        ]),
      ],
      { concurrency: 2 },
    );
    const stagedDeletions = new Set(stagedDeletionsStdout.split("\0").filter(Boolean));
    const pathsToAdd = untrackedPaths.filter((relativePath) => !stagedDeletions.has(relativePath));
    if (pathsToAdd.length === 0) return undefined;

    const indexPath = path.isAbsolute(indexValue.trim())
      ? indexValue.trim()
      : path.resolve(cwd, indexValue.trim());
    // Beside the real index, in the repository's own git directory: git may run on another
    // machine that shares only the checkout with this one (a Zerops service over ssh), where a
    // file in this server's temp directory does not exist and `git add` cannot take its lock.
    const tempIndexPath = yield* Effect.acquireRelease(
      random
        .uuidV4()
        .pipe(
          Effect.map((id) =>
            path.join(path.dirname(indexPath), `t3code-review-index-${process.pid}-${id}`),
          ),
        ),
      (file) =>
        Effect.all([
          fileSystem.remove(file, { force: true }),
          fileSystem.remove(`${file}.lock`, { force: true }),
        ]).pipe(Effect.ignore),
    );
    const indexExists = yield* fileSystem.exists(indexPath);
    if (indexExists) {
      const { mtime } = yield* fileSystem.stat(indexPath);
      yield* fileSystem.copyFile(indexPath, tempIndexPath);
      // Node FileSystem.stat truncates bigint timestamps to milliseconds before creating its Date.
      // Flooring preserves the source second without making preceding-second files racy.
      const indexTime = Option.isSome(mtime)
        ? Math.max(0, Math.floor(mtime.value.getTime() / 1000))
        : 0;
      yield* fileSystem.utimes(tempIndexPath, indexTime, indexTime);
    }
    const env = { GIT_INDEX_FILE: tempIndexPath } satisfies NodeJS.ProcessEnv;
    const tempIndexConfig = [
      "-c",
      "core.splitIndex=false",
      "-c",
      "splitIndex.sharedIndexExpire=never",
    ];
    if (!indexExists) {
      yield* executeGit("GitVcsDriver.review.emptyIndex", cwd, ["read-tree", "--empty"], { env });
    }
    yield* executeGit(
      "GitVcsDriver.readUnifiedWorkingTreeReviewDiff.expandSplitIndex",
      cwd,
      [...tempIndexConfig, "update-index", "--no-split-index"],
      { env },
    );
    const added = yield* executeGit(
      "GitVcsDriver.readUnifiedWorkingTreeReviewDiff.addUntracked",
      cwd,
      [
        ...tempIndexConfig,
        // Avoid redundant tracked-entry pathspec matching in this disposable index.
        "-c",
        "core.preloadIndex=false",
        "--literal-pathspecs",
        "add",
        "--intent-to-add",
        "--pathspec-from-file=-",
        "--pathspec-file-nul",
      ],
      { env, stdin: `${pathsToAdd.join("\0")}\0`, allowNonZeroExit: true },
    );
    if (added.exitCode === 0) return env;
    // One listed path that vanished or became ignored since `ls-files` fails the whole add.
    yield* Effect.logWarning(
      "The review's untracked files could not be added; showing tracked changes",
      {
        exitCode: added.exitCode,
        stderr: added.stderr,
      },
    );
    return "untracked-changed" as const;
  });
  /**
   * One commit's own changes against its first parent (a first commit's against nothing), as a
   * single source that expands like a branch range: the merge base of a commit and its parent
   * is the parent. A name the checkout does not hold is no changes to show, never an error a
   * person cannot act on.
   */
  const getReviewCommitDiff = Effect.fn("getReviewCommitDiff")(function* (
    input: ReviewDiffPreviewInput,
    commitName: string,
  ) {
    const cwd = input.cwd;
    const generatedAt = yield* DateTime.now;
    // Name and parents in one round trip: on a Zerops service each git call is an ssh session.
    const named = yield* executeGit(
      "GitVcsDriver.getReviewDiffPreview.commit",
      cwd,
      ["log", "-1", "--no-walk", "--format=%H %P", `${commitName}^{commit}`, "--"],
      { allowNonZeroExit: true, maxOutputBytes: REVIEW_METADATA_MAX_OUTPUT_BYTES },
    );
    const [commit, parent] = named.exitCode === 0 ? named.stdout.trim().split(" ") : [];
    if (commit === undefined || commit.length === 0) return { cwd, generatedAt, sources: [] };
    const base =
      parent ??
      (yield* runGitStdout("GitVcsDriver.getReviewDiffPreview.emptyTree", cwd, [
        "hash-object",
        "-t",
        "tree",
        (yield* HostProcessPlatform) === "win32" ? "NUL" : "/dev/null",
      ])).trim();
    const pathArgs = input.file
      ? [input.file.path, ...(input.file.previousPath ? [input.file.previousPath] : [])].map(
          (path) => `:(top,literal)${path}`,
        )
      : [];
    const diffArgs = [
      ...PATH_RENDER_CONFIG_ARGS,
      "diff",
      "--find-renames",
      "--no-color",
      "--no-ext-diff",
      "--no-textconv",
      "--minimal",
      ...PATCH_RENDER_PREFIX_ARGS,
      ...(input.ignoreWhitespace ? ["--ignore-all-space"] : []),
    ];
    const [stat, patch] = yield* Effect.all(
      [
        runGitStdoutWithOptions(
          "GitVcsDriver.getReviewDiffPreview.commitStat",
          cwd,
          [...diffArgs, "--numstat", "-z", base, commit, "--", ...pathArgs],
          { maxOutputBytes: REVIEW_METADATA_MAX_OUTPUT_BYTES },
        ),
        executeGit(
          "GitVcsDriver.getReviewDiffPreview.commitPatch",
          cwd,
          [...diffArgs, "--patch", base, commit, "--", ...pathArgs],
          {
            maxOutputBytes: input.file
              ? REVIEW_DIFF_FILE_MAX_OUTPUT_BYTES
              : REVIEW_DIFF_PATCH_MAX_OUTPUT_BYTES,
            appendTruncationMarker: true,
          },
        ),
      ],
      { concurrency: 2 },
    );
    const files = parseReviewNumstat(stat);
    const diffHash = yield* digest
      .digest(Digest.sha256, new TextEncoder().encode(`${stat}\0${patch.stdout}`))
      .pipe(
        Effect.map(Hex.encode),
        Effect.mapError(
          (cause) =>
            new GitCommandError({
              operation: "GitVcsDriver.getReviewDiffPreview.hash",
              command: "crypto.digest SHA-256",
              cwd,
              detail: "Failed to hash review diff.",
              cause,
            }),
        ),
      );
    const source: ReviewDiffPreviewSource = {
      id: "commit",
      kind: "branch-range",
      title: `Commit ${commit.slice(0, 7)}`,
      baseRef: parent ?? null,
      headRef: commit,
      diff: patch.stdout,
      files,
      diffHash,
      truncated: patch.stdoutTruncated,
    };
    return { cwd, generatedAt, sources: [source] };
  });
  return { prepareReviewIndex, getReviewCommitDiff };
};

export type GitReviewIndex = ReturnType<typeof makeGitReviewIndex>;
