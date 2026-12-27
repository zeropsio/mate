// @effect-diagnostics nodeBuiltinImport:off globalTimers:off
/**
 * What the Mate runs stands behind the person's own work: on a Mac in the system's background class
 * while somebody is at it, at full speed once nobody touched it for a while; on Linux and Windows
 * at a lower priority all the time, which costs nothing where nobody else wants the processor.
 *
 * @module computer/host/beside
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeOS from "node:os";

import type { ZeropsComputerSystem } from "@t3tools/contracts";

import type { Command } from "./confine.ts";

const LOOK_EVERY_MS = 5_000;
/** The command's own start loses what was set on it, so it is looked at again soon after. */
const FIRST_LOOK_MS = 300;
/** The priority the background class leaves a process. */
const BACKGROUND_PRIORITY = 4;

/** The command that starts at a lower priority, where the system sets it at the start. */
export const lowered = (system: ZeropsComputerSystem, command: Command): Command =>
  system === "linux"
    ? { file: "nice", args: ["-n", "10", command.file, ...command.args] }
    : command;

/** The processes of these groups that are not in the class they should be in, from `ps`'s pid, group and priority. */
export const misplaced = (
  ps: string,
  groups: ReadonlySet<number>,
  background: boolean,
): ReadonlyArray<number> =>
  ps.split("\n").flatMap((line) => {
    const [pid = 0, group = 0, priority = 0] = line.trim().split(/\s+/).map(Number);
    return groups.has(group) && priority <= BACKGROUND_PRIORITY !== background ? [pid] : [];
  });

const said = (file: string, args: ReadonlyArray<string>) =>
  new Promise<string>((resolve) => {
    NodeChildProcess.execFile(file, [...args], { timeout: 5_000 }, (_error, stdout) =>
      resolve(String(stdout)),
    );
  });

export const makeBeside = (options: {
  readonly system: ZeropsComputerSystem;
  /** The process groups of what runs now. */
  readonly groups: () => ReadonlyArray<number>;
  /** Whether somebody is at this Mac. */
  readonly somebody: () => Promise<boolean>;
}) => {
  /** One that put itself into the class stays there, whatever it is told. */
  let told = new Set<number>();
  let toldBackground: boolean | undefined;
  let looking = false;
  const look = async () => {
    const groups = new Set(options.groups());
    if (looking || groups.size === 0) return;
    looking = true;
    try {
      const background = await options.somebody();
      if (background !== toldBackground) told = new Set();
      toldBackground = background;
      const pids = misplaced(
        await said("/bin/ps", ["-A", "-o", "pid=,pgid=,pri="]),
        groups,
        background,
      ).filter((pid) => background || !told.has(pid));
      for (const pid of pids) {
        told.add(pid);
        await said("/usr/sbin/taskpolicy", [background ? "-b" : "-B", "-p", String(pid)]);
      }
    } finally {
      looking = false;
    }
  };
  if (options.system === "mac") setInterval(() => void look(), LOOK_EVERY_MS).unref();
  return {
    /** A run has just started as this process. */
    started: (pid: number) => {
      if (options.system === "mac") setTimeout(() => void look(), FIRST_LOOK_MS).unref();
      if (options.system !== "windows") return;
      try {
        NodeOS.setPriority(pid, NodeOS.constants.priority.PRIORITY_BELOW_NORMAL);
      } catch {
        // It ended already.
      }
    },
  };
};
