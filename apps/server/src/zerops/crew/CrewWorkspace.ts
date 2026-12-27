/**
 * CrewWorkspace - lanes: a crewmate's own copy of the code on its dev service.
 *
 * A lane is a linked worktree at `.crew/<crew>-<handle>` on branch `crew/<crew>-<handle>`,
 * cut from the integration HEAD (H) of `remotePath`. File tools see it through
 * the mount at `<mountPath>/.crew/<crew>-<handle>`; git runs on the service
 * (CrewShell). Created at Apply, not at dispatch, so the mount sees the
 * directory before the first turn (CONCEPT §3.1).
 *
 * **The exclude line.** `.crew/` is kept in the repository's
 * `info/exclude` (never in the committed `.gitignore`), re-asserted before
 * every WIP commit and every landing. Without it the person's `git add -A`
 * stages a lane as an embedded-repository gitlink.
 *
 * **Git inside a lane is engine-only.** The lane edits files; the engine
 * commits them at turn end under one precondition (`commitTurn`):
 * - an open merge is never committed while a file it left unmerged still
 *   carries a conflict marker (`<<<<<<< `, a lone `=======`, `>>>>>>> `) - in
 *   the tree before `add -A`, or in what `add -A` staged (a file whose staged
 *   content still has one is marked unmerged again). The task goes back as
 *   rework naming the files. Git cannot clear the unmerged set without a
 *   stage and git in a lane is engine-only, so a marker-free file is the
 *   crewmate's resolution and `add -A` concludes the merge; whitespace in a
 *   resolution is not a marker;
 * - three guards run on what is about to be committed: an unignored
 *   dependency directory (delivery's own guard), a staged blob over the size
 *   cap (10 MB unless the crewmate raises it), and `.env`/`.env.*` or key
 *   files whatever their ignore state (DM-7). They read what `add -A` would
 *   stage before anything is staged, so a trip leaves the index as it was,
 *   parks the lane and names the paths;
 * - the engine records every tip it writes; a lane tip it did not write parks
 *   the lane.
 *
 * **The person's ordinary task discard** runs in one order (`keepAndReset`): WIP
 * commit, keep the tip as `refs/t3/crew/<run>/<task>/<attempt>` (run
 * `manual` for a task the person started outside a run; at most
 * {@link ATTEMPT_REFS_PER_LANE} kept per lane), `reset --hard` to the dispatch
 * commit. A tree nobody serves may be reset hard (MG-6's reason does not
 * apply).
 *
 * **Self-deploys and container replacement** keep `.git` but not the lane
 * directories, or revert the disk. Before a deploy pushes the service, zcp runs
 * the crew's save (`<git-common-dir>/t3-crew-save`, written with the first lane
 * and at every boot sweep): each copy's uncommitted and untracked work becomes
 * a commit on `refs/t3/crew/saved/<crew>-<handle>`, which `.git` carries through the
 * deploy. `freeze` stops lane writes on a host.
 * The recover effect names any lost landing before calling `recover`
 * (engine/effects/recover.ts). `recover` prunes worktrees and verifies every
 * `crew/<crew>-<handle>`. It re-adds missing copies with their saved work when the
 * branches and recorded tips survive. Otherwise it names the losses. Either
 * way the host thaws. The boot `sweep` derives lane state from git.
 *
 * @module CrewWorkspace
 */
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import { shellQuote } from "../ZeropsWorkspaceAccess.ts";
import { stopLaneProcesses } from "./CrewApp.ts";
import { CrewChecks, type CheckOutcome } from "./CrewChecks.ts";
import { decideDraft, type PlaceDraftAnswer } from "./crewDraft.ts";
import {
  laneBranch,
  laneDirectory,
  laneName,
  seatOfLane,
  unlandedCount,
  type CrewSeat,
} from "./crewLanes.ts";
import {
  CrewShell,
  runFields,
  type CrewGitError,
  field,
  fieldsOf,
  git,
  laneStands,
  readStatus,
  readTreeMark,
  script,
  shellVariable,
  statusOf,
  type CrewShellError,
  type ShellVariable,
} from "./CrewShell.ts";
import {
  CrewStore,
  type CrewLaneNotRecorded,
  type CrewLaneRow,
  type CrewStoreError,
} from "./CrewStore.ts";
import { OPERATION_TRAILER, operationMessage } from "./crewTrailers.ts";

/** The integration HEAD a lane script read into `$H`. */
const H = shellVariable("H");

/** Git lines in one crewmate's lane. */
const laneGit = (seat: CrewSeat) => (args: ReadonlyArray<string | ShellVariable>) =>
  git({ lane: seat }, args);

/**
 * A copy changed outside the crew, taken as it stands: a `$tip` past the recorded one is restated
 * as one crew commit on it, of the same tree, whose other parents are what its outside merges took
 * in, and the copy's HEAD moves there. The landing then carries no commit made outside the crew,
 * and what those merges brought from elsewhere stays foreign. A copy that no longer holds its
 * recorded tip loses what the crew saved there if taken: it prints `status rewritten` and stops.
 */
const takeMovedTip = (lg: ReturnType<typeof laneGit>, recorded: string): string =>
  `[ -n ${shellQuote(recorded)} ] && ${lg(["merge-base", "--is-ancestor", recorded, shellVariable("tip")])} 2>/dev/null || { printf 'status\trewritten\ntip\t%s\n' "$tip"; exit 0; }\n` +
  `set --; range=${shellQuote(recorded)}.."$tip"\n` +
  `for m in $(${lg(["rev-list", "--first-parent", "--merges", shellVariable("range")])}); do\n` +
  `  for p in $(${lg(["rev-list", "--parents", "--max-count=1", shellVariable("m")])} | cut -d' ' -f3-); do set -- "$@" -p "$p"; done\n` +
  `done\n` +
  `tree="$tip^{tree}"\n` +
  `tip=$(${lg(["commit-tree", shellVariable("tree"), "-p", recorded, "-m", "wip: its copy as it stood after a change outside the crew"])} "$@") || exit 1\n` +
  `${lg(["reset", "-q", "--soft", shellVariable("tip")])} || exit 1\n`;

/** A staged blob larger than this parks the lane unless the crewmate raises it. */
const DEFAULT_MAX_BLOB_BYTES = 10 * 1024 * 1024;

/** Delivery's unignored-dependency guard (zcp `ops/delivery_git.go`). */
const DEPENDENCY_DIRECTORIES = ["node_modules", "vendor", ".venv"] as const;

/** DM-7's `.env`/`.env.*` and key files, committed whatever their ignore state. */
const SECRET_PATH_PATTERN = String.raw`(^|/)(\.env(\..+)?|id_(rsa|dsa|ecdsa|ed25519)|[^/]+\.(pem|key|p12|pfx))$`;

/** A conflict marker git writes at the start of a line. */
const CONFLICT_MARKER_PATTERN = "^(<<<<<<< |=======$|>>>>>>> )";

/** Attempt refs kept per lane. */
const ATTEMPT_REFS_PER_LANE = 3;

/** How long a lane may take to appear through the mount (probe 6). */
const MOUNT_WAIT_ATTEMPTS = 60;
const MOUNT_WAIT_INTERVAL = Duration.millis(500);

/** Every lane script finishes well inside a minute; setup and checks have their own. */
const LANE_SCRIPT_TIMEOUT = Duration.minutes(2);

type CrewWorkspaceError = CrewShellError | CrewGitError | CrewStoreError | CrewLaneNotRecorded;

/** A writer's lane as the definition declares it. */
interface LaneSpec {
  readonly crew: string;
  readonly handle: string;
  readonly host: string;
  readonly setup?: string | undefined;
  readonly crewPort?: number | undefined;
  readonly env?: Readonly<Record<string, string>> | undefined;
}

export type CreateOutcome =
  | { readonly _tag: "created"; readonly head: string; readonly setup?: CheckOutcome }
  | { readonly _tag: "exists"; readonly tip: string }
  | { readonly _tag: "no-head" }
  | { readonly _tag: "no-space"; readonly needKiB: number; readonly availableKiB: number }
  | { readonly _tag: "mount-unseen" };

