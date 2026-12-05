export interface ReplayTiming {
  readonly cpuMs: number;
  readonly wallMs: number;
}

/** Each witness gets twice its file's unmutated CPU cost. */
export function replayAllowanceFailure(
  unmutated: ReplayTiming,
  witnessCount: number,
  used: ReplayTiming,
): string | undefined {
  const limitMs = unmutated.cpuMs * witnessCount * 2;
  if (used.cpuMs <= limitMs) return undefined;
  return `over allowance (${(used.cpuMs / 1000).toFixed(2)} of ${(limitMs / 1000).toFixed(2)} CPU-s, ${(used.wallMs / 1000).toFixed(2)}s wall)`;
}
