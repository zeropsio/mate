/**
 * What a Mate's app bar shows at a width: it gives up room in a fixed order, and only as far as it
 * must. At each step it first draws its parts closer together, then lets the next one go. Never
 * dropped: the Board's count, both stop figures, the crews' cluster (a press at every width) and
 * the Release count; the taken tasks' "+N" goes last of all.
 *
 * Pure: the bar measures its parts and draws this answer.
 */

/** What the pill lets go, in order: each step keeps every one before it. */
export const PILL_FOLDS = [
  /** The stops' names: their glyphs and figures stay. */
  "stop-names",
  /** The project's name: its version chip stays. */
  "project-name",
  /** Board's word: its icon and count stay. */
  "board-word",
  /** The "+N" beside the crews' cluster: the cluster stays. */
  "crew",
  /** Release's word: its mark and count stay. */
  "release-word",
  /** The Mate's name: its face and the crews' cluster stay; a crewmate's chip keeps its face. */
  "mate-name",
  /** The version: the project shows as its mark. */
  "version",
  /** The stops' two-figure slots: each figure takes its own width. */
  "figure-slots",
  /** The crews' cluster at 32: it draws at 20, its corner the needs-you dot only. */
  "cluster-small",
  /** The taken tasks' "+N" beside In progress. */
  "queued",
] as const;

export type PillFoldId = (typeof PILL_FOLDS)[number];

/** The pill's widths, measured unfolded. */
export interface PillParts {
  /** The whole pill with nothing folded, at its own spacing. */
  readonly full: number;
  /** What its closer spacing frees. */
  readonly tightens: number;
  /** What letting each part go frees. */
  readonly frees: Readonly<Record<PillFoldId, number>>;
}

export interface PillFold {
  /** How many of `PILL_FOLDS` it lets go, from the first. */
  readonly folds: number;
  readonly tight: boolean;
}

/** The fewest folds that fit `width`; past the last, everything folded. */
export function pillFold(width: number, parts: PillParts): PillFold {
  let freed = 0;
  for (const [folds, frees] of [0, ...PILL_FOLDS.map((id) => parts.frees[id])].entries()) {
    freed += frees;
    if (parts.full - freed <= width) return { folds, tight: false };
    if (parts.full - freed - parts.tightens <= width) return { folds, tight: true };
  }
  return { folds: PILL_FOLDS.length, tight: true };
}

/** Whether a fold answer lets `part` go. */
export function folded(fold: PillFold, part: PillFoldId): boolean {
  return PILL_FOLDS.indexOf(part) < fold.folds;
}
