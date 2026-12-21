import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

/**
 * The one spawner setting for every Git this server spawns (Jan's re-audit L-3): its own Git work
 * (a watcher's status poll, a diff, a checkpoint) starts no hook and no file-system monitor, the
 * two programs Git runs on its own during that work.
 *
 * What else a checkout's config may name (a filter, a text conversion, a credential helper) is not
 * taken from it: whoever can write `.git/config` already runs programs as the Mate user (an agent's
 * shell, the person's terminal), so no caller gains by it (lead's decision on the concept reading,
 * 12-21). The layer sits above the Zerops Git spawner (`server.ts`), so a service's Git gets the
 * same settings.
 *
 * Every Git route reaches this layer: the Git driver's spawn (`gitSpawn.ts`), `VcsProcess` and
 * the process runner all spawn through `ChildProcessSpawner`; GIT-SPAWN-ONE pins that no Git
 * spawn goes around it.
 */
export const GIT_CONFIG_ARGS = [
  "-c",
  "core.fsmonitor=false",
  "-c",
  "core.untrackedCache=false",
  "-c",
  "core.hooksPath=/dev/null",
] as const;

const isGit = (command: string) => command === "git" || command.endsWith("/git");

const startsWith = (args: ReadonlyArray<string>, prefix: ReadonlyArray<string>) =>
  prefix.every((word, index) => args[index] === word);

const withPolicy = (command: ChildProcess.Command): ChildProcess.Command => {
  if (command._tag === "StandardCommand") {
    const args = command.args as ReadonlyArray<string>;
    return !isGit(command.command) || startsWith(args, GIT_CONFIG_ARGS)
      ? command
      : ChildProcess.make(command.command, [...GIT_CONFIG_ARGS, ...args], command.options);
  }
  return ChildProcess.pipeTo(withPolicy(command.left), withPolicy(command.right), command.options);
};

/** Wraps a spawner so every Git it spawns carries {@link GIT_CONFIG_ARGS}. */
export const makeGitSpawner = (
  inner: ChildProcessSpawner.ChildProcessSpawner["Service"],
): ChildProcessSpawner.ChildProcessSpawner["Service"] =>
  ChildProcessSpawner.make((command) => inner.spawn(withPolicy(command)));

/** Above the Zerops Git spawner: every Git, local or on a service. */
export const layer = Layer.effect(
  ChildProcessSpawner.ChildProcessSpawner,
  Effect.map(ChildProcessSpawner.ChildProcessSpawner, makeGitSpawner),
);
