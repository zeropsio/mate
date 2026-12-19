/** A bounded optional latency sample; unavailable samples never become a recommendation. */
import type { ZeropsLocation } from "../../zerops/api/account.ts";
import { locationLatencyId, locationLatencyScope } from "../families/locationLatency.ts";
import { browserTransportFetch } from "./mateTransport.ts";
import { demandOnceRead } from "./onceRead.ts";

export function demandLocationLatency({
  store,
  orgId,
  location,
  fetch = browserTransportFetch,
  now = () => performance.now(),
}: {
  readonly store: Parameters<typeof demandOnceRead>[0]["store"];
  readonly orgId: string;
  readonly location: ZeropsLocation;
  readonly fetch?: typeof browserTransportFetch;
  readonly now?: () => number;
}): () => void {
  const id = locationLatencyId(orgId, location);
  return demandOnceRead({
    store,
    family: "locationLatency",
    id,
    scope: locationLatencyScope(orgId, id),
    failure: "No latency sample. Choose a location directly.",
    read: async (signal) => {
      const started = now();
      const response = await fetch(location.pingUrl, { cache: "no-store", signal });
      if (!response.ok) throw new Error("The location did not answer the latency sample.");
      const latencyMs = now() - started;
      if (!Number.isFinite(latencyMs) || latencyMs < 0) throw new Error("Invalid latency sample.");
      return {
        family: "locationLatency",
        id,
        value: { locationId: location.id, pingUrl: location.pingUrl, latencyMs },
        revision: { kind: "zerops", version: null },
      };
    },
  });
}
