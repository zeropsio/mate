import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

/**
 * The one execution policy for every Git this server spawns (Jan's re-audit L-3): a checkout never
 * names a program that runs with the Mate's authority during the server's own Git work.
 *
 * Git runs programs a repository's config names: hooks, the file-system monitor, filter, diff and
 * merge drivers, text conversions, credential helpers, ssh and proxy commands, pagers, editors,
 * signature programs, an upload or receive pack, the alternate refs command. A checkout's own
 * config (`.git/config`, a worktree's config and every file they include) is written by whoever
 * writes the checkout, an agent included; the system's and the Mate user's global config are the
 * Mate's own.
 *
 * Two layers, one on each side of the Zerops Git spawner (`server.ts`):
 * - {@link fixedLayer}, above it, gives every Git, local or rewritten to run on a service, the
 *   settings that never belong to a checkout (no file-system monitor, no untracked cache).
 * - {@link localLayer}, below it, sees only what runs on this container's (or laptop's) own disk,
 *   with the Mate's authority: hooks off, the diff family without external diff or text
 *   conversion, no signature program, no `ext::` transport, and each program-naming key the
 *   checkout's own config holds set back to what the Mate's config says (or to nothing). A service's Git runs on that service, as its own user: what
 *   its checkout names runs there, with the authority the checkout already has, and is left as is.
 *
 * Every Git route reaches these layers: the Git driver's spawn (`gitSpawn.ts`), `VcsProcess` and
 * the process runner all spawn through `ChildProcessSpawner`; GIT-SPAWN-ONE pins that no Git
 * spawn goes around it.
 */

/** What no Git of this server reads from a checkout, wherever it runs. */
export const GIT_FIXED_CONFIG_ARGS = [
  "-c",
  "core.fsmonitor=false",
  "-c",
  "core.untrackedCache=false",
] as const;

/** What no Git on this server's own disk reads from a checkout or runs from it. */
export const GIT_LOCAL_CONFIG_ARGS = [
  "-c",
  "core.hooksPath=/dev/null",
  "-c",
  "log.showSignature=false",
  "-c",
  "protocol.ext.allow=never",
] as const;

/**
 * A config key's last part that names a program Git may run (git-config(1), gitattributes(5)):
 * a key the checkout sets with one of these is never taken from it.
 */
const PROGRAM_KEY_ENDINGS = new Set([
  "alternaterefscommand",
  "askpass",
  "clean",
  "cmd",
  "command",
  "driver",
  "editor",
  "external",
  "fsmonitor",
  "gitproxy",
  "helper",
  "hookspath",
  "packobjectshook",
  "pager",
  "process",
  "program",
  "receivepack",
  "smudge",
  "sshcommand",
  "textconv",
  "uploadpack",
]);
/** Sections whose every key is a program or a command line (a pager per command, an alias). */
const PROGRAM_SECTIONS = new Set(["pager", "alias"]);

/**
 * An external diff program (`diff.external`, a driver's `diff.<driver>.command`) has no empty
 * form Git takes: an empty one fails the diff. The diff family runs with `--no-ext-diff` instead
 * ({@link SUBCOMMAND_ARGS}); plumbing never runs one unless asked.
 */
const isExternalDiffKey = (lower: string) =>
  lower === "diff.external" || (lower.startsWith("diff.") && lower.endsWith(".command"));

/**
 * A remote's upload or receive pack is read first-wins (a second value is ignored with a warning),
 * so no `-c` takes it back: the transport commands name Git's own instead ({@link SUBCOMMAND_ARGS}).
 */
const isRemotePackKey = (lower: string) =>
  lower.startsWith("remote.") && (lower.endsWith(".uploadpack") || lower.endsWith(".receivepack"));

/**
 * What a subcommand is given after its name: the diff family runs with no external diff or text
 * conversion, so the diff the Mate shows is Git's own of the stored bytes; a transport runs Git's
 * own upload or receive pack.
 */
const DIFF_ARGS = ["--no-ext-diff", "--no-textconv"] as const;
const SUBCOMMAND_ARGS: Readonly<Record<string, ReadonlyArray<string>>> = {
  diff: DIFF_ARGS,
  log: DIFF_ARGS,
  show: DIFF_ARGS,
  whatchanged: DIFF_ARGS,
  "format-patch": DIFF_ARGS,
  "range-diff": DIFF_ARGS,
  blame: DIFF_ARGS,
  fetch: ["--upload-pack=git-upload-pack"],
  pull: ["--upload-pack=git-upload-pack"],
  "ls-remote": ["--upload-pack=git-upload-pack"],
  push: ["--receive-pack=git-receive-pack"],
};

