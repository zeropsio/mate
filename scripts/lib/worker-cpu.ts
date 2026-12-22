// @effect-diagnostics nodeBuiltinImport:off -- host test runners' CPU.
import * as NodeFS from "node:fs";

/** Sum the user and system CPU microseconds reported once by each Vitest worker. */
export function workerCpuMicroseconds(reports: ReadonlyArray<string>): number {
  let cpuMicroseconds = 0;
  for (const report of reports) {
    for (const line of report.trimEnd().split("\n")) {
      const usage = /^(\d+) (\d+)$/u.exec(line);
      if (!usage?.[1] || !usage[2]) throw new Error("T1: invalid worker CPU report");
      const user = Number(usage[1]);
      const system = Number(usage[2]);
      cpuMicroseconds += user + system;
    }
  }
  return cpuMicroseconds;
}

/**
 * A stage's command, run by a shell that writes its CPU times to `path`: every process the stage
 * started and waited for counts. A stop reaches the stage, and the shell ends with its status.
 */
export const measuredCommand = (path: string, command: string, args: ReadonlyArray<string>) => ({
  command: "/bin/sh",
  args: [
    "-c",
    `trap : TERM; "$@"; code=$?; command times > "$0"; exit $code`,
    path,
    command,
    ...args,
  ],
});

/** The CPU seconds (user + sys) of a `measuredCommand`, or undefined when its shell wrote none. */
export function stageCpuSeconds(path: string): number | undefined {
  let report: string;
  try {
    report = NodeFS.readFileSync(path, "utf8");
  } catch {
    // A measure is never the stage's verdict.
    return undefined;
  }
  // `times` prints the shell's own line, then its children's: user and system, as 1m2.34s.
  const children = report.split("\n")[1] ?? "";
  const times = [...children.matchAll(/(\d+)m([\d.]+)s/gu)];
  if (times.length !== 2) return undefined;
  return times.reduce(
    (sum, [, minutes, seconds]) => sum + Number(minutes) * 60 + Number(seconds),
    0,
  );
}
