/**
 * CrewShell - the only way crew code reaches a dev service.
 *
 * Every crew git call, setup, check and app runs on the service that owns the
 * repository, over ssh, never against the sshfs mount and never through
 * `ChildProcessSpawner` or `vcs/**` (MG-2). A script runs with its cwd at the
 * repository's `remotePath`, so crew scripts name lanes relatively
 * (`.crew/<crew>-<handle>`) and never spell `/var/www`.
 *
 * - **Verified hosts only.** A host resolves to a repository whose project and
 *   service ids were verified; one mounted but not yet verified (every host
 *   after a restart) is observed first, as the git spawner does. The ids are
 *   re-checked in the same remote shell (`identityGuard`) before anything
 *   runs, so a reused hostname never receives a crew write.
 * - **Bounded.** The remote side runs under `timeout -k`, the local ssh under
 *   a slightly longer one; at most {@link MAX_CREW_SESSIONS_PER_HOST} crew
 *   sessions per host at a time, beside the git spawner's own pool.
 * - **Every git write carries the crew identity and Mate's durable-write
 *   settings** ({@link git}): identity per invocation with `-c`, never written
 *   to config (zcp `ops/git_identity.go`), and `core.fsync=objects,reference`
 *   with `core.fsyncMethod=fsync` (`vcs/GitVcsDriver.ts` `durableWrite`), so an
 *   unclean restart leaves no 0-byte ref. `LC_ALL=C` keeps git's refusals in
 *   the words `classifyLandingRefusal` reads; `core.quotePath=false` prints
 *   every path as it is on disk.
 *
 * @module CrewShell
 */
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";

import * as ProcessRunner from "../../processRunner.ts";
import {
  ZeropsRepositorySource,
  type ZeropsRepositories,
  type ZeropsRepository,
} from "../ZeropsRepositorySource.ts";
import { identityGuard, shellQuote, sshArguments } from "../ZeropsWorkspaceAccess.ts";
import {
  ZeropsWorkspaceObserver,
  type ZeropsWorkspaceObservation,
} from "../ZeropsWorkspaceObserver.ts";
import { laneDirectory, type CrewSeat } from "./crewLanes.ts";

/** Crew ssh sessions per host (ARCHITECTURE §2); the git spawner keeps its own 4. */
const MAX_CREW_SESSIONS_PER_HOST = 3;

/** Who every crew commit is by. */
export const CREW_GIT_IDENTITY = { name: "Zerops Mate Crew", email: "crew@zerops.io" } as const;

/** A shell fragment for a dev service; built only by {@link script} and {@link git}. */
export type CrewScript = string & { readonly CrewScript: unique symbol };

export const script = (text: string): CrewScript => text as CrewScript;

/** Where a git command runs: the integration tree (`remotePath`) or a seat's lane. */
export type GitAt = "integration" | { readonly lane: CrewSeat };

const GIT_CONFIG: ReadonlyArray<string> = [
  "-c",
  `user.name=${CREW_GIT_IDENTITY.name}`,
  "-c",
  `user.email=${CREW_GIT_IDENTITY.email}`,
  "-c",
  "core.fsync=objects,reference",
  "-c",
  "core.fsyncMethod=fsync",
  "-c",
  "core.quotePath=false",
];

/** A word passed to the shell unquoted: a variable the script set (`"$H"`). */
export interface ShellVariable {
  readonly variable: string;
}

/** `"$name"` inside a {@link git} line. */
export const shellVariable = (name: string): ShellVariable => ({ variable: name });

/** One quoted git command line with the crew identity and the durable-write settings. */
export const git = (at: GitAt, args: ReadonlyArray<string | ShellVariable>): CrewScript =>
  script(
    [
      "LC_ALL=C git",
      ...[...(at === "integration" ? [] : ["-C", laneDirectory(at.lane)]), ...GIT_CONFIG].map(
        shellQuote,
      ),
      ...args.map((arg) => (typeof arg === "string" ? shellQuote(arg) : `"$${arg.variable}"`)),
    ].join(" "),
  );