/** A lane by its crew and crewmate. */
export interface LaneKey {
  readonly crew: string;
  readonly handle: string;
}

interface TurnCommit {
  readonly assignment: string;
  readonly turn: number;
  readonly maxBlobBytes?: number | undefined;
  /** The operation the commit belongs to, as its `Crew-Operation:` trailer. */
  readonly operation?: string | undefined;
}

/**
 * What a resume found on a lane against its recorded tip: commits only the
 * interrupted operation wrote (its trailer), its landing, or its dispatch's
 * reset to your tree are adopted as the recorded tip; anything else is not
 * the engine's and is left for the ordinary tip check.
 */
type AdoptOutcome =
  | { readonly _tag: "adopted"; readonly tip: string }
  | { readonly _tag: "unchanged" | "foreign" | "lane-missing" };

/**
 * Why a lane stopped: a guard tripped, or the copy no longer holds the tip the crew recorded
 * (`rewritten`).
 */
export type LaneParkReason = "dependencies" | "secrets" | "size" | "rewritten";

export type LaneCommit =
  /** `saved`: the files the commit changed against its first parent, deletions included. */
  | { readonly _tag: "committed"; readonly tip: string; readonly saved: ReadonlyArray<string> }
  | { readonly _tag: "unchanged"; readonly tip: string }
  /** An open merge whose conflicted files still carry markers; nothing was committed. */
  | {
      readonly _tag: "rework";
      readonly paths: ReadonlyArray<string>;
      /** The rework's reason, naming the files. */
      readonly reason: string;
    }
  | {
      readonly _tag: "parked";
      readonly reason: Exclude<LaneParkReason, "rewritten">;
      readonly paths: ReadonlyArray<string>;
    }
  /** The copy no longer holds what the crew saved there (`takeMovedTip`); nothing was committed. */
  | { readonly _tag: "parked"; readonly reason: "rewritten"; readonly tip: string }
  | { readonly _tag: "frozen" }
  | { readonly _tag: "lane-missing" };

export interface KeepInput {
  readonly laneAssignments: ReadonlyArray<string>;
  /** `null` for a task the person started outside a run. */
  readonly run: string | null;
  readonly assignment: string;
  readonly attempt: number;
  /** The conflict-rework cap was reached: abort the open merge first. */
  readonly abortMerge?: boolean | undefined;
  /** The copy changed outside the crew: what it holds now is kept aside as it stands. */
  readonly adopt?: boolean | undefined;
}

/** The kept tip, or why the lane could not be committed first. */
export type KeepOutcome =
  | { readonly _tag: "kept"; readonly ref: string; readonly tip: string }
  | Exclude<LaneCommit, { readonly _tag: "committed" | "unchanged" }>;

/**
 * Where an attempt's tip is kept. A run's id is the command id that started it
 * (`crew-Press:<ms>:<nonce>`), and git refuses a ref name holding `:`, so the run
 * segment keeps only the characters a ref name always accepts.
 */
export const attemptRef = (input: Pick<KeepInput, "run" | "assignment" | "attempt">): string =>
  `refs/t3/crew/${(input.run ?? "manual").replace(/[^A-Za-z0-9._-]/g, "-")}/${input.assignment}/${input.attempt}`;

export type DispatchOutcome =
  | { readonly _tag: "ready"; readonly dispatchCommit: string; readonly reset: boolean }
  /**
   * `rewritten`: the copy no longer holds its recorded tip (`takeMovedTip`); `moved`: it moved again
   * while its start read it.
   */
  | { readonly _tag: "parked"; readonly reason: "moved" | "rewritten"; readonly tip: string }
  | { readonly _tag: "frozen" }
  | { readonly _tag: "lane-missing" };

/**
 * Where a copy starts a task: at your tree's head when it holds no work of its own, else where it
 * is (it takes the head in by a merge). Edits nobody saved are work: a piece whose save was refused
 * and that is tried again goes on from them. A copy resting at its last landing holds no other.
 */
export const dispatchStart = (copy: {
  readonly tip: string;
  readonly head: string;
  readonly lastLanding: string | null;
  /** Any change git would show in the copy, untracked files included. */
  readonly dirty: boolean;
  /** A commit neither your tree's head nor a branch of the origin holds. */
  readonly ownWork: boolean;
}): "head" | "tip" => {
  if (copy.tip === copy.head || copy.dirty) return "tip";
  return copy.ownWork && copy.tip !== copy.lastLanding ? "tip" : "head";
};

/** `$own`: a commit of `from` that neither `$head` nor a branch of the origin holds. */
const ownWork = (seat: CrewSeat, from: string | ShellVariable, head: string): string =>
  `own=$(${git({ lane: seat }, ["rev-list", "--max-count=1", from, "--not", shellVariable(head), "--remotes=origin"])}) || exit 1\n`;

export type RecoverOutcome =
  | {
      readonly _tag: "recovered";
      /** Lanes whose directory was added back (and set up again). */
      readonly readded: ReadonlyArray<string>;
      readonly setups: Readonly<Record<string, CheckOutcome>>;
      /** Lanes whose branch git can't read: not brought back. */
      readonly unread: ReadonlyArray<string>;
    }
  | {
      readonly _tag: "lost";
      /** Lanes whose `crew/<crew>-<handle>` is gone. */
      readonly branches: ReadonlyArray<string>;
      /** Lanes whose branch no longer holds the recorded tip; `since` is what survived. */
      readonly wip: ReadonlyArray<{ readonly handle: string; readonly since: string }>;
    };

/** One lane's state as the boot sweep read it from git. */
export type SweepLane = { readonly handle: string } & (
  | { readonly _tag: "clean"; readonly tip: string }
  /** Its uncommitted work saved as a WIP commit: `saved`, the files it took; none if unchanged. */
  | { readonly _tag: "committed"; readonly tip: string; readonly saved: ReadonlyArray<string> }
  /** An open merge; its conflicted files go back as rework. */
  | { readonly _tag: "merging"; readonly paths: ReadonlyArray<string> }
  | {
      readonly _tag: "parked";
      /** `moved`: its tip is not the recorded one; left as it stands for its next start or save. */
      readonly reason: LaneParkReason | "unreadable-ref" | "unreadable-status" | "moved";
      readonly paths: ReadonlyArray<string>;
    }
  | { readonly _tag: "frozen" }
  /** The directory is gone: `recover` brings it back. */
  | { readonly _tag: "missing" }
  /** Tracked edits on a copy whose task the check passed: never committed, never landed. */
  | { readonly _tag: "held" }
);

export interface SweepOutcome {
  readonly lanes: ReadonlyArray<SweepLane>;
  /** Refs git ignores as broken (a 0-byte file from an unclean restart). */
  readonly brokenRefs: ReadonlyArray<string>;
}

type CleanupOutcome =
  | { readonly _tag: "removed" }
  /** Nothing unlanded or uncommitted, and nothing touched: the copy goes with its lease. */
  | { readonly _tag: "clear" }
  /** Unlanded commits or uncommitted edits: listed with *Discard*, which only the person presses. */
  | { readonly _tag: "kept"; readonly unlanded: number; readonly dirty: boolean };

/** A `crew/*` branch no lane on the host owns: a lost run's work, offered for *Adopt*. */
interface OrphanBranch {
  /** The branch's lane name, `<crew>-<handle>`, of a seat no crew holds. */
  readonly lane: string;
  readonly unlanded: number;
}

/** Widens one outcome literal to the union, so a generator's returns agree. */
const laneCommit = (commit: LaneCommit): LaneCommit => commit;

