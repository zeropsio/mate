import type { RelayAgentAwarenessPhase } from "@t3tools/contracts/relay";
import { kindForAwarenessPhase, type ThreadStatusKind } from "@t3tools/shared/threadStatus";
import { statusLabel } from "./statusWords.ts";

export { statusLabel } from "./statusWords.ts";

export function statusPulses(kind: ThreadStatusKind): boolean {
  return kind === "connecting" || kind === "working";
}

export function awarenessPhaseStatusLabel(phase: RelayAgentAwarenessPhase): string {
  // Stale is an edge-only wire phase rather than a thread status kind. Its
  // waiting copy stays here so every consumer still reads one phrase producer.
  if (phase === "stale") return "Waiting";

  return statusLabel(kindForAwarenessPhase(phase));
}
