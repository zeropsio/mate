/**
 * The working copies an automated Mate works a task on: every mounted dev service's `/var/www`
 * (the reach `ZeropsCommitAuthor` writes its author through), put on the task's base before its
 * work starts. Each task delivers to a change of its own, while the working copy on each dev
 * service is one local branch (zcp's `mate/<project id>`): a new task starts from `main` as HQ's
 * git holds it, and a follow-up on an earlier task from that task's change branch — in the working
 * copy of the change's own repository (its `origin` names it), every
 * other working copy from `main` — so no task's work carries another's.
 *
 * On each working copy: its work kept first — uncommitted work stashed (`mate: kept before task
 * <id>`), commits on no remote branch kept on `mate-kept/<task it held>-<commit>`, a name never
 * written over — then the local branch, under
 * the name zcp gave it, reset onto the base (`git checkout -B`). A working copy already at the
 * base, and clean, is left alone. Either way the branch tracks the base the task starts from, never
 * the change an earlier task pushed it to (zcp's `push -u`). A step that fails leaves that working
 * copy as it is (anything kept before stays kept) and is named; the others move on. Never a force,
 * never a lost commit.
 *
 * Every step is local git in the mount but the fetch, the one network step: it asks HQ's git
 * through `zcp git <host>` in this container, the party that authenticates a dev checkout's
 * network git (a dev service stores no Git credential).
 *
 * Read only, a task's end asks which working copies hold work never delivered (`undelivered`):
 * changes to tracked files, or commits on no remote branch — a delivery pushes its branch to HQ's
 * git, which leaves none. New local env files stay on the service. Other new files count only
 * where the task started with a clean working copy, so they are the task's own. One git cannot
 * read is named apart: what it holds is not known, which is never "nothing".
 *
 * A pool container a thread's agent leased is that thread's working copy, never one of these.
 *
 * @module ZeropsWorkingCopy
 */
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";

import { VcsProcess } from "../vcs/VcsProcess.ts";
import { ZCP_COMMAND } from "./ZeropsGitRemoteProbe.ts";
import {
  isLeaseRepository,
  MAIN_BRANCH,
  ZeropsRepositorySource,
  type ZeropsRepository,
} from "./ZeropsRepositorySource.ts";

/** How long one local git step on a dev service may take, its SSH included. */
const STEP_TIMEOUT_MS = 30_000;
/** How long a fetch from HQ's git may take, asked through `zcp git` in this container. */
const FETCH_TIMEOUT_MS = 120_000;
/** `git remote get-url` in a repository that has no such remote; one it cannot read exits 128. */
const NO_SUCH_REMOTE = 2;

/**
 * Where a task's work starts: HQ's `main`, or its change's branch on HQ's git, one name in each
 * repository the change touches.
 */
export type WorkingCopyBase =
  | { readonly kind: "main" }
  | { readonly kind: "change"; readonly repos: ReadonlyArray<string>; readonly branch: string };

/** The dev services (by host) whose working copy holds undelivered work, or can't be read for it. */
export interface UndeliveredWork {
  readonly where: ReadonlyArray<string>;
  readonly unread: ReadonlyArray<string>;
}

/**
 * What putting the working copies on a task did: the dev services (by host) left as they were,
 * and whether the working copies could not be listed at all.
 */
export interface WorkingCopiesHeld {
  readonly missed: ReadonlyArray<string>;
  readonly unlisted: boolean;
}

export class ZeropsWorkingCopy extends Context.Service<
  ZeropsWorkingCopy,
  {
    /**
     * Every working copy put on `base` for the task `taskId`, each that could not be named; what
     * they held kept under the task they held, `held`, where known.
     */
    readonly hold: (
      taskId: string,
      base: WorkingCopyBase,
      held?: string,
    ) => Effect.Effect<WorkingCopiesHeld>;
    /**
     * The dev services (by host) whose working copy of a repository on HQ's git holds work never
     * delivered: changes to tracked files — new files too, on a host `startedClean` — or commits on no remote
     * branch; and apart, the ones git cannot read. None where none is reached.
     */
    readonly undelivered: (
      startedClean: (host: string) => boolean,
    ) => Effect.Effect<UndeliveredWork>;
  }
>()("t3/zerops/ZeropsWorkingCopy") {}

/** A task's short name: the first eight characters of its id. */
const shortOf = (taskId: string) => taskId.replace(/[^A-Za-z0-9_-]/gu, "").slice(0, 8) || "task";

/** The repository an `origin` on HQ's git names: its last path segment, `.git` off. */
const repoOfOrigin = (url: string): string | undefined => {
  const last = url
    .trim()
    .replace(/\/+$/u, "")
    .split("/")
    .at(-1)
    ?.replace(/\.git$/u, "");
  if (last === undefined || last === "") return undefined;
  try {
    return decodeURIComponent(last);
  } catch {
    return undefined;
  }
};

