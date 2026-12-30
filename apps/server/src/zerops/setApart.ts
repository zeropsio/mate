// @effect-diagnostics nodeBuiltinImport:off
/**
 * Runs a command in a systemd scope of its own, outside the Mate's service, so that what tells the
 * Mate's own work by its unit (`computer/attach.ts`) does not take the command for it. A command that
 * cannot be moved there does not run.
 *
 * @module zerops/setApart
 */
import * as NodeCrypto from "node:crypto";

import * as Effect from "effect/Effect";

import * as ProcessRunner from "../processRunner.ts";

/** Why a command was not started: it could not leave the Mate's service. */
export class NotSetApart extends Error {}

/**
 * Moves its own process, then becomes the command: same process, output and exit code. `$1` is a word
 * the command never sees; a line of stderr that starts with it says that the command did not start.
 * The scope is bound to the Mate's service, so the command still ends with it.
 */
const SET_APART = [
  "mate_word=$1; shift",
  'mate_not() { printf "\\n%s %s" "$mate_word" "$1" >&2; exit 1; }',
  'read -r mate_own </proc/$$/cgroup || mate_not "apart its own unit is unknown"',
  "mate_own=${mate_own##*/}; mate_unit=mate-command-$$.scope",
  "mate_said=$(sudo -n busctl call org.freedesktop.systemd1 /org/freedesktop/systemd1" +
    " org.freedesktop.systemd1.Manager StartTransientUnit 'ssa(sv)a(sa(sv))' \"$mate_unit\" fail 4" +
    " PIDs au 1 $$ TasksMax t 18446744073709551615 CollectMode s inactive-or-failed" +
    ' BindsTo as 1 "$mate_own" 0 </dev/null 2>&1) || mate_not "apart $mate_said"',
  "for ((mate_try = 0; mate_try < 500; mate_try++)); do",
  '  read -r mate_own </proc/$$/cgroup; [ "${mate_own##*/}" = "$mate_unit" ] && break; sleep 0.01',
  "done",
  '[ "${mate_own##*/}" = "$mate_unit" ] || mate_not "apart systemd did not move it"',
  "unset SHLVL OLDPWD _",
  "shopt -s execfail",
  'exec -- "$@"',
  "mate_not start",
].join("\n");

/** `runner`, with every command set apart from the Mate's service first. */
export const setApart = (
  runner: ProcessRunner.ProcessRunner["Service"],
): ProcessRunner.ProcessRunner["Service"] => ({
  run: (input) =>
    Effect.suspend(() => {
      const word = NodeCrypto.randomUUID();
      const notStarted = (cause: Error) =>
        Effect.fail(
          new ProcessRunner.ProcessSpawnError({
            command: input.command,
            argumentCount: input.args.length,
            cwd: input.cwd,
            cause,
          }),
        );
      return runner
        .run({
          ...input,
          command: "bash",
          args: ["-p", "-c", SET_APART, "mate-command", word, input.command, ...input.args],
        })
        .pipe(
          Effect.flatMap((output) => {
            const at = output.stderr.indexOf(`\n${word} `);
            if (at === -1) return Effect.succeed(output);
            const why = output.stderr.slice(at + word.length + 2);
            return notStarted(
              why.startsWith("apart ")
                ? new NotSetApart(why.slice("apart ".length))
                : new Error(output.stderr.slice(0, at)),
            );
          }),
        );
    }),
});
