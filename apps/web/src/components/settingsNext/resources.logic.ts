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

/** The three resources in one line, `CPU 0.4 / 2 · RAM 1.2 / 4 GB · Disk 3 / 20 GB`. */
export function resourceLine(usage: ZeropsServiceUsage): string {
  return RESOURCE_METRICS.map(({ label, key, units }) => {
    const meter = resourceMeter(usage[key]);
    return `${label} ${meter.used} / ${meter.limit}${units}`;
  }).join(" · ");
}

const addPair = (a: ZeropsServiceUsage["cores"], b: ZeropsServiceUsage["cores"]) => ({
  used: a.used + b.used,
  limit: a.limit + b.limit,
});

/** What several services hold together. */
export function resourceTotal(usages: ReadonlyArray<ZeropsServiceUsage>): ZeropsServiceUsage {
  const none = { used: 0, limit: 0 };
  return usages.reduce<ZeropsServiceUsage>(
    (total, usage) => ({
      containers: total.containers + usage.containers,
      cores: addPair(total.cores, usage.cores),
      memoryGb: addPair(total.memoryGb, usage.memoryGb),
      diskGb: addPair(total.diskGb, usage.diskGb),
    }),
    { containers: 0, cores: none, memoryGb: none, diskGb: none },
  );
}