export const make = Effect.gen(function* () {
  const source = yield* ZeropsRepositorySource;
  const vcs = yield* VcsProcess;
  const fileSystem = yield* FileSystem.FileSystem;

  /**
   * The working copy's `origin`, as git read it; none for a working copy of no repository on HQ's
   * git, which nothing is put on and which delivers nowhere: a dev service with no repository yet,
   * or one with no `origin` (git's own exit for a remote it does not have).
   */
  const originOf = (repository: ZeropsRepository, operation: string) =>
    Effect.gen(function* () {
      const stands = yield* fileSystem.exists(`${repository.mountPath}/.git`).pipe(
        // A mount that doesn't answer says nothing: the git below is bounded too, and says so.
        Effect.timeout(STEP_TIMEOUT_MS),
        Effect.match({ onFailure: () => true, onSuccess: (there) => there }),
      );
      if (!stands) return undefined;
      const origin = yield* vcs.run({
        operation,
        command: "git",
        args: ["remote", "get-url", "origin"],
        cwd: repository.mountPath,
        timeoutMs: STEP_TIMEOUT_MS,
        allowNonZeroExit: true,
      });
      const code = Number(origin.exitCode);
      return code === NO_SUCH_REMOTE ? undefined : { code, url: origin.stdout };
    });

  const hostOf = (
    repository: ZeropsRepository,
    taskId: string,
    base: WorkingCopyBase,
    held: string | undefined,
  ) => {
    const git = (args: ReadonlyArray<string>) =>
      vcs.run({
        operation: "ZeropsWorkingCopy.hold",
        command: "git",
        args,
        cwd: repository.mountPath,
        timeoutMs: STEP_TIMEOUT_MS,
      });
    /** A ref's commit, none where it does not resolve. */
    const commitOf = (ref: string) =>
      Effect.map(
        vcs.run({
          operation: "ZeropsWorkingCopy.hold",
          command: "git",
          args: ["rev-parse", "-q", "--verify", `${ref}^{commit}`],
          cwd: repository.mountPath,
          timeoutMs: STEP_TIMEOUT_MS,
          allowNonZeroExit: true,
        }),
        (output) => (output.exitCode === 0 ? output.stdout.trim() || undefined : undefined),
      );
    const fetched = (branch: string) =>
      vcs.run({
        operation: "ZeropsWorkingCopy.hold",
        command: ZCP_COMMAND,
        args: [
          "git",
          repository.host,
          "fetch",
          "--no-tags",
          "-q",
          "origin",
          `+refs/heads/${branch}:refs/remotes/origin/${branch}`,
        ],
        cwd: repository.mountPath,
        timeoutMs: FETCH_TIMEOUT_MS,
      });
    return Effect.gen(function* () {
      const origin = yield* originOf(repository, "ZeropsWorkingCopy.hold");
      if (origin === undefined) return;
      const branch = (yield* git(["symbolic-ref", "-q", "--short", "HEAD"])).stdout.trim();
      if (branch === "") return yield* Effect.fail("detached");
      yield* fetched(MAIN_BRANCH);
      // A change's branch lives in the git of each repository it touches: a working copy of
      // another starts from `main` (a branch of the same name there is no part of the change).
      const originRepo = origin.code === 0 ? repoOfOrigin(origin.url) : undefined;
      const onChange =
        base.kind === "change" && originRepo !== undefined && base.repos.includes(originRepo);
      if (onChange) yield* fetched(base.branch);
      const ref = onChange ? base.branch : MAIN_BRANCH;
      const target = yield* commitOf(`refs/remotes/origin/${ref}`);
      if (target === undefined) return yield* Effect.fail("no base");
      // Written whole, not by `--track`: the fetch above names its refspec, which `origin` may lack.
      const tracksBase = Effect.andThen(
        git(["config", `branch.${branch}.remote`, "origin"]),
        git(["config", `branch.${branch}.merge`, `refs/heads/${ref}`]),
      );
      const dirty = (yield* git(["status", "--porcelain"])).stdout.trim() !== "";
      if (!dirty && (yield* commitOf("HEAD")) === target) return yield* tracksBase;
      const stashed = yield* commitOf("refs/stash");
      if (dirty) yield* git(["stash", "push", "-u", "-m", `mate: kept before task ${taskId}`]);
      const made = dirty ? yield* commitOf("refs/stash") : undefined;
      // Commits on no remote branch are nobody's but this working copy's: kept under a name.
      const unpushed = (yield* git([
        "rev-list",
        "--count",
        "HEAD",
        "--not",
        "--remotes=origin",
      ])).stdout.trim();
      if (unpushed !== "" && unpushed !== "0") {
        // Named after what it keeps — the task the working copy held, its commit — and never
        // written over: kept again unchanged, it is already there.
        const head = (yield* commitOf("HEAD")) ?? "";
        const kept = `mate-kept/${shortOf(held ?? "work")}-${head.slice(0, 7)}`;
        if ((yield* commitOf(`refs/heads/${kept}`)) === undefined)
          yield* git(["branch", kept, "HEAD"]);
      }
      // An ignored file where the base brings one stops the checkout, and what was stashed for it
      // comes back: the working copy is left as it was. A stash that made none leaves an older one.
      yield* git([
        "checkout",
        "-q",
        "--no-overwrite-ignore",
        "--no-track",
        "-B",
        branch,
        `refs/remotes/origin/${ref}`,
      ]).pipe(
        Effect.tapError(() =>
          made === undefined || made === stashed
            ? Effect.void
            : Effect.flatMap(commitOf("refs/stash"), (top) =>
                // Another stash went on top since: this one is applied by its commit, and stays.
                Effect.ignore(
                  git([
                    "stash",
                    ...(top === made ? ["pop"] : ["apply"]),
                    "-q",
                    "--index",
                    ...(top === made ? [] : [made]),
                  ]),
                ),
              ),
        ),
      );
      yield* tracksBase;
    }).pipe(
      Effect.as(undefined),
      Effect.catch((error) =>
        Effect.as(
          Effect.logWarning("zerops working copy: left as it was", {
            host: repository.host,
            taskId,
            error: typeof error === "string" ? error : error.message,
          }),
          repository.host,
        ),
      ),
    );
  };

  /** The dev services' working copies, a lease's mount left to its thread. */
  const devServices = (repositories: ReadonlyArray<ZeropsRepository>) =>
    repositories.filter((repository) => !isLeaseRepository(repository));

  const hold = (taskId: string, base: WorkingCopyBase, held?: string) =>
    Effect.gen(function* () {
      const listed = yield* source.list;
      // Not in a Zerops container: no dev service, no working copy of its.
      if (listed._tag === "disabled") return { missed: [], unlisted: false };
      if (listed._tag === "unavailable") {
        yield* Effect.logWarning("zerops working copy: the working copies could not be listed", {
          reason: listed.reason,
        });
        return { missed: [], unlisted: true };
      }
      const missed = yield* Effect.forEach(
        devServices(listed.repositories),
        (repository) => hostOf(repository, taskId, base, held),
        { concurrency: "unbounded" },
      );
      return { missed: missed.filter((host) => host !== undefined), unlisted: false };
    });

  /** Whether the working copy holds work never delivered, or that git cannot read it. */
  const holdsUndelivered = (repository: ZeropsRepository, withNew: boolean) => {
    const git = (args: ReadonlyArray<string>) =>
      Effect.map(
        vcs.run({
          operation: "ZeropsWorkingCopy.undelivered",
          command: "git",
          args,
          cwd: repository.mountPath,
          timeoutMs: STEP_TIMEOUT_MS,
          outputMode: "error",
          allowNonZeroExit: true,
        }),
        (output) => ({ code: Number(output.exitCode), out: output.stdout.trim() }),
      );
    const read = (args: ReadonlyArray<string>) =>
      Effect.flatMap(git(args), ({ code, out }) =>
        code === 0 ? Effect.succeed(out) : Effect.fail({ message: `git ${args[0]}: exit ${code}` }),
      );
    return Effect.gen(function* () {
      const origin = yield* originOf(repository, "ZeropsWorkingCopy.undelivered");
      if (origin === undefined) return "nothing" as const;
      if (origin.code !== 0)
        return yield* Effect.fail({ message: `git remote: exit ${origin.code}` });
      const status = yield* read([
        "status",
        "--porcelain",
        "-z",
        withNew ? "--untracked-files=all" : "--untracked-files=no",
      ]);
      for (const entry of status.split("\0")) {
        if (entry === "") continue;
        if (!entry.startsWith("?? ")) return "work" as const;
        const path = entry.slice(3).split("/");
        if (path.includes(".env") || /^\.env(?:\..*)?\.local$/u.test(path.at(-1) ?? "")) continue;
        return "work" as const;
      }
      const unpushed = yield* read(["rev-list", "--count", "HEAD", "--not", "--remotes=origin"]);
      return unpushed === "0" ? ("nothing" as const) : ("work" as const);
    }).pipe(
      Effect.catch((error) =>
        Effect.as(
          Effect.logWarning("zerops working copy: could not read what it holds", {
            host: repository.host,
            error: error.message,
          }),
          "unread" as const,
        ),
      ),
    );
  };

  const undelivered = (startedClean: (host: string) => boolean) =>
    Effect.gen(function* () {
      const listed = yield* source.list;
      if (listed._tag !== "available") return { where: [], unread: [] };
      const held = yield* Effect.forEach(
        devServices(listed.repositories),
        (repository) =>
          Effect.map(holdsUndelivered(repository, startedClean(repository.host)), (holds) => ({
            host: repository.host,
            holds,
          })),
        { concurrency: "unbounded" },
      );
      const hosts = (as: "work" | "unread") =>
        held.filter(({ holds }) => holds === as).map(({ host }) => host);
      return { where: hosts("work"), unread: hosts("unread") };
    });

  return ZeropsWorkingCopy.of({ hold, undelivered });
});

export const layer = Layer.effect(ZeropsWorkingCopy, make);
