// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalTimers:off
/**
 * What the Mate has running on this computer. A run belongs to the computer, not to the connection
 * it was asked on: its output goes to a file here, and whoever asked reads it from where they were,
 * so a dropped VPN or a sleeping laptop costs nothing but the wait. One that ended is read back by the
 * program's next start, so a new release costs no result either.
 *
 * @module computer/host/runs
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import type * as NodeStream from "node:stream";

import type { ZeropsComputerRun, ZeropsComputerSystem } from "@t3tools/contracts";

import { END, ERR, hasEnd, OUT, piece } from "../wire.ts";
import type { Command } from "./confine.ts";

/** Finished runs whose output is kept, so a call that lost its connection still reads the end. */
const KEPT_RUNS = 30;
/** Past this much, a run's output is no longer kept: a program that prints without end fills no disk. */
const KEPT_BYTES = 512 * 1024 * 1024;

interface Run {
  readonly id: string;
  readonly label: string;
  readonly startedAt: number;
  readonly file: string;
  /** None for one that ended before this program started. */
  readonly child?: NodeChildProcess.ChildProcess;
  size: number;
  ended: boolean;
  stopped: boolean;
  readonly waiting: Set<() => void>;
}

export interface RunsOptions {
  readonly system: ZeropsComputerSystem;
  readonly dir: string;
  readonly env: Readonly<Record<string, string>>;
  readonly held: (command: Command) => Command;
  readonly changed: () => void;
}

/** Interpreters whose script says more than their own name. */
const INTERPRETERS = new Set(["node", "python", "python3", "bun", "deno", "ruby", "sh", "bash"]);
const SKIPPED = new Set(["sudo", "env", "exec", "time", "nohup", "command", "caffeinate", "&"]);

