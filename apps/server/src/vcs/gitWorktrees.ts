import * as Effect from "effect/Effect";
import { GitCommandError, T3_PROJECT_FILE_NAME } from "@t3tools/contracts";
import {
  flattenTemporaryWorktreeBranchName,
  isTemporaryWorktreeBranch,
  WORKTREE_BRANCH_PREFIX,
} from "@t3tools/shared/git";
import { parseT3ProjectFile } from "@t3tools/shared/t3ProjectFile";
import * as GitVcsDriver from "./GitVcsDriver.ts";
import { parseRemoteRefWithRemoteNames } from "../git/remoteRefs.ts";
import { gitCommandContext, isMissingWorktreeStderr } from "./gitFailure.ts";
import { WORKTREE_ADD_TIMEOUT_MS, WORKTREE_REMOVE_TIMEOUT_MS } from "./gitDriverLimits.ts";
import type { GitProcess } from "./gitProcess.ts";
import type { GitRemotes } from "./gitRemotes.ts";

/** Worktrees: create one on a new or existing branch, remove and prune them. */
export const makeGitWorktrees = (git: GitProcess & GitRemotes) => {
  const {
    branchExists,
    executeGit,
    executeGitWithStableDiagnostics,
    fileSystem,
    listRemoteNames,
    path,
    runGit,
    worktreesDir,
  } = git;
  // `git branch` would write a remote start point's upstream as part of creating the branch, so
  // the branch is created without tracking and only the tracking write takes the config lock.
  const createWorktreeBranch = Effect.fn("createWorktreeBranch")(function* (
    cwd: string,
    branch: string,
    startPoint: string,
  ) {
    yield* runGit(
      "GitVcsDriver.createWorktree.createBranch",
      cwd,
      ["branch", "--no-track", "--", branch, startPoint],
      { fallbackErrorDetail: "git worktree add failed" },
    );
    const startRef = yield* executeGit(
      "GitVcsDriver.createWorktree.resolveStartPoint",
      cwd,
      ["rev-parse", "--symbolic-full-name", startPoint],
      { allowNonZeroExit: true },
    ).pipe(Effect.map((result) => (result.exitCode === 0 ? result.stdout.trim() : "")));
    if (!startRef.startsWith("refs/remotes/")) return;
    yield* runGit(
      "GitVcsDriver.createWorktree.trackStartPoint",
      cwd,
      ["branch", `--set-upstream-to=${startRef}`, "--", branch],
      { writesSharedConfig: true },
    ).pipe(
      Effect.catch((cause) =>
        Effect.logWarning("created the worktree branch without tracking its start point", {
          cause,
        }),
      ),
    );
  });
  const createWorktree: GitVcsDriver.GitVcsDriver["Service"]["createWorktree"] = Effect.fn(
    "createWorktree",
  )(function* (input, options) {
    // Git stores refs as paths: a plain `t3code` branch makes every
    // `t3code/<hex>` ref impossible, so a temporary name takes the flat sibling.
    const newRefName =
      input.newRefName !== undefined &&
      isTemporaryWorktreeBranch(input.newRefName) &&
      (yield* branchExists(input.cwd, WORKTREE_BRANCH_PREFIX))
        ? flattenTemporaryWorktreeBranchName(input.newRefName)
        : input.newRefName;
    const targetBranch = newRefName ?? input.refName;
    const sanitizedBranch = targetBranch.replace(/\//g, "-");
    const repoName = path.basename(input.cwd);
    const worktreePath = input.path ?? path.join(worktreesDir, repoName, sanitizedBranch);
    if (newRefName) {
      // Kept apart from the checkout so the shared-config lock covers only the tracking write,
      // never a checkout that can take minutes.
      yield* createWorktreeBranch(input.cwd, newRefName, input.refName);
    }
    yield* executeGit(
      "GitVcsDriver.createWorktree",
      input.cwd,
      ["worktree", "add", "--end-of-options", worktreePath, newRefName ?? input.refName],
      {
        fallbackErrorDetail: "git worktree add failed",
        timeoutMs: WORKTREE_ADD_TIMEOUT_MS,
      },
    ).pipe(
      // A failed checkout must not leave the new branch behind to block a retry.
      Effect.tapError(() =>
        newRefName
          ? runGit(
              "GitVcsDriver.createWorktree.removeBranch",
              input.cwd,
              ["branch", "-D", "--", newRefName],
              { writesSharedConfig: true },
            ).pipe(Effect.ignore)
          : Effect.void,
      ),
    );

    // `git worktree add` leaves submodules empty, so a repo that keeps agent
    // skills, tooling or source in one gets a worktree that is quietly missing
    // them. Best-effort: the objects are usually already in the parent's
    // `.git/modules`, but a first-ever clone needs the network, and failing to
    // populate a submodule must not roll back the caller's thread. Repos with
    // hundreds of nested submodules opt out or stop at the top level; the
    // caller resolves that from settings, or the checkout's t3.json decides.
    const hasSubmodules = yield* fileSystem
      .exists(path.join(worktreePath, ".gitmodules"))
      .pipe(Effect.orElseSucceed(() => false));
    const submoduleSetting = options?.submodules ?? null;
    const submoduleMode = !hasSubmodules
      ? "none"
      : submoduleSetting !== null
        ? submoduleSetting
        : yield* fileSystem.readFileString(path.join(worktreePath, T3_PROJECT_FILE_NAME)).pipe(
            Effect.flatMap((contents) => {
              const file = parseT3ProjectFile(contents);
              return file === null
                ? Effect.logWarning("t3.json is invalid; initializing submodules recursively", {
                    worktreePath,
                  }).pipe(Effect.as("recursive" as const))
                : Effect.succeed(file.worktreeSubmodules ?? "recursive");
            }),
            Effect.orElseSucceed(() => "recursive" as const),
          );
    if (submoduleMode !== "none") {
      // Registering submodule URLs writes the shared config; the clones that follow do not, since
      // a linked worktree keeps its submodules to itself.
      yield* runGit(
        "GitVcsDriver.createWorktree.initSubmodules",
        worktreePath,
        ["submodule", "init"],
        { writesSharedConfig: true },
      ).pipe(
        Effect.andThen(
          runGit(
            "GitVcsDriver.createWorktree.updateSubmodules",
            worktreePath,
            submoduleMode === "recursive"
              ? ["submodule", "update", "--init", "--recursive"]
              : ["submodule", "update", "--init"],
          ),
        ),
        Effect.catch((cause) =>
          Effect.logWarning("worktree submodule checkout failed; submodule paths are empty", {
            worktreePath,
            cause,
          }),
        ),
      );
    }

    if (newRefName && input.baseRefName) {
      const remoteNames = yield* listRemoteNames(input.cwd).pipe(Effect.orElseSucceed(() => []));
      const parsedBaseRef = parseRemoteRefWithRemoteNames(
        input.baseRefName,
        remoteNames.toSorted((left, right) => right.length - left.length),
      );
      const baseBranch = parsedBaseRef?.branchName ?? input.baseRefName;
      yield* runGit(
        "GitVcsDriver.createWorktree.configureBaseRef",
        input.cwd,
        ["config", `branch.${newRefName}.gh-merge-base`, baseBranch],
        { writesSharedConfig: true },
      );
    }

    return {
      worktree: {
        path: worktreePath,
        refName: targetBranch,
      },
    };
  });
  const removeWorktree: GitVcsDriver.GitVcsDriver["Service"]["removeWorktree"] = Effect.fn(
    "removeWorktree",
  )(function* (input) {
    const args = ["worktree", "remove"];
    if (input.force) {
      args.push("--force");
    }
    args.push(input.path);
    const result = yield* executeGitWithStableDiagnostics(
      "GitVcsDriver.removeWorktree",
      input.cwd,
      args,
      {
        // Removing dependency-heavy worktrees is filesystem-bound and can take
        // minutes, especially on Windows. Keep it bounded without interrupting
        // git midway through cleanup.
        timeoutMs: WORKTREE_REMOVE_TIMEOUT_MS,
        allowNonZeroExit: true,
      },
    );
    if (result.exitCode === 0) {
      return;
    }
    // Threads can share a worktree path, and worktrees get removed or pruned
    // outside the app, so a worktree that is already gone is a no-op rather
    // than an error. Prune so no stale registration lingers to block a later
    // `worktree add` at the same path.
    const alreadyGone =
      isMissingWorktreeStderr(result.stderr) &&
      !(yield* fileSystem.exists(input.path).pipe(Effect.orElseSucceed(() => false)));
    if (alreadyGone) {
      yield* pruneWorktrees({ cwd: input.cwd });
      return;
    }
    // Raw stderr stays out of both the wire error and the log (it can carry
    // secrets); log bounded diagnostics so a genuine failure is visible
    // server-side.
    yield* Effect.logWarning(
      `GitVcsDriver.removeWorktree: git worktree remove exited with code ${result.exitCode} for ${input.path} (stderr length ${result.stderr.length}).`,
    );
    return yield* new GitCommandError({
      ...gitCommandContext({ operation: "GitVcsDriver.removeWorktree", cwd: input.cwd, args }),
      detail: "git worktree remove failed",
      ...(result.exitCode === null ? {} : { exitCode: result.exitCode }),
      stdoutLength: result.stdout.length,
      stderrLength: result.stderr.length,
    });
  });
  const pruneWorktrees: GitVcsDriver.GitVcsDriver["Service"]["pruneWorktrees"] = Effect.fn(
    "pruneWorktrees",
  )(function* (input) {
    yield* executeGit("GitVcsDriver.pruneWorktrees", input.cwd, ["worktree", "prune"], {
      timeoutMs: 15_000,
      fallbackErrorDetail: "git worktree prune failed",
    });
  });
  return { createWorktree, removeWorktree, pruneWorktrees };
};
