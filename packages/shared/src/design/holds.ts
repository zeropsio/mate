/**
 * Which steps a text folds, as a Mate says it beside the text (`DesignFile.holds`): per seat the
 * clocks of its steps the text holds, as ranges ("1-14,16"), the Mate's own `see` of that file,
 * and the clocks of that seat's steps on the file this Mate heard and let go. A canvas folds over
 * the text only the steps it does not hold, and none it let go. Pure.
 */

/**
 * Per seat, its clocks held as ranges, then those let go where there are any:
 * `[["id-Juno.k2", "1-14,16"], ["id-Mira.k7", "", "3-4"]]`.
 */
export type HoldsSaid = ReadonlyArray<readonly [seat: string, clocks: string, letGo?: string]>;

/** Clocks as ranges: "1-14,16". */
const rangesOf = (runs: ReadonlyArray<readonly [number, number]>): string => {
  const joined: Array<[number, number]> = [];
  for (const [from, end] of runs.toSorted((a, b) => a[0] - b[0])) {
    const last = joined.at(-1);
    if (last !== undefined && from <= last[1] + 1) last[1] = Math.max(last[1], end);
    else joined.push([from, end]);
  }
  return joined
    .map(([from, end]) => (from === end ? String(from) : `${String(from)}-${String(end)}`))
    .join(",");
};

/** Whether ranges said as "1-14,16" name `clock`. */
const inRanges = (said: string | undefined, clock: number): boolean =>
  said !== undefined &&
  said !== "" &&
  said.split(",").some((run) => {
    const [from, to = from] = run.split("-").map(Number);
    return from !== undefined && to !== undefined && clock >= from && clock <= to;
  });

/**
 * The stamps a text holds, said as its holds: seats in order, each one's clocks as ranges. `upTo`:
 * per seat, a counter every one of whose steps up to it the text holds (what the project's saves
 * hold of the file); `steps`: each step it holds besides; `also`: what another text's holds say
 * that this one holds too (the version a step was made on); `letGo`: the steps of the file this
 * Mate heard and let go.
 */
export function holdsSaid(
  steps: Iterable<{ readonly seat: string; readonly clock: number }>,
  upTo: ReadonlyMap<string, number> = new Map(),
  also: HoldsSaid = [],
  letGo: Iterable<{ readonly seat: string; readonly clock: number }> = [],
): HoldsSaid {
  const bySeat = new Map<string, Set<number>>();
  for (const { seat, clock } of steps) bySeat.set(seat, (bySeat.get(seat) ?? new Set()).add(clock));
  const given = new Map<string, Array<[number, number]>>();
  const to = (seat: string) => given.get(seat) ?? given.set(seat, []).get(seat)!;
  for (const [seat, said] of also)
    for (const run of said === "" ? [] : said.split(",")) {
      const [from, end = from] = run.split("-").map(Number);
      if (from !== undefined && end !== undefined) to(seat).push([from, end]);
    }
  for (const [seat, end] of upTo) if (end >= 1) to(seat).push([1, end]);
  for (const [seat, clocks] of bySeat) for (const clock of clocks) to(seat).push([clock, clock]);
  const gone = new Map<string, Array<[number, number]>>();
  for (const { seat, clock } of letGo) gone.set(seat, [...(gone.get(seat) ?? []), [clock, clock]]);
  return [...new Set([...given.keys(), ...gone.keys()])]
    .toSorted((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((seat) => {
      const held = rangesOf(given.get(seat) ?? []);
      const dropped = gone.get(seat);
      return dropped === undefined
        ? ([seat, held] as const)
        : ([seat, held, rangesOf(dropped)] as const);
    });
}

/** Whether a text's holds hold the step stamped `seat` at `clock`. */
export function holdsStep(said: HoldsSaid, seat: string, clock: number): boolean {
  return inRanges(said.find(([one]) => one === seat)?.[1], clock);
}

/** Whether a text's holds say its Mate let go the step stamped `seat` at `clock`. */
export function letGoStep(said: HoldsSaid, seat: string, clock: number): boolean {
  return inRanges(said.find(([one]) => one === seat)?.[2], clock);
}
