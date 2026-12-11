import * as Effect from "effect/Effect";
import * as GitVcsDriver from "./GitVcsDriver.ts";
import { refuseOptionLikeNames } from "./gitFailure.ts";
import { makeGitProcess } from "./gitProcess.ts";
import { makeGitRemotes } from "./gitRemotes.ts";
import { makeGitStatus } from "./gitStatus.ts";
import { makeGitPull } from "./gitPull.ts";
import { makeGitReview } from "./gitReview.ts";
import { makeGitReviewIndex } from "./gitReviewIndex.ts";
import { makeGitReviewFiles } from "./gitReviewFiles.ts";
import { makeGitRefs } from "./gitRefs.ts";

export const makeGitVcsDriverCore = Effect.fn("makeGitVcsDriverCore")(function* () {
  const runner = yield* makeGitProcess();
  const git = { ...runner, ...(yield* makeGitRemotes(runner)) };
  const statusReads = makeGitStatus(git);
  const { getReviewDiffPreview } = makeGitReview({
    ...git,
    ...statusReads,
    ...makeGitReviewIndex(git),
  });
  const { getReviewDiffFileContents } = makeGitReviewFiles(git);
  const { forgetRepository, listRefs, withListRefsInvalidation } = yield* makeGitRefs(git);
  const { pullCurrentBranch } = makeGitPull({ ...git, ...statusReads });

  return GitVcsDriver.GitVcsDriver.of({
    execute: git.execute,
    statusDetailsLocal: statusReads.statusDetailsLocal,
    statusDetailsRemote: statusReads.statusDetailsRemote,
    pullCurrentBranch: (cwd) => withListRefsInvalidation(cwd, pullCurrentBranch(cwd)),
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
    listRefs,
    forgetRepository,
  });
});
