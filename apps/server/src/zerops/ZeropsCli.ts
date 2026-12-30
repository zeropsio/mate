/**
 * The process seam between the mate server and the `zcp` binary.
 *
 * `mateStatus` / `mateUpdate` — `zcp mate status` / `zcp mate update`
 * (spec-mate.md §2.9); `mateConfigure` — `zcp mate configure`, zcp's steps
 * that need the Mate's key (`ZeropsMateConfigure`). The platform "agent signed in" flag is no longer
 * written by spawning `zcp` (the old `agent mark-oauth` call) — see
 * {@link ../ZeropsAgentFlag.ts}, which writes it directly through the
 * Zerops API with the Mate's own key.
 *
 * This module runs one attempt and reports what happened.
 */
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as PubSub from "effect/PubSub";
import * as Ref from "effect/Ref";
import type * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import {
  LeaseAlias,
  LeaseTaskRefusal,
  PositiveInt,
  IsoDateTime,
  TrimmedNonEmptyString,
  type LeaseReleaseResult,
  type LeaseTaskResult,
  type OriginAnsweredResult,
  type ValueDeclinedResult,
} from "@t3tools/contracts";
import { unquoteGitPath } from "@t3tools/shared/git";
import { InventoryLine } from "@t3tools/shared/mateLink";

import { ServerConfig } from "../config.ts";
import * as ProcessRunner from "../processRunner.ts";
import {
  parseMateStatusOutput,
  parseMateUpdateOutput,
  type MateStatusResult,
  type MateUpdateResult,
} from "./zeropsMateUpdateParse.ts";
import { zcpVersionText } from "./zcpVersion.ts";

/** The binary `zcp init` installs on every Zerops container. */
const ZCP_COMMAND = "zcp";
/** `mate status` reads the release source once; `--local` answers without a network call. */
const MATE_STATUS_TIMEOUT = Duration.seconds(15);
const MATE_STATUS_MAX_OUTPUT_BYTES = 64 * 1024;
/** `mate update` downloads a release and runs npm install — MD-13's staged-then-activated path. */
const MATE_UPDATE_TIMEOUT = Duration.minutes(5);
const MATE_UPDATE_MAX_OUTPUT_BYTES = 256 * 1024;
/** `mate configure` makes a few Zerops API calls (project variable sharing, the lease check). */
const MATE_CONFIGURE_TIMEOUT = Duration.minutes(2);
const MATE_CONFIGURE_MAX_OUTPUT_BYTES = 64 * 1024;
/** DP-39 reserves for up to 600 s and waits up to 20 s for warm work after answering. */
const LEASE_ACQUIRE_TIMEOUT = Duration.seconds(630);
export const ZCP_LEASE_ACQUIRE_SINCE = "9.271.0";
const ZCP_LEASE_TASK_SINCE = "9.304.0";
/** First zcp release with repeatable where aliases and release by an agent holding ID. */
const ZCP_CONVERSATION_LEASES_SINCE = "9.320.1";
/** First zcp release that releases the Mate's holding of a pool and branch without acquiring (DP-40). */
const ZCP_LEASE_RELEASE_IF_HELD_SINCE = "9.429.0";
/** First zcp releases that name what only a crew's copy holds: on a lease, on a dev service (DP-35). */
const ZCP_LEASE_HOLDS_SINCE = "9.795.0";
const ZCP_SERVICE_HOLDS_SINCE = "9.796.0";
/** A person waits on it at a removal's press. */
const LEASE_HOLDS_TIMEOUT = Duration.seconds(20);
/** It names each changed file: a copy with thousands of them still reads. */
const LEASE_HOLDS_MAX_OUTPUT_BYTES = 8 * 1024 * 1024;
/**
 * `lease release` reads each lease's container over ssh for unsaved work (starting a parked one
 * first). Both `lease release` and `lease task` have an end-to-end budget in zcp.
 */
const LEASE_CALL_TIMEOUT = Duration.minutes(3);
const LEASE_MAX_OUTPUT_BYTES = 256 * 1024;
/** `zcp ask` reads Zerops and HQ within 30 s of its own. */
const ASK_CALL_TIMEOUT = Duration.seconds(45);
/** W-5 includes the version check in this bound. */
const WHERE_TIMEOUT = Duration.seconds(5);
const WHERE_MAX_OUTPUT_BYTES = 8 * 1024;
const ZCP_WHERE_SINCE = "9.275.0";
/** zcp owns the 3 s deadline. Allow its last stdout line to arrive after hosts time out. */
const INVENTORY_TIMEOUT = Duration.seconds(4);
const INVENTORY_MAX_OUTPUT_BYTES = 256 * 1024;
/** zcp bounds its own read of the service at 4 s and says so on its one line. */
const NODE_HEAP_TIMEOUT = Duration.seconds(6);
const NODE_HEAP_MAX_OUTPUT_BYTES = 8 * 1024;
/** zcp reserved or released nothing. */
const LEASE_REFUSED_EXIT = 3;
/** An acquire's refusal of a pool with no free copy (DP-39). */
const LEASE_POOL_FULL = "LEASE_POOL_FULL";

/** `zcp version` prints one line and reads nothing. */
const VERSION_TIMEOUT = Duration.seconds(15);
const VERSION_MAX_OUTPUT_BYTES = 4 * 1024;

/** `zcp vX.Y.Z (…)`'s X.Y.Z; a dev build's `-N-g<sha>` reads as the release it was cut after. */
const versionOf = (stdout: string): ReadonlyArray<number> | undefined => {
  const match = /^zcp v?(\d+)\.(\d+)\.(\d+)/u.exec(stdout.trim());
  return match === null ? undefined : [Number(match[1]), Number(match[2]), Number(match[3])];
};

/** Whether `version` is at least `since`; an unreadable version is too old. */
const zcpAtLeast = (version: string | undefined, since: string): boolean => {
  const have = version === undefined ? undefined : versionOf(`zcp v${zcpVersionText(version)}`);
  const want = versionOf(`zcp v${zcpVersionText(since)}`);
  if (have === undefined || want === undefined) return false;
  for (let index = 0; index < want.length; index++) {
    if (have[index]! !== want[index]!) return have[index]! > want[index]!;
  }
  return true;
};

const Unsaved = Schema.Struct({
  files: Schema.Array(Schema.String),
  commits: Schema.Array(Schema.String),
});
const ReleasedLeases = Schema.Array(
  Schema.Struct({ lease: Schema.String, outcome: Schema.String }),
);
const LeaseReleaseAnswer = Schema.Union([
  Schema.Struct({ error: Schema.String }),
  Schema.Struct({ released: ReleasedLeases }),
  Schema.Struct({
    refused: Schema.Array(
      Schema.Struct({
        lease: Schema.String,
        unsaved: Schema.optionalKey(Unsaved),
        inUse: Schema.optionalKey(Schema.Struct({ sessions: Schema.Number })),
      }),
    ),
  }),
]);
const decodeLeaseReleaseAnswer = Schema.decodeUnknownOption(
  Schema.fromJsonString(LeaseReleaseAnswer),
);

