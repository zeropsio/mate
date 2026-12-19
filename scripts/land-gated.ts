/**
 * Whether a landing's tip was gated before the landing started: `passed` (ZBOARD_GATE_PASSED, set by
 * `bench ship` after the same `gate-changed.ts --base origin/main` the landing runs passed) names exactly
 * `tip`, its tree and parent alike. Any other tip, or none named, is gated by the landing itself.
 */
export function gatedBefore(tip: string, passed: string | undefined): boolean {
  return passed === tip;
}
