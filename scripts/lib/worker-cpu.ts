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

/** The file the gate names for each stage; a stage that measures its CPU writes the seconds there. */
export const stageCpuVariable = "MATE_GATE_CPU";

/**
 * Hands a stage's CPU seconds to the gate's checks log when the gate runs the stage. A failed write
 * is ignored: the number is a measure, never the stage's verdict.
 */
export function reportStageCpu(seconds: number): void {
  const path = process.env[stageCpuVariable];
  if (!path) return;
  try {
    NodeFS.writeFileSync(path, `${seconds.toFixed(2)}\n`);
  } catch {
    // The stage's verdict is its checks', never its measure's.
  }
}

/** The CPU seconds a stage wrote, or undefined when it measured none or its file holds no number. */
export function stageCpuSeconds(path: string): number | undefined {
  let text: string;
  try {
    text = NodeFS.readFileSync(path, "utf8").trim();
  } catch {
    return undefined;
  }
  const seconds = Number(text);
  return text && Number.isFinite(seconds) ? seconds : undefined;
}