const CopyReleaseRefusal = Schema.Struct({ lease: Schema.String, unsaved: Unsaved });
const decodeCopyReleaseAnswer = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Union([
      Schema.Struct({ error: Schema.String }),
      Schema.Struct({
        released: Schema.Array(
          Schema.Struct({
            lease: Schema.String,
            outcome: Schema.Literals(["kept-warm", "removed", "reset", "lost"]),
          }),
        ),
      }),
      Schema.Struct({ refused: Schema.NonEmptyArray(CopyReleaseRefusal) }),
    ]),
  ),
);

type CopyReleaseResult =
  | { readonly outcome: "released" | "ended" }
  | { readonly outcome: "refused"; readonly leases: ReadonlyArray<typeof CopyReleaseRefusal.Type> }
  | { readonly outcome: "failed"; readonly reason: string };

const LeaseAcquireAnswer = Schema.Union([
  Schema.Struct({
    lease: Schema.Struct({
      id: Schema.NonEmptyString,
      alias: LeaseAlias,
      pool: Schema.String,
      branch: Schema.String,
      repo: Schema.String,
      acquiredAt: Schema.String,
      containerHostname: Schema.String,
    }),
    reused: Schema.Boolean,
  }),
  Schema.Struct({
    refused: Schema.Struct({
      code: Schema.String,
      message: Schema.String,
      suggestion: Schema.String,
    }),
  }),
  Schema.Struct({ error: Schema.String }),
]);
const decodeLeaseAcquireAnswer = Schema.decodeUnknownOption(
  Schema.fromJsonString(LeaseAcquireAnswer),
);

const decodeLeaseTaskAnswer = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Union([
      Schema.Struct({
        leaseId: Schema.String,
        task: Schema.String,
        opened: Schema.optionalKey(
          Schema.Struct({ repo: Schema.NonEmptyString, number: PositiveInt }),
        ),
        error: Schema.optionalKey(Schema.String),
      }),
      Schema.Struct({ refused: Schema.Struct({ code: LeaseTaskRefusal }) }),
    ]),
  ),
);

const decodeHoldsAnswer = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Struct({ holds: Schema.Array(Schema.String) })),
);

/**
 * A file `lease holds` names, by its path in the copy's `folder`. zcp writes a new or changed file
 * after git's two status letters, a renamed one as `old -> new`, an ignored one bare. Git quotes each
 * name that holds a space, so the first arrow outside quotes is the rename's.
 */
const heldFile = (line: string, folder: string): string => {
  const at = line.indexOf(`${folder}/`);
  if (at !== 0 && at !== 3) return line;
  const named = line.slice(at + folder.length + 1);
  const renamed = at === 3 && /^[RC]|^.[RC]/u.test(line);
  return unquoteGitPath(renamed ? named.replace(/^(?:"(?:[^"\\]|\\.)*"|[^" ]+) -> /u, "") : named);
};

const decodeOriginAnsweredAnswer = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Union([
      Schema.Struct({ repo: Schema.String, url: Schema.String, ended: Schema.Boolean }),
      Schema.Struct({ refused: Schema.Struct({ code: Schema.String }) }),
      Schema.Struct({ error: Schema.String }),
    ]),
  ),
);

const decodeAskHeldAnswer = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      held: Schema.Boolean,
      leftEmpty: Schema.optionalKey(Schema.Boolean),
      recipe: Schema.optionalKey(Schema.Boolean),
    }),
  ),
);

const decodeAskDeclinedAnswer = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Union([
      Schema.Struct({ key: Schema.String, declined: Schema.Boolean }),
      Schema.Struct({ error: Schema.String, code: Schema.optionalKey(Schema.String) }),
    ]),
  ),
);

/**
 * Whether an asked value is there; `leftEmpty`, a person said it stays empty in that place;
 * `recipe`, not there yet and main's recipe gives it, so no person is asked.
 */
export type ValueHeld = boolean | "leftEmpty" | "recipe";

/** A value a card asks a person for: its key and where it goes, the Mate's own project for none named. */
export interface AskedValue {
  readonly key: string;
  /** One service's own vault; absent for the project's. */
  readonly service?: string;
  /** The stage's or production's project; absent for the Mate's own. */
  readonly environment?: string;
  /** It asks for a new value of a key that holds one: only one written since the ask is there. */
  readonly replace?: boolean;
}

const decodeWhereAnswer = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Union([
      Schema.Struct({ error: Schema.String }),
      Schema.Struct({ where: Schema.String, readAt: Schema.String, tookMs: Schema.Number }),
    ]),
  ),
);

const ZcpInventory = Schema.Struct({
  readAt: IsoDateTime,
  hosts: Schema.Array(Schema.Struct({ host: TrimmedNonEmptyString, answered: Schema.Boolean })),
  lines: Schema.Array(
    InventoryLine.mapFields(({ holder: _holder, writes: _writes, ...fields }) => ({
      ...fields,
      kind: Schema.Literals(["lease", "worktree", "branch"]),
    })),
  ),
});
export type ZcpInventory = typeof ZcpInventory.Type;
const decodeInventory = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Union([ZcpInventory, Schema.Struct({ error: Schema.String })])),
);

/** The heap limit a Node process gets in a service, and the RAM maximum it is a share of. */
export interface ServiceNodeHeap {
  readonly limitMb: number;
  readonly serviceGb: number;
}
const decodeNodeHeap = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Union([
      Schema.Struct({ maxRamGb: Schema.Number, heapMb: Schema.Number }),
      Schema.Struct({ error: Schema.String }),
    ]),
  ),
);

/** No answer to a release: the archive asks for it again (engine/ports.ts, `LeaseRelease`). */
interface ReleaseUnanswered {
  readonly outcome: "unanswered";
  readonly reason: string;
}

/** Withdrawal belongs to the conversation, before it invokes zcp. */
type CliReleaseResult =
  | Exclude<LeaseReleaseResult, { readonly outcome: "withdrawn" }>
  | ReleaseUnanswered;

type LeaseAcquireResult =
  | {
      readonly outcome: "acquired";
      readonly alias: string;
      readonly leaseId: string;
      /** The container's private hostname, `node-id-<n>.runtime.<pool>.zerops`. */
      readonly container: string;
    }
  /** `full`: the pool has no free copy (zcp's `LEASE_POOL_FULL`); an older zcp never says it. */
  | { readonly outcome: "refused"; readonly detail: string; readonly full?: true }
  | { readonly outcome: "failed"; readonly detail: string };