/** A run's name when the Mate gave none: the program it starts, as a person would name it. */
export const labelOf = (command: string): string => {
  const words = command
    .replace(/^\s*(cd|mkdir|export|set)\s[^;&|]*(&&|;)\s*/g, "")
    .split(/\s+/)
    .map((word) => word.replaceAll(/^["']|["']$/g, ""))
    .filter((word) => word !== "");
  const at = words.findIndex((word) => !SKIPPED.has(word) && !/^[A-Za-z_]\w*=/.test(word));
  const program = words[at];
  if (program === undefined) return "A command";
  // An app's own path may have spaces: its name is the bundle's.
  const bundle = /^[/~][^"';&|]*?([^/]+)\.app\/Contents\/MacOS\//.exec(
    words.slice(at).join(" "),
  )?.[1];
  if (bundle !== undefined) return bundle;
  const name = (program.split(/[/\\]/).at(-1) ?? program).replace(/\.(exe|cmd|bat)$/i, "");
  if (name === "blender") return "Blender";
  const script = words.slice(at + 1).find((word) => !word.startsWith("-"));
  return INTERPRETERS.has(name) && script !== undefined && /\.\w+$/.test(script)
    ? `${name} ${script.split(/[/\\]/).at(-1)}`
    : name;
};

/**
 * One command line, as the computer's own shell takes it. PowerShell gets it as a file: given on its
 * command line, it tells its errors as XML.
 */
const shellCommand = (options: RunsOptions, id: string, line: string): Command => {
  if (options.system !== "windows") return { file: "/bin/bash", args: ["-c", line] };
  const file = NodePath.join(options.dir, `${id}.ps1`);
  NodeFS.writeFileSync(
    file,
    // The mark at its start has Windows PowerShell read it as UTF-8.
    `\uFEFF$ProgressPreference = 'SilentlyContinue'
$OutputEncoding = [Console]::OutputEncoding = [Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
$global:LASTEXITCODE = 0
${line}
if (-not $? -and $LASTEXITCODE -eq 0) { exit 1 }
exit $LASTEXITCODE
`,
  );
  return {
    file: "powershell.exe",
    args: ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", file],
  };
};

const READ_BYTES = 64 * 1024;

/** Whether the run whose output this file has ended. */
const endedIn = (path: string): boolean => {
  const file = NodeFS.openSync(path, "r");
  const block = Buffer.alloc(READ_BYTES);
  let from = 0;
  let had = 0;
  try {
    return hasEnd((at, length) => {
      if (at < from || at + length > from + had) {
        from = at;
        had = NodeFS.readSync(file, block, 0, READ_BYTES, at);
      }
      return block.subarray(at - from, Math.min(at - from + length, had));
    });
  } finally {
    NodeFS.closeSync(file);
  }
};

/**
 * Whether a program that keeps its runs in `dir` has one that has not ended, read from outside it.
 * What cannot be read just now, as a file that is being removed, counts as one.
 */
export const anyRuns = (dir: string): boolean => {
  try {
    return (
      NodeFS.existsSync(dir) &&
      NodeFS.readdirSync(dir)
        .filter((name) => !name.includes("."))
        .some((name) => !endedIn(NodePath.join(dir, name)))
    );
  } catch {
    return true;
  }
};

/** The runs that ended before this program started, the oldest first; what it cut off goes. */
const endedBefore = (dir: string): ReadonlyArray<Run> =>
  NodeFS.readdirSync(dir)
    .flatMap((id): ReadonlyArray<Run> => {
      const file = NodePath.join(dir, id);
      try {
        if (!id.includes(".") && endedIn(file)) {
          const { size, mtimeMs } = NodeFS.statSync(file);
          const run = {
            id,
            file,
            size,
            startedAt: mtimeMs,
            label: "",
            waiting: new Set<() => void>(),
          };
          return [{ ...run, ended: true, stopped: false }];
        }
      } catch {
        // Not to be read: no result of anybody's.
      }
      NodeFS.rmSync(file, { recursive: true, force: true });
      return [];
    })
    .sort((a, b) => a.startedAt - b.startedAt);

export const makeRuns = (options: RunsOptions) => {
  NodeFS.mkdirSync(options.dir, { recursive: true });
  const runs = new Map(endedBefore(options.dir).map((run) => [run.id, run]));

  const prune = () => {
    const ended = [...runs.values()].filter((run) => run.ended);
    for (const run of ended.slice(0, Math.max(0, ended.length - KEPT_RUNS))) {
      runs.delete(run.id);
      NodeFS.rmSync(run.file, { force: true });
    }
  };

  const start = (input: {
    readonly line: string;
    readonly cwd: string;
    readonly label?: string | undefined;
  }): string => {
    const id = NodeCrypto.randomBytes(4).toString("hex");
    const { file, args } = options.held(shellCommand(options, id, input.line));
    const child = NodeChildProcess.spawn(file, [...args], {
      cwd: input.cwd,
      env: { ...options.env },
      stdio: ["pipe", "pipe", "pipe"],
      // Its own process group, so stopping it stops what it started.
      detached: options.system !== "windows",
      windowsHide: true,
    });
    const run: Run = {
      id,
      label: input.label?.trim().slice(0, 60) || labelOf(input.line),
      startedAt: Date.now(),
      file: NodePath.join(options.dir, id),
      child,
      size: 0,
      ended: false,
      stopped: false,
      waiting: new Set(),
    };
    const log = NodeFS.openSync(run.file, "w");
    let full = false;
    const add = (kind: number, bytes: Uint8Array) => {
      if (kind !== END && run.size > KEPT_BYTES) {
        if (full) return;
        full = true;
        add(ERR, Buffer.from("\n[The rest of this output is not kept.]\n"));
        return;
      }
      const written = piece(kind, bytes);
      NodeFS.writeSync(log, written);
      run.size += written.length;
      for (const wake of run.waiting) wake();
    };
    const end = (code: number) => {
      if (run.ended) return;
      run.ended = true;
      add(END, Buffer.from(JSON.stringify({ code, ...(run.stopped ? { stopped: true } : {}) })));
      NodeFS.closeSync(log);
      NodeFS.rmSync(`${run.file}.ps1`, { force: true });
      prune();
      options.changed();
    };
    child.stdin?.on("error", () => {});
    child.stdout?.on("data", (bytes: Buffer) => add(OUT, bytes));
    child.stderr?.on("data", (bytes: Buffer) => add(ERR, bytes));
    child.on("error", (error) => {
      add(ERR, Buffer.from(`${error.message}\n`));
      end(127);
    });
    child.on("close", (code, signal) =>
      end(code ?? 128 + (NodeOS.constants.signals[signal ?? "SIGKILL"] ?? 9)),
    );
    runs.set(id, run);
    options.changed();
    return id;
  };

  const kill = (run: Run, signal: NodeJS.Signals) => {
    const pid = run.child?.pid;
    if (pid === undefined) return;
    if (options.system === "windows") {
      NodeChildProcess.spawn("taskkill", ["/T", "/F", "/PID", String(pid)], {
        stdio: "ignore",
        windowsHide: true,
      }).on("error", () => {});
      return;
    }
    try {
      process.kill(-pid, signal);
    } catch {
      // It ended in between.
    }
  };

  /** Asks it to end, and ends it when it does not: a render may ignore the first. */
  const stop = (id: string): boolean => {
    const run = runs.get(id);
    if (run === undefined) return false;
    if (run.ended) return true;
    run.stopped = true;
    kill(run, "SIGTERM");
    setTimeout(() => {
      if (!run.ended) kill(run, "SIGKILL");
    }, 4_000).unref();
    return true;
  };

  /** Writes the run's output to `to` from byte `from`, following it to its end. */
  const follow = async (id: string, from: number, to: NodeStream.Writable): Promise<boolean> => {
    const run = runs.get(id);
    if (run === undefined) return false;
    const file = await NodeFS.promises.open(run.file, "r");
    let gone = to.destroyed;
    let wake = () => {};
    const woken = () => wake();
    to.on("close", () => {
      gone = true;
      wake();
    });
    run.waiting.add(woken);
    try {
      const buffer = Buffer.alloc(256 * 1024);
      let at = from;
      while (!gone) {
        if (at < run.size) {
          const { bytesRead } = await file.read(buffer, 0, buffer.length, at);
          at += bytesRead;
          if (!to.write(Buffer.from(buffer.subarray(0, bytesRead)))) {
            await new Promise<void>((resolve) => {
              wake = resolve;
              to.once("drain", resolve);
            });
          }
          continue;
        }
        if (run.ended) break;
        await new Promise<void>((resolve) => {
          wake = resolve;
          if (at < run.size || run.ended || gone) resolve();
        });
      }
    } finally {
      run.waiting.delete(woken);
      await file.close();
    }
    return true;
  };

  return {
    start,
    stop,
    follow,
    has: (id: string) => runs.has(id),
    input: (id: string) => runs.get(id)?.child?.stdin ?? undefined,
    running: (): ReadonlyArray<ZeropsComputerRun> =>
      [...runs.values()]
        .filter((run) => !run.ended)
        .map(({ id, label, startedAt }) => ({ id, label, startedAt })),
    /** The program is leaving: nothing it started outlives it unseen. */
    stopAll: () => {
      for (const run of runs.values()) if (!run.ended) kill(run, "SIGKILL");
    },
  };
};
export type Runs = ReturnType<typeof makeRuns>;
