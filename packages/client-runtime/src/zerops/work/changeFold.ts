/**
 * A change whose work went into another: neither dropped nor work of its own. Folded, its work goes
 * on in the Draft that holds it; HQ says so two ways: `heldBy` on the folded Draft while it is
 * open, and the holder's `holds` entry admitted `combined`, which the holder's record keeps saying
 * once its Mate closed the folded one. Carried, another change's landing took every commit of it to
 * `main` and HQ closed it (`landedWith`): it went out merged with that change. A change that merged
 * on its own is in neither: it landed itself.
 *
 * The one answer of whether a change's work went into another and which: every surface that draws
 * a change's standing (its token, its Draft chip, its link chip, the Board, its sheet, its card in
 * the conversation) reads it.
 */
import type { HqChange } from "@t3tools/shared/hqChanges";

type FoldFacts = Pick<HqChange, "number"> & {
  readonly [Field in "holds" | "heldBy" | "landedWith" | "mergedAt"]?: HqChange[Field] | undefined;
};

/** Where a change's work went: the change that holds it, and whether that one's landing carried it. */
export interface ChangeFold {
  readonly into: number;
  /** A landing carried it (`landedWith`): it went out merged with `into`. */
  readonly carried?: true;
}

/**
 * Each change of an application whose work went into another, by its number. HQ says `heldBy` and
 * `holds` only on an open change and `landedWith` only on a closed one, so no state is read here.
 */
export function changeFolds(
  changes: ReadonlyArray<FoldFacts>,
): Readonly<Record<number, ChangeFold>> {
  const merged = new Set(
    changes.filter(({ mergedAt }) => (mergedAt ?? null) !== null).map(({ number }) => number),
  );
  const folds: Record<number, ChangeFold> = {};
  for (const change of changes) {
    if (change.landedWith !== undefined && !merged.has(change.number))
      folds[change.number] = { into: change.landedWith, carried: true };
  }
  for (const change of changes) {
    const held = (number: number) => !merged.has(number) && folds[number] === undefined;
    if (change.heldBy !== undefined && held(change.number))
      folds[change.number] = { into: change.heldBy };
    for (const { number, admitted } of change.holds ?? []) {
      if (admitted === "combined" && held(number)) folds[number] = { into: change.number };
    }
  }
  return folds;
}