export interface CrewWorkspaceService {
  /** Apply: exclude line, disk floor, `worktree add`, wait for the mount, setup, record. */
  readonly create: (spec: LaneSpec) => Effect.Effect<CreateOutcome, CrewWorkspaceError>;
  /** The person's ordinary task discard: WIP, keep the tip, reset to the dispatch commit. */
  readonly keepAndReset: (
    key: LaneKey,
    input: KeepInput,
  ) => Effect.Effect<KeepOutcome, CrewWorkspaceError>;
  /**
   * Before a task's first turn: a lane with no work of its own is reset to the
   * current head (stated in the card); records the dispatch commit.
   */
  /**
   * A task's start: the copy reset to `base`'s head (its run's base), else your tree's. A copy
   * changed outside the crew is taken as it stands (`takeMovedTip`).
   */
  readonly prepareDispatch: (
    key: LaneKey,
    base?: string,
  ) => Effect.Effect<DispatchOutcome, CrewWorkspaceError>;
  /**
   * After a run's start brought `host`'s tree to its Draft: each copy there follows it
   * (`decideDraft("follow")`) — one holding nothing of its own moves to the tree's head, so a task
   * carried over from an earlier run works on the Draft's code — and the first copy holding work
   * the head lacks is named, never moved. `undefined`: every copy stands on the head.
   */
  readonly followTree: (
    host: string,
  ) => Effect.Effect<
    Extract<PlaceDraftAnswer, { readonly kind: "holds-work" }> | undefined,
    CrewWorkspaceError
  >;
  /**
   * A self-deploy started on `host`: no lane of `crew` writes, sets up or resets there. Each crew
   * reads the deploy itself and thaws only its own lanes.
   */
  readonly freeze: (
    host: string,
    crew: string,
  ) => Effect.Effect<ReadonlyArray<LaneKey>, CrewWorkspaceError>;
  readonly unfreeze: (host: string, crew: string) => Effect.Effect<void, CrewWorkspaceError>;
  /**
   * After a self-deploy, a container replacement, or whenever a lane directory
   * is missing: prune, verify every branch and recorded landing, then re-add
   * the lanes and set them up - or name the loss. Either way the host thaws.
   */
  readonly recover: (
    host: string,
    crew: string,
    specs: ReadonlyArray<LaneSpec>,
  ) => Effect.Effect<RecoverOutcome, CrewWorkspaceError>;
  /**
   * Boot: lane state from git, not from the tables - a WIP commit for a dirty
   * lane that is not merging, a park for an unreadable ref or a tip the engine
   * did not write. A `checked` lane's edits (its task passed its check) are
   * never committed: they come back `held`.
   */
  readonly sweep: (
    host: string,
    crew: string,
    checked?: ReadonlySet<string>,
  ) => Effect.Effect<SweepOutcome, CrewWorkspaceError>;
  /**
   * The service or lease the copy's folder stands on; none without a folder or a record. `stop`:
   * every process working in it is stopped first, and `stoodAs` marks the files it then held, for
   * {@link cleanup} to find them the same; absent where git can't tell.
   */
  readonly standsOn: (
    key: LaneKey,
    options?: { readonly stop?: boolean },
  ) => Effect.Effect<
    Option.Option<{ readonly host: string; readonly stoodAs?: string }>,
    CrewWorkspaceError
  >;
  /**
   * Finish or *Remove from crew*: a clean lane goes ({@link removeCopy},
   * `branch -D`), or with `goesWithLease` only reads clear; one with unlanded work stays unless
   * `discard` is set. `stoodAs`: its person let go what it held at that mark ({@link standsOn}), so
   * a file that came or went since keeps it, `discard` or not; `null`: they were told nobody can
   * read it, so only commits git can count keep it.
   */
  readonly cleanup: (
    key: LaneKey,
    options?: {
      readonly discard?: boolean | undefined;
      readonly goesWithLease?: boolean;
      readonly stoodAs?: string | null | undefined;
    },
  ) => Effect.Effect<CleanupOutcome, CrewWorkspaceError>;
  /** The explicit *Look for lost crew work* action; never run on its own. */
  readonly orphanScan: (
    host: string,
  ) => Effect.Effect<ReadonlyArray<OrphanBranch>, CrewWorkspaceError>;
  /** Turn end: the lane-commit precondition, then `wip(<task>): turn <n>`. */
  readonly commitTurn: (
    key: LaneKey,
    turn: TurnCommit,
  ) => Effect.Effect<LaneCommit, CrewWorkspaceError>;
  /** Whether the copy's tracked files differ from its tip; untracked files never count. */
  readonly trackedEdits: (key: LaneKey) => Effect.Effect<boolean, CrewWorkspaceError>;
  /**
   * A git write that finished on the service after the Mate stopped: the
   * interrupted `operation`'s own commits (or its `landed` commit, which the
   * copy then moves to) become the recorded tip.
   */
  readonly adopt: (
    key: LaneKey,
    input: {
      readonly operation: string;
      readonly landed?: string | undefined;
      /** Where a dispatch's reset left the copy: a head of your tree. */
      readonly resetTo?: string | undefined;
    },
  ) => Effect.Effect<AdoptOutcome, CrewWorkspaceError>;
}

export class CrewWorkspace extends Context.Service<CrewWorkspace, CrewWorkspaceService>()(
  "t3/zerops/crew/CrewWorkspace",
) {}

/** Idempotent: `.crew/` in the repository's `info/exclude`. */
export const EXCLUDE_LINE = script(
  `exclude=$(${git("integration", ["rev-parse", "--git-path", "info/exclude"])}) || exit 1\n` +
    `mkdir -p "$(dirname "$exclude")" && ` +
    `{ grep -qxF '.crew/' "$exclude" 2>/dev/null || printf '%s\\n' '.crew/' >> "$exclude"; } || exit 1\n`,
);

/** Where the save before a deploy keeps a copy's uncommitted and untracked work. */
const savedRef = (seat: CrewSeat | null): string =>
  `refs/t3/crew/saved/${seat === null ? "" : laneName(seat)}`;

const SAVED = shellVariable("ref");

/**
 * The save zcp runs before a deploy pushes the service, `<git-common-dir>/t3-crew-save`. A
 * redeploy keeps `.git` and loses `.crew/`, so each copy's uncommitted and untracked work becomes a
 * commit on {@link savedRef}, built in a scratch index: the copy, its branch and its index stay as
 * they were. A clean copy drops its save; a save that fails stops the deploy.
 */
const SAVE_SCRIPT =
  "#!/bin/sh\n" +
  "# Zerops Mate's crew: zcp runs this before a deploy pushes this service.\n" +
  "unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES\n" +
  'cd "$(dirname "$0")/.." || exit 1\n' +
  "scratch=$(mktemp -d) || exit 1\n" +
  "trap 'rm -rf \"$scratch\"' EXIT\n" +
  "for copy in .crew/*; do\n" +
  '  [ -f "$copy/.git" ] || continue\n' +
  `  ref=${savedRef(null)}\${copy#.crew/}\n` +
  '  rm -f "$scratch/index"\n' +
  `  ( cd "$copy" && export GIT_INDEX_FILE="$scratch/index" && ${git("integration", ["read-tree", "HEAD"])} && ${git("integration", ["add", "-A"])} &&\n` +
  `    tree=$(${git("integration", ["write-tree"])}) &&\n` +
  `    if [ "$tree" = "$(${git("integration", ["rev-parse", "HEAD^{tree}"])})" ]; then\n` +
  `      ! ${git("integration", ["rev-parse", "-q", "--verify", SAVED])} >/dev/null || ${git("integration", ["update-ref", "-d", SAVED])}\n` +
  "    else\n" +
  `      commit=$(${git("integration", ["commit-tree", shellVariable("tree"), "-p", "HEAD", "-m", "crew: work saved before a deploy"])}) && ${git("integration", ["update-ref", SAVED, shellVariable("commit")])}\n` +
  "    fi\n" +
  "  ) || { printf 'crew: %s could not be saved before the deploy\\n' \"$copy\" >&2; exit 1; }\n" +
  "done\n";

/**
 * Idempotent: the crew's {@link SAVE_SCRIPT} where zcp looks for it, written through a temp file of
 * its own, so sweeps and creates on one service that run at once never move each other's away.
 */
export const SAVE_LINE = script(
  `save=$(${git("integration", ["rev-parse", "--git-common-dir"])})/t3-crew-save || exit 1\n` +
    `tmp=$(mktemp "$save.XXXXXX") || exit 1\n` +
    `printf '%s' ${shellQuote(SAVE_SCRIPT)} > "$tmp" && chmod 755 "$tmp" && mv -f "$tmp" "$save" || { rm -f "$tmp"; exit 1; }\n`,
);

