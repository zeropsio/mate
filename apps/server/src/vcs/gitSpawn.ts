import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Stream from "effect/Stream";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { GitCommandError } from "@t3tools/contracts";
import * as GitVcsDriver from "./GitVcsDriver.ts";
import { createTrace2Monitor } from "./gitTrace2.ts";
import { gitCommandContext, classifyGitFailure } from "./gitFailure.ts";
import { collectOutput } from "./gitProcessOutput.ts";
import { DEFAULT_MAX_OUTPUT_BYTES, DEFAULT_TIMEOUT_MS } from "./gitDriverLimits.ts";

/**
 * Read-door calls run Git in folders an agent writes, so a repository's own config never starts a
 * program on a read: Git's file-system monitor hook is off for every Git this server spawns.
 */
const GIT_HARDENED_CONFIG_ARGS = ["-c", "core.fsmonitor=false"] as const;

/** Spawns one Git process: its arguments and environment, output limits, trace2 monitor and timeout. */
export const makeGitSpawn = Effect.fnUntraced(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const commandSpawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const executeRaw: GitVcsDriver.GitVcsDriver["Service"]["execute"] = Effect.fnUntraced(
    function* (input) {
      const commandInput = {
        ...input,
        args: [...input.args],
      } as const;
      const timeoutMs = input.timeoutMs === undefined ? DEFAULT_TIMEOUT_MS : input.timeoutMs;
      const maxOutputBytes = input.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES;
      const appendTruncationMarker = input.appendTruncationMarker ?? false;

      const runGitCommand = Effect.fn("runGitCommand")(function* () {
        const trace2Monitor = yield* createTrace2Monitor(commandInput, input.progress).pipe(
          Effect.provideService(Path.Path, path),
          Effect.provideService(FileSystem.FileSystem, fileSystem),
          Effect.mapError(
            (cause) =>
              new GitCommandError({
                ...gitCommandContext(commandInput),
                detail: "Failed to create Git trace monitor.",
                cause,
              }),
          ),
        );
        const child = yield* commandSpawner
          .spawn(
            ChildProcess.make("git", [...GIT_HARDENED_CONFIG_ARGS, ...commandInput.args], {
              cwd: commandInput.cwd,
              env: {
                ...process.env,
                // Status polling runs beside the user's own git commands; without this,
                // `git status` takes index.lock to save its refreshed index.
                GIT_OPTIONAL_LOCKS: "0",
                ...input.env,
                ...trace2Monitor.env,
              },
            }),
          )
          .pipe(
            Effect.mapError(
              (cause) =>
                new GitCommandError({
                  ...gitCommandContext(commandInput),
                  detail: "Failed to spawn Git process.",
                  cause,
                }),
            ),
          );

        // A truncated read keeps nothing past the cap, so Git is ended there instead of read to its
        // end: on a Mate the whole patch of a large working tree streamed over SSH to be dropped.
        // Ending the local ssh closes the session, and the remote Git ends at its next write.
        let stoppedAtLimit = false;
        const stopAtLimit =
          appendTruncationMarker && !input.keepLineCallbacksAfterTruncation
            ? Effect.suspend(() => {
                stoppedAtLimit = true;
                return Effect.ignore(child.kill({ forceKillAfter: "1 second" }));
              })
            : undefined;

        const [stdout, stderr, exitCode] = yield* Effect.all(
          [
            collectOutput(
              commandInput,
              child.stdout,
              maxOutputBytes,
              appendTruncationMarker,
              input.progress?.onStdoutLine,
              input.keepLineCallbacksAfterTruncation,
              stopAtLimit,
            ),
            collectOutput(
              commandInput,
              child.stderr,
              maxOutputBytes,
              appendTruncationMarker,
              input.progress?.onStderrLine,
              input.keepLineCallbacksAfterTruncation,
            ),
            // A Git stopped at the cap ends by a signal, which is no failure of the read.
            child.exitCode.pipe(
              Effect.matchEffect({
                onSuccess: (code) =>
                  Effect.succeed(stoppedAtLimit ? ChildProcessSpawner.ExitCode(0) : code),
                onFailure: (cause) =>
                  stoppedAtLimit
                    ? Effect.succeed(ChildProcessSpawner.ExitCode(0))
                    : Effect.fail(
                        new GitCommandError({
                          ...gitCommandContext(commandInput),
                          detail: "Failed to read Git process exit code.",
                          cause,
                        }),
                      ),
              }),
            ),
            input.stdin === undefined
              ? Effect.void
              : Stream.run(Stream.encodeText(Stream.make(input.stdin)), child.stdin).pipe(
                  Effect.mapError(
                    (cause) =>
                      new GitCommandError({
                        ...gitCommandContext(commandInput),
                        detail: "Failed to write Git process input.",
                        cause,
                      }),
                  ),
                ),
          ],
          { concurrency: "unbounded" },
        ).pipe(Effect.map(([stdout, stderr, exitCode]) => [stdout, stderr, exitCode] as const));
        yield* trace2Monitor.flush;

        if (!input.allowNonZeroExit && exitCode !== 0) {
          const reason = classifyGitFailure(stderr.text);
          return yield* new GitCommandError({
            ...gitCommandContext(commandInput),
            ...(reason === null ? {} : { reason }),
            detail: "Git command exited with a non-zero status.",
            exitCode,
            stdoutLength: stdout.text.length,
            stderrLength: stderr.text.length,
          });
        }

        return {
          exitCode,
          stdout: stdout.text,
          stderr: stderr.text,
          stdoutTruncated: stdout.truncated,
          stderrTruncated: stderr.truncated,
        } satisfies GitVcsDriver.ExecuteGitResult;
      });

      const execution = runGitCommand().pipe(Effect.scoped);
      if (timeoutMs === null) {
        return yield* execution;
      }

      return yield* execution.pipe(
        Effect.timeoutOption(timeoutMs),
        Effect.flatMap((result) =>
          Effect.fromOption(
            result,
            () =>
              new GitCommandError({
                ...gitCommandContext(commandInput),
                detail: "Git command timed out.",
              }),
          ),
        ),
      );
    },
  );
  return executeRaw;
});
