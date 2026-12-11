import type { ThreadStatusKind } from "@t3tools/shared/threadStatus";

export { statusLabel } from "./statusWords.ts";

export function statusPulses(kind: ThreadStatusKind): boolean {
  return kind === "connecting" || kind === "working";
}