/**
 * A re-added copy takes back the work saved before the deploy that lost it, when the save was made
 * on the tip the copy is at; the save is dropped once it is back, and kept if it does not apply.
 */
const restoreSaved = (seat: CrewSeat): string => {
  const ref = savedRef(seat);
  return (
    `if base=$(${git("integration", ["rev-parse", "-q", "--verify", `${ref}^`])}); then\n` +
    `  [ "$base" != "$(${laneGit(seat)(["rev-parse", "HEAD"])})" ] || { ${git("integration", ["diff", "--binary", `${ref}^`, ref])} | ${laneGit(seat)(["apply", "--binary"])} && ${git("integration", ["update-ref", "-d", ref])}; }\n` +
    `fi\n`
  );
};

/** The save of a copy a deploy did not take, dropped: its work is still in the copy. */
const dropSaved = (seat: CrewSeat): string =>
  `! ${git("integration", ["rev-parse", "-q", "--verify", savedRef(seat)])} >/dev/null || ${git("integration", ["update-ref", "-d", savedRef(seat)])} || exit 1\n`;

/**
 * A copy gone whole: what still runs in it stopped first, since a dev server its crewmate left on
 * writes files back while they go, then its directory and git's record of it. The directory leaves its
 * place in one step: a removal cut short leaves no half copy to be read as one with work in it. Run
 * again it ends the same, so what an unfinished removal left goes too.
 */
export const removeCopy = (seat: CrewSeat): string => {
  const directory = shellQuote(laneDirectory(seat));
  const gone = shellQuote(`.crew/.gone-${laneName(seat)}`);
  return (
    stopLaneProcesses(laneDirectory(seat)) +
    `rm -rf ${gone} || exit 1\n` +
    `[ ! -e ${directory} ] || mv ${directory} ${gone} || exit 1\n` +
    `rm -rf ${gone} || exit 1\n` +
    `${git("integration", ["worktree", "prune"])} || exit 1\n`
  );
};

/**
 * Makes a lane's `.git` file name its gitdir relative to the lane. Git before
 * 2.48 writes it absolute (`--relative-paths` is newer than the services'
 * git), and the zcp container reaches the tree through its mount at another
 * path, where an absolute gitdir names nothing. The worktree's own
 * `commondir` is relative already.
 */
const relativeGitdir = (seat: CrewSeat): string => {
  const file = shellQuote(`${laneDirectory(seat)}/.git`);
  return (
    `gitdir=$(sed -n 's/^gitdir: //p' ${file})\n` +
    `case "$gitdir" in /*) printf 'gitdir: ../../.git/worktrees/%s\\n' "\${gitdir##*/.git/worktrees/}" > ${file} || exit 1 ;; esac\n`
  );
};

/** Sets `name` to whether a copy's status shows anything, or `unread`: one copy's failed read is its own, not its host's. */
const sweptStatus = (name: string, status: string): string =>
  `  ${name}=unread; if changes=$(${status} 2>/dev/null); then ${name}=no; [ -z "$changes" ] || ${name}=yes; fi\n`;

