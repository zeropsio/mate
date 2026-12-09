import * as Effect from "effect/Effect";
import * as GitVcsDriver from "./GitVcsDriver.ts";
import { refuseOptionLikeNames } from "./gitFailure.ts";
import { makeGitProcess } from "./gitProcess.ts";
import { makeGitRemotes } from "./gitRemotes.ts";
import { makeGitStatus } from "./gitStatus.ts";
import { makeGitCommits } from "./gitCommits.ts";
import { makeGitPushPull } from "./gitPushPull.ts";
import { makeGitReview } from "./gitReview.ts";
import { makeGitReviewIndex } from "./gitReviewIndex.ts";
import { makeGitReviewFiles } from "./gitReviewFiles.ts";
import { makeGitRefs } from "./gitRefs.ts";
import { makeGitWorktrees } from "./gitWorktrees.ts";
import { makeGitFetches } from "./gitFetches.ts";
import { makeGitBranches } from "./gitBranches.ts";

export const makeGitVcsDriverCore = Effect.fn("makeGitVcsDriverCore")(function* () {
  const runner = yield* makeGitProcess();
  const git = { ...runner, ...(yield* makeGitRemotes(runner)) };
  const statusReads = makeGitStatus(git);
  const commits = makeGitCommits({ ...git, ...statusReads });
  const { getReviewDiffPreview } = makeGitReview({
    ...git,
    ...statusReads,
    ...makeGitReviewIndex(git),
  });
  const { getReviewDiffFileContents } = makeGitReviewFiles(git);
  const refs = yield* makeGitRefs(git);
  const { createWorktree, removeWorktree, pruneWorktrees } = makeGitWorktrees(git);
  const fetches = makeGitFetches(git);
  const { renameBranch, switchRef, createRef, listLocalBranchNames } = makeGitBranches(git);
  const {
    execute,
    resolveDefaultBranchName,
    remoteExists,
    resolvePrimaryRemoteName,
    ensureRemote,
    readConfigValue,
  } = git;
  const { statusDetailsLocal, statusDetails, statusDetailsRemote, status } = statusReads;
  const { prepareCommitContext, commit, readRangeContext } = commits;
  const { pushCurrentBranch, pullCurrentBranch } = makeGitPushPull({ ...git, ...statusReads });
  const { forgetRepository, listRefs, withListRefsInvalidation } = refs;
  const {
    fetchPullRequestBranch,
    resolveCommit,
    fetchPullRequestHeadCommit,
    refreshCheckedOutBranch,
    fetchRemote,
    resolveRemoteTrackingCommit,
    fetchRemoteBranch,
    fetchRemoteTrackingBranch,
    setBranchUpstream,
  } = fetches;

  return GitVcsDriver.GitVcsDriver.of({
    execute,
    status,
    statusDetails,
    statusDetailsLocal,
    statusDetailsRemote,
    prepareCommitContext,
    commit: (cwd, subject, body, options) =>
      withListRefsInvalidation(cwd, commit(cwd, subject, body, options)),
    pushCurrentBranch: (cwd, fallbackBranch, options) =>
      withListRefsInvalidation(cwd, pushCurrentBranch(cwd, fallbackBranch, options)),
    pullCurrentBranch: (cwd) => withListRefsInvalidation(cwd, pullCurrentBranch(cwd)),
    readRangeContext,
    getReviewDiffPreview: (input) =>
      refuseOptionLikeNames("GitVcsDriver.getReviewDiffPreview", input.cwd, [
        input.baseRef,
        input.commit,
      ]).pipe(Effect.andThen(getReviewDiffPreview(input))),
    getReviewDiffFileContents: (input) =>
      refuseOptionLikeNames("GitVcsDriver.getReviewDiffFileContents", input.cwd, [
        input.baseRef,
        input.headRef,
      ]).pipe(Effect.andThen(getReviewDiffFileContents(input))),
    readConfigValue,
    listRefs,
    createWorktree: (input, options) =>
      refuseOptionLikeNames("GitVcsDriver.createWorktree", input.cwd, [
        input.refName,
        input.newRefName,
        input.baseRefName,
      ]).pipe(Effect.andThen(withListRefsInvalidation(input.cwd, createWorktree(input, options)))),
    fetchPullRequestBranch: (input) =>
      withListRefsInvalidation(input.cwd, fetchPullRequestBranch(input)),
    fetchPullRequestHeadCommit,
    resolveCommit,
    refreshCheckedOutBranch: (input) =>
      withListRefsInvalidation(input.cwd, refreshCheckedOutBranch(input)),
    ensureRemote: (input) => withListRefsInvalidation(input.cwd, ensureRemote(input)),
    resolvePrimaryRemoteName,
    resolveDefaultBranchName,
    fetchRemote: (input) =>
      refuseOptionLikeNames("GitVcsDriver.fetchRemote", input.cwd, [input.remoteName]).pipe(
        Effect.andThen(withListRefsInvalidation(input.cwd, fetchRemote(input))),
      ),
    remoteExists,
    resolveRemoteTrackingCommit,
    fetchRemoteBranch: (input) =>
      refuseOptionLikeNames("GitVcsDriver.fetchRemoteBranch", input.cwd, [
        input.remoteName,
        input.remoteBranch,
        input.localBranch,
      ]).pipe(Effect.andThen(withListRefsInvalidation(input.cwd, fetchRemoteBranch(input)))),
    fetchRemoteTrackingBranch: (input) =>
      refuseOptionLikeNames("GitVcsDriver.fetchRemoteTrackingBranch", input.cwd, [
        input.remoteName,
        input.remoteBranch,
      ]).pipe(
        Effect.andThen(withListRefsInvalidation(input.cwd, fetchRemoteTrackingBranch(input))),
      ),
    setBranchUpstream: (input) => withListRefsInvalidation(input.cwd, setBranchUpstream(input)),
    removeWorktree: (input) => withListRefsInvalidation(input.cwd, removeWorktree(input)),
    pruneWorktrees: (input) => withListRefsInvalidation(input.cwd, pruneWorktrees(input)),
    renameBranch: (input) => withListRefsInvalidation(input.cwd, renameBranch(input)),
    createRef: (input) =>
      refuseOptionLikeNames("GitVcsDriver.createRef", input.cwd, [input.refName]).pipe(
        Effect.andThen(withListRefsInvalidation(input.cwd, createRef(input))),
      ),
    switchRef: (input) =>
      refuseOptionLikeNames("GitVcsDriver.switchRef", input.cwd, [input.refName]).pipe(
        Effect.andThen(withListRefsInvalidation(input.cwd, switchRef(input))),
      ),
    forgetRepository,
    listLocalBranchNames,
  });
});
