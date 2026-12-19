import * as Digest from "effect/crypto/Digest";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Hex from "effect/encoding/Hex";
import {
  GitCommandError,
  type ReviewDiffPreviewInput,
  type ReviewDiffFileStat,
  type ReviewDiffPreviewSource,
} from "@t3tools/contracts";
import { HostProcessPlatform } from "@t3tools/shared/hostProcess";
import { isMissingGitCwdError, isUnbornHeadStderr } from "./gitFailure.ts";
import { parseReviewNumstat, splitNullSeparatedGitStdoutPaths } from "./gitOutputParsing.ts";
import {
  PATCH_RENDER_PREFIX_ARGS,
  PATH_RENDER_CONFIG_ARGS,
  REVIEW_DIFF_FILE_MAX_OUTPUT_BYTES,
  REVIEW_DIFF_PATCH_MAX_OUTPUT_BYTES,
  REVIEW_METADATA_MAX_OUTPUT_BYTES,
  REVIEW_UNTRACKED_MAX_FILES,
  isDefaultBranchName,
} from "./gitDriverLimits.ts";
import type { GitProcess } from "./gitProcess.ts";
import type { GitRemotes } from "./gitRemotes.ts";
import type { GitStatus } from "./gitStatus.ts";
import type { GitReviewIndex } from "./gitReviewIndex.ts";