/** The scopes Git reads from the checkout itself. */
const CHECKOUT_SCOPES = new Set(["local", "worktree"]);

export const isProgramKey = (key: string): boolean => {
  const lower = key.toLowerCase();
  const section = lower.slice(0, lower.indexOf("."));
  const ending = lower.slice(lower.lastIndexOf(".") + 1);
  return PROGRAM_SECTIONS.has(section) || PROGRAM_KEY_ENDINGS.has(ending);
};

export interface ConfigEntry {
  readonly scope: string;
  readonly key: string;
  readonly value: string;
}

/** Reads `git config --list --show-scope --includes -z`: scope NUL key LF value NUL. */
export const parseConfigListing = (listing: string): ReadonlyArray<ConfigEntry> => {
  const parts = listing.split("\0");
  const entries: Array<ConfigEntry> = [];
  for (let index = 0; index + 1 < parts.length; index += 2) {
    const scope = parts[index]!;
    const field = parts[index + 1]!;
    const newline = field.indexOf("\n");
    entries.push({
      scope,
      key: newline === -1 ? field : field.slice(0, newline),
      value: newline === -1 ? "" : field.slice(newline + 1),
    });
  }
  return entries;
};

/**
 * The `-c` arguments that take back each program-naming key the checkout's config sets: the key
 * emptied, then the Mate's own values for it in the order Git read them, so a helper or filter the
 * Mate's config names (Git LFS, a credential helper) still works and the checkout's never runs.
 */
export const checkoutOverrides = (entries: ReadonlyArray<ConfigEntry>): ReadonlyArray<string> => {
  const taken = new Map<string, string>();
  for (const entry of entries) {
    if (
      CHECKOUT_SCOPES.has(entry.scope) &&
      isProgramKey(entry.key) &&
      !isExternalDiffKey(entry.key.toLowerCase()) &&
      !isRemotePackKey(entry.key.toLowerCase())
    ) {
      taken.set(entry.key.toLowerCase(), entry.key);
    }
  }
  const args: Array<string> = [];
  for (const [lower, key] of taken) {
    args.push("-c", `${key}=`);
    let restored = false;
    for (const entry of entries) {
      if (entry.key.toLowerCase() !== lower) continue;
      if (CHECKOUT_SCOPES.has(entry.scope) || entry.scope === "command") continue;
      if (entry.value === "") continue;
      args.push("-c", `${key}=${entry.value}`);
      restored = true;
    }
    // An empty text conversion fails the read; `cat` hands Git the stored bytes unchanged.
    if (!restored && lower.endsWith(".textconv")) args.push("-c", `${key}=cat`);
  }
  return args;
};

const isGit = (command: string) => command === "git" || command.endsWith("/git");

/** The leading options that say which repository a Git call reads (-C, --git-dir, --work-tree). */
export const locationArgs = (args: ReadonlyArray<string>): ReadonlyArray<string> => {
  const location: Array<string> = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]!;
    if (!arg.startsWith("-")) break;
    if (arg === "-C" || arg === "--git-dir" || arg === "--work-tree") {
      const next = args[index + 1];
      if (next === undefined) break;
      location.push(arg, next);
      index += 1;
    } else if (arg.startsWith("--git-dir=") || arg.startsWith("--work-tree=")) {
      location.push(arg);
    } else if (arg === "-c" || arg === "--namespace" || arg === "--config-env") {
      index += 1;
    }
  }
  return location;
};

const GLOBAL_OPTIONS_WITH_VALUE = new Set([
  "-C",
  "-c",
  "--git-dir",
  "--work-tree",
  "--namespace",
  "--config-env",
]);

/** The arguments with the subcommand's own fixed programs after its name ({@link SUBCOMMAND_ARGS}). */
export const withSubcommandPrograms = (args: ReadonlyArray<string>): ReadonlyArray<string> => {
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]!;
    if (GLOBAL_OPTIONS_WITH_VALUE.has(arg)) {
      index += 1;
      continue;
    }
    if (arg.startsWith("-")) continue;
    const fixed = Object.hasOwn(SUBCOMMAND_ARGS, arg) ? SUBCOMMAND_ARGS[arg]! : [];
    return fixed.length === 0
      ? args
      : [...args.slice(0, index + 1), ...fixed, ...args.slice(index + 1)];
  }
  return args;
};

