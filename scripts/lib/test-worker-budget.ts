/** Divide a host's test workers between concurrent jobs; an unset budget keeps Vitest's default. */
export function testWorkerBudget(jobs: string | undefined, cores: number): number | undefined {
  if (jobs === undefined) return undefined;
  const count = Number(jobs);
  if (!Number.isSafeInteger(count) || count < 1)
    throw new Error("MATE_TEST_JOBS must be a positive integer");
  // Leave one core for the runner, transforms and build tools, as Vitest does by default.
  return Math.max(1, Math.floor(Math.max(1, cores - 1) / count));
}

/**
 * Split one run's workers between the packages it runs at once, by their file counts. Each package
 * gets at least one worker and never more than its files; without this every package's Vitest
 * sized its pool to the whole host, so one run of six packages started about six hosts' workers.
 */
export function packageWorkerShares(fileCounts: ReadonlyArray<number>, workers: number): number[] {
  const total = fileCounts.reduce((sum, count) => sum + count, 0);
  return fileCounts.map((count) =>
    Math.max(1, Math.min(count, Math.floor((workers * count) / total))),
  );
}
