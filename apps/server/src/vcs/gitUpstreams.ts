import * as Cache from "effect/Cache";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { GitCommandError } from "@t3tools/contracts";
import { parseRemoteNames } from "../git/remoteRefs.ts";
import {
  parseUpstreamRefByFirstSeparator,
  parseUpstreamRefWithRemoteNames,
} from "./gitOutputParsing.ts";
import {
  STATUS_UPSTREAM_REFRESH_ENV,
  STATUS_UPSTREAM_REFRESH_CACHE_CAPACITY,
  STATUS_UPSTREAM_REFRESH_INTERVAL,
  STATUS_UPSTREAM_REFRESH_TIMEOUT,
  statusUpstreamRefreshFailureCooldown,
} from "./gitDriverLimits.ts";
import { StatusRemoteRefreshCacheKey } from "./gitDriverTypes.ts";
import type { GitProcess } from "./gitProcess.ts";
import { gitCommandContext } from "./gitFailure.ts";

/** A worktree's upstream, and the cached remote refresh behind status: fetch it when stale, backing off a remote that keeps failing. */
export const makeGitUpstreams = Effect.fnUntraced(function* (git: GitProcess) {
  const { executeGit, fileSystem, path, resolveRepositoryPaths, runGitStdout } = git;
  // Reads origin/HEAD in the same spawn, so remote status sees it as it is now without a second
  // one. Git stops at the first argument it cannot resolve, so `originDefault` is known (a branch,
  // or null) only once the upstream resolved.
  const readCurrentUpstreamRef = Effect.fn("readCurrentUpstreamRef")(function* (cwd: string) {
    const result = yield* executeGit(
      "GitVcsDriver.resolveCurrentUpstream",
      cwd,
      [
        "rev-parse",
        "--abbrev-ref",
        "--symbolic-full-name",
        "@{upstream}",
        "refs/remotes/origin/HEAD",
      ],
      { allowNonZeroExit: true },
    );
    const [upstreamLine = "", originHeadLine = ""] = result.stdout.split("\n");
    const upstreamRef = upstreamLine.trim();
    if (upstreamRef.length === 0 || upstreamRef === "@{upstream}") {
      return { upstreamRef: null, originDefault: undefined };
    }
    // `--abbrev-ref` names origin/HEAD's branch `origin/<branch>`, or `remotes/origin/<branch>`
    // while a local branch or tag is named `origin/<branch>`.
    const originHead = /^(?:remotes\/)?origin\/(.+)$/.exec(originHeadLine.trim());
    return {
      upstreamRef,
      originDefault: result.exitCode === 0 && originHead ? originHead[1]! : null,
    };
  });
  const resolveCurrentUpstream = Effect.fn("resolveCurrentUpstream")(function* (
    cwd: string,
    knownUpstreamRef?: string,
  ) {
    const upstreamRef = knownUpstreamRef ?? (yield* readCurrentUpstreamRef(cwd)).upstreamRef;
    if (upstreamRef === null) {
      return null;
    }

    const remoteNames = yield* runGitStdout("GitVcsDriver.listRemoteNames", cwd, ["remote"]).pipe(
      Effect.map(parseRemoteNames),
      Effect.orElseSucceed((): ReadonlyArray<string> => []),
    );
    return (
      parseUpstreamRefWithRemoteNames(upstreamRef, remoteNames) ??
      parseUpstreamRefByFirstSeparator(upstreamRef)
    );
  });
  // Moves finished packs and loose objects into the repository, as Git's own quarantine does. A
  // pack's index goes last: Git reads a pack as soon as it sees its index.
  const adoptPrivateObjects = Effect.fn("GitVcsDriver.adoptPrivateObjects")(function* (
    privateObjects: string,
    repositoryObjects: string,
  ) {
    for (const directory of yield* fileSystem.readDirectory(privateObjects)) {
      if (directory !== "pack" && !/^[0-9a-f]{2}$/.test(directory)) continue;
      const names = (yield* fileSystem.readDirectory(path.join(privateObjects, directory)))
        .filter((name) => !name.startsWith("tmp_"))
        .toSorted((a, b) => Number(a.endsWith(".idx")) - Number(b.endsWith(".idx")));
      if (names.length === 0) continue;
      yield* fileSystem.makeDirectory(path.join(repositoryObjects, directory), { recursive: true });
      for (const name of names) {
        const target = path.join(repositoryObjects, directory, name);
        if (yield* fileSystem.exists(target)) continue;
        yield* fileSystem.rename(path.join(privateObjects, directory, name), target);
      }
    }
  });
  const fetchRemoteForStatus = (
    gitCommonDir: string,
    remoteName: string,
  ): Effect.Effect<void, GitCommandError> => {
    const fetchCwd =
      path.basename(gitCommonDir) === ".git" ? path.dirname(gitCommonDir) : gitCommonDir;
    // `--no-auto-gc` (a synonym of `--no-auto-maintenance` that older Git also knows) keeps
    // this poll from starting `git gc --auto`. When that gc fails, for example on a repository
    // with missing objects, Git retries it on every fetch and leaves a full-size `tmp_pack_*`
    // behind each time, so a background poll could fill the disk.
    const fetchArgs = (mode: "--dry-run" | "--quiet") => [
      "--git-dir",
      gitCommonDir,
      "fetch",
      mode,
      "--no-tags",
      "--no-auto-gc",
      "--end-of-options",
      remoteName,
    ];
    const objectsPath = path.join(gitCommonDir, "objects");
    // Git writes new objects to `writableObjects` and reads the repository's, whose own
    // alternates it follows from there. The entry stays bare unless it holds the list separator or
    // a quote (then C-quoted, Git 2.11.1+): the Zerops git spawner maps a path-valued variable
    // from the mount to the service's own path only when the value starts with the mount path.
    const alternateObjects = /[:;"\\]/.test(objectsPath)
      ? `"${objectsPath.replace(/[\\"]/g, "\\$&")}"`
      : objectsPath;
    const fetchOptions = (writableObjects: string) => ({
      env: {
        ...STATUS_UPSTREAM_REFRESH_ENV,
        GIT_OBJECT_DIRECTORY: writableObjects,
        GIT_ALTERNATE_OBJECT_DIRECTORIES: alternateObjects,
      },
      fallbackErrorDetail: "Background Git fetch exited with a non-zero status.",
      timeoutMs: Duration.toMillis(STATUS_UPSTREAM_REFRESH_TIMEOUT),
    });
    // A failed or killed fetch (the timeout kills a slow one) leaves its partial `tmp_pack_*`
    // behind, and nothing tells it apart from another Git process's. So the download goes to a
    // directory only this fetch writes to, named like Git's own quarantine so `git gc` prunes one
    // a crash left. A dry run downloads without moving refs, which must not point at objects the
    // repository does not hold yet.
    return Effect.acquireUseRelease(
      fileSystem.makeTempDirectory({ directory: objectsPath, prefix: "tmp_objdir-mate-" }),
      Effect.fnUntraced(function* (privateObjects) {
        const { stderr } = yield* executeGit(
          "GitVcsDriver.fetchRemoteForStatus.download",
          fetchCwd,
          fetchArgs("--dry-run"),
          fetchOptions(privateObjects),
        );
        yield* adoptPrivateObjects(privateObjects, objectsPath);
        // A dry run names each ref it would move on stderr and is silent when none would.
        if (stderr.trim() === "") return;
        // This fetch only moves refs to objects the repository now holds. If the remote moved on
        // since the dry run it would download, so its object directory has a file where `pack`
        // goes and every transfer is a pack: it fails, moves nothing, and the next poll downloads.
        const sealedObjects = path.join(privateObjects, "sealed");
        yield* fileSystem.makeDirectory(sealedObjects);
        yield* fileSystem.writeFileString(path.join(sealedObjects, "pack"), "");
        yield* executeGit(
          "GitVcsDriver.fetchRemoteForStatus",
          fetchCwd,
          // Older Git lets transfer.unpackLimit win over fetch.unpackLimit; both say "always a pack".
          ["-c", "fetch.unpackLimit=1", "-c", "transfer.unpackLimit=1", ...fetchArgs("--quiet")],
          fetchOptions(sealedObjects),
        );
      }),
      (privateObjects) =>
        fileSystem
          .remove(privateObjects, { recursive: true, force: true })
          .pipe(
            Effect.catchCause((cause) =>
              Effect.logWarning(
                "Could not remove a background Git fetch's object directory",
                cause,
              ),
            ),
          ),
    ).pipe(
      Effect.mapError((error) =>
        error._tag === "GitCommandError"
          ? error
          : new GitCommandError({
              operation: "GitVcsDriver.fetchRemoteForStatus",
              command: "git fetch",
              cwd: fetchCwd,
              detail: "Background Git fetch could not use its object directory.",
              cause: error,
            }),
      ),
    );
  };
  const resolveGitCommonDir = Effect.fn("resolveGitCommonDir")(function* (cwd: string) {
    const repositoryPaths = yield* resolveRepositoryPaths(cwd);
    if (repositoryPaths !== null) {
      return repositoryPaths.gitCommonDir;
    }
    return yield* new GitCommandError({
      ...gitCommandContext({
        operation: "GitVcsDriver.resolveGitCommonDir",
        cwd,
        args: ["rev-parse", "--git-common-dir"],
      }),
      detail: "Cannot resolve a Git common directory outside a repository.",
    });
  });
  const statusRemoteRefreshFailureCounts = new Map<string, number>();
  const statusRemoteRefreshFailureKey = (cacheKey: StatusRemoteRefreshCacheKey) =>
    `${cacheKey.gitCommonDir}\0${cacheKey.remoteName}`;
  const recordStatusRemoteRefreshFailure = (cacheKey: StatusRemoteRefreshCacheKey) => {
    const key = statusRemoteRefreshFailureKey(cacheKey);
    const nextCount = (statusRemoteRefreshFailureCounts.get(key) ?? 0) + 1;
    statusRemoteRefreshFailureCounts.delete(key);
    statusRemoteRefreshFailureCounts.set(key, nextCount);
    if (statusRemoteRefreshFailureCounts.size > STATUS_UPSTREAM_REFRESH_CACHE_CAPACITY) {
      const oldestKey = statusRemoteRefreshFailureCounts.keys().next().value;
      if (oldestKey !== undefined) {
        statusRemoteRefreshFailureCounts.delete(oldestKey);
      }
    }
  };
  const clearStatusRemoteRefreshFailures = (cacheKey: StatusRemoteRefreshCacheKey) => {
    statusRemoteRefreshFailureCounts.delete(statusRemoteRefreshFailureKey(cacheKey));
  };
  const refreshStatusRemoteCacheEntry = Effect.fn("refreshStatusRemoteCacheEntry")(function* (
    cacheKey: StatusRemoteRefreshCacheKey,
  ) {
    return yield* fetchRemoteForStatus(cacheKey.gitCommonDir, cacheKey.remoteName).pipe(
      Effect.tap(() => Effect.sync(() => clearStatusRemoteRefreshFailures(cacheKey))),
      Effect.tapError(() => Effect.sync(() => recordStatusRemoteRefreshFailure(cacheKey))),
      Effect.tapCause((cause) => Effect.logWarning("Background Git fetch failed", cause)),
      Effect.as(true as const),
    );
  });
  const statusRemoteRefreshCache = yield* Cache.makeWith(refreshStatusRemoteCacheEntry, {
    capacity: STATUS_UPSTREAM_REFRESH_CACHE_CAPACITY,
    // A failed background fetch is intentionally cached and exponentially
    // backed off. Status reads swallow this failure and use the last fetched
    // refs, so repeated thread mounts cannot turn a slow or unavailable remote
    // into a repository-wide Git subprocess storm.
    timeToLive: (exit, cacheKey) =>
      Exit.isSuccess(exit)
        ? STATUS_UPSTREAM_REFRESH_INTERVAL
        : statusUpstreamRefreshFailureCooldown(
            statusRemoteRefreshFailureCounts.get(statusRemoteRefreshFailureKey(cacheKey)) ?? 1,
          ),
  });
  const refreshStatusUpstreamIfStale = Effect.fn("refreshStatusUpstreamIfStale")(function* (
    cwd: string,
  ) {
    const upstream = yield* resolveCurrentUpstream(cwd);
    if (!upstream) return;
    const gitCommonDir = yield* resolveGitCommonDir(cwd);
    // The cache loader logs failed attempts; cache hits keep using the last fetched refs.
    yield* Cache.get(
      statusRemoteRefreshCache,
      new StatusRemoteRefreshCacheKey({
        gitCommonDir,
        remoteName: upstream.remoteName,
      }),
    ).pipe(Effect.ignore);
  });
  return { readCurrentUpstreamRef, resolveCurrentUpstream, refreshStatusUpstreamIfStale };
});
