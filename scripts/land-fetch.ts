// @effect-diagnostics nodeBuiltinImport:off globalConsole:off globalTimers:off -- landing fetch subprocess.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

export const landFetchScript = import.meta.filename;

type CommandOptions = { readonly capture?: boolean; readonly lockFd?: number };
type CommandResult = { readonly status: number; readonly stdout: string };
type RunCommand = (
  command: string,
  args: ReadonlyArray<string>,
  options: CommandOptions,
) => Promise<CommandResult>;

class FetchTimeout extends Error {}

/** Use the board's flock in the repository's shared ref store, including from linked worktrees. */
export async function lockedFetch(
  repo: string,
  ref: string,
  run: RunCommand,
): Promise<CommandResult> {
  const resolved = await run("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], {
    capture: true,
  });
  if (resolved.status !== 0) return resolved;
  const common = resolved.stdout.replace(/\n$/u, "");
  const path = NodePath.join(common, "zboard-fetch.lock");
  const { O_CREAT, O_RDWR, O_NOFOLLOW } = NodeFS.constants;
  const lockFd = NodeFS.openSync(path, O_CREAT | O_RDWR | O_NOFOLLOW, 0o600);
  try {
    // The fd operation locks the open file description already held by this process.
    const lock = await run("flock", ["-x", "3"], { lockFd }).catch((error: unknown) => {
      if (!(error instanceof FetchTimeout)) throw error;
      const buffer = Buffer.alloc(512);
      const size = NodeFS.readSync(lockFd, buffer, 0, buffer.length, 0);
      const holder = buffer.toString("utf8", 0, size).split("\n", 1)[0]?.trim();
      throw new Error(`fetch lock held by ${holder || "git fetch (starting)"} (${error.message})`);
    });
    if (lock.status !== 0) return lock;

    const args = ["fetch", "-q", "origin", ref];
    const holder = `git ${args.join(" ")}\n`;
    NodeFS.writeSync(lockFd, holder, 0, "utf8");
    NodeFS.ftruncateSync(lockFd, Buffer.byteLength(holder));
    // Git inherits the fd. Even if its supervisor dies, the lock lasts through the ref update.
    const fetch = await run("git", args, { lockFd });
    if (fetch.status !== 0) return fetch;
    return await run("git", ["rev-parse", "--verify", "FETCH_HEAD^{commit}"], {
      capture: true,
      lockFd,
    });
  } finally {
    NodeFS.closeSync(lockFd);
  }
}

/** The subprocess lets both the normal landing and its synchronous stop path use the same fetch. */
async function main(args: ReadonlyArray<string>): Promise<number> {
  const [budget, repo, ref] = args;
  const timeoutMs = Number(budget);
  if (!repo || !ref || !Number.isSafeInteger(timeoutMs) || timeoutMs <= 0)
    throw new Error("expected a fetch budget in milliseconds, repository and ref");

  const env = {
    ...process.env,
    GIT_TERMINAL_PROMPT: "0",
    GIT_NO_LAZY_FETCH: "1",
    GIT_NO_REPLACE_OBJECTS: "1",
  };
  const controller = new AbortController();
  const { signal } = controller;
  const stop = () => controller.abort(new Error("git fetch interrupted"));
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
  for (const name of signals) process.on(name, stop);
  // One budget covers the common-dir lookup, the blocking flock, the transfer and the SHA lookup.
  const timer = setTimeout(
    () => controller.abort(new FetchTimeout(`fetch exceeded ${timeoutMs / 1000} s`)),
    timeoutMs,
  );
  try {
    const fetched = await lockedFetch(repo, ref, (command, argv, { capture, lockFd }) => {
      signal.throwIfAborted();
      return new Promise((resolve, reject) => {
        const child = NodeChildProcess.spawn(command, argv, {
          cwd: repo,
          env,
          detached: true,
          stdio: ["ignore", capture ? "pipe" : 2, 2, lockFd ?? "ignore"],
        });
        const kill = () => {
          if (child.pid === undefined) return;
          try {
            process.kill(-child.pid, "SIGKILL");
          } catch {
            child.kill("SIGKILL");
          }
        };
        signal.addEventListener("abort", kill, { once: true });
        let stdout = "";
        child.stdout?.setEncoding("utf8").on("data", (chunk: string) => {
          stdout += chunk;
        });
        child.once("error", reject);
        child.once("close", (status) => {
          signal.removeEventListener("abort", kill);
          if (signal.aborted) reject(signal.reason);
          else resolve({ status: status ?? 1, stdout });
        });
      });
    });
    if (fetched.status === 0) process.stdout.write(fetched.stdout);
    return fetched.status;
  } finally {
    clearTimeout(timer);
    for (const name of signals) process.off(name, stop);
  }
}

if (import.meta.main) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
