import type { ZeropsServiceUsage } from "@t3tools/client-runtime/zerops/topology";

/** A computer's three resources, in the words every Settings meter uses. */
export const RESOURCE_METRICS = [
  { label: "CPU", key: "cores", units: "" },
  { label: "RAM", key: "memoryGb", units: " GB" },
  { label: "Disk", key: "diskGb", units: " GB" },
] as const;

/** One resource's used over its limit, as every Settings meter writes and tones it. */
export function resourceMeter(pair: ZeropsServiceUsage["cores"]) {
  const fraction = pair.limit > 0 ? pair.used / pair.limit : 0;
  const tone = fraction >= 1 ? "danger" : fraction >= 0.85 ? "warning" : "neutral";
  return {
    used: String(Number(pair.used.toFixed(2))),
    // The limit as it was set (RAM steps by 0.125 GB): only a sum's float noise is dropped.
    limit: String(Number(pair.limit.toPrecision(12))),
    fraction,
    tone,
  } as const;
}