/** zcp's answer: the last line of its stdout that reads as one, past any notice printed before. */
const lastAnswer = <A>(stdout: string, decode: (line: string) => Option.Option<A>) => {
  const lines = stdout.split("\n");
  for (let index = lines.length - 1; index >= 0; index--) {
    const answer = decode(lines[index]!.trim());
    if (Option.isSome(answer)) return answer;
  }
  return Option.none<A>();
};

/** A release not made in words the server chose: what zcp wrote beside its answer is never kept. */
const releaseFailed = (reason: string) => ({ outcome: "failed", reason }) as const;
/** A release zcp gave no answer to, so asking again may still make it. */
const unanswered = (reason: string): ReleaseUnanswered => ({ outcome: "unanswered", reason });
const TOO_OLD = releaseFailed("this zcp can't release yet");
const NOT_INSTALLED = releaseFailed("zcp is not installed here");
const VERSION_UNREAD = "Mate cannot read zcp's version now. Try again.";
const NOTHING_TO_READ = "zcp gave no answer to read";

/**
 * `zcp` is not installed — this is not a Zerops environment. Distinct from
 * {@link ZeropsCliFailed} on purpose: absence switches the feed off for good,
 * whereas a failure is retried. Conflating them would either spam a non-Zerops
 * user with errors or make a transient auth blip permanent.
 */
export class ZeropsCliNotFound extends Schema.TaggedError<ZeropsCliNotFound>()(
  "ZeropsCliNotFound",
  { command: Schema.String },
) {
  override get message(): string {
    return `The ${this.command} binary is not available`;
  }
}

/** `zcp` ran and did not answer usefully — a non-zero exit, or output we cannot read. */
export class ZeropsCliFailed extends Schema.TaggedError<ZeropsCliFailed>()("ZeropsCliFailed", {
  command: Schema.String,
  reason: Schema.String,
}) {
  override get message(): string {
    return `${this.command} failed: ${this.reason}`;
  }
}

/** `zcp mate update` ran past its time: the update may still be under way, unlike a failure. */
export class ZeropsCliTimedOut extends Schema.TaggedError<ZeropsCliTimedOut>()(
  "ZeropsCliTimedOut",
  { command: Schema.String, reason: Schema.String },
) {
  override get message(): string {
    return `${this.command} failed: ${this.reason}`;
  }
}

export type ZeropsCliError = ZeropsCliNotFound | ZeropsCliFailed;

export type GitFetchResult =
  | { readonly outcome: "fetched" }
  | { readonly outcome: "refused"; readonly detail: string };

export type GitPushResult =
  | { readonly outcome: "pushed" }
  /** The branch moved past what the copy's commit builds on. */
  | { readonly outcome: "not-fast-forward" }
  | { readonly outcome: "refused"; readonly detail: string };

export interface ZeropsCliOptions {
  readonly command: string;
  /** Arguments before the subcommand. Empty for the real binary. */
  readonly baseArgs: ReadonlyArray<string>;
  /** Where zcp resolves its project credentials from — `/var/www` in the container. */
  readonly cwd: string;
  /** How long `lease release` is waited on; {@link LEASE_CALL_TIMEOUT} unless a test says. */
  readonly leaseReleaseTimeout?: Duration.Input;
}

export class ZeropsCli extends Context.Service<
  ZeropsCli,
  {
    /**
     * Runs `zcp mate status --json` (spec-mate.md §2.9): the one place that
     * compares an installed mate with the stable manifest. Never installs.
     * Tolerates an `error` field in the answer — a degraded-but-successful
     * result, not a failure of this call.
     */
    readonly mateStatus: (options?: {
      /**
       * Appends `--local`: answers from zcp's last read of the release source
       * without a network call. Without it every status reads the source.
       */
      readonly local?: boolean;
    }) => Effect.Effect<MateStatusResult, ZeropsCliError>;
    /**
     * Runs `zcp mate update --json` (spec-mate.md §2.9 MU-2). Its JSON is
     * returned even on a non-zero exit — a failed update is a successful
     * call to this method, never a {@link ZeropsCliFailed}.
     */
    readonly mateUpdate: () => Effect.Effect<MateUpdateResult, ZeropsCliError | ZeropsCliTimedOut>;
    /**
     * Runs `zcp mate configure`: zcp's steps that need the Mate's key, safe to run again. Fails
     * with zcp's first diagnostic line on a non-zero exit, an older zcp's usage line included.
     */
    readonly mateConfigure: Effect.Effect<void, ZeropsCliError>;
    /** The work's current state, read by zcp for the agent at a run's start (W-5). */
    readonly where: (leases: ReadonlyArray<string>) => Effect.Effect<string | null>;
    /** Copies and branches as zcp read them. Call only with the installed zcp's inventory capability. */
    readonly inventory: Effect.Effect<ZcpInventory | undefined>;
    /**
     * The heap a Node process gets in `host`, a service or a lease alias: zcp's measure, the one its
     * `zcp run` gives. `null` where zcp did not say it, an older zcp included.
     */
    readonly nodeHeap: (host: string) => Effect.Effect<ServiceNodeHeap | null>;
    /** A lease answer consumed here or by the provider tool result reader. */
    readonly leaseAnswers: Stream.Stream<void>;
    /**
     * A lease answer read outside this service: the agent's own `zerops_lease` call or a lease list
     * that moved. Like a release here, it may leave a pool a free copy (`roomMayBeMade`).
     */
    readonly noteLeaseAnswer: Effect.Effect<void>;
    /**
     * A pool may have a free copy: a release answered, or `noteLeaseAnswer`. Never an acquire, so a
     * writer that asks again on it and is refused asks no more until a copy is given back.
     */
    readonly roomMayBeMade: Stream.Stream<void>;
    /** DP-39: acquire or reuse the pool's default repository on this branch without a session. */
    readonly leaseAcquire: (input: {
      readonly pool: string;
      readonly branch: string;
    }) => Effect.Effect<LeaseAcquireResult>;
    /**
     * Tells zcp the person kept `url` in Mate for `repo` outside GitHub (The origin tell), so it
     * ends its open ask of that address.
     */
    readonly originAnswered: (input: {
      readonly repo: string;
      readonly url: string;
    }) => Effect.Effect<OriginAnsweredResult>;
    /**
     * Whether the value a card asks for is there now; `null` where zcp did not say, an older zcp
     * included: never taken for a value that is missing or there.
     */
    readonly askHeld: (value: AskedValue) => Effect.Effect<ValueHeld | null>;
    /**
     * Tells zcp the person declined a value on the card opened at `at` (ms), in the project
     * `environment` names, or without it the Mate's own.
     */
    readonly askDeclined: (input: {
      readonly key: string;
      readonly service?: string;
      readonly environment?: string;
      readonly at: number;
    }) => Effect.Effect<ValueDeclinedResult>;
    /** Tells zcp the task of one lease holding, which zcp keeps until release. */
    readonly leaseTask: (input: {
      readonly leaseId: string;
      readonly taskId: string;
    }) => Effect.Effect<LeaseTaskResult>;
    /** Brings an open change's branch into a leased copy's objects (MA-6 `git <alias> fetch`). */
    readonly gitFetch: (input: {
      readonly alias: string;
      readonly branch: string;
    }) => Effect.Effect<GitFetchResult>;
    /**
     * Brings every branch of the origin into a copy's remote-tracking refs (MA-6 `git <alias>
     * fetch`): a branch a relayed push made has none there, so its commits would read as held by
     * no branch.
     */
    readonly gitFetchBranches: (input: { readonly alias: string }) => Effect.Effect<GitFetchResult>;
    /**
     * Brings file contents a leased copy's blobless clone lacks into its objects, all in one call
     * (MA-6 `git <alias> fetch origin --stdin`, the object ids on stdin).
     */
    readonly gitFetchContents: (input: {
      readonly alias: string;
      readonly objects: ReadonlyArray<string>;
    }) => Effect.Effect<GitFetchResult>;
    /** Puts a leased copy's commit on an open change's branch, as a fast-forward only (MA-6). */
    readonly gitPush: (input: {
      readonly alias: string;
      readonly commit: string;
      readonly branch: string;
    }) => Effect.Effect<GitPushResult>;
    /** DP-40: release one writer's holding, including its record after platform loss. */
    readonly leaseReleaseCopy: (input: {
      readonly leaseId: string;
    }) => Effect.Effect<CopyReleaseResult>;
    /** A crew seat's holding whose id the crew never recorded, released by its pool and branch; never acquires. */
    readonly leaseReleaseHeld: (input: {
      readonly pool: string;
      readonly branch: string;
    }) => Effect.Effect<CopyReleaseResult>;
    /**
     * DP-35: the files only one crew copy's folder holds, git-ignored ones included, each by its
     * path in the folder; `path`, the folder's absolute path on `host`, a lease's alias or a dev service. `unread`, an older zcp's answer
     * too: nobody knows what it holds, never that it holds nothing.
     */
    readonly leaseHolds: (input: {
      readonly host: string;
      readonly leased: boolean;
      readonly path: string;
    }) => Effect.Effect<
      | { readonly outcome: "holds"; readonly files: ReadonlyArray<string> }
      | { readonly outcome: "unread"; readonly reason: string }
    >;
    /** Release the archive's exact holding, with zcp's refusal or failure kept as a result. */
    readonly leaseRelease: (input: { readonly leaseId: string }) => Effect.Effect<CliReleaseResult>;
  }