/** The review diff: a preview of what a branch or commit changes. */
export const makeGitReview = (git: GitProcess & GitRemotes & GitStatus & GitReviewIndex) => {
  const {
    digest,
    executeGit,
    getReviewCommitDiff,
    prepareReviewIndex,
    resolveBaseBranchForNoUpstream,
    resolveCurrentUpstream,
    resolveDefaultBranchName,
    resolveRepositoryPathsUncached,
    runGitStdout,
    runGitStdoutWithOptions,
  } = git;
  const getReviewDiffPreview = Effect.fn("getReviewDiffPreview")(function* (
    input: ReviewDiffPreviewInput,
  ) {
    if (input.commit !== undefined) return yield* getReviewCommitDiff(input, input.commit);
    const pathArgs = input.file
      ? [input.file.path, ...(input.file.previousPath ? [input.file.previousPath] : [])].map(
          (path) => `:(top,literal)${path}`,
        )
      : [];
    const patchLimit = input.file
      ? REVIEW_DIFF_FILE_MAX_OUTPUT_BYTES
      : REVIEW_DIFF_PATCH_MAX_OUTPUT_BYTES;
    const repository = yield* resolveRepositoryPathsUncached(input.cwd).pipe(
      Effect.catchTags({
        GitCommandError: (error) =>
          isMissingGitCwdError(error) ? Effect.succeed(null) : Effect.fail(error),
      }),
    );
    if (!repository?.worktreeRoot) {
      return {
        cwd: input.cwd,
        generatedAt: yield* DateTime.now,
        sources: [],
      };
    }

    const cwd = repository.worktreeRoot;
    const branch = repository.currentBranch;
    // On the default branch itself, what is not on it yet is what its remote does not have, as
    // the status counts it (`aheadCount`); another branch is compared with the default only.
    const onDefaultBranch = Effect.map(
      resolveDefaultBranchName(cwd, "origin").pipe(Effect.orElseSucceed(() => null)),
      (defaultBranch) => isDefaultBranchName(branch, defaultBranch),
    );
    const baseRef =
      input.baseRef ??
      (branch
        ? ((yield* resolveBaseBranchForNoUpstream(cwd, branch).pipe(
            Effect.orElseSucceed(() => null),
          )) ??
          ((yield* onDefaultBranch)
            ? ((yield* resolveCurrentUpstream(cwd).pipe(Effect.orElseSucceed(() => null)))
                ?.upstreamRef ?? null)
            : null))
        : null);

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
    const readStats = Effect.fn("GitVcsDriver.getReviewDiffPreview.stat")(function* (
      ref: string,
      env?: NodeJS.ProcessEnv,
    ) {
      const args = [...diffArgs, "--numstat", "-z"];
      const result = yield* executeGit(
        "GitVcsDriver.getReviewDiffPreview.stat",
        cwd,
        [...args, ref, "--", ...pathArgs],
        { allowNonZeroExit: true, maxOutputBytes: REVIEW_METADATA_MAX_OUTPUT_BYTES, env },
      );
      if (result.exitCode === 0) return { ref, files: parseReviewNumstat(result.stdout) };
      if (ref === "HEAD" && isUnbornHeadStderr(result.stderr)) {
        const emptyTree = (yield* runGitStdout("GitVcsDriver.getReviewDiffPreview.emptyTree", cwd, [
          "hash-object",
          "-t",
          "tree",
          (yield* HostProcessPlatform) === "win32" ? "NUL" : "/dev/null",
        ])).trim();
        const stdout = yield* runGitStdoutWithOptions(
          "GitVcsDriver.getReviewDiffPreview.unbornStat",
          cwd,
          [...args, emptyTree, "--", ...pathArgs],
          { maxOutputBytes: REVIEW_METADATA_MAX_OUTPUT_BYTES, env },
        );
        return { ref: emptyTree, files: parseReviewNumstat(stdout) };
      }
      return yield* new GitCommandError({
        operation: "GitVcsDriver.getReviewDiffPreview.stat",
        cwd,
        command: "git diff --numstat",
        detail: "Could not read complete diff statistics.",
        exitCode: result.exitCode,
      });
    });
    const readTrackedDiff = Effect.fn("GitVcsDriver.getReviewDiffPreview.tracked")(function* (
      ref: string | null,
      env?: NodeJS.ProcessEnv,
    ) {
      if (ref === null) return { stdout: "", stdoutTruncated: false, files: [] };
      const stat = yield* readStats(ref, env);
      if (stat.files.length === 0) return { stdout: "", stdoutTruncated: false, files: [] };
      const patch = yield* executeGit(
        "GitVcsDriver.getReviewDiffPreview.patch",
        cwd,
        [...diffArgs, "--patch", stat.ref, "--", ...pathArgs],
        { maxOutputBytes: patchLimit, appendTruncationMarker: true, env },
      );
      return { ...patch, files: stat.files };
    });
    const readDirty = Effect.gen(function* () {
      if (input.file?.sourceKind === "branch-range") return yield* readTrackedDiff(null);
      const untracked = yield* executeGit(
        "GitVcsDriver.review.listUntracked",
        cwd,
        ["ls-files", "--others", "--exclude-standard", "-z", "--", ...pathArgs],
        { maxOutputBytes: REVIEW_METADATA_MAX_OUTPUT_BYTES },
      ).pipe(
        Effect.catchIf(
          (error) => error.outputLength === undefined,
          () => Effect.succeed(null),
        ),
      );
      const paths =
        untracked === null
          ? null
          : splitNullSeparatedGitStdoutPaths(untracked).filter(
              (candidate) => !input.file || candidate === input.file.path,
            );
      // Tracked files only, the review marked incomplete.
      const trackedOnly = readTrackedDiff("HEAD").pipe(
        Effect.map((tracked) => ({ ...tracked, files: undefined, stdoutTruncated: true })),
      );
      if (paths === null || paths.length > REVIEW_UNTRACKED_MAX_FILES) return yield* trackedOnly;
      if (paths.length === 0) return yield* readTrackedDiff("HEAD");
      const env = yield* prepareReviewIndex(cwd, paths).pipe(
        Effect.catchTags({
          PlatformError: (cause) =>
            Effect.fail(
              new GitCommandError({
                operation: "GitVcsDriver.prepareReviewIndex",
                cwd,
                command: "git diff",
                detail: "Could not prepare the review index.",
                cause,
              }),
            ),
        }),
      );
      if (env === "untracked-changed") return yield* trackedOnly;
      return yield* readTrackedDiff("HEAD", env);
    }).pipe(Effect.scoped);
    const [dirtyTrackedResult, baseResult] = yield* Effect.all(
      [
        readDirty,
        readTrackedDiff(
          baseRef && branch && input.file?.sourceKind !== "working-tree"
            ? `${baseRef}...HEAD`
            : null,
        ),
      ],
      { concurrency: 2 },
    );
    const dirtyFiles = dirtyTrackedResult.files;
    const baseFiles = baseResult.files;
    const dirtyDiff = dirtyTrackedResult.stdout;
    const baseDiff = baseResult.stdout;
    const hashDiff = (diff: string, files: ReadonlyArray<ReviewDiffFileStat>) =>
      digest.digest(Digest.sha256, new TextEncoder().encode(JSON.stringify([diff, files]))).pipe(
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
    const [dirtyDiffHash, baseDiffHash] = yield* Effect.all([
      hashDiff(dirtyDiff, dirtyFiles ?? []),
      hashDiff(baseDiff, baseFiles),
    ]);

    const sources: ReviewDiffPreviewSource[] = [
      {
        id: "working-tree",
        kind: "working-tree",
        title: "Dirty worktree",
        baseRef: "HEAD",
        headRef: null,
        diff: dirtyDiff,
        ...(dirtyFiles === undefined ? {} : { files: dirtyFiles }),
        diffHash: dirtyDiffHash,
        truncated: dirtyTrackedResult.stdoutTruncated,
      },
      {
        id: "branch-range",
        kind: "branch-range",
        title: baseRef ? `Against ${baseRef}` : "Against base branch",
        baseRef,
        headRef: branch ?? "HEAD",
        diff: baseDiff,
        files: baseFiles,
        diffHash: baseDiffHash,
        truncated: baseResult.stdoutTruncated,
      },
    ];

    return {
      cwd: input.cwd,
      generatedAt: yield* DateTime.now,
      sources,
    };
  });
  return { getReviewDiffPreview };
};
