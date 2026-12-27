/**
 * Dollars said as whole parts that add up to the whole said: cents of a total, percents of a
 * month. The whole is rounded once, each part takes its whole units and the units left go one each
 * to the parts with the largest remainders, the earlier part first on a tie. Rounding each part
 * on its own would show $0.19 + $0.19 under a total of $0.39, or shares that add up to 95%.
 *
 * @module data/projections/shares
 */

/** Whole units of `exact` parts that add up to `total`, by largest remainder. */
function shareOut(exact: ReadonlyArray<number>, total: number): Array<number> {
  const parts = exact.map(Math.floor);
  let left = total - parts.reduce((sum, value) => sum + value, 0);
  const byRemainder = exact
    .map((value, at) => ({ at, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder || a.at - b.at);
  for (const { at } of byRemainder) {
    if (left <= 0) break;
    parts[at] = (parts[at] ?? 0) + 1;
    left -= 1;
  }
  return parts;
}

/** Share the displayed total, or round the sum once when this is the first split. */
export function shareCents(
  usd: ReadonlyArray<number>,
  totalCents?: number,
): { total: number; parts: Array<number> } {
  const exact = usd.map((value) => value * 100);
  const total = totalCents ?? Math.round(exact.reduce((sum, value) => sum + value, 0));
  return { total, parts: shareOut(exact, total) };
}

/**
 * Each part's whole percent of their sum, adding up to 100; a part at or below nothing (a refund)
 * takes none, and none takes any where nothing cost anything.
 */
export function sharePercents(usd: ReadonlyArray<number>): Array<number> {
  const counted = usd.map((value) => Math.max(0, value));
  const sum = counted.reduce((total, value) => total + value, 0);
  if (sum <= 0) return counted.map(() => 0);
  return shareOut(
    counted.map((value) => (value / sum) * 100),
    100,
  );
}
