import type { RepositoryIdentity } from "@t3tools/contracts";
import {
  detectSourceControlProviderFromGitRemoteUrl,
  normalizeGitRemoteUrl,
} from "@t3tools/shared/git";
import * as Cache from "effect/Cache";
import * as Data from "effect/Data";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import * as ProcessRunner from "../processRunner.ts";
import { gitEntryAbove } from "../vcs/gitEntryAbove.ts";

const DEFAULT_REPOSITORY_IDENTITY_CACHE_CAPACITY = 512;
// A Mate's agent runs `git init` and adds or changes remotes in its services
// all the time, and only clone and publish resolve with `refresh: true`. So a
// found identity and a repository without a remote are kept for a minute, a
// folder with no repository is never kept, and neither is a git failure. A folder
// with no `.git` in it or above it has no repository without asking Git: a spawn
// holds the server's event loop (60-450 ms on a Mate, whose shell snapshot asked
// for its workspace, outside any repository, on every open).
const DEFAULT_POSITIVE_CACHE_TTL = Duration.minutes(1);
const DEFAULT_NEGATIVE_CACHE_TTL = Duration.minutes(1);

export interface RepositoryIdentityResolverOptions {
  readonly cacheCapacity?: number;
  readonly positiveCacheTtl?: Duration.Input;
  readonly negativeCacheTtl?: Duration.Input;
}

export class RepositoryIdentityResolver extends Context.Service<
  RepositoryIdentityResolver,
  {
    readonly resolve: (
      cwd: string,
      options?: { readonly refresh?: boolean },
    ) => Effect.Effect<RepositoryIdentity | null>;
  }
>()("t3/project/RepositoryIdentityResolver") {}

/**
 * A remote URL can carry a login: userinfo (`https://x-access-token:<token>@host/…`) or a token in
 * its query. The identity goes to every client, so it names the remote without them. Git reaches
 * `ssh://` remotes as their user, which stays; their password does not. Git's
 * `<transport>::<address>` form is cleaned inside its address; scp-like remotes carry only a user.
 */
function withoutRemoteLogin(remoteUrl: string): string {
  const helper = /^([a-z][a-z0-9+.-]*::)(.*)$/is.exec(remoteUrl);
  if (helper) return `${helper[1]}${withoutRemoteLogin(helper[2] ?? "")}`;
  const parts = /^([a-z][a-z0-9+.-]*:\/\/)([^/]*)(.*)$/is.exec(remoteUrl);
  if (!parts) return remoteUrl;
  const [, scheme = "", authority = "", path = ""] = parts;
  // Userinfo may hold `@`, `?` and `#`: the last `@` before the path ends it.
  const at = authority.lastIndexOf("@");
  const address = authority.slice(at + 1) + path;
  if (!/^(?:ssh|git\+ssh|ssh\+git):\/\/$/i.test(scheme)) {
    return `${scheme}${address.replace(/\?[^#]*/, "")}`;
  }
  const user = at === -1 ? "" : (authority.slice(0, at).split(":", 1)[0] ?? "");
  return `${scheme}${user ? `${user}@` : ""}${address}`;
}

function parseRemoteFetchUrls(stdout: string): Map<string, string> {
  const remotes = new Map<string, string>();
  for (const line of stdout.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;
    const match = /^(\S+)\s+(\S+)\s+\((fetch|push)\)$/.exec(trimmed);
    if (!match) continue;
    const [, remoteName = "", remoteUrl = "", direction = ""] = match;
    if (direction !== "fetch" || remoteName.length === 0 || remoteUrl.length === 0) {
      continue;
    }
    remotes.set(remoteName, withoutRemoteLogin(remoteUrl));
  }
  return remotes;
}

function pickPrimaryRemote(
  remotes: ReadonlyMap<string, string>,
): { readonly remoteName: string; readonly remoteUrl: string } | null {
  for (const preferredRemoteName of ["upstream", "origin"] as const) {
    const remoteUrl = remotes.get(preferredRemoteName);
    if (remoteUrl) {
      return { remoteName: preferredRemoteName, remoteUrl };
    }
  }

  const [remoteName, remoteUrl] =
    [...remotes.entries()].toSorted(([left], [right]) => left.localeCompare(right))[0] ?? [];
  return remoteName && remoteUrl ? { remoteName, remoteUrl } : null;
}

function repositoryPathOf(canonicalKey: string): string {
  return canonicalKey.split("/").slice(1).join("/");
}

function buildRepositoryOrigin(
  originUrl: string | undefined,
  canonicalKey: string,
): RepositoryIdentity["origin"] {
  if (!originUrl) return undefined;
  const originKey = normalizeGitRemoteUrl(originUrl);
  if (originKey === canonicalKey) return undefined;
  const displayName = repositoryPathOf(originKey);
  return { canonicalKey: originKey, ...(displayName ? { displayName } : {}) };
}