>()("t3/zerops/ZeropsCli") {}

const isFileNotFound = (cause: unknown): boolean => {
  if (cause instanceof Error && "code" in cause && cause.code === "ENOENT") {
    return true;
  }
  return typeof cause === "string" && cause.includes("ENOENT");
};

/** A spawn that failed because the binary is absent, versus any other spawn failure. */
const spawnErrorToCliError = (command: string, cause: unknown): ZeropsCliError =>
  isFileNotFound(cause) || isFileNotFound((cause as { cause?: unknown })?.cause)
    ? new ZeropsCliNotFound({ command })
    : new ZeropsCliFailed({ command, reason: String(cause) });

type WhereFailure = "error" | "timeout" | "missing" | "unreadable";

const processFailure = (command: string, cause: ProcessRunner.ProcessRunError): WhereFailure =>
  cause._tag === "ProcessTimeoutError"
    ? "timeout"
    : cause._tag === "ProcessSpawnError" &&
        spawnErrorToCliError(command, cause.cause)._tag === "ZeropsCliNotFound"
      ? "missing"
      : cause._tag === "ProcessOutputLimitError"
        ? "unreadable"
        : "error";

/** The first line of stderr, which is where a failed `zcp` subcommand puts its diagnostic. */
const firstDiagnosticLine = (stderr: string, fallback: string): string => {
  const line = stderr.split("\n").find((entry) => entry.trim().length > 0);
  return line === undefined ? fallback : line.trim();
};

/** Git's own words for a push its branch moved past: the copy knows of the newer head, or not. */
const NOT_FAST_FORWARD = /^ ! \[rejected\].*\((?:non-fast-forward|fetch first)\)$/mu;

/** What refused a copy's Git, in the remote's or zcp's own words rather than Git's frame around them. */
const copyGitRefusal = (said: string): string => {
  const lines = said
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !/^(?:To |hint:|error: failed to push some refs)/u.test(line));
  const remote = lines.flatMap((line) => /^remote: *(.+)$/u.exec(line)?.[1] ?? []);
  if (remote.length > 0) return remote.join(" ");
  const rejected = lines.flatMap((line) => /^! \[.*\((.+)\)$/u.exec(line)?.[1] ?? [])[0];
  return rejected ?? lines[0] ?? "zcp gave no reason.";
};