/**
 * The shell test that a seat's copy stands: its directory with its own link to git. A directory
 * without it is what an unfinished removal left, where git reads and writes the tree around it.
 */
export const laneStands = (seat: CrewSeat): string =>
  `[ -e ${shellQuote(`${laneDirectory(seat)}/.git`)} ]`;

/** Which untracked files a status names: the folders they stand in, each one, or none. */
type Untracked = "normal" | "all" | "no";

/** `git status` of a tree; it says itself which untracked files it names, whatever the repository's own config hides. */
export const statusOf = (at: GitAt, untracked: Untracked = "normal"): CrewScript =>
  git(at, ["status", "--porcelain", `--untracked-files=${untracked}`]);

/**
 * Reads into the script's variable `name` a mark of every file a tree holds beside its tip, the
 * ones git ignores included: the same mark later says that none came or went. Empty where git can't tell.
 */
export const readTreeMark = (name: string, at: GitAt): string =>
  `${name}=$(${git(at, ["status", "--porcelain", "--untracked-files=all", "--ignored=matching"])}) && ` +
  `${name}=$(printf '%s\\n' "$${name}" | ${git("integration", ["hash-object", "--stdin"])}) || ${name}=\n`;

/**
 * Reads a tree's status into the script's variable `name` and ends the script where git cannot
 * tell: what a tree holds is never taken from a read that failed.
 */
export const readStatus = (name: string, at: GitAt, untracked?: Untracked): string =>
  `${name}=$(${statusOf(at, untracked)}) || exit 1\n`;

/** Inherited git environment never steers a crew script. */
const PRELUDE =
  "unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES\n" +
  "export GIT_TERMINAL_PROMPT=0 GIT_NO_LAZY_FETCH=1\n";

/** Exit codes that are not the script's own. */
const SSH_TRANSPORT_EXIT_CODE = 255;
const IDENTITY_MISMATCH_EXIT_CODE = 126;
const WORKSPACE_MISSING_EXIT_CODE = 125;
const REMOTE_TIMEOUT_EXIT_CODE = 124;
const IDENTITY_MISMATCH_TEXT = "Mate remote workspace identity mismatch";
const WORKSPACE_MISSING_TEXT = "Mate crew workspace missing";

/**
 * Which run of a service's container a script is in: a deploy or a restart puts a new one under the
 * same service, so the ids of {@link identityGuard} can't tell them apart.
 */
const CONTAINER_MARK =
  '"$(cat /proc/sys/kernel/random/boot_id 2>/dev/null) $(sed \'s/^.*) //\' /proc/1/stat 2>/dev/null | cut -d " " -f 20)"';
const CONTAINER_REPLACED_EXIT_CODE = 123;
const CONTAINER_REPLACED_TEXT = "Mate crew container replaced";

/** The container every script on `host` must still run in ({@link CrewShellService.onOneContainer}). */
const OneContainer = Context.Reference<{ readonly host: string; readonly mark: string } | null>(
  "t3/zerops/crew/CrewShell/OneContainer",
  { defaultValue: () => null },
);

/** How long the local ssh outlives the remote `timeout`, so the remote one decides. */
const LOCAL_TIMEOUT_MARGIN = Duration.seconds(15);
const MARK_TIMEOUT = Duration.seconds(30);

export interface ShellResult {
  readonly stdout: string;
  readonly stderr: string;
  readonly code: number;
  /** The remote `timeout` stopped the script (exit 124). */
  readonly timedOut: boolean;
}

interface CrewShellRunOptions {
  readonly timeout: Duration.Input;
  readonly stdin?: string | undefined;
}

export class CrewShellError extends Schema.TaggedError<CrewShellError>()("CrewShellError", {
  host: Schema.String,
  reason: Schema.Literals([
    "unverified",
    "identity",
    "workspace",
    "replaced",
    "transport",
    "process",
  ]),
  detail: Schema.String,
}) {
  override get message(): string {
    return `Crew shell on '${this.host}' failed (${this.reason}): ${this.detail}`;
  }
}

