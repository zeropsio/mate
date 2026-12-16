/**
 * A change folded into another: its work goes on in the Draft that holds it, so it is neither
 * dropped nor work of its own. HQ says it two ways: `heldBy` on the folded Draft while it is open,
 * and the holder's `holds` entry admitted `combined`, which the holder's record keeps saying once
 * its Mate closed the folded one. A change that merged, or that a landing carried (`landedWith`),
 * is no longer folded: it landed.
 *
 * The one answer of whether a change was folded and where its work went: every surface that draws
 * a change's standing (its token, its Draft chip, its link chip, the Board, its sheet) reads it.
 */
import type { HqChange } from "@t3tools/shared/hqChanges";

type FoldFacts = Pick<HqChange, "number"> & {
  readonly [Field in "holds" | "heldBy" | "landedWith" | "mergedAt"]?: HqChange[Field] | undefined;
};

/**
 * Each folded change of an application by its number, with the number of the Draft that holds it.
 * HQ says `heldBy` and `holds` only on an open change, so neither needs its state read here.
 */
export function changeFolds(changes: ReadonlyArray<FoldFacts>): Readonly<Record<number, number>> {
  const landed = new Set(
    changes
      .filter(({ mergedAt, landedWith }) => (mergedAt ?? null) !== null || landedWith !== undefined)
      .map(({ number }) => number),
  );
  const folds: Record<number, number> = {};
  for (const change of changes) {
    if (change.heldBy !== undefined && !landed.has(change.number))
      folds[change.number] = change.heldBy;
    for (const { number, admitted } of change.holds ?? []) {
      if (admitted === "combined" && !landed.has(number)) folds[number] ??= change.number;
    }
  }
  return folds;
}
