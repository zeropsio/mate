import * as Cache from "effect/Cache";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import {
  GitCommandError,
  GitCheckoutError,
  type GitStatusError,
  type VcsListRefsInput,
  type VcsListRefsResult,
  type VcsPullResult,
  type VcsStatusLocalResult,
  type VcsStatusRemoteResult,
} from "@t3tools/contracts";

import * as GitVcsDriver from "../vcs/GitVcsDriver.ts";
import * as VcsDriverRegistry from "../vcs/VcsDriverRegistry.ts";
import { zeropsPolicy } from "../zerops/ZeropsPolicy.ts";

/**
 * One Git checkout as the Mate's surfaces read it: its local and remote status (cached for a
 * second, so a burst of readers costs one `git status`), a pull of its current branch and its
 * refs. Code leaves a Mate only through Drafts, so nothing here writes a branch, a commit or a
 * change request.
 */
export class GitCheckout extends Context.Service<
  GitCheckout,
  {
    readonly localStatus: (cwd: string) => Effect.Effect<VcsStatusLocalResult, GitStatusError>;
    readonly remoteStatus: (
      cwd: string,
      options?: GitVcsDriver.GitRemoteStatusOptions,
    ) => Effect.Effect<VcsStatusRemoteResult | null, GitStatusError>;
    readonly invalidateLocalStatus: (cwd: string) => Effect.Effect<void>;
    readonly invalidateRemoteStatus: (cwd: string) => Effect.Effect<void>;
    readonly invalidateStatus: (cwd: string) => Effect.Effect<void>;
    readonly forgetRepository: (cwd: string) => Effect.Effect<void>;
    readonly pullCurrentBranch: (cwd: string) => Effect.Effect<VcsPullResult, GitCommandError>;
    readonly listRefs: (
      input: VcsListRefsInput,
    ) => Effect.Effect<VcsListRefsResult, GitCommandError>;
  }
>()("t3/git/GitCheckout") {}

const STATUS_RESULT_CACHE_TTL = Duration.seconds(1);
const STATUS_RESULT_CACHE_CAPACITY = 2_048;

const NON_REPOSITORY_LOCAL_STATUS: VcsStatusLocalResult = {
  isRepo: false,
  hasPrimaryRemote: false,
  isDefaultRef: false,
  refName: null,
  hasWorkingTreeChanges: false,
  workingTree: { files: [], insertions: 0, deletions: 0 },
};

const NON_REPOSITORY_REFS: VcsListRefsResult = {
  refs: [],
  isRepo: false,
  hasPrimaryRemote: false,
  nextCursor: null,
  totalCount: 0,
};

function isNotGitRepositoryError(error: GitCommandError): boolean {
  return error.message.toLowerCase().includes("not a git repository");
}

