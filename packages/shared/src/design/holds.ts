/**
 * Which steps a text folds, as a Mate says it beside the text (`DesignFile.holds`): per seat the
 * clocks of its steps the text holds, as ranges ("1-14,16"), the Mate's own `see` of that file. A
 * canvas folds over the text only the steps it does not hold. Pure.
 */

/** Per seat, its clocks as ranges: `[["id-Juno.k2", "1-14,16"]]`. */
export type HoldsSaid = ReadonlyArray<readonly [seat: string, clocks: string]>;

/** The stamps of `steps`, said as a text's holds: seats in order, each one's clocks as ranges. */
export function holdsSaid(
  steps: Iterable<{ readonly seat: string; readonly clock: number }>,
): HoldsSaid {
  const bySeat = new Map<string, Set<number>>();
  for (const { seat, clock } of steps) bySeat.set(seat, (bySeat.get(seat) ?? new Set()).add(clock));
  return [...bySeat]
    .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([seat, clocks]) => {
      const sorted = [...clocks].toSorted((a, b) => a - b);
      const runs: string[] = [];
      for (let at = 0; at < sorted.length;) {
        let end = at;
        while (end + 1 < sorted.length && sorted[end + 1] === sorted[end]! + 1) end += 1;
        runs.push(end === at ? String(sorted[at]) : `${String(sorted[at])}-${String(sorted[end])}`);
        at = end + 1;
      }
      return [seat, runs.join(",")] as const;
    });
}

/** Whether a text's holds hold the step stamped `seat` at `clock`. */
export function holdsStep(said: HoldsSaid, seat: string, clock: number): boolean {
  const clocks = said.find(([one]) => one === seat)?.[1];
  if (clocks === undefined) return false;
  return clocks.split(",").some((run) => {
    const [from, to = from] = run.split("-").map(Number);
    return from !== undefined && to !== undefined && clock >= from && clock <= to;
  });
}