function buildRepositoryIdentity(input: {
  readonly remoteName: string;
  readonly remoteUrl: string;
  readonly originUrl: string | undefined;
  readonly rootPath: string;
}): RepositoryIdentity {
  const canonicalKey = normalizeGitRemoteUrl(input.remoteUrl);
  const sourceControlProvider = detectSourceControlProviderFromGitRemoteUrl(input.remoteUrl);
  const repositoryPath = repositoryPathOf(canonicalKey);
  const repositoryPathSegments = repositoryPath.split("/").filter((segment) => segment.length > 0);
  const [owner] = repositoryPathSegments;
  const repositoryName = repositoryPathSegments.at(-1);
  const origin = buildRepositoryOrigin(input.originUrl, canonicalKey);

  return {
    canonicalKey,
    locator: {
      source: "git-remote",
      remoteName: input.remoteName,
      remoteUrl: input.remoteUrl,
    },
    rootPath: input.rootPath,
    ...(repositoryPath ? { displayName: repositoryPath } : {}),
    ...(sourceControlProvider ? { provider: sourceControlProvider.kind } : {}),
    ...(owner ? { owner } : {}),
    ...(repositoryName ? { name: repositoryName } : {}),
    ...(origin ? { origin } : {}),
  };
}

const resolveRepositoryIdentityCacheKey = Effect.fn("RepositoryIdentityResolver.resolveCacheKey")(
  function* (cwd: string) {
    const processRunner = yield* ProcessRunner.ProcessRunner;

    // git is a real executable on every platform — no cmd.exe shell mode, which
    // would split paths containing spaces during cmd's re-tokenization.
    const topLevelResult = yield* processRunner
      .run({
        command: "git",
        args: ["-C", cwd, "rev-parse", "--show-toplevel"],
        timeoutBehavior: "timedOutResult",
      })
      .pipe(Effect.option);
    if (topLevelResult._tag === "None" || topLevelResult.value.code !== 0) {
      return null;
    }

    const candidate = topLevelResult.value.stdout.trim();
    return candidate.length > 0 ? candidate : null;
  },
);

// `git remote -v` failed or timed out: unlike "no remote", this is not kept.
class RemoteLookupFailed extends Data.TaggedError("RemoteLookupFailed") {}

const resolveRepositoryIdentityFromCacheKey = Effect.fn(
  "RepositoryIdentityResolver.resolveFromCacheKey",
)(function* (
  cacheKey: string,
): Effect.fn.Return<RepositoryIdentity | null, RemoteLookupFailed, ProcessRunner.ProcessRunner> {
  const processRunner = yield* ProcessRunner.ProcessRunner;
  const remoteResult = yield* processRunner
    .run({
      command: "git",
      args: ["-C", cacheKey, "remote", "-v"],
      timeoutBehavior: "timedOutResult",
    })
    .pipe(Effect.option);
  if (remoteResult._tag === "None" || remoteResult.value.code !== 0) {
    return yield* new RemoteLookupFailed();
  }

  const remotes = parseRemoteFetchUrls(remoteResult.value.stdout);
  const remote = pickPrimaryRemote(remotes);
  return remote
    ? buildRepositoryIdentity({ ...remote, originUrl: remotes.get("origin"), rootPath: cacheKey })
    : null;
});

export const make = Effect.fn("RepositoryIdentityResolver.make")(function* (
  options: RepositoryIdentityResolverOptions = {},
) {
  const processRunner = yield* ProcessRunner.ProcessRunner;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const cacheCapacity = options.cacheCapacity ?? DEFAULT_REPOSITORY_IDENTITY_CACHE_CAPACITY;
  // `missTtl` is how long a null answer is kept; failures are never kept.
  const timeToLive = (missTtl: Duration.Input) => (exit: Exit.Exit<unknown, unknown>) =>
    Exit.match(exit, {
      onSuccess: (value) =>
        value === null ? missTtl : (options.positiveCacheTtl ?? DEFAULT_POSITIVE_CACHE_TTL),
      onFailure: () => Duration.zero,
    });

  const repositoryRootCache = yield* Cache.makeWith<string, string | null>(
    (cwd) =>
      Effect.flatMap(gitEntryAbove(fileSystem, path, cwd), (found) =>
        found
          ? resolveRepositoryIdentityCacheKey(cwd).pipe(
              Effect.provideService(ProcessRunner.ProcessRunner, processRunner),
            )
          : Effect.succeed(null),
      ),
    // No repository: not kept, so `git init` shows on the next resolve.
    { capacity: cacheCapacity, timeToLive: timeToLive(Duration.zero) },
  );

  const repositoryIdentityCache = yield* Cache.makeWith<
    string,
    RepositoryIdentity | null,
    RemoteLookupFailed
  >(
    (cacheKey) =>
      resolveRepositoryIdentityFromCacheKey(cacheKey).pipe(
        Effect.provideService(ProcessRunner.ProcessRunner, processRunner),
      ),
    // No remote: kept for the negative TTL.
    {
      capacity: cacheCapacity,
      timeToLive: timeToLive(options.negativeCacheTtl ?? DEFAULT_NEGATIVE_CACHE_TTL),
    },
  );

  // Untraced because almost every call is a cache hit. The lookups that spawn
  // git keep their own spans.
  const resolve: RepositoryIdentityResolver["Service"]["resolve"] = Effect.fnUntraced(
    function* (cwd, options) {
      if (options?.refresh) yield* Cache.invalidate(repositoryRootCache, cwd);
      const cacheKey = yield* Cache.get(repositoryRootCache, cwd);
      if (cacheKey === null) return null;
      if (options?.refresh) yield* Cache.invalidate(repositoryIdentityCache, cacheKey);
      return yield* Cache.get(repositoryIdentityCache, cacheKey).pipe(
        Effect.catchTags({ RemoteLookupFailed: () => Effect.succeed(null) }),
      );
    },
  );

  return RepositoryIdentityResolver.of({ resolve });
});

export const layer = Layer.effect(RepositoryIdentityResolver, make()).pipe(
  Layer.provide(ProcessRunner.layer),
);
