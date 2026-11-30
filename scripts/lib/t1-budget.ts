/** Account for user and system time from each package's POSIX time report. */
export function t1CpuBudget(timings: ReadonlyArray<string>, budgetSeconds: number) {
  let cpuMilliseconds = 0;
  for (const timing of timings) {
    const usage = /^user[ \t]+(\d+(?:[.,]\d+)?)\r?\nsys[ \t]+(\d+(?:[.,]\d+)?)$/mu.exec(timing);
    if (!usage?.[1] || !usage[2]) throw new Error("T1: timing report lacks user or system time");
    const user = Number(usage[1].replace(",", "."));
    const system = Number(usage[2].replace(",", "."));
    cpuMilliseconds += Math.round((user + system) * 1000);
  }
  const cpuSeconds = cpuMilliseconds / 1000;
  return { cpuSeconds, overBudget: cpuSeconds > budgetSeconds };
}
