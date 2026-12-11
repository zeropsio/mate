/**
 * What a boot's reads folded, for its boot line (`Mate engine: booted`): how many owners were read,
 * how many events their folds crossed, and the reads slow enough to name.
 */
import type { OwnerFold } from "./store/EngineStore.ts";

/** A read at boot slower than this is named in the boot line. */
export const SLOW_READ_MS = 50;
/** At most this many slow reads are named, slowest first. */
export const SLOW_READS_LISTED = 10;

/** One boot read: the fold it ran (from its own key's snapshot seq to its head) and its ms. */
export interface FoldRead {
  readonly fold: OwnerFold;
  readonly ms: number;
}

export interface SlowRead {
  readonly owner: string;
  /** The seq of the snapshot the read started from (0 with none). */
  readonly from: number;
  readonly head: number;
  readonly ms: number;
}

export interface BootFolds {
  readonly owners: number;
  /** Events the reads folded: each owner's head less the seq it started from. */
  readonly events: number;
  readonly ms: number;
  readonly slow: ReadonlyArray<SlowRead>;
}

export const bootFolds = (reads: ReadonlyArray<FoldRead>): BootFolds => ({
  owners: reads.length,
  events: reads.reduce((sum, read) => sum + read.fold.head - read.fold.from, 0),
  ms: reads.reduce((sum, read) => sum + read.ms, 0),
  slow: reads
    .filter((read) => read.ms > SLOW_READ_MS)
    .toSorted((a, b) => b.ms - a.ms)
    .slice(0, SLOW_READS_LISTED)
    .map(({ fold, ms }) => ({ owner: fold.owner, from: fold.from, head: fold.head, ms })),
});