/** @public Service construction is part of the canonical Effect module API. */
export const make = Effect.gen(function* () {
  const registry = yield* VcsDriverRegistry.VcsDriverRegistry;
  const git = yield* GitVcsDriver.GitVcsDriver;
  const fileSystem = yield* FileSystem.FileSystem;

  const cacheKey = (cwd: string) => fileSystem.realPath(cwd).pipe(Effect.orElseSucceed(() => cwd));

  // A checkout of another VCS, or none, reads as no Git repository; one that cannot be detected
  // is an error, never "no repository".
  const isGitRepository = Effect.fn("GitCheckout.isGitRepository")(function* (cwd: string) {
    const handle = yield* registry.detect({ cwd }).pipe(
      Effect.mapError(
        (cause) =>
          new GitCheckoutError({
            operation: "GitCheckout.isGitRepository",
            cwd,
            detail: "Failed to detect a VCS repository for this checkout.",
            cause,
          }),
      ),
    );
    return handle?.kind === "git";
  });

  const readLocalStatus = Effect.fn("GitCheckout.readLocalStatus")(function* (cwd: string) {
    if (!(yield* isGitRepository(cwd))) return NON_REPOSITORY_LOCAL_STATUS;
    const details = yield* git
      .statusDetailsLocal(cwd)
      .pipe(Effect.catchIf(isNotGitRepositoryError, () => Effect.succeed(null)));
    if (details === null || !details.isRepo) return NON_REPOSITORY_LOCAL_STATUS;
    return {
      isRepo: true,
      hasPrimaryRemote: details.hasOriginRemote,
      isDefaultRef: details.isDefaultBranch,
      refName: details.branch,
      hasWorkingTreeChanges: details.hasWorkingTreeChanges,
      workingTree: details.workingTree,
    } satisfies VcsStatusLocalResult;
  });

  const readRemoteStatus = Effect.fn("GitCheckout.readRemoteStatus")(function* (
    cwd: string,
    options?: GitVcsDriver.GitRemoteStatusOptions,
  ) {
    if (!(yield* isGitRepository(cwd))) return null;
    const details = yield* git
      .statusDetailsRemote(cwd, options)
      .pipe(Effect.catchIf(isNotGitRepositoryError, () => Effect.succeed(null)));
    if (details === null || !details.isRepo) return null;
    return {
      hasUpstream: details.hasUpstream,
      ...(details.aheadCount === undefined ? {} : { aheadCount: details.aheadCount }),
      behindCount: details.behindCount,
      ...(details.aheadOfDefaultCount === undefined
        ? {}
        : { aheadOfDefaultCount: details.aheadOfDefaultCount }),
      pr: null,
    } satisfies VcsStatusRemoteResult;
  });

  const cacheOptions = {
    capacity: STATUS_RESULT_CACHE_CAPACITY,
    timeToLive: (exit: Exit.Exit<unknown, unknown>) =>
      Exit.isSuccess(exit) ? STATUS_RESULT_CACHE_TTL : Duration.zero,
  };
  const localCache = yield* Cache.makeWith(readLocalStatus, cacheOptions);
  const remoteCache = yield* Cache.makeWith((cwd: string) => readRemoteStatus(cwd), cacheOptions);

  const invalidateLocalStatus = (cwd: string) =>
    cacheKey(cwd).pipe(Effect.flatMap((key) => Cache.invalidate(localCache, key)));
  const invalidateRemoteStatus = (cwd: string) =>
    cacheKey(cwd).pipe(Effect.flatMap((key) => Cache.invalidate(remoteCache, key)));
  const invalidateStatus = (cwd: string) =>
    Effect.andThen(invalidateLocalStatus(cwd), invalidateRemoteStatus(cwd));

  const requireGit = (operation: string, cwd: string) =>
    isGitRepository(cwd).pipe(
      Effect.mapError(
        (cause) =>
          new GitCommandError({
            operation,
            command: "vcs-route",
            cwd,
            detail: cause.detail,
            cause,
          }),
      ),
      Effect.flatMap((isGit) =>
        isGit
          ? Effect.void
          : Effect.fail(
              new GitCommandError({
                operation,
                command: "vcs-route",
                cwd,
                detail: `The ${operation} command supports Git repositories only.`,
              }),
            ),
      ),
    );

  return GitCheckout.of({
    localStatus: (cwd) => cacheKey(cwd).pipe(Effect.flatMap((key) => Cache.get(localCache, key))),
    remoteStatus: Effect.fn("GitCheckout.remoteStatus")(function* (cwd, options) {
      const key = yield* cacheKey(cwd);
      // Remotes are zcp's on Zerops, so a poll must never fetch: the refusal sits here because
      // every remote-status caller funnels through this one method.
      const refreshUpstream =
        options?.refreshUpstream !== false && (yield* zeropsPolicy).upstreamRefreshAllowed;
      if (!refreshUpstream) {
        return yield* readRemoteStatus(key, { ...options, refreshUpstream: false });
      }
      return yield* Cache.get(remoteCache, key);
    }),
    invalidateLocalStatus,
    invalidateRemoteStatus,
    invalidateStatus,
    forgetRepository: (cwd) => Effect.andThen(git.forgetRepository(cwd), invalidateStatus(cwd)),
    pullCurrentBranch: (cwd) =>
      requireGit("GitCheckout.pullCurrentBranch", cwd).pipe(
        Effect.andThen(git.pullCurrentBranch(cwd)),
      ),
    listRefs: (input) =>
      isGitRepository(input.cwd).pipe(
        Effect.mapError(
          (cause) =>
            new GitCommandError({
              operation: "GitCheckout.listRefs",
              command: "vcs-route",
              cwd: input.cwd,
              detail: cause.detail,
              cause,
            }),
        ),
        Effect.flatMap((isGit) =>
          isGit ? git.listRefs(input) : Effect.succeed(NON_REPOSITORY_REFS),
        ),
      ),
  });
});

export const layer = Layer.effect(GitCheckout, make);