/** A crew script that git refused in a way no outcome names. */
export class CrewGitError extends Schema.TaggedError<CrewGitError>()("CrewGitError", {
  host: Schema.String,
  operation: Schema.String,
  detail: Schema.String,
}) {
  override get message(): string {
    return `Crew ${this.operation} on '${this.host}' failed: ${this.detail}`;
  }
}

/**
 * The `key<TAB>value` lines crew scripts print, in order. A value runs to the
 * end of its line; a key may repeat (one `path` line per path).
 */
export const fields = (stdout: string): ReadonlyArray<readonly [string, string]> =>
  stdout
    .split("\n")
    .map((line) => {
      const tab = line.indexOf("\t");
      return tab === -1 ? undefined : ([line.slice(0, tab), line.slice(tab + 1)] as const);
    })
    .filter((entry) => entry !== undefined);

/** The first value of `key`, if any. */
export const field = (
  entries: ReadonlyArray<readonly [string, string]>,
  key: string,
): string | undefined => entries.find(([name]) => name === key)?.[1];

/** Every value of `key`, in order. */
export const fieldsOf = (
  entries: ReadonlyArray<readonly [string, string]>,
  key: string,
): ReadonlyArray<string> => entries.filter(([name]) => name === key).map(([, value]) => value);

/** Runs a crew script whose output is {@link fields}; a non-zero exit is a {@link CrewGitError}. */
export const runFields = (
  shell: CrewShellService,
  host: string,
  operation: string,
  body: string,
  timeout: Duration.Input,
  stdin?: string,
) =>
  shell.run(host, script(body), { timeout, stdin }).pipe(
    Effect.flatMap((result) =>
      result.code === 0
        ? Effect.succeed(fields(result.stdout))
        : Effect.fail(
            new CrewGitError({
              host,
              operation,
              detail: result.stderr.trim() || `exit ${result.code}`,
            }),
          ),
    ),
  );

export interface CrewShellService {
  readonly run: (
    host: string,
    script: CrewScript,
    options: CrewShellRunOptions,
  ) => Effect.Effect<ShellResult, CrewShellError>;
  /**
   * Runs `body` with every script it runs on `host` in the container that stands there now: once
   * another took its place, each is refused (`replaced`) in the shell that would have written.
   */
  readonly onOneContainer: <A, E, R>(
    host: string,
    body: Effect.Effect<A, E, R>,
  ) => Effect.Effect<A, E | CrewShellError, R>;
  /** The verified repository a host resolves to (`mountPath` for a stat through the mount). */
  readonly repository: (host: string) => Effect.Effect<ZeropsRepository, CrewShellError>;
}

export class CrewShell extends Context.Service<CrewShell, CrewShellService>()(
  "t3/zerops/crew/CrewShell",
) {}

export interface CrewShellOptions {
  readonly runner: ProcessRunner.ProcessRunner["Service"];
  /** Remembered bindings; a verified one is used as it is. */
  readonly known: Effect.Effect<ReadonlyArray<ZeropsRepository>>;
  /** A fresh read of the mounts, for a host no verified binding names. */
  readonly mounted: Effect.Effect<ZeropsRepositories>;
  /** Verifies a mounted host's identity and remembers it; a host it cannot verify is refused. */
  readonly observe: (repository: ZeropsRepository) => Effect.Effect<ZeropsWorkspaceObservation>;
}

