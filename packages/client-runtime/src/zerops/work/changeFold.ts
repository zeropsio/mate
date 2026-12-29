/**
 * A change whose work went into another: neither dropped nor work of its own. Folded, its work goes
 * on in the Draft that holds it: HQ names that Draft on the folded one, `heldBy`, while both are
 * open (`zeropsio/mate-hq:spec/changes.md`, Base and Holds). Carried, another change's landing took
 * every commit of it to `main` and HQ closed it (`landedWith`): it went out merged with that change.
 * A change that merged on its own is in neither: it landed itself.
 *
 * The one answer of whether a change's work went into another and which: every surface that draws
 * a change's standing (its token, its Draft chip, its link chip, the Board, its sheet, its card in
 * the conversation) reads it.
 */
import type { HqChange } from "@t3tools/shared/hqChanges";

import type { WorkStop } from "../phaseWords.ts";

type FoldFacts = Pick<HqChange, "number"> & {
  readonly [Field in "heldBy" | "landedWith" | "mergedAt"]?: HqChange[Field] | undefined;
};

/** Where a change's work went: the change that holds it, and whether that one's landing carried it. */
export interface ChangeFold {
  readonly into: number;
  /** A landing carried it (`landedWith`): it went out merged with `into`. */
  readonly carried?: true;
  /** HQ does not list `into` (deleted, or older than its list): the number names it, no press. */
  readonly unlisted?: true;
}

/**
 * Each change of an application whose work went into another, by its number, whatever order HQ
 * lists them in. A change's own record decides: `landedWith` carried it, else `heldBy` names its
 * holder; a record that names neither went into no other.
 */
export function changeFolds(
  changes: ReadonlyArray<FoldFacts>,
): Readonly<Record<number, ChangeFold>> {
  const listed = new Set(changes.map(({ number }) => number));
  const folds: Record<number, ChangeFold> = {};
  for (const change of changes) {
    if ((change.mergedAt ?? null) !== null) continue;
    if (change.landedWith !== undefined) {
      const gone = !listed.has(change.landedWith);
      folds[change.number] = {
        into: change.landedWith,
        carried: true,
        ...(gone ? { unlisted: true } : {}),
      };
      continue;
    }
    const into = change.heldBy;
    if (into !== undefined) folds[change.number] = { into };
  }
  return folds;
}

/**
 * Where a press on a change's number leads: the listed change whose landing carried it, else its own. A
 * Draft another open one holds leads to its own card, which names its holder.
 */
export function foldLead(number: number, fold: ChangeFold | undefined): number {
  return fold?.carried === true && fold.unlisted !== true ? fold.into : number;
}

/**
 * The stop a change whose work went into another stands at: Merged once a landing carried it,
 * whatever its carrier has reached since; else where its holder stands (`holderStop`, once HQ
 * answers for it), at Draft before. Its token, its ended row and its link chip stand it there.
 */
export function foldedStop(fold: ChangeFold, holderStop?: WorkStop): WorkStop {
  return fold.carried === true ? 3 : (holderStop ?? 1);
}
