// @effect-diagnostics nodeBuiltinImport:off globalConsole:off globalDate:off globalTimers:off
/**
 * What the Mate has running on this computer. A run belongs to the computer, not to the connection
 * it was asked on: its output goes to a file here, and whoever asked reads it from where they were,
 * so a dropped VPN or a sleeping laptop costs nothing but the wait. One that ended is read back by the
 * program's next start, so a new release costs no result either.
 *
 * A run is over when nothing of its process group goes on, also what it left in the background; only
 * then does its file say so, and everything that asks whether something runs here goes by that. Whoever
 * waits for its result has it as soon as the run itself ended.
 *
 * Stopped, it ends with everything in its process group. What left the group on its own, or was
 * handed to another app, is not known here.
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

import { END, ERR, hasEnd, OUT, piece, type RunEnd, STOPPED_CODE } from "../wire.ts";
import type { Command } from "./confine.ts";

/** What the Mate did here stays this long after it ended, and the newest ones however old they are. */
const KEPT_MS = 30 * 24 * 3_600_000;
const KEPT_RUNS = 30;
/** All together keep no more than this; past it the oldest go sooner, never the newest ones. */
const KEPT_TOGETHER_BYTES = 2 * 1024 * 1024 * 1024;
/** Past this much, a run's output is no longer kept: a program that prints without end fills no disk. */
const KEPT_BYTES = 512 * 1024 * 1024;

interface Run {
  readonly id: string;
  readonly label: string;
  readonly startedAt: number;
  readonly file: string;
  /** None for one from before this program started. */
  readonly child?: NodeChildProcess.ChildProcess;
  /** Open until the run is over: what it left going may print there still. */
  readonly log?: number;
  /** None where the system has no groups, and for one that did not start or was over before. */
  readonly group?: number | undefined;
  size: number;
  /** How it ended, once the run itself did: its file has this when the run is over. */
  last?: Buffer;
  over: boolean;
  /** When it was over. */
  endedAt?: number;
  stopped: boolean;
  /** The disk refused its end, so only `last` has it. */
  unsaved?: boolean;
  /** Said at its end, when it was stopped with everything else. */
  words?: string;
  readonly waiting: Set<() => void>;
}

/** What a later start knows a run by; while it goes on, its file's time is when it was seen last. */
interface Note {
  readonly group: number;
  readonly label: string;
  readonly startedAt: number;
}
const noteOf = (file: string) => `${file}.group`;

export interface RunsOptions {
  readonly system: ZeropsComputerSystem;
  readonly dir: string;
  /** What a run finds around it and how it is started: both follow what the person allows then. */
  readonly env: () => Readonly<Record<string, string>>;
  readonly held: (command: Command) => Command;
  readonly changed: () => void;
  /** Told each run's process as it starts. */
  readonly started?: (pid: number) => void;
}

/** Asked to end, a run has this long; then it is ended. */
const ASKED_MS = 4_000;
const STOP_WAIT_MS = 6_000;
/** Often enough that the number of a group that is gone is not another program's yet. */
const LOOK_EVERY_MS = 2_000;
const NOTE_EVERY_MS = 60_000;
/** Once a run ended, what it printed last has come when nothing more did for this long. */
const QUIET_MS = 100;
/** What it left going may print without a pause: the end waits no longer than this. */
const DRAIN_MS = 2_000;
const RESULT_LOST =
  "The connector on the computer started again while this ran, so its result is not known. What of it still runs there is in computer runs.\n";

const OUTPUT_LOST =
  "\n[The rest of this output is lost: the computer could not save it. Its disk may be full.]\n";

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
 * The mark at its start has Windows PowerShell read it as UTF-8. It ends by itself: `exit` drops
 * what PowerShell has yet to print, so `Get-ChildItem` would show nothing.
 */
export const powershellFile = (
  line: string,
): string => `\uFEFF$ProgressPreference = 'SilentlyContinue'
$OutputEncoding = [Console]::OutputEncoding = [Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
$global:LASTEXITCODE = 0
${line}
if (-not $? -and $LASTEXITCODE -eq 0) { $LASTEXITCODE = 1 }
$host.SetShouldExit($LASTEXITCODE)
`;

/**
 * One command line, as the computer's own shell takes it. PowerShell gets it as a file: given on its
 * command line, it tells its errors as XML.
 */