export const make = Effect.gen(function* () {
  const shell = yield* CrewShell;
  const checks = yield* CrewChecks;
  const store = yield* CrewStore;
  const fileSystem = yield* FileSystem.FileSystem;

  const runLane = (host: string, operation: string, body: string) =>
    runFields(shell, host, operation, body, LANE_SCRIPT_TIMEOUT);

  /** Polls the mount until the lane directory is there. */
  const seenThroughMount = (host: string, seat: CrewSeat) =>
    Effect.gen(function* () {
      const repository = yield* shell.repository(host);
      const path = `${repository.mountPath}/${laneDirectory(seat)}`;
      for (let attempt = 0; attempt < MOUNT_WAIT_ATTEMPTS; attempt += 1) {
        if (yield* fileSystem.exists(path).pipe(Effect.orElseSucceed(() => false))) return true;
        yield* Effect.sleep(MOUNT_WAIT_INTERVAL);
      }
      return false;
    });

  /**
   * The lane-commit precondition and the commit, one ssh script. Guards read
   * what `add -A` would stage before anything is staged, so a trip leaves the
   * index - and an open merge - exactly as they were. A copy changed outside the crew is taken
   * as it stands (`takeMovedTip`); `anyTip`, the person keeps it aside even where it no longer
   * holds what the crew saved there.
   */
  const commitLane = (row: CrewLaneRow, message: string, maxBlobBytes: number, anyTip = false) =>
    Effect.gen(function* () {
      if (row.frozenSince !== null) return laneCommit({ _tag: "frozen" });
      const lane = shellQuote(laneDirectory(seatOfLane(row)));
      const lg = laneGit(seatOfLane(row));
      const out = yield* runLane(
        row.host,
        "commitTurn",
        EXCLUDE_LINE +
          `${laneStands(seatOfLane(row))} || { printf 'status\\tlane-missing\\n'; exit 0; }\n` +
          `tip=$(${lg(["rev-parse", "HEAD"])}) || exit 1\n` +
          (anyTip
            ? ""
            : `if [ "$tip" != ${shellQuote(row.recordedTip ?? "")} ]; then\n${takeMovedTip(lg, row.recordedTip ?? "")}fi\n`) +
          `merging=0; ${lg(["rev-parse", "-q", "--verify", "MERGE_HEAD"])} >/dev/null && merging=1\n` +
          `deps=''\n` +
          `for d in ${DEPENDENCY_DIRECTORIES.join(" ")}; do\n` +
          `  if [ -d ${lane}/"$d" ] && ! ${lg(["check-ignore", "-q"])} "$d"; then deps="$deps $d"; fi\n` +
          `done\n` +
          `[ -z "$deps" ] || { printf 'status\\tparked\\nguard\\tdependencies\\n'; for d in $deps; do printf 'path\\t%s\\n' "$d"; done; exit 0; }\n` +
          `unmerged=$(mktemp) && pending=$(mktemp) || exit 1\n` +
          `trap 'rm -f "$unmerged" "$pending"' EXIT\n` +
          `${lg(["diff", "--name-only", "--diff-filter=U"])} > "$unmerged" || exit 1\n` +
          `{ cat "$unmerged" && ${lg(["add", "-A", "--dry-run"])} | sed -n "s/^add '\\(.*\\)'$/\\1/p"; } | sort -u > "$pending" || exit 1\n` +
          `if [ "$merging" = 1 ]; then\n` +
          `  marked=$(while IFS= read -r f; do [ -f ${lane}/"$f" ] && grep -qE '${CONFLICT_MARKER_PATTERN}' ${lane}/"$f" && printf '%s\\n' "$f"; done < "$unmerged")\n` +
          `  [ -z "$marked" ] || { printf 'status\\trework\\n'; printf '%s\\n' "$marked" | sed 's/^/path\t/'; exit 0; }\n` +
          `fi\n` +
          `secrets=$(grep -E '${SECRET_PATH_PATTERN}' "$pending")\n` +
          `[ -z "$secrets" ] || { printf 'status\\tparked\\nguard\\tsecrets\\n'; printf '%s\\n' "$secrets" | sed 's/^/path\t/'; exit 0; }\n` +
          `large=$(while IFS= read -r f; do if [ -f ${lane}/"$f" ] && [ "$(wc -c < ${lane}/"$f" | tr -d ' ')" -gt ${maxBlobBytes} ]; then printf '%s\\n' "$f"; fi; done < "$pending")\n` +
          `[ -z "$large" ] || { printf 'status\\tparked\\nguard\\tsize\\n'; printf '%s\\n' "$large" | sed 's/^/path\t/'; exit 0; }\n` +
          `${lg(["add", "-A"])} || exit 1\n` +
          `if [ "$merging" = 1 ]; then\n` +
          `  marked=$(while IFS= read -r f; do staged=":$f"; ${lg(["show", shellVariable("staged")])} 2>/dev/null | grep -qE '${CONFLICT_MARKER_PATTERN}' && printf '%s\\n' "$f"; done < "$unmerged")\n` +
          `  if [ -n "$marked" ]; then\n` +
          `    printf '%s\\n' "$marked" | while IFS= read -r f; do ${lg(["update-index", "--unresolve", "--", shellVariable("f")])} || exit 1; done || exit 1\n` +
          `    printf 'status\\trework\\n'; printf '%s\\n' "$marked" | sed 's/^/path\t/'; exit 0\n` +
          `  fi\n` +
          `fi\n` +
          `if [ "$merging" = 1 ] || ! ${lg(["diff", "--cached", "--quiet"])}; then\n` +
          `  ${lg(["commit", "-q", "--no-verify", "-m", message])} || exit 1\n` +
          `  printf 'status\\tcommitted\\n'\n` +
          `  ${lg(["diff", "--name-only", "HEAD~1", "HEAD"])} | sed 's/^/saved\t/' || exit 1\n` +
          `else\n` +
          `  printf 'status\\tunchanged\\n'\n` +
          `fi\n` +
          `printf 'tip\\t%s\\n' "$(${lg(["rev-parse", "HEAD"])})"\n`,
      );
      const status = field(out, "status");
      const paths = fieldsOf(out, "path");
      const tip = field(out, "tip") ?? "";
      switch (status) {
        case "lane-missing":
          return laneCommit({ _tag: "lane-missing" });
        case "rework":
          return laneCommit({
            _tag: "rework",
            paths,
            reason: `Resolve the conflict markers left in ${paths.join(", ")}`,
          });
        case "rewritten":
        case "parked": {
          return status === "rewritten"
            ? laneCommit({ _tag: "parked", reason: "rewritten", tip })
            : laneCommit({
                _tag: "parked",
                reason: field(out, "guard") as Exclude<LaneParkReason, "rewritten">,
                paths,
              });
        }
        default: {
          yield* store.updateLane(row.crew, row.lane, (lane) => ({ ...lane, recordedTip: tip }));
          return laneCommit(
            status === "committed"
              ? { _tag: "committed", tip, saved: fieldsOf(out, "saved") }
              : { _tag: "unchanged", tip },
          );
        }
      }
    });

  const commitTurn: CrewWorkspaceService["commitTurn"] = (key, turn) =>
    store
      .requireLane(key.crew, key.handle)
      .pipe(
        Effect.flatMap((row) =>
          commitLane(
            row,
            operationMessage(`wip(${turn.assignment}): turn ${turn.turn}`, turn.operation),
            turn.maxBlobBytes ?? DEFAULT_MAX_BLOB_BYTES,
          ),
        ),
      );

  const trackedEdits: CrewWorkspaceService["trackedEdits"] = (key) =>
    Effect.gen(function* () {
      const row = yield* store.requireLane(key.crew, key.handle);
      const out = yield* runLane(
        row.host,
        "trackedEdits",
        `${laneStands(seatOfLane(row))} || { printf 'edits\\tno\\n'; exit 0; }\n` +
          readStatus("changes", { lane: seatOfLane(row) }, "no") +
          `[ -z "$changes" ] && printf 'edits\\tno\\n' || printf 'edits\\tyes\\n'\n`,
      );
      return field(out, "edits") === "yes";
    });

  const adopt: CrewWorkspaceService["adopt"] = (key, input) =>
    Effect.gen(function* () {
      const row = yield* store.requireLane(key.crew, key.handle);
      if (row.recordedTip === null) return { _tag: "foreign" } satisfies AdoptOutcome;
      const lg = laneGit(seatOfLane(row));
      const recorded = shellQuote(row.recordedTip);
      const own = shellQuote(input.operation);
      const ownCommits =
        `for c in $(${lg(["rev-list", "--first-parent", `${row.recordedTip}..HEAD`])}); do\n` +
        `  ${lg(["log", "-1", `--format=%(trailers:key=${OPERATION_TRAILER},valueonly)`, shellVariable("c")])} | grep -qxF ${own} || { printf 'status\tforeign\n'; exit 0; }\n` +
        `done\n`;
      const body =
        input.landed !== undefined
          ? // The landing your branch took: the copy moves to it, as the landing would have.
            `if [ "$tip" != ${shellQuote(input.landed)} ]; then\n` +
            `  [ "$tip" = ${recorded} ] || { printf 'status\tforeign\n'; exit 0; }\n` +
            `  ${lg(["reset", "-q", "--keep", input.landed])} || exit 1\n` +
            `fi\n` +
            `printf 'status\tadopted\ntip\t%s\n' ${shellQuote(input.landed)}\n`
          : input.resetTo !== undefined
            ? // Its own dispatch's reset, from its last landing or from a tip with no work of its own.
              `[ "$tip" != ${recorded} ] || { printf 'status\tunchanged\n'; exit 0; }\n` +
              `[ "$tip" = ${shellQuote(input.resetTo)} ] || { printf 'status\tforeign\n'; exit 0; }\n` +
              (row.recordedTip === row.lastLanding
                ? ""
                : ownWork(seatOfLane(row), row.recordedTip, "tip") +
                  `[ -z "$own" ] || { printf 'status\tforeign\n'; exit 0; }\n`) +
              `printf 'status\tadopted\ntip\t%s\n' "$tip"\n`
            : `[ "$tip" != ${recorded} ] || { printf 'status\tunchanged\n'; exit 0; }\n` +
              `${lg(["merge-base", "--is-ancestor", row.recordedTip, shellVariable("tip")])} 2>/dev/null || { printf 'status\tforeign\n'; exit 0; }\n` +
              ownCommits +
              `printf 'status\tadopted\ntip\t%s\n' "$tip"\n`;
      const out = yield* runLane(
        row.host,
        "adopt",
        `${laneStands(seatOfLane(row))} || { printf 'status\tlane-missing\n'; exit 0; }\n` +
          `tip=$(${lg(["rev-parse", "HEAD"])}) || exit 1\n` +
          body,
      );
      const status = field(out, "status");
      if (status !== "adopted")
        return {
          _tag: status === "lane-missing" || status === "foreign" ? status : "unchanged",
        } satisfies AdoptOutcome;
      const tip = field(out, "tip") ?? "";
      yield* store.updateLane(row.crew, row.lane, (lane) => ({
        ...lane,
        recordedTip: tip,
        ...(input.landed === undefined ? {} : { lastLanding: tip }),
        ...(input.resetTo === undefined ? {} : { dispatchCommit: tip }),
      }));
      return { _tag: "adopted", tip } satisfies AdoptOutcome;
    });

  const keepAndReset: CrewWorkspaceService["keepAndReset"] = (key, input) =>
    Effect.gen(function* () {
      const row = yield* store.requireLane(key.crew, key.handle);
      const lg = laneGit(seatOfLane(row));
      if (input.abortMerge === true && row.frozenSince === null) {
        yield* runLane(
          row.host,
          "keepAndReset",
          `if ${lg(["rev-parse", "-q", "--verify", "MERGE_HEAD"])} >/dev/null; then ${lg(["merge", "--abort"])} || exit 1; fi\n`,
        );
      }
      const committed = yield* commitLane(
        row,
        `wip(${input.assignment}): keep attempt ${input.attempt}`,
        DEFAULT_MAX_BLOB_BYTES,
        input.adopt === true,
      );
      if (committed._tag !== "committed" && committed._tag !== "unchanged") return committed;
      const ref = attemptRef(input);
      const lanePattern = input.laneAssignments
        .map((assignment) => `refs/t3/crew/*/${shellQuote(assignment)}/*`)
        .join("|");
      yield* runLane(
        row.host,
        "keepAndReset",
        `${lg(["update-ref", ref, committed.tip])} || exit 1\n` +
          `${lg(["reset", "-q", "--hard", row.dispatchCommit ?? committed.tip])} || exit 1\n` +
          (lanePattern.length === 0
            ? ""
            : `n=0\n` +
              `for ref in $(${lg(["for-each-ref", "--sort=-refname", "--sort=-creatordate", "--format=%(refname)", "refs/t3/crew/"])}); do\n` +
              `  case "$ref" in refs/t3/crew/landing/*) continue ;; esac\n` +
              `  case "$ref" in ${lanePattern}) n=$((n + 1)); [ "$n" -le ${ATTEMPT_REFS_PER_LANE} ] || ${lg(["update-ref", "-d"])} "$ref" ;; esac\n` +
              `done\n`),
      );
      yield* store.updateLane(row.crew, row.lane, (lane) => ({
        ...lane,
        recordedTip: row.dispatchCommit ?? committed.tip,
      }));
      return { _tag: "kept", ref, tip: committed.tip } satisfies KeepOutcome;
    });

  const prepareDispatch: CrewWorkspaceService["prepareDispatch"] = (key, base) =>
    Effect.gen(function* () {
      const row = yield* store.requireLane(key.crew, key.handle);
      if (row.frozenSince !== null) return { _tag: "frozen" } satisfies DispatchOutcome;
      const lg = laneGit(seatOfLane(row));
      const recorded = row.recordedTip ?? "";
      const out = yield* runLane(
        row.host,
        "prepareDispatch",
        `${laneStands(seatOfLane(row))} || { printf 'status\tlane-missing\n'; exit 0; }\n` +
          `H=$(${git("integration", ["rev-parse", base === undefined ? "HEAD" : `refs/heads/${base}^{commit}`])}) || exit 1\n` +
          `tip=$(${lg(["rev-parse", "HEAD"])}) || exit 1\n` +
          `if [ "$tip" != ${shellQuote(recorded)} ]; then\n${takeMovedTip(lg, recorded)}fi\n` +
          `printf 'head\t%s\ntip\t%s\n' "$H" "$tip"\n` +
          `[ "$tip" != "$H" ] || exit 0\n` +
          readStatus("changes", { lane: seatOfLane(row) }) +
          `[ -z "$changes" ] || printf 'dirty\tyes\n'\n` +
          ownWork(seatOfLane(row), shellVariable("tip"), "H") +
          `[ -z "$own" ] || printf 'own\tyes\n'\n`,
      );
      const status = field(out, "status");
      let tip = field(out, "tip") ?? "";
      if (status === "lane-missing") return { _tag: "lane-missing" } satisfies DispatchOutcome;
      if (status === "rewritten") {
        return { _tag: "parked", reason: status, tip } satisfies DispatchOutcome;
      }
      const read = tip;
      const start = dispatchStart({
        tip,
        head: field(out, "head") ?? "",
        lastLanding: row.lastLanding,
        dirty: field(out, "dirty") === "yes",
        ownWork: field(out, "own") === "yes",
      });
      const reset = start === "head";
      if (reset) {
        tip = field(out, "head") ?? "";
        const moved = yield* runLane(
          row.host,
          "prepareDispatch",
          `tip=$(${lg(["rev-parse", "HEAD"])}) || exit 1\n` +
            `[ "$tip" = ${shellQuote(read)} ] || { printf 'status\tmoved\ntip\t%s\n' "$tip"; exit 0; }\n` +
            `${lg(["reset", "-q", "--hard", tip])} || exit 1\n` +
            `printf 'status\tready\n'\n`,
        );
        if (field(moved, "status") === "moved") {
          return {
            _tag: "parked",
            reason: "moved",
            tip: field(moved, "tip") ?? "",
          } satisfies DispatchOutcome;
        }
      }
      yield* store.updateLane(row.crew, row.lane, (lane) => ({
        ...lane,
        dispatchCommit: tip,
        recordedTip: tip,
      }));
      return { _tag: "ready", dispatchCommit: tip, reset } satisfies DispatchOutcome;
    });

  const followTree: CrewWorkspaceService["followTree"] = (host) =>
    Effect.gen(function* () {
      for (const row of yield* store.lanesOnHost(host)) {
        if (row.frozenSince !== null) continue;
        const lg = laneGit(seatOfLane(row));
        const out = yield* runLane(
          host,
          "followTree",
          `${laneStands(seatOfLane(row))} || { printf 'status\tlane-missing\n'; exit 0; }\n` +
            `H=$(${git("integration", ["rev-parse", "HEAD"])}) || exit 1\n` +
            `tip=$(${lg(["rev-parse", "HEAD"])}) || exit 1\n` +
            `printf 'head\t%s\ntip\t%s\n' "$H" "$tip"\n` +
            `[ "$tip" != "$H" ] || exit 0\n` +
            readStatus("changes", { lane: seatOfLane(row) }) +
            `[ -z "$changes" ] || printf 'dirty\tyes\n'\n` +
            `if ${lg(["merge-base", "--is-ancestor", shellVariable("H"), shellVariable("tip")])}; then printf 'contains\tyes\n'; fi\n` +
            `own=$(${lg(["rev-list", shellVariable("tip"), "--not", shellVariable("H"), "--remotes=origin"])}) || exit 1\n` +
            `[ -z "$own" ] || printf '%s\n' "$own" | sed 's/^/own\t/'\n`,
        );
        // A copy gone is the recovery's. One moved outside the engine stays where it stands, never
        // reset to the tree's head over what moved it: its next start takes it as it stands.
        if (field(out, "status") === "lane-missing") continue;
        const tip = field(out, "tip") ?? "";
        if (row.recordedTip !== null && tip !== row.recordedTip) continue;
        const head = field(out, "head") ?? "";
        const answer = decideDraft("follow", {
          tip,
          head,
          lastLanding: row.lastLanding,
          dirty: field(out, "dirty") === "yes",
          contains: field(out, "contains") === "yes",
          own: fieldsOf(out, "own"),
        });
        if (answer.kind === "holds-work") return { ...answer, copy: row.lane };
        if (answer.kind !== "reset") continue;
        const moved = yield* runLane(
          host,
          "followTree",
          `tip=$(${lg(["rev-parse", "HEAD"])}) || exit 1\n` +
            `[ "$tip" = ${shellQuote(tip)} ] || { printf 'status\tmoved\n'; exit 0; }\n` +
            `${lg(["reset", "-q", "--hard", head])} || exit 1\n` +
            `printf 'status\tready\n'\n`,
        );
        if (field(moved, "status") !== "ready") continue;
        yield* store.updateLane(row.crew, row.lane, (lane) => ({
          ...lane,
          dispatchCommit: head,
          recordedTip: head,
        }));
      }
      return undefined;
    });

  const setFrozen = (host: string, crew: string, frozenSince: string | null) =>
    Effect.gen(function* () {
      const standing = yield* store.lanesOnHost(host);
      const lanes = standing.filter((row) => row.crew === crew);
      yield* Effect.forEach(lanes, (row) =>
        store.updateLane(row.crew, row.lane, (lane) => ({ ...lane, frozenSince })),
      );
      return lanes.map((row): LaneKey => ({ crew: row.crew, handle: row.lane }));
    });

  const freeze: CrewWorkspaceService["freeze"] = (host, crew) =>
    DateTime.now.pipe(Effect.flatMap((now) => setFrozen(host, crew, DateTime.formatIso(now))));

  const unfreeze: CrewWorkspaceService["unfreeze"] = (host, crew) =>
    setFrozen(host, crew, null).pipe(Effect.asVoid);

  const recover: CrewWorkspaceService["recover"] = (host, crew, specs) =>
    Effect.gen(function* () {
      // A crew brings back its own seats' copies: another crew's on the host are that crew's.
      // The record of a removed crewmate's kept copy may outlive its container: only seats asked for.
      const lanes = (yield* store.lanesOnHost(host)).filter(
        (row) => row.crew === crew && specs.some((spec) => spec.handle === row.lane),
      );
      const out = yield* runLane(
        host,
        "recover",
        `${git("integration", ["worktree", "prune"])} || exit 1\n` +
          lanes
            .map((row) => {
              const branch = `refs/heads/${laneBranch(seatOfLane(row))}`;
              const recorded = shellQuote(row.recordedTip ?? "");
              return (
                `if tip=$(${git("integration", ["rev-parse", "-q", "--verify", branch])}); then\n` +
                `  dir=0; ${laneStands(seatOfLane(row))} && dir=1\n` +
                `  kept=1; [ -z ${recorded} ] || ${git("integration", ["merge-base", "--is-ancestor", row.recordedTip ?? "", shellVariable("tip")])} 2>/dev/null || kept=0\n` +
                `  printf 'lane\\t%s\\t%s\\t%s\\t%s\\n' ${shellQuote(row.lane)} "$dir" "$kept" "$(${git("integration", ["log", "-1", "--format=%cI", shellVariable("tip")])})"\n` +
                // A branch git can't read is no reason to leave the others gone: it is named apart.
                `elif [ -n "$(${git("integration", ["for-each-ref", branch])} 2>&1)" ]; then printf 'unread\\t%s\\n' ${shellQuote(row.lane)}\n` +
                `else\n` +
                `  printf 'missing\\t%s\\n' ${shellQuote(row.lane)}\n` +
                `fi\n`
              );
            })
            .join(""),
      );
      const branches = fieldsOf(out, "missing");
      const present = fieldsOf(out, "lane").map((value) => {
        const [handle = "", dir = "", kept = "", since = ""] = value.split("\t");
        return { handle, dir: dir === "1", kept: kept === "1", since };
      });
      const wip = present
        .filter((lane) => !lane.kept)
        .map((lane) => ({ handle: lane.handle, since: lane.since }));
      if (branches.length > 0 || wip.length > 0) {
        // The loss is named; the copies left stay missing, and nothing keeps the host frozen.
        yield* setFrozen(host, crew, null);
        return { _tag: "lost", branches, wip } satisfies RecoverOutcome;
      }
      const readded = present.filter((lane) => !lane.dir).map((lane) => lane.handle);
      const back = present
        .map((lane) =>
          lane.dir
            ? dropSaved({ crew, handle: lane.handle })
            : removeCopy({ crew, handle: lane.handle }) +
              `${git("integration", ["worktree", "add", "-q", laneDirectory({ crew, handle: lane.handle }), laneBranch({ crew, handle: lane.handle })])} || exit 1\n` +
              relativeGitdir({ crew, handle: lane.handle }) +
              restoreSaved({ crew, handle: lane.handle }),
        )
        .join("");
      if (back !== "") yield* runLane(host, "recover", back);
      const setups: Record<string, CheckOutcome> = {};
      for (const handle of readded) {
        yield* seenThroughMount(host, { crew, handle });
        const spec = specs.find((candidate) => candidate.handle === handle);
        if (spec?.setup !== undefined) {
          setups[handle] = yield* checks.run({
            host,
            lane: { crew, handle },
            kind: "setup",
            command: spec.setup,
            crewPort: spec.crewPort,
            env: spec.env,
          });
        }
      }
      yield* setFrozen(host, crew, null);
      return {
        _tag: "recovered",
        readded,
        setups,
        unread: fieldsOf(out, "unread"),
      } satisfies RecoverOutcome;
    });

  const sweep: CrewWorkspaceService["sweep"] = (host, crew, checked = new Set()) =>
    Effect.gen(function* () {
      const lanes = (yield* store.lanesOnHost(host)).filter((row) => row.crew === crew);
      const out = yield* runLane(
        host,
        "sweep",
        (lanes.length > 0 ? SAVE_LINE : "") +
          `${git("integration", ["for-each-ref", "--format=%(refname)"])} 2>&1 >/dev/null | sed -n 's/^warning: ignoring broken ref /broken\t/p'\n` +
          lanes
            .map((row) => {
              const lg = laneGit(seatOfLane(row));
              const handle = shellQuote(row.lane);
              return (
                `if ${laneStands(seatOfLane(row))}; then\n` +
                relativeGitdir(seatOfLane(row)) +
                `  tip=$(${lg(["rev-parse", "-q", "--verify", "HEAD"])} 2>/dev/null) || tip=\n` +
                `  merging=0; ${lg(["rev-parse", "-q", "--verify", "MERGE_HEAD"])} >/dev/null 2>&1 && merging=1\n` +
                sweptStatus("dirty", statusOf({ lane: seatOfLane(row) })) +
                sweptStatus("tracked", statusOf({ lane: seatOfLane(row) }, "no")) +
                `  printf 'lane\\t%s\\t%s\\t%s\\t%s\\t%s\\n' ${handle} "$tip" "$merging" "$dirty" "$tracked"\n` +
                `  [ "$merging" = 0 ] || ${lg(["diff", "--name-only", "--diff-filter=U"])} | sed 's/^/unmerged\t${row.lane}\t/'\n` +
                `else\n` +
                `  printf 'missing\\t%s\\n' ${handle}\n` +
                `fi\n`
              );
            })
            .join(""),
      );
      const brokenRefs = fieldsOf(out, "broken");
      const missing = new Set(fieldsOf(out, "missing"));
      const read = new Map(
        fieldsOf(out, "lane").map((value) => {
          const [handle = "", tip = "", merging = "", dirty = "", tracked = ""] = value.split("\t");
          return [handle, { tip, merging: merging === "1", dirty, tracked }] as const;
        }),
      );
      const unmerged = fieldsOf(out, "unmerged").map((value) => {
        const tab = value.indexOf("\t");
        return [value.slice(0, tab), value.slice(tab + 1)] as const;
      });
      const swept = yield* Effect.forEach(lanes, (row) =>
        Effect.gen(function* () {
          const handle = row.lane;
          const state = read.get(handle);
          if (missing.has(handle) || state === undefined) {
            return { handle, _tag: "missing" } satisfies SweepLane;
          }
          if (
            state.tip === "" ||
            brokenRefs.includes(`refs/heads/${laneBranch({ crew, handle })}`)
          ) {
            return {
              handle,
              _tag: "parked",
              reason: "unreadable-ref",
              paths: [],
            } satisfies SweepLane;
          }
          if (state.dirty === "unread" || state.tracked === "unread") {
            return {
              handle,
              _tag: "parked",
              reason: "unreadable-status",
              paths: [],
            } satisfies SweepLane;
          }
          // Read in one script for every lane, ancestry unread: a moved copy is left as it stands,
          // and its next start or save takes it when it still holds the recorded tip.
          if (state.tip !== row.recordedTip) {
            return {
              handle,
              _tag: "parked",
              reason: "moved",
              paths: [state.tip],
            } satisfies SweepLane;
          }
          if (state.merging) {
            const paths = unmerged.filter(([lane]) => lane === handle).map(([, path]) => path);
            return { handle, _tag: "merging", paths } satisfies SweepLane;
          }
          // A checked copy's untracked files are neither edits after its check nor committed.
          if (checked.has(handle))
            return state.tracked === "yes"
              ? ({ handle, _tag: "held" } satisfies SweepLane)
              : ({ handle, _tag: "clean", tip: state.tip } satisfies SweepLane);
          if (state.dirty === "no")
            return { handle, _tag: "clean", tip: state.tip } satisfies SweepLane;
          const committed = yield* commitLane(
            row,
            "wip(sweep): lane work left uncommitted at boot",
            DEFAULT_MAX_BLOB_BYTES,
          );
          switch (committed._tag) {
            case "committed":
              return {
                handle,
                _tag: "committed",
                tip: committed.tip,
                saved: committed.saved,
              } satisfies SweepLane;
            case "unchanged":
              return {
                handle,
                _tag: "committed",
                tip: committed.tip,
                saved: [],
              } satisfies SweepLane;
            case "rework":
              return { handle, _tag: "merging", paths: committed.paths } satisfies SweepLane;
            case "parked":
              return {
                handle,
                _tag: "parked",
                reason: committed.reason,
                paths: committed.reason === "rewritten" ? [committed.tip] : committed.paths,
              } satisfies SweepLane;
            case "frozen":
            case "lane-missing":
              return {
                handle,
                _tag: committed._tag === "frozen" ? "frozen" : "missing",
              } satisfies SweepLane;
          }
        }),
      );
      return { lanes: swept, brokenRefs } satisfies SweepOutcome;
    });

  const standsOn: CrewWorkspaceService["standsOn"] = (key, options) =>
    Effect.gen(function* () {
      const lane = yield* store.getLane(key.crew, key.handle);
      if (Option.isNone(lane)) return Option.none();
      const directory = laneDirectory(seatOfLane(lane.value));
      const out = yield* runLane(
        lane.value.host,
        "standsOn",
        `[ -e ${shellQuote(directory)} ] || { printf 'status\\tabsent\\n'; exit 0; }\n` +
          (options?.stop === true
            ? stopLaneProcesses(directory) +
              `mark=; if ${laneStands(seatOfLane(lane.value))}; then ${readTreeMark("mark", { lane: seatOfLane(lane.value) })}fi\n` +
              `printf 'mark\\t%s\\n' "$mark"\n`
            : "") +
          `printf 'status\\tstands\\n'\n`,
      );
      if (field(out, "status") === "absent") return Option.none();
      const stoodAs = options?.stop === true ? field(out, "mark") : "";
      return Option.some({ host: lane.value.host, ...(stoodAs ? { stoodAs } : {}) });
    });

  const cleanup: CrewWorkspaceService["cleanup"] = (key, options) =>
    Effect.gen(function* () {
      const row = yield* store.requireLane(key.crew, key.handle);
      const branch = `refs/heads/${laneBranch(seatOfLane(row))}`;
      const stoodAs = options?.stoodAs;
      const lane = { lane: seatOfLane(row) };
      const readChanges =
        stoodAs === undefined
          ? options?.discard === true
            ? ""
            : readStatus("changes", lane)
          : stoodAs === null
            ? ""
            : readTreeMark("mark", lane) +
              `[ "$mark" = ${shellQuote(stoodAs)} ] || changes=changed\n`;
      const out = yield* runLane(
        row.host,
        "cleanup",
        `tip=$(${git("integration", ["rev-parse", "-q", "--verify", branch])}) || tip=\n` +
          `changes=; unlanded=0\n` +
          (readChanges === ""
            ? ""
            : `if ${laneStands(seatOfLane(row))}; then\n${readChanges}fi\n`) +
          `dirty=0; [ -z "$changes" ] || dirty=1\n` +
          (options?.discard === true
            ? ""
            : stoodAs === null
              ? `[ -z "$tip" ] || unlanded=$(${git("integration", unlandedCount(seatOfLane(row)))}) || unlanded=0\n`
              : // No tip while the branch still has a ref: git can't read what it holds.
                `[ -n "$tip" ] || [ -z "$(${git("integration", ["for-each-ref", branch])} 2>&1)" ] || exit 1\n` +
                `[ -z "$tip" ] || unlanded=$(${git("integration", unlandedCount(seatOfLane(row)))}) || exit 1\n`) +
          `if [ "$dirty" = 1 ] || [ "$unlanded" -gt 0 ]; then printf 'status\\tkept\\nunlanded\\t%s\\ndirty\\t%s\\n' "$unlanded" "$dirty"; exit 0; fi\n` +
          (options?.goesWithLease === true
            ? `printf 'status\\tclear\\n'\n`
            : removeCopy(seatOfLane(row)) +
              `[ -z "$tip" ] || ${git("integration", ["branch", "-q", "-D", laneBranch(seatOfLane(row))])} || exit 1\n` +
              `printf 'status\\tremoved\\n'\n`),
      );
      if (field(out, "status") === "kept") {
        return {
          _tag: "kept",
          unlanded: Number(field(out, "unlanded")),
          dirty: field(out, "dirty") === "1",
        } satisfies CleanupOutcome;
      }
      if (field(out, "status") === "clear") return { _tag: "clear" } satisfies CleanupOutcome;
      yield* store.deleteLane(row.crew, row.lane);
      return { _tag: "removed" } satisfies CleanupOutcome;
    });

  const orphanScan: CrewWorkspaceService["orphanScan"] = (host) =>
    Effect.gen(function* () {
      // A `crew/<crew>-<handle>` branch no seat of any crew holds.
      const known = new Set(
        (yield* store.lanesOnHost(host)).map((row) => laneName(seatOfLane(row))),
      );
      const out = yield* runLane(
        host,
        "orphanScan",
        `for handle in $(${git("integration", ["for-each-ref", "--format=%(refname:strip=3)", "refs/heads/crew/"])}); do\n` +
          `  printf 'branch\\t%s\\t%s\\n' "$handle" "$(${git("integration", ["rev-list", "--count"])} "HEAD..refs/heads/crew/$handle")"\n` +
          `done\n`,
      );
      return fieldsOf(out, "branch")
        .map((value) => {
          const [lane = "", unlanded = "0"] = value.split("\t");
          return { lane, unlanded: Number(unlanded) };
        })
        .filter((branch) => !known.has(branch.lane));
    });

  const create: CrewWorkspaceService["create"] = (spec) =>
    Effect.gen(function* () {
      const seat = { crew: spec.crew, handle: spec.handle };
      const branch = laneBranch(seat);
      const out = yield* runLane(
        spec.host,
        "create",
        EXCLUDE_LINE +
          SAVE_LINE +
          `H=$(${git("integration", ["rev-parse", "-q", "--verify", "HEAD^{commit}"])}) || { printf 'status\\tno-head\\n'; exit 0; }\n` +
          `if ${laneStands(seat)}; then\n` +
          relativeGitdir(seat) +
          `  printf 'status\\texists\\ntip\\t%s\\n' "$(${git({ lane: seat }, ["rev-parse", "HEAD"])})"; exit 0\n` +
          `fi\n` +
          removeCopy(seat) +
          `need=$(${git("integration", ["ls-tree", "-r", "-l", H])} | awk '{ s += $4 } END { printf "%d", 2 * (int(s / 1024) + 1) }')\n` +
          `available=$(df -Pk . | awk 'NR == 2 { print $4 }')\n` +
          `if [ "$available" -lt "$need" ]; then printf 'status\\tno-space\\nneed\\t%s\\navailable\\t%s\\n' "$need" "$available"; exit 0; fi\n` +
          `if ${git("integration", ["rev-parse", "-q", "--verify", `refs/heads/${branch}`])} >/dev/null; then\n` +
          `  ${git("integration", ["worktree", "add", "-q", laneDirectory(seat), branch])} || exit 1\n` +
          `else\n` +
          `  ${git("integration", ["worktree", "add", "-q", laneDirectory(seat), "-b", branch, H])} || exit 1\n` +
          `fi\n` +
          relativeGitdir(seat) +
          `printf 'status\\tcreated\\nhead\\t%s\\ntip\\t%s\\n' "$H" "$(${git({ lane: seat }, ["rev-parse", "HEAD"])})"\n`,
      );
      const status = field(out, "status");
      if (status === "no-head") return { _tag: "no-head" } satisfies CreateOutcome;
      if (status === "no-space") {
        return {
          _tag: "no-space",
          needKiB: Number(field(out, "need")),
          availableKiB: Number(field(out, "available")),
        } satisfies CreateOutcome;
      }
      const tip = field(out, "tip") ?? "";
      if (status === "exists") return { _tag: "exists", tip } satisfies CreateOutcome;
      if (!(yield* seenThroughMount(spec.host, seat))) {
        return { _tag: "mount-unseen" } satisfies CreateOutcome;
      }
      const setup =
        spec.setup === undefined
          ? undefined
          : yield* checks.run({
              host: spec.host,
              lane: seat,
              kind: "setup",
              command: spec.setup,
              crewPort: spec.crewPort,
              env: spec.env,
            });
      yield* store.putLane({
        crew: spec.crew,
        lane: spec.handle,
        host: spec.host,
        branch,
        dispatchCommit: tip,
        recordedTip: tip,
        lastLanding: null,
        refSnapshot: null,
        lockfileHash: null,
        frozenSince: null,
      });
      const head = field(out, "head") ?? tip;
      return (
        setup === undefined ? { _tag: "created", head } : { _tag: "created", head, setup }
      ) satisfies CreateOutcome;
    });

  return CrewWorkspace.of({
    create,
    prepareDispatch,
    followTree,
    freeze,
    unfreeze,
    recover,
    sweep,
    standsOn,
    cleanup,
    orphanScan,
    commitTurn,
    adopt,
    trackedEdits,
    keepAndReset,
  });
});

export const layer = Layer.effect(CrewWorkspace, make);
