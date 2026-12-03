import { workActivityWords } from "@t3tools/client-runtime/zerops";

import type { applicationPlaceFacts } from "../system/applicationPlaces.logic";

/** The Board has room for one production issue, linked to the place that owns it. */
export function boardProductionTrouble(
  facts: ReturnType<typeof applicationPlaceFacts> | undefined,
) {
  if (facts === undefined || facts.prodStop === undefined) return undefined;
  const { chip, down, prodStop, read, releases, rollsBackTo } = facts;
  const place = read?.environments.find(({ tier }) => tier === "production")?.id;
  if (chip?.state === "down") {
    const services = down.get(prodStop.id) ?? [];
    const text =
      services.length === 0
        ? "Down"
        : services.length === 1
          ? `${services[0]} is down`
          : `${services.length} services are down`;
    return { place, text };
  }
  if (rollsBackTo !== undefined) return { place, text: `Rolling back to ${rollsBackTo}` };
  if (chip?.state === "releasing") return undefined;
  const failure = releases.kind === "answered" ? releases.failure : undefined;
  if (failure !== undefined || chip?.state === "failed") {
    return { place, text: workActivityWords("release", true, failure?.tag) };
  }
  return undefined;
}
