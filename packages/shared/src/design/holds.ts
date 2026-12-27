/**
 * Which steps a text folds, as a Mate says it beside the text (`DesignFile.holds`): per seat the
 * clocks of its steps the text holds, as ranges ("1-14,16"), the Mate's own `see` of that file. A
 * canvas folds over the text only the steps it does not hold. Pure.
 */

/** Per seat, its clocks as ranges: `[["id-Juno.k2", "1-14,16"]]`. */
export type HoldsSaid = ReadonlyArray<readonly [seat: string, clocks: string]>;

/**
 * The stamps a text holds, said as its holds: seats in order, each one's clocks as ranges. `upTo`:
 * per seat, a counter every one of whose steps up to it the text holds (what the project's saves
 * hold of the file); `steps`: each step it holds besides; `also`: what another text's holds say
 * that this one holds too (the version a step was made on).
 */
export function holdsSaid(
  steps: Iterable<{ readonly seat: string; readonly clock: number }>,
  upTo: ReadonlyMap<string, number> = new Map(),
  also: HoldsSaid = [],
): HoldsSaid {
  const bySeat = new Map<string, Set<number>>();
  for (const { seat, clock } of steps) bySeat.set(seat, (bySeat.get(seat) ?? new Set()).add(clock));
  const given = new Map<string, Array<[number, number]>>();
  const to = (seat: string) => given.get(seat) ?? given.set(seat, []).get(seat)!;
  for (const [seat, said] of also)
    for (const run of said.split(",")) {
      const [from, end = from] = run.split("-").map(Number);
      if (from !== undefined && end !== undefined) to(seat).push([from, end]);
    }
  for (const [seat, end] of upTo) if (end >= 1) to(seat).push([1, end]);
  for (const [seat, clocks] of bySeat) for (const clock of clocks) to(seat).push([clock, clock]);
  return [...given.keys()]
    .toSorted((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((seat) => {
      const runs: Array<[number, number]> = [];
      for (const [from, end] of given.get(seat)!.toSorted((a, b) => a[0] - b[0])) {
        const last = runs.at(-1);
        if (last !== undefined && from <= last[1] + 1) last[1] = Math.max(last[1], end);
        else runs.push([from, end]);
      }
      const said = runs.map(([from, end]) =>
        from === end ? String(from) : `${String(from)}-${String(end)}`,
      );
      return [seat, said.join(",")] as const;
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