export const make = (options: ZeropsCliOptions) =>
  Effect.gen(function* () {
    const processRunner = yield* ProcessRunner.ProcessRunner;
    const { command, baseArgs, cwd } = options;

    const mateStatus = (options?: {
      readonly local?: boolean;
    }): Effect.Effect<MateStatusResult, ZeropsCliError> =>
      processRunner
        .run({
          command,
          args: [...baseArgs, "mate", "status", "--json", ...(options?.local ? ["--local"] : [])],
          cwd,
          timeout: MATE_STATUS_TIMEOUT,
          maxOutputBytes: MATE_STATUS_MAX_OUTPUT_BYTES,
          outputMode: "truncate",
        })
        .pipe(
          Effect.mapError((cause): ZeropsCliError =>
            cause._tag === "ProcessSpawnError"
              ? spawnErrorToCliError(command, cause.cause)
              : new ZeropsCliFailed({ command, reason: cause.message }),
          ),
          Effect.flatMap((result) => {
            if (result.code !== 0) {
              return Effect.fail(
                new ZeropsCliFailed({
                  command,
                  reason: firstDiagnosticLine(result.stderr, `mate status exited ${result.code}`),
                }),
              );
            }
            const parsed = parseMateStatusOutput(result.stdout);
            return parsed === undefined
              ? Effect.fail(
                  new ZeropsCliFailed({
                    command,
                    reason: firstDiagnosticLine(
                      result.stderr,
                      "mate status did not print a result document",
                    ),
                  }),
                )
              : Effect.succeed(parsed);
          }),
        );

    // A failed `mate update` is a successful call to this method (spec-mate.md
    // §2.9 MU-2): the exit code is read only to help pick the diagnostic when
    // there is no parseable JSON at all, never to fail the Effect on its own.
    /** One `zcp mate update` run with these arguments; its exit code is read by the caller. */
    const runMateUpdate = (args: ReadonlyArray<string>) =>
      processRunner
        .run({
          command,
          args: [...baseArgs, "mate", "update", ...args],
          cwd,
          timeout: MATE_UPDATE_TIMEOUT,
          maxOutputBytes: MATE_UPDATE_MAX_OUTPUT_BYTES,
          outputMode: "truncate",
        })
        .pipe(
          Effect.mapError((cause): ZeropsCliError | ZeropsCliTimedOut =>
            cause._tag === "ProcessSpawnError"
              ? spawnErrorToCliError(command, cause.cause)
              : cause._tag === "ProcessTimeoutError"
                ? new ZeropsCliTimedOut({ command, reason: cause.message })
                : new ZeropsCliFailed({ command, reason: cause.message }),
          ),
        );

    const mateUpdate = (): Effect.Effect<MateUpdateResult, ZeropsCliError | ZeropsCliTimedOut> =>
      runMateUpdate(["--json"]).pipe(
        Effect.flatMap((result) => {
          const parsed = parseMateUpdateOutput(result.stdout);
          return parsed === undefined
            ? Effect.fail(
                new ZeropsCliFailed({
                  command,
                  reason: firstDiagnosticLine(
                    result.stderr,
                    `mate update did not print a result document (exited ${result.code})`,
                  ),
                }),
              )
            : Effect.succeed(parsed);
        }),
      );

    const mateConfigure: Effect.Effect<void, ZeropsCliError> = processRunner
      .run({
        command,
        args: [...baseArgs, "mate", "configure"],
        cwd,
        stdin: "",
        timeout: MATE_CONFIGURE_TIMEOUT,
        maxOutputBytes: MATE_CONFIGURE_MAX_OUTPUT_BYTES,
        outputMode: "truncate",
      })
      .pipe(
        Effect.mapError((cause): ZeropsCliError =>
          cause._tag === "ProcessSpawnError"
            ? spawnErrorToCliError(command, cause.cause)
            : new ZeropsCliFailed({ command, reason: cause.message }),
        ),
        Effect.flatMap((result) =>
          result.code === 0
            ? Effect.void
            : Effect.fail(
                new ZeropsCliFailed({
                  command,
                  reason: firstDiagnosticLine(
                    result.stderr,
                    `mate configure exited ${result.code}`,
                  ),
                }),
              ),
        ),
      );

    // `zcp version`: its `X.Y.Z` (a dev build's prefix), or none if it cannot be read.
    const readVersion: Effect.Effect<string | undefined, WhereFailure> = processRunner
      .run({
        command,
        args: [...baseArgs, "version"],
        cwd,
        stdin: "",
        timeout: VERSION_TIMEOUT,
        maxOutputBytes: VERSION_MAX_OUTPUT_BYTES,
        outputMode: "truncate",
      })
      .pipe(
        Effect.mapError((cause) => processFailure(command, cause)),
        Effect.map((result) =>
          result.code === 0 ? versionOf(result.stdout)?.join(".") : undefined,
        ),
      );

    // zcp updates in place: remember a supported verb, and recheck an older binary next time.
    const supports = (since: string, version = readVersion) => {
      let supported = false;
      return Effect.suspend(() =>
        supported
          ? Effect.succeed(true)
          : Effect.map(version, (installed) => {
              supported = zcpAtLeast(installed, since);
              return supported;
            }),
      );
    };
    const readableVersion = readVersion.pipe(
      Effect.flatMap((read) =>
        read === undefined ? Effect.fail("unreadable" as const) : Effect.succeed(read),
      ),
    );
    // A version that cannot be read is not an old zcp: its refusal says so (VERSION_UNREAD).
    const ableToRelease = supports(ZCP_CONVERSATION_LEASES_SINCE, readableVersion);
    const ableToAcquire = supports(ZCP_LEASE_ACQUIRE_SINCE, readableVersion);
    const ableToTellTask = supports(ZCP_LEASE_TASK_SINCE, readableVersion);
    const ableToReadWhere = supports(ZCP_WHERE_SINCE, readableVersion);
    const ableToReadManyLeases = supports(ZCP_CONVERSATION_LEASES_SINCE, readableVersion);
    const ableToReleaseHeld = supports(ZCP_LEASE_RELEASE_IF_HELD_SINCE, readableVersion);
    const ableToReadLeaseHolds = supports(ZCP_LEASE_HOLDS_SINCE, readableVersion);
    const ableToReadServiceHolds = supports(ZCP_SERVICE_HOLDS_SINCE, readableVersion);

    const where: ZeropsCli["Service"]["where"] = (leases) =>
      Effect.gen(function* () {
        const read = Effect.gen(function* () {
          const supported = yield* (
            leases.length > 1 ? ableToReadManyLeases : ableToReadWhere
          ).pipe(Effect.result);
          if (supported._tag === "Failure")
            return { outcome: "none", reason: supported.failure } as const;
          if (!supported.success) return { outcome: "none", reason: "older zcp" } as const;
          const result = yield* processRunner
            .run({
              command,
              args: [
                ...baseArgs,
                "where",
                ...leases.flatMap((alias) => ["--lease", alias]),
                "--json",
              ],
              cwd,
              stdin: "",
              timeout: WHERE_TIMEOUT,
              maxOutputBytes: WHERE_MAX_OUTPUT_BYTES,
              outputMode: "error",
            })
            .pipe(Effect.result);
          if (result._tag === "Failure")
            return { outcome: "none", reason: processFailure(command, result.failure) } as const;
          const { code, stdout } = result.success;
          const answer = Option.getOrUndefined(lastAnswer(stdout, decodeWhereAnswer));
          if (answer && "error" in answer) return { outcome: "none", reason: "error" } as const;
          if (code !== 0) return { outcome: "none", reason: `exit ${code}` } as const;
          if (!answer || !("where" in answer))
            return { outcome: "none", reason: "unreadable" } as const;
          return answer.where.length === 0
            ? ({ outcome: "empty", tookMs: answer.tookMs } as const)
            : ({ outcome: "text", text: answer.where, tookMs: answer.tookMs } as const);
        });
        const [elapsed, result] = yield* read.pipe(
          Effect.timeoutOption(WHERE_TIMEOUT),
          Effect.timed,
        );
        const answer = Option.getOrElse(
          result,
          () => ({ outcome: "none", reason: "timeout" }) as const,
        );
        yield* Effect.logInfo("zcp where", {
          outcome: answer.outcome,
          ...(answer.outcome === "none" ? { reason: answer.reason } : { tookMs: answer.tookMs }),
          elapsedMs: Duration.toMillis(elapsed),
          bytes: answer.outcome === "text" ? Buffer.byteLength(answer.text, "utf8") : 0,
        });
        return answer.outcome === "text" ? answer.text : null;
      });

    const inventory: ZeropsCli["Service"]["inventory"] = Effect.gen(function* () {
      const result = yield* processRunner
        .run({
          command,
          args: [...baseArgs, "inventory", "--json"],
          cwd,
          stdin: "",
          timeout: INVENTORY_TIMEOUT,
          maxOutputBytes: INVENTORY_MAX_OUTPUT_BYTES,
          outputMode: "error",
        })
        .pipe(Effect.result);
      if (result._tag === "Failure") {
        yield* Effect.logWarning("zcp inventory did not answer", {
          reason: processFailure(command, result.failure),
        });
        return undefined;
      }
      const { code, stdout } = result.success;
      // zcp answers a failed read with its reason on the last line and exit 1.
      const answer = decodeInventory(stdout.trimEnd().split("\n").at(-1) ?? "");
      if (code !== 0 || Option.isNone(answer) || "error" in answer.value) {
        yield* Effect.logWarning("zcp inventory gave no observation", {
          code,
          ...(Option.isSome(answer) && "error" in answer.value
            ? { error: answer.value.error }
            : {}),
        });
        return undefined;
      }
      return answer.value;
    });

    const nodeHeap: ZeropsCli["Service"]["nodeHeap"] = (host) =>
      Effect.gen(function* () {
        const result = yield* processRunner
          .run({
            command,
            args: [...baseArgs, "node-heap", host],
            cwd,
            stdin: "",
            timeout: NODE_HEAP_TIMEOUT,
            maxOutputBytes: NODE_HEAP_MAX_OUTPUT_BYTES,
            outputMode: "error",
          })
          .pipe(Effect.result);
        const answer =
          result._tag === "Failure"
            ? Option.none()
            : decodeNodeHeap(result.success.stdout.trimEnd().split("\n").at(-1) ?? "");
        if (Option.isSome(answer) && "heapMb" in answer.value && answer.value.heapMb > 0) {
          return { limitMb: answer.value.heapMb, serviceGb: answer.value.maxRamGb };
        }
        yield* Effect.logWarning("zcp node-heap gave no heap", {
          host,
          reason:
            result._tag === "Failure"
              ? processFailure(command, result.failure)
              : Option.isSome(answer) && "error" in answer.value
                ? answer.value.error
                : `exit ${result.success.code}`,
        });
        return null;
      });

    const leaseAnswers = yield* PubSub.unbounded<void>();
    const room = yield* PubSub.unbounded<void>();
    /** How often `room` was published: an acquire reads whether a copy was given back meanwhile. */
    const roomCount = yield* Ref.make(0);
    const leaseAnswered = PubSub.publish(leaseAnswers, undefined).pipe(Effect.asVoid);
    const noteLeaseAnswer = leaseAnswered.pipe(
      Effect.andThen(Ref.update(roomCount, (n) => n + 1)),
      Effect.andThen(PubSub.publish(room, undefined)),
      Effect.asVoid,
    );
    const leaseAcquire: ZeropsCli["Service"]["leaseAcquire"] = ({ pool, branch }) =>
      Effect.gen(function* (): Effect.fn.Return<LeaseAcquireResult> {
        const acquiring = yield* Effect.result(ableToAcquire);
        if (acquiring._tag === "Failure") return { outcome: "refused", detail: VERSION_UNREAD };
        if (!acquiring.success)
          return {
            outcome: "refused",
            detail: `A writer on a pool needs zcp ${ZCP_LEASE_ACQUIRE_SINCE} or later.`,
          };
        for (;;) {
          const before = yield* Ref.get(roomCount);
          const answer = yield* acquireOnce(pool, branch);
          // A copy given back while zcp answered is told to no waiting writer, as this one was still
          // asking: it asks once more. It repeats only while a release lands during that very call.
          if (answer.outcome !== "refused" || answer.full !== true) return answer;
          if ((yield* Ref.get(roomCount)) === before) return answer;
        }
      });
    const acquireOnce = (pool: string, branch: string) =>
      Effect.gen(function* (): Effect.fn.Return<LeaseAcquireResult> {
        const result = yield* processRunner
          .run({
            command,
            args: [...baseArgs, "lease", "acquire", "--pool", pool, "--branch", branch, "--json"],
            cwd,
            stdin: "",
            timeout: LEASE_ACQUIRE_TIMEOUT,
            maxOutputBytes: LEASE_MAX_OUTPUT_BYTES,
            outputMode: "truncate",
          })
          .pipe(Effect.result);
        if (result._tag === "Failure") return { outcome: "failed", detail: result.failure.message };
        const { stdout, code, stderr } = result.success;
        const read = Option.getOrUndefined(lastAnswer(stdout, decodeLeaseAcquireAnswer));
        if (read !== undefined) yield* leaseAnswered;
        if (
          code === 0 &&
          read &&
          "lease" in read &&
          read.lease.pool === pool &&
          read.lease.alias.startsWith(`${pool}-`) &&
          read.lease.branch === branch
        ) {
          return {
            outcome: "acquired",
            alias: read.lease.alias,
            leaseId: read.lease.id,
            container: read.lease.containerHostname,
          };
        }
        if (code === LEASE_REFUSED_EXIT && read && "refused" in read) {
          return {
            outcome: "refused",
            detail: [read.refused.message, read.refused.suggestion].filter(Boolean).join(" "),
            ...(read.refused.code === LEASE_POOL_FULL ? { full: true as const } : {}),
          };
        }
        return {
          outcome: "failed",
          detail:
            read && "error" in read
              ? read.error
              : firstDiagnosticLine(stderr, "zcp gave no acquire answer to read"),
        };
      });

    const copyGit = (args: ReadonlyArray<string>, stdin = "") =>
      processRunner
        .run({
          command,
          args,
          cwd,
          stdin,
          timeout: LEASE_CALL_TIMEOUT,
          maxOutputBytes: LEASE_MAX_OUTPUT_BYTES,
          outputMode: "truncate",
        })
        .pipe(Effect.result);

    const fetched = (
      result: Result.Result<ProcessRunner.ProcessRunOutput, ProcessRunner.ProcessRunError>,
    ): GitFetchResult =>
      result._tag === "Failure"
        ? { outcome: "refused", detail: result.failure.message }
        : result.success.code === 0
          ? { outcome: "fetched" }
          : {
              outcome: "refused",
              detail: copyGitRefusal(`${result.success.stderr}\n${result.success.stdout}`),
            };

    const gitFetch: ZeropsCli["Service"]["gitFetch"] = ({ alias, branch }) =>
      Effect.map(
        copyGit([...baseArgs, "git", alias, "fetch", "origin", `refs/heads/${branch}`]),
        fetched,
      );

    const gitFetchBranches: ZeropsCli["Service"]["gitFetchBranches"] = ({ alias }) =>
      Effect.map(
        copyGit([
          ...baseArgs,
          "git",
          alias,
          "fetch",
          "--no-tags",
          "origin",
          "+refs/heads/*:refs/remotes/origin/*",
        ]),
        fetched,
      );

    const gitFetchContents: ZeropsCli["Service"]["gitFetchContents"] = ({ alias, objects }) =>
      Effect.map(
        copyGit(
          [...baseArgs, "git", alias, "fetch", "origin", "--stdin"],
          `${objects.join("\n")}\n`,
        ),
        fetched,
      );

    const gitPush: ZeropsCli["Service"]["gitPush"] = ({ alias, commit, branch }) =>
      Effect.map(
        copyGit([...baseArgs, "git", alias, "push", "origin", `${commit}:refs/heads/${branch}`]),
        (result): GitPushResult => {
          if (result._tag === "Failure")
            return { outcome: "refused", detail: result.failure.message };
          if (result.success.code === 0) return { outcome: "pushed" };
          const said = `${result.success.stderr}\n${result.success.stdout}`;
          return NOT_FAST_FORWARD.test(said)
            ? { outcome: "not-fast-forward" }
            : { outcome: "refused", detail: copyGitRefusal(said) };
        },
      );

    const leaseTask: ZeropsCli["Service"]["leaseTask"] = ({ leaseId, taskId }) =>
      Effect.gen(function* (): Effect.fn.Return<LeaseTaskResult> {
        const supported = yield* ableToTellTask.pipe(Effect.result);
        if (supported._tag === "Failure")
          return { outcome: "unreachable", reason: "zcp did not answer its version" };
        if (!supported.success) return { outcome: "failed", reason: "zcp too old" };

        const result = yield* processRunner
          .run({
            command,
            args: [...baseArgs, "lease", "task", "--lease-id", leaseId, "--task", taskId, "--json"],
            cwd,
            stdin: "",
            timeout: LEASE_CALL_TIMEOUT,
            maxOutputBytes: LEASE_MAX_OUTPUT_BYTES,
            outputMode: "error",
          })
          .pipe(Effect.result);
        if (result._tag === "Failure")
          return { outcome: "unreachable", reason: "zcp did not answer the lease task tell" };

        const { stdout, code } = result.success;
        const answer = Option.getOrUndefined(lastAnswer(stdout, decodeLeaseTaskAnswer));
        if (code === LEASE_REFUSED_EXIT) {
          return answer && "refused" in answer
            ? { outcome: "refused", code: answer.refused.code }
            : { outcome: "failed", reason: "zcp refused the lease task tell" };
        }
        if (
          code === 0 &&
          answer &&
          "leaseId" in answer &&
          answer.leaseId === leaseId &&
          answer.task === taskId
        ) {
          // zcp can save the task and still fail to confirm an earlier Draft's open with HQ.
          if (answer.error !== undefined) return { outcome: "told", openUnconfirmed: true };
          return answer.opened === undefined
            ? { outcome: "told" }
            : { outcome: "told", opened: answer.opened };
        }
        return { outcome: "unreachable", reason: "zcp did not confirm the lease task tell" };
      });

    /** One `zcp ask` verb; zcp reads Zerops and HQ within its own 30 s. */
    const ask = (args: ReadonlyArray<string>) =>
      processRunner
        .run({
          command,
          args: [...args, "--json"],
          cwd,
          stdin: "",
          timeout: ASK_CALL_TIMEOUT,
          maxOutputBytes: LEASE_MAX_OUTPUT_BYTES,
          outputMode: "error",
        })
        .pipe(Effect.result);

    const askHeld: ZeropsCli["Service"]["askHeld"] = (value) =>
      Effect.map(
        ask([
          ...baseArgs,
          "ask",
          "held",
          "--key",
          value.key,
          ...(value.service === undefined ? [] : ["--service", value.service]),
          ...(value.environment === undefined ? [] : ["--environment", value.environment]),
          ...(value.replace === true ? ["--replace"] : []),
        ]),
        (result) => {
          if (result._tag === "Failure" || result.success.code !== 0) return null;
          const answer = lastAnswer(result.success.stdout, decodeAskHeldAnswer);
          if (Option.isNone(answer)) return null;
          const { held, leftEmpty, recipe } = answer.value;
          if (held) return leftEmpty === true ? "leftEmpty" : true;
          return recipe === true ? "recipe" : false;
        },
      );

    const askDeclined: ZeropsCli["Service"]["askDeclined"] = ({ key, service, environment, at }) =>
      Effect.map(
        ask([
          ...baseArgs,
          "ask",
          "declined",
          "--key",
          key,
          ...(service === undefined ? [] : ["--service", service]),
          ...(environment === undefined ? [] : ["--environment", environment]),
          "--at",
          DateTime.formatIso(DateTime.makeUnsafe(at)),
        ]),
        (result): ValueDeclinedResult => {
          if (result._tag === "Failure")
            return { outcome: "unreachable", reason: "zcp did not answer" };
          const { stdout, code } = result.success;
          const answer = Option.getOrUndefined(lastAnswer(stdout, decodeAskDeclinedAnswer));
          if (code === 0 && answer !== undefined && "declined" in answer)
            return { outcome: "told", declined: answer.declined };
          if (answer !== undefined && "error" in answer)
            return { outcome: "failed", reason: answer.error.slice(0, 280) };
          // A zcp older than the verb, whose usage is no answer: told again it says the same.
          return { outcome: "failed", reason: "zcp does not know the decline" };
        },
      );

    const originAnswered: ZeropsCli["Service"]["originAnswered"] = ({ repo, url }) =>
      Effect.gen(function* (): Effect.fn.Return<OriginAnsweredResult> {
        const result = yield* processRunner
          .run({
            command,
            args: [...baseArgs, "origin", "answered", "--repo", repo, "--url", url, "--json"],
            cwd,
            stdin: "",
            timeout: LEASE_CALL_TIMEOUT,
            maxOutputBytes: LEASE_MAX_OUTPUT_BYTES,
            outputMode: "error",
          })
          .pipe(Effect.result);
        if (result._tag === "Failure")
          return { outcome: "unreachable", reason: "zcp did not answer the origin tell" };
        const { stdout, code } = result.success;
        const answer = Option.getOrUndefined(lastAnswer(stdout, decodeOriginAnsweredAnswer));
        if (code === 0 && answer !== undefined && "ended" in answer)
          return { outcome: "told", ended: answer.ended };
        if (code === LEASE_REFUSED_EXIT && answer !== undefined && "refused" in answer)
          return { outcome: "refused", code: answer.refused.code };
        // Its usage or the address refused, or its ask record unread: said, not told again.
        if (answer !== undefined && "error" in answer)
          return { outcome: "failed", reason: answer.error.slice(0, 280) };
        return { outcome: "unreachable", reason: "zcp did not confirm the origin tell" };
      });

    const leaseReleaseTimeout = options.leaseReleaseTimeout ?? LEASE_CALL_TIMEOUT;
    const runRelease = (target: ReadonlyArray<string>) =>
      processRunner
        .run({
          command,
          args: [...baseArgs, "lease", "release", ...target, "--json"],
          cwd,
          stdin: "",
          timeout: leaseReleaseTimeout,
          maxOutputBytes: LEASE_MAX_OUTPUT_BYTES,
          outputMode: "truncate",
        })
        .pipe(
          Effect.mapError((cause) =>
            cause._tag === "ProcessTimeoutError"
              ? unanswered(
                  `zcp did not answer the release within ${Duration.toMillis(Duration.fromInputUnsafe(leaseReleaseTimeout)) / 1000} s`,
                )
              : cause._tag === "ProcessSpawnError" &&
                  spawnErrorToCliError(command, cause.cause)._tag === "ZeropsCliNotFound"
                ? NOT_INSTALLED
                : unanswered("zcp could not be run"),
          ),
        );

    const releaseCopy = (
      able: typeof ableToAcquire,
      since: string,
      target: ReadonlyArray<string>,
      leaseId?: string,
    ) =>
      Effect.gen(function* (): Effect.fn.Return<CopyReleaseResult> {
        const releasing = yield* Effect.result(able);
        if (releasing._tag === "Failure") return releaseFailed(VERSION_UNREAD);
        if (!releasing.success)
          return releaseFailed(`Releasing a writer's copy needs zcp ${since} or later.`);
        const run = yield* runRelease(target).pipe(Effect.result);
        if (run._tag === "Failure") return releaseFailed(run.failure.reason);
        const { stdout, code } = run.success;
        const read = Option.getOrUndefined(lastAnswer(stdout, decodeCopyReleaseAnswer));
        if (read !== undefined) yield* noteLeaseAnswer;
        if (code === 0 && read && "released" in read && read.released.length <= 1) {
          const entry = read.released[0];
          return {
            outcome: entry === undefined || entry.outcome === "lost" ? "ended" : "released",
          };
        }
        if (code === LEASE_REFUSED_EXIT && read && "refused" in read)
          return { outcome: "refused", leases: read.refused };
        return releaseFailed(
          read && "error" in read
            ? leaseId === undefined
              ? read.error
              : read.error.replaceAll(leaseId, "[lease id]")
            : NOTHING_TO_READ,
        );
      });

    const leaseReleaseCopy: ZeropsCli["Service"]["leaseReleaseCopy"] = ({ leaseId }) =>
      releaseCopy(ableToAcquire, ZCP_LEASE_ACQUIRE_SINCE, ["--lease-id", leaseId], leaseId);
    // DP-40 --if-held: zcp finds the Mate's holding of the pool and branch under its key lock and
    // releases it by its holder id; with none held it answers an empty list and reserves nothing.
    const leaseReleaseHeld: ZeropsCli["Service"]["leaseReleaseHeld"] = ({ pool, branch }) =>
      releaseCopy(ableToReleaseHeld, ZCP_LEASE_RELEASE_IF_HELD_SINCE, [
        "--pool",
        pool,
        "--branch",
        branch,
        "--if-held",
      ]);

    const leaseHolds: ZeropsCli["Service"]["leaseHolds"] = ({ host, leased, path }) =>
      Effect.gen(function* () {
        const unread = (reason: string) => ({ outcome: "unread", reason }) as const;
        const able = yield* Effect.result(leased ? ableToReadLeaseHolds : ableToReadServiceHolds);
        if (able._tag !== "Success") return unread(VERSION_UNREAD);
        if (!able.success) return unread("older zcp");
        const result = yield* processRunner
          .run({
            command,
            args: [
              ...baseArgs,
              "lease",
              "holds",
              leased ? "--lease" : "--service",
              host,
              "--path",
              path,
              "--json",
            ],
            cwd,
            stdin: "",
            timeout: LEASE_HOLDS_TIMEOUT,
            maxOutputBytes: LEASE_HOLDS_MAX_OUTPUT_BYTES,
            outputMode: "truncate",
          })
          .pipe(Effect.result);
        if (result._tag === "Failure")
          return unread(String(processFailure(command, result.failure)));
        const { stdout, code } = result.success;
        const answer = Option.getOrUndefined(lastAnswer(stdout, decodeHoldsAnswer));
        return code === 0 && answer !== undefined
          ? ({
              outcome: "holds",
              files: answer.holds.map((line) => heldFile(line, path)),
            } as const)
          : unread(`exit ${code}`);
      }).pipe(
        Effect.tap((read) =>
          read.outcome === "unread"
            ? Effect.logWarning("zcp lease holds gave no answer", { host, reason: read.reason })
            : Effect.void,
        ),
      );

    const release = (leaseId: string): Effect.Effect<CliReleaseResult> =>
      runRelease(["--lease-id", leaseId]).pipe(
        Effect.flatMap(
          Effect.fnUntraced(function* (result): Effect.fn.Return<CliReleaseResult> {
            const answer = lastAnswer(result.stdout, decodeLeaseReleaseAnswer);
            if (Option.isSome(answer)) {
              yield* noteLeaseAnswer;
              const read = answer.value;
              if ("released" in read && result.code === 0) {
                return { outcome: "released", leases: read.released };
              }
              if ("refused" in read && result.code === LEASE_REFUSED_EXIT) {
                return { outcome: "refused", leases: read.refused };
              }
              if ("error" in read) {
                return releaseFailed(read.error);
              }
            }
            return unanswered(NOTHING_TO_READ);
          }),
        ),
        Effect.catch(Effect.succeed),
      );

    const leaseRelease: ZeropsCli["Service"]["leaseRelease"] = ({ leaseId }) =>
      Effect.flatMap(Effect.result(ableToRelease), (able) =>
        able._tag === "Failure"
          ? Effect.succeed<CliReleaseResult>(
              able.failure === "missing" ? NOT_INSTALLED : unanswered(VERSION_UNREAD),
            )
          : able.success
            ? release(leaseId)
            : Effect.succeed<CliReleaseResult>(TOO_OLD),
      );

    return {
      mateStatus,
      mateUpdate,
      mateConfigure,
      where,
      inventory,
      nodeHeap,
      leaseAnswers: Stream.fromPubSub(leaseAnswers),
      noteLeaseAnswer,
      roomMayBeMade: Stream.fromPubSub(room),
      leaseAcquire,
      gitFetch,
      gitFetchBranches,
      gitFetchContents,
      gitPush,
      leaseTask,
      originAnswered,
      askHeld,
      askDeclined,
      leaseReleaseCopy,
      leaseReleaseHeld,
      leaseHolds,
      leaseRelease,
    } satisfies ZeropsCli["Service"];
  });

/**
 * The real binary, run from the server's cwd — `/var/www` in the container,
 * which is where zcp resolves the project's credentials from.
 */
export const layer = Layer.effect(
  ZeropsCli,
  Effect.gen(function* () {
    const config = yield* ServerConfig;
    return yield* make({ command: ZCP_COMMAND, baseArgs: [], cwd: config.cwd });
  }),
).pipe(Layer.provide(ProcessRunner.layer));
