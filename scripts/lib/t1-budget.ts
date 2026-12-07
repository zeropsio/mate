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

export function t1CpuBudget(reports: ReadonlyArray<string>, budgetSeconds: number) {
  const cpuSeconds = workerCpuMicroseconds(reports) / 1e6;
  return { cpuSeconds, overBudget: cpuSeconds > budgetSeconds };
}