const startsWith = (args: ReadonlyArray<string>, prefix: ReadonlyArray<string>) =>
  prefix.every((word, index) => args[index] === word);

const withArgs = (command: ChildProcess.StandardCommand, args: ReadonlyArray<string>) =>
  ChildProcess.make(command.command, args, command.options);

const rewrite = (
  command: ChildProcess.Command,
  standard: (
    command: ChildProcess.StandardCommand,
  ) => Effect.Effect<ChildProcess.Command, never, never>,
): Effect.Effect<ChildProcess.Command> => {
  if (command._tag === "StandardCommand") {
    return isGit(command.command) ? standard(command) : Effect.succeed(command);
  }
  return Effect.zipWith(
    rewrite(command.left, standard),
    rewrite(command.right, standard),
    (left, right) => ChildProcess.pipeTo(left, right, command.options),
  );
};

/** Wraps a spawner so every Git it spawns carries {@link GIT_FIXED_CONFIG_ARGS}. */
export const makeFixedGitSpawner = (
  inner: ChildProcessSpawner.ChildProcessSpawner["Service"],
): ChildProcessSpawner.ChildProcessSpawner["Service"] =>
  ChildProcessSpawner.make((command) =>
    Effect.flatMap(
      rewrite(command, (git) =>
        Effect.succeed(
          startsWith(git.args as ReadonlyArray<string>, GIT_FIXED_CONFIG_ARGS)
            ? git
            : withArgs(git, [...GIT_FIXED_CONFIG_ARGS, ...(git.args as ReadonlyArray<string>)]),
        ),
      ),
      (rewritten) => inner.spawn(rewritten),
    ),
  );

/**
 * Wraps the spawner of this machine's own disk: each Git first reads its checkout's config listing
 * (a `git config` read runs no program), then runs with the local policy and the overrides it
 * calls for. A listing that cannot be read (no repository, yet) gives no overrides: the fixed and
 * local settings still hold.
 */
export const makeLocalGitSpawner = (
  inner: ChildProcessSpawner.ChildProcessSpawner["Service"],
): ChildProcessSpawner.ChildProcessSpawner["Service"] => {
  const listing = (git: ChildProcess.StandardCommand) =>
    Effect.scoped(
      Effect.gen(function* () {
        const handle = yield* inner.spawn(
          withArgs(git, [
            ...GIT_FIXED_CONFIG_ARGS,
            ...GIT_LOCAL_CONFIG_ARGS,
            ...locationArgs(git.args as ReadonlyArray<string>),
            "config",
            "--list",
            "--show-scope",
            "--includes",
            "-z",
          ]),
        );
        const [text, exit] = yield* Effect.all(
          [Stream.mkString(Stream.decodeText(handle.stdout)), handle.exitCode],
          { concurrency: "unbounded" },
        );
        return Number(exit) === 0 ? text : "";
      }),
    ).pipe(Effect.orElseSucceed(() => ""));
  return ChildProcessSpawner.make((command) =>
    Effect.flatMap(
      rewrite(command, (git) =>
        Effect.map(listing(git), (text) => {
          const args = git.args as ReadonlyArray<string>;
          const fixed = startsWith(args, GIT_FIXED_CONFIG_ARGS) ? [] : GIT_FIXED_CONFIG_ARGS;
          return withArgs(git, [
            ...fixed,
            ...GIT_LOCAL_CONFIG_ARGS,
            ...checkoutOverrides(parseConfigListing(text)),
            ...withSubcommandPrograms(args),
          ]);
        }),
      ),
      (rewritten) => inner.spawn(rewritten),
    ),
  );
};

/** Above the Zerops Git spawner: every Git, local or on a service. */
export const fixedLayer = Layer.effect(
  ChildProcessSpawner.ChildProcessSpawner,
  Effect.map(ChildProcessSpawner.ChildProcessSpawner, makeFixedGitSpawner),
);

/** Below the Zerops Git spawner: the Git that runs on this machine's own disk. */
export const localLayer = Layer.effect(
  ChildProcessSpawner.ChildProcessSpawner,
  Effect.map(ChildProcessSpawner.ChildProcessSpawner, makeLocalGitSpawner),
);