export const makeCrewShell = (options: CrewShellOptions): CrewShellService => {
  const gates = new Map<string, Semaphore.Semaphore>();
  const gateFor = (host: string): Semaphore.Semaphore => {
    const existing = gates.get(host);
    if (existing !== undefined) return existing;
    const created = Semaphore.makeUnsafe(MAX_CREW_SESSIONS_PER_HOST);
    gates.set(host, created);
    return created;
  };

  const repository = (host: string) =>
    Effect.gen(function* () {
      const known = yield* options.known;
      const verified = known.find((entry) => entry.host === host && entry.identity !== undefined);
      if (verified !== undefined) return verified;
      const mounts = yield* options.mounted;
      const mounted =
        mounts._tag === "available"
          ? mounts.repositories.find((entry) => entry.host === host)
          : undefined;
      const seen = mounted === undefined ? undefined : yield* options.observe(mounted);
      if (seen?._tag === "available") return seen.repository;
      return yield* new CrewShellError({
        host,
        reason: "unverified",
        detail: seen?.reason ?? "it is not mounted",
      });
    });

  const run: CrewShellService["run"] = (host, body, runOptions) =>
    Effect.gen(function* () {
      const target = yield* repository(host);
      const identity = target.identity!;
      const held = yield* OneContainer;
      const seconds = Math.max(
        1,
        Math.ceil(Duration.toSeconds(Duration.fromInputUnsafe(runOptions.timeout))),
      );
      const remote =
        `${identityGuard(identity)}` +
        (held === null || held.host !== host
          ? ""
          : `[ ${CONTAINER_MARK} = ${shellQuote(held.mark)} ] || ` +
            `{ printf '%s\\n' '${CONTAINER_REPLACED_TEXT}' >&2; exit ${CONTAINER_REPLACED_EXIT_CODE}; }; `) +
        `cd ${shellQuote(target.remotePath)} 2>/dev/null || ` +
        `{ printf '%s\\n' '${WORKSPACE_MISSING_TEXT}' >&2; exit ${WORKSPACE_MISSING_EXIT_CODE}; }; ` +
        `exec timeout -k 5 ${seconds} sh -c ${shellQuote(PRELUDE + body)}`;
      const output = yield* Semaphore.withPermits(
        gateFor(host),
        1,
      )(
        options.runner.run({
          command: "ssh",
          args: sshArguments(host, remote),
          timeout: Duration.sum(Duration.seconds(seconds), LOCAL_TIMEOUT_MARGIN),
          ...(runOptions.stdin === undefined ? {} : { stdin: runOptions.stdin }),
        }),
      ).pipe(
        Effect.mapError(
          (cause) => new CrewShellError({ host, reason: "process", detail: cause.message }),
        ),
      );
      const code = output.code ?? -1;
      if (code === SSH_TRANSPORT_EXIT_CODE) {
        return yield* new CrewShellError({
          host,
          reason: "transport",
          detail: output.stderr.trim(),
        });
      }
      if (code === IDENTITY_MISMATCH_EXIT_CODE && output.stderr.includes(IDENTITY_MISMATCH_TEXT)) {
        return yield* new CrewShellError({
          host,
          reason: "identity",
          detail: IDENTITY_MISMATCH_TEXT,
        });
      }
      if (code === WORKSPACE_MISSING_EXIT_CODE && output.stderr.includes(WORKSPACE_MISSING_TEXT)) {
        return yield* new CrewShellError({
          host,
          reason: "workspace",
          detail: `${target.remotePath} is missing on the service`,
        });
      }
      if (
        code === CONTAINER_REPLACED_EXIT_CODE &&
        output.stderr.includes(CONTAINER_REPLACED_TEXT)
      ) {
        return yield* new CrewShellError({
          host,
          reason: "replaced",
          detail: "its container was replaced meanwhile",
        });
      }
      return {
        stdout: output.stdout,
        stderr: output.stderr,
        code,
        timedOut: code === REMOTE_TIMEOUT_EXIT_CODE,
      } satisfies ShellResult;
    });

  const onOneContainer: CrewShellService["onOneContainer"] = (host, body) =>
    Effect.gen(function* () {
      const read = yield* run(host, script(`printf '%s' ${CONTAINER_MARK}\n`), {
        timeout: MARK_TIMEOUT,
      });
      const mark = read.stdout;
      // A mark nobody can read holds nothing to compare.
      if (read.code !== 0 || mark.trim() === "") return yield* body;
      return yield* body.pipe(Effect.provideService(OneContainer, { host, mark }));
    });

  return { run, repository, onOneContainer };
};

export const layer = Layer.effect(
  CrewShell,
  Effect.gen(function* () {
    const runner = yield* ProcessRunner.ProcessRunner;
    const source = yield* ZeropsRepositorySource;
    const observer = yield* ZeropsWorkspaceObserver;
    return CrewShell.of(
      makeCrewShell({
        runner,
        known: source.known,
        mounted: source.refresh,
        observe: observer.observe,
      }),
    );
  }),
);
