import type { MateHealth } from "@t3tools/contracts";
import type { Projection } from "../store.ts";
import { placedMateDetailDemand } from "../families/hqMateDetail.ts";
import { sameValue } from "./equal.ts";
import type { MateProjectKey } from "./mateAttention.ts";

export interface MateHealthRead {
  readonly health: MateHealth | null;
  readonly live: boolean;
}

/**
 * A Mate's health as HQ relays it, of now while HQ says it hears it from the Mate. HQ away
 * (`hqLink`) keeps that word: only a live HQ saying it no longer hears the Mate changes it.
 */
export const mateHealth: Projection<MateProjectKey, MateHealthRead> = {
  name: "mateHealth",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, { projectId }) => {
    // Its detail's from wire 9, navigation leaving health out; navigation's before.
    const detail = read.fact("hqMateDetail", projectId);
    if (detail.kind === "known" && detail.value.health !== null) return detail.value.health;
    const relayed = read.fact("mateHealth", projectId);
    return relayed.kind === "known"
      ? { health: relayed.value.health, live: relayed.value.live }
      : { health: null, live: false };
  },
  equals: sameValue,
  demand: (read, { projectId }) => placedMateDetailDemand(read, projectId),
};

/** Presentation names measured pressure and constraints, never an inferred allocation failure. */
export function mateHealthCopy(
  name: string,
  read: MateHealthRead,
): {
  readonly severity: "warning" | "critical";
  readonly title: string;
  readonly description: string;
} | null {
  const { health, live } = read;
  if (!live || health === null || health.evidence.status !== "strained") return null;
  const { evidence } = health;
  if (evidence.resources.length === 0) return null;
  const messages = evidence.resources.map((resource) =>
    resource === "memory"
      ? evidence.memory?.oomKilledAt != null
        ? `${name} ran out of memory and the system stopped a process.`
        : `${name} has been swapping to disk for 5 minutes — work is slow.`
      : resource === "disk"
        ? `${name}'s state disk is full.`
        : resource === "io"
          ? `${name} has been waiting on disk for 5 minutes.`
          : `${name} is near its process limit — likely leftover browsers.`,
  );
  const hints = evidence.resources.includes("memory")
    ? "Close unused browsers or raise minRam in Platform."
    : "";
  return {
    severity: evidence.severity,
    title: messages[0]!,
    description: [...messages.slice(1), hints].filter(Boolean).join(" "),
  };
}
