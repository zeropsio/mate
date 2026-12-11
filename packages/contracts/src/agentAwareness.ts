import * as Schema from "effect/Schema";

export const AgentAwarenessPhase = Schema.Literals([
  "starting",
  "running",
  "waiting_for_approval",
  "waiting_for_input",
  "completed",
  "failed",
  "stale",
]);
export type AgentAwarenessPhase = typeof AgentAwarenessPhase.Type;
