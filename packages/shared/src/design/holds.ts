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
 * hold of the file); `steps`: each step it holds besides.
 */
export function holdsSaid(
  steps: Iterable<{ readonly seat: string; readonly clock: number }>,
  upTo: ReadonlyMap<string, number> = new Map(),
): HoldsSaid {
  const bySeat = new Map<string, Set<number>>();
  for (const { seat, clock } of steps) bySeat.set(seat, (bySeat.get(seat) ?? new Set()).add(clock));
  return [...new Set([...upTo.keys(), ...bySeat.keys()])]
    .toSorted((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((seat) => {
      const runs: Array<[number, number]> = [];
      const to = upTo.get(seat);
      if (to !== undefined && to >= 1) runs.push([1, to]);
      for (const clock of [...(bySeat.get(seat) ?? [])].toSorted((a, b) => a - b)) {
        const last = runs.at(-1);
        if (last !== undefined && clock <= last[1] + 1) last[1] = Math.max(last[1], clock);
        else runs.push([clock, clock]);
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