const shellCommand = (options: RunsOptions, id: string, line: string): Command => {
  if (options.system !== "windows") return { file: "/bin/bash", args: ["-c", line] };
  const file = NodePath.join(options.dir, `${id}.ps1`);
  NodeFS.writeFileSync(file, powershellFile(line));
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

const signal = (group: number, name: NodeJS.Signals | 0): boolean => {
  try {
    process.kill(-group, name);
    return true;
  } catch {
    return false;
  }
};

/**
 * Whether a group seen at `seenAt` is there still. Its number is nobody else's while one of it lives,
 * so another program's group has only processes that started later.
 */
const sameGroup = (group: number, seenAt: number): boolean => {
  if (!signal(group, 0)) return false;
  const said = NodeChildProcess.spawnSync("ps", ["-axo", "pgid=,etime="], {
    encoding: "utf8",
    timeout: 5_000,
  });
  return (said.stdout ?? "").split("\n").some((line) => {
    const [of, age = ""] = line.trim().split(/\s+/);
    if (Number(of) !== group) return false;
    // [[days-]hours:]minutes:seconds, whole ones.
    const [seconds = 0, minutes = 0, hours = 0, days = 0] = age.split(/[-:]/).map(Number).reverse();
    const lived = ((days * 24 + hours) * 60 + minutes) * 60 + seconds;
    return Date.now() - lived * 1_000 <= seenAt + 1_000;
  });
};

/** Nothing for one that ended before its note was kept. */
const noteIn = (file: string): Partial<Note> | undefined => {
  try {
    return JSON.parse(NodeFS.readFileSync(noteOf(file), "utf8")) as Partial<Note>;
  } catch {
    return undefined;
  }
};

/** The runs from before this program started, the oldest first; what it cut off goes. */
const foundIn = (dir: string): ReadonlyArray<Run> =>
  NodeFS.readdirSync(dir)
    .flatMap((id): ReadonlyArray<Run> => {
      const file = NodePath.join(dir, id);
      if (id.endsWith(".group")) return [];
      try {
        if (!id.includes(".")) {
          const { size, mtimeMs } = NodeFS.statSync(file);
          const run = { id, file, size, stopped: false, waiting: new Set<() => void>() };
          if (endedIn(file)) {
            const { label = "", startedAt = mtimeMs } = noteIn(file) ?? {};
            return [{ ...run, startedAt, endedAt: mtimeMs, label, over: true }];
          }
          const note = JSON.parse(NodeFS.readFileSync(noteOf(file), "utf8")) as Note;
          if (sameGroup(note.group, NodeFS.statSync(noteOf(file)).mtimeMs)) {
            return [{ ...run, ...note, last: endOf({ code: 1 }, RESULT_LOST), over: false }];
          }
        }
      } catch {
        // Not to be read: no result of anybody's.
      }
      NodeFS.rmSync(file, { recursive: true, force: true });
      NodeFS.rmSync(noteOf(file), { force: true });
      return [];
    })
    .sort((a, b) => (a.endedAt ?? a.startedAt) - (b.endedAt ?? b.startedAt));

/** Writes at `at`, the file's end, whole or not at all: after a piece cut in the middle nothing can be read. */
const writeWhole = (file: number, bytes: Uint8Array, at: number): boolean => {
  try {
    for (let done = 0; done < bytes.length;) {
      done += NodeFS.writeSync(file, bytes, done, bytes.length - done, at + done);
    }
    return true;
  } catch (error) {
    console.error(error);
  }
  try {
    NodeFS.ftruncateSync(file, at);
  } catch (error) {
    console.error(error);
  }
  return false;
};

/** What a run's file takes of its output: each piece until it has `most` bytes, then once that the rest is missing. */
export const upTo = (most: number) => {
  let told = false;
  return (kind: number, bytes: Uint8Array, size: number): Buffer | undefined => {
    if (size <= most) return piece(kind, bytes);
    if (told) return undefined;
    told = true;
    return piece(ERR, Buffer.from("\n[The rest of this output is not kept.]\n"));
  };
};

const saveEnd = (run: Run, last: Buffer): boolean => {
  try {
    const file = NodeFS.openSync(run.file, "r+");
    try {
      return writeWhole(file, last, run.size);
    } finally {
      NodeFS.closeSync(file);
    }
  } catch (error) {
    console.error(error);
    return false;
  }
};

const endOf = (end: RunEnd, words: string | undefined): Buffer =>
  Buffer.concat([
    ...(words === undefined ? [] : [piece(ERR, Buffer.from(words))]),
    piece(END, Buffer.from(JSON.stringify(end))),
  ]);

export const makeRuns = (options: RunsOptions) => {
  NodeFS.mkdirSync(options.dir, { recursive: true });
  const runs = new Map(foundIn(options.dir).map((run) => [run.id, run]));

  /** Drops what is past its time; the runs that are over stand by when they ended, the oldest first. */
  const tidy = () => {
    const over = [...runs.values()].filter((one) => one.over);
    let together = over.reduce((all, one) => all + one.size, 0);
    for (const one of over.slice(0, Math.max(0, over.length - KEPT_RUNS))) {
      const old = Date.now() - (one.endedAt ?? one.startedAt) > KEPT_MS;
      if (!old && together <= KEPT_TOGETHER_BYTES) return;
      together -= one.size;
      runs.delete(one.id);
      NodeFS.rmSync(one.file, { force: true });
      NodeFS.rmSync(noteOf(one.file), { force: true });
    }
  };
  /** The one way a run becomes over: its file says so where the disk takes it, and so does the computer. */
  const finish = (run: Run) => {
    run.over = true;
    run.endedAt = Date.now();
    if (run.log !== undefined) NodeFS.closeSync(run.log);
    if (run.last !== undefined) {
      if (saveEnd(run, run.last)) run.size += run.last.length;
      else run.unsaved = true;
    }
    // Last of those kept: the oldest end goes first, however long its run was.
    runs.delete(run.id);
    runs.set(run.id, run);
    tidy();
    options.changed();
  };
  /** Whether anything of it goes on: a computer with one is at work, and Stop ends it. */
  const going = (run: Run): boolean => {
    const left = run.last === undefined || (run.group !== undefined && signal(run.group, 0));
    if (!run.over && !left) finish(run);
    return !run.over;
  };
  /** Only a start after a crash reads it, so a run whose note cannot be kept runs all the same. */
  const note = ({ file, group, label, startedAt }: Run) => {
    if (group === undefined) return;
    try {
      NodeFS.writeFileSync(noteOf(file), JSON.stringify({ group, label, startedAt }));
    } catch (error) {
      console.error(error);
    }
  };
  tidy();
  let notedAt = Date.now();
  setInterval(() => {
    const now = [...runs.values()].filter(going);
    if (Date.now() - notedAt < NOTE_EVERY_MS) return;
    notedAt = Date.now();
    tidy();
    for (const run of now) note(run);
  }, LOOK_EVERY_MS).unref();

  const start = (input: {
    readonly line: string;
    readonly cwd: string;
    readonly label?: string | undefined;
  }): string => {
    const id = NodeCrypto.randomBytes(4).toString("hex");
    const { file, args } = options.held(shellCommand(options, id, input.line));
    const output = NodePath.join(options.dir, id);
    // Before it starts: a disk that takes no file refuses the run, and nothing goes on unseen.
    const log = NodeFS.openSync(output, "w");
    const child = NodeChildProcess.spawn(file, [...args], {
      cwd: input.cwd,
      env: options.env(),
      stdio: ["pipe", "pipe", "pipe"],
      // Its own process group, so stopping it stops what it started.
      detached: options.system !== "windows",
      windowsHide: true,
    });
    const run: Run = {
      id,
      label: input.label?.trim().slice(0, 60) || labelOf(input.line),
      startedAt: Date.now(),
      file: output,
      child,
      log,
      group: options.system === "windows" ? undefined : child.pid,
      size: 0,
      over: false,
      stopped: false,
      waiting: new Set(),
    };
    const kept = upTo(KEPT_BYTES);
    let lost = false;
    let printedAt = 0;
    const add = (kind: number, bytes: Uint8Array) => {
      printedAt = Date.now();
      if (lost || run.over) return;
      const written = kept(kind, bytes, run.size);
      if (written === undefined) return;
      if (!writeWhole(log, written, run.size)) {
        lost = true;
        return;
      }
      run.size += written.length;
      for (const wake of run.waiting) wake();
    };
    const end = (code: number) => {
      if (run.last !== undefined) return;
      run.last = endOf(
        run.stopped ? { code: STOPPED_CODE, stopped: true } : { code },
        [
          ...(lost ? [OUTPUT_LOST] : []),
          ...(run.words === undefined ? [] : [`${run.words}\n`]),
        ].join("") || undefined,
      );
      NodeFS.rmSync(`${run.file}.ps1`, { force: true });
      for (const wake of run.waiting) wake();
      if (!going(run)) return;
      note(run);
      options.changed();
    };
    child.stdin?.on("error", () => {});
    child.stdout?.on("data", (bytes: Buffer) => add(OUT, bytes));
    child.stderr?.on("data", (bytes: Buffer) => add(ERR, bytes));
    child.on("error", (error) => {
      add(ERR, Buffer.from(`${error.message}\n`));
      end(127);
    });
    const codeOf = (code: number | null, signal: NodeJS.Signals | null) =>
      code ?? 128 + (NodeOS.constants.signals[signal ?? "SIGKILL"] ?? 9);
    child.on("close", (code, signal) => end(codeOf(code, signal)));
    // What it left going can hold its output open for ever, and then no `close` comes.
    child.on("exit", (code, signal) => {
      const exitedAt = Date.now();
      // After a read of its output: a busy connector may have some of it still to take.
      const ended = () =>
        setImmediate(() => {
          const now = Date.now();
          if (now - printedAt < QUIET_MS && now - exitedAt < DRAIN_MS) {
            setTimeout(ended, QUIET_MS);
          } else {
            end(codeOf(code, signal));
          }
        });
      setTimeout(ended, QUIET_MS);
    });
    runs.set(id, run);
    note(run);
    if (child.pid !== undefined) options.started?.(child.pid);
    options.changed();
    return id;
  };

  const kill = (run: Run, name: NodeJS.Signals) => {
    if (run.group !== undefined) return void signal(run.group, name);
    const pid = run.child?.pid;
    if (options.system !== "windows" || pid === undefined) return;
    NodeChildProcess.spawn("taskkill", ["/T", "/F", "/PID", String(pid)], {
      stdio: "ignore",
      windowsHide: true,
    }).on("error", () => {});
  };

  /** Asks it to end, and ends it when it does not: a render may ignore the first. */
  const stop = (id: string): boolean => {
    const run = runs.get(id);
    if (run === undefined) return false;
    if (!going(run)) return true;
    run.stopped = true;
    kill(run, "SIGTERM");
    setTimeout(() => {
      if (going(run)) kill(run, "SIGKILL");
    }, ASKED_MS).unref();
    return true;
  };

  /**
   * Ends everything the Mate runs here and says how much of it had not ended after a while; `words`
   * go to whoever reads a run.
   */
  const stopEach = async (words: string): Promise<number> => {
    const meant = [...runs.values()].filter(going);
    for (const run of meant) {
      run.words = words;
      stop(run.id);
    }
    const left = () => meant.filter(going).length;
    for (const until = Date.now() + STOP_WAIT_MS; left() > 0 && Date.now() < until;) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return left();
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
      /** Where the run's own end is told while what it left prints on. */
      let till: number | undefined;
      while (!gone) {
        if (run.last !== undefined && (!run.over || run.unsaved)) till ??= run.size;
        const size = till ?? run.size;
        if (at < size) {
          const { bytesRead } = await file.read(buffer, 0, Math.min(buffer.length, size - at), at);
          at += bytesRead;
          if (!to.write(Buffer.from(buffer.subarray(0, bytesRead)))) {
            await new Promise<void>((resolve) => {
              wake = resolve;
              to.once("drain", resolve);
            });
          }
          continue;
        }
        // What it left goes on: whoever waits for the run itself waits no longer.
        if (till !== undefined) {
          to.write(run.last?.subarray(at - till));
          break;
        }
        if (run.over) break;
        await new Promise<void>((resolve) => {
          wake = resolve;
          if (at < run.size || run.last !== undefined || gone) resolve();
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
    stopEach,
    follow,
    has: (id: string) => runs.has(id),
    input: (id: string) => runs.get(id)?.child?.stdin ?? undefined,
    /** What goes on here, also what a run that ended left going. */
    running: (): ReadonlyArray<ZeropsComputerRun> =>
      [...runs.values()]
        .filter(going)
        .map(({ id, label, startedAt }) => ({ id, label, startedAt })),
    /** The process groups of what runs. */
    groups: (): ReadonlyArray<number> =>
      [...runs.values()]
        .filter(going)
        .flatMap((run) => (run.group === undefined ? [] : [run.group])),
    /** The program is leaving: nothing it started outlives it unseen. */
    stopAll: () => {
      for (const run of [...runs.values()].filter(going)) {
        kill(run, "SIGKILL");
        if (run.last !== undefined) finish(run);
      }
    },
  };
};
export type Runs = ReturnType<typeof makeRuns>;
