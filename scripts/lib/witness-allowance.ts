export interface ReplayTiming {
  readonly cpuMs: number;
  readonly wallMs: number;
}

/** A file whose own CPU is this small is measured mostly as noise, such as the mutated module's transform. */
const FLOOR_CPU_MS = 500;

/** Each witness gets twice its file's unmutated CPU cost, and never less than the floor. */
export function replayAllowanceFailure(
  unmutated: ReplayTiming,
  witnessCount: number,
  used: ReplayTiming,
): string | undefined {
  const limitMs = Math.max(unmutated.cpuMs * 2, FLOOR_CPU_MS) * witnessCount;
  if (used.cpuMs <= limitMs) return undefined;
  return `over allowance (${(used.cpuMs / 1000).toFixed(2)} of ${(limitMs / 1000).toFixed(2)} CPU-s, ${(used.wallMs / 1000).toFixed(2)}s wall)`;
}
