/**
 * What a Mate's app bar shows at a width: it gives up room in a fixed order, and only as far as it
 * must. At each step it first draws its parts closer together, then lets the next one go. Words go
 * first, then what only spaces the parts; never dropped: the Mate's face, the Board's count, both
 * stop figures, the crews' cluster (a press at every width) and the Release count; the taken tasks'
 * "+N" goes last of all.
 *
 * Pure: the bar measures itself at every step and draws this answer.
 */

/** What the pill lets go, in order: each step keeps every one before it. */
export const PILL_FOLDS = [
  /** The stops' names: their glyphs and figures stay. */
  "stop-names",
  /** The project's name: its mark stands in its place, and its version chip stays. */
  "project-name",
  /** Board's word: its icon and count stay. */
  "board-word",
  /** The "+N" beside the crews' cluster: the cluster stays. */
  "crew",
  /** Release's word: its mark and count stay. */
  "release-word",
  /** The Mate's name: its face and the crews' cluster stay; a crewmate's chip keeps its face. */
  "mate-name",
  /** The version: the project's mark stays. */
  "version",
  /** The stops' two-figure slots: each figure takes its own width. */
  "figure-slots",
  /** The crews' cluster at 32: it draws at 20, its corner the needs-you dot only. */
  "cluster-small",
  /** The hairlines between the parts: the parts touch, each on its own press. */
  "rules",
  /** The taken tasks' "+N" beside In progress. */
  "queued",
] as const;

/** One of the steps the pill lets go. */
export type PillFoldId = (typeof PILL_FOLDS)[number];

/**
 * The pill's widths as measured at each step: index `folds` is the width with that many of
 * `PILL_FOLDS` let go, at its own spacing (`loose`) and drawn closer (`tight`). Each holds
 * `PILL_FOLDS.length + 1` widths.
 */
export interface PillParts {
  readonly loose: ReadonlyArray<number>;
  readonly tight: ReadonlyArray<number>;
}

export interface PillFold {
  /** How many of `PILL_FOLDS` it lets go, from the first. */
  readonly folds: number;
  readonly tight: boolean;
}

/** The fewest folds that fit `width`; past the last, everything folded. */
export function pillFold(width: number, parts: PillParts): PillFold {
  for (let folds = 0; folds <= PILL_FOLDS.length; folds += 1) {
    if ((parts.loose[folds] ?? 0) <= width) return { folds, tight: false };
    if ((parts.tight[folds] ?? 0) <= width) return { folds, tight: true };
  }
  return { folds: PILL_FOLDS.length, tight: true };
}
