// @effect-diagnostics nodeBuiltinImport:off -- the SDK's spawn seam takes a Node child process.
import * as NodeChildProcess from "node:child_process";

import type { SpawnedProcess, SpawnOptions } from "@anthropic-ai/claude-agent-sdk";
import * as Effect from "effect/Effect";

/**
 * Closed Claude CLIs still leaving, by the Claude session they ran. A closed CLI runs on until it
 * exits (the SDK ends its stdin, sends SIGTERM 2 s later and SIGKILL 5 s after that), and until
 * then it can still write that session's transcript, so a new CLI resuming the session waits for it.
 * Kept for the server process, not for one adapter: an adapter rebuilt after a settings change
 * starts CLIs on the same sessions.
 */
const leaving = new Map<string, Promise<void>>();

/** Its SIGKILL is due 7 s after the close; the real CLI was measured gone within 8.5 s. */
const LEAVE_TIMEOUT = "10 seconds";

/**
 * The SDK's own spawn of the CLI (`spawnClaudeCodeProcess`: same command, arguments, folder,
 * environment, abort signal, pipes and process group), which keeps the process's exit and hands
 * its stderr to `stderr`, as the SDK's spawn does with its `stderr` option.
 */
export function makeClaudeCliSpawn(stderr: (chunk: string) => void) {
  let exited: Promise<void> | undefined;
  const spawn = (options: SpawnOptions): SpawnedProcess => {
    const child = NodeChildProcess.spawn(options.command, options.args, {
      ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
      env: options.env,
      signal: options.signal,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    // A failed read of its stderr costs only those words; unheard, the error would end the server.
    child.stderr
      .setEncoding("utf8")
      .on("data", stderr)
      .on("error", () => {});
    exited = new Promise((resolve) => {
      child.once("exit", () => resolve());
      // Without a pid it never started. An abort emits "error" too, and "exit" follows.
      child.once("error", () => child.pid === undefined && resolve());
    });
    return child;
  };
  return { spawn, exited: () => exited };
}

/** A CLI that ran `sessionId` was closed: until it exits, a new one resuming the session waits. */
export function noteCliLeaving(
  sessionId: string | undefined,
  exited: Promise<void> | undefined,
): void {
  if (sessionId === undefined || exited === undefined) return;
  leaving.set(sessionId, exited);
  void exited.then(() => leaving.get(sessionId) === exited && leaving.delete(sessionId));
}

/** Until the CLI last closed on this Claude session has exited, or `LEAVE_TIMEOUT`. */
export const untilCliLeft = (sessionId: string) =>
  Effect.promise(() => leaving.get(sessionId) ?? Promise.resolve()).pipe(
    Effect.timeoutOption(LEAVE_TIMEOUT),
    Effect.tap((left) =>
      left._tag === "None"
        ? Effect.logWarning("claude.cli.leave-timeout", { sessionId })
        : Effect.void,
    ),
  );
