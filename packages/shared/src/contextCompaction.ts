/**
 * When a conversation is near the point where its agent compacts: the one rule the engine's
 * compaction between turns and the offer to summarise after a break both read
 * (docs/architecture/agent-run-options.md, "Context size and compaction"). The point is the
 * reading's `autoCompactThreshold`, set from the compaction window; a reading without one is
 * never near.
 */
export const NEAR_COMPACTION_SHARE = 0.75;

/** The context size from which Mate compacts between turns, for an agent compacting at `point`. */
export function compactionStart(point: number): number {
  return Math.round(point * NEAR_COMPACTION_SHARE);
}

export function nearCompactionPoint(usage: {
  readonly usedTokens: number;
  readonly autoCompactThreshold?: number | null | undefined;
}): boolean {
  const point = usage.autoCompactThreshold;
  return typeof point === "number" && point > 0 && usage.usedTokens >= compactionStart(point);
}
