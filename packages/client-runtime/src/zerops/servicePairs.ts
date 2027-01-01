import type { ZeropsServiceSnapshot } from "@t3tools/contracts";

import { isPoolOrSandboxServiceType } from "./infrastructureType.ts";
import { isStageHostname } from "./recipeTier.ts";

export { isStageHostname };

export interface ServicePreview {
  readonly hostname: string;
  /** The `zeropsSetup` it builds with, as the envelope names it; the stem names none. */
  readonly setup: string | undefined;
  readonly source: "envelope" | "stem";
}

export interface ServicePair {
  /** The pair's name (`pairName`): `app` for `appdev` and for `apppool`. */
  readonly name: string;
  readonly dev: string;
  /** Its previews, in the project's order. */
  readonly previews: ReadonlyArray<ServicePreview>;
}

interface ServicePairing {
  /** Every pair, in the project's order of their dev halves. */
  readonly pairs: ReadonlyArray<ServicePair>;
  /** Each preview's dev half, by the preview's hostname. */
  readonly devOf: ReadonlyMap<string, string>;
}

/**
 * A pair zcp keys by its dev pool: the pool and the stages its envelope snapshot carries, in zcp's
 * order, each with the `zeropsSetup` zcp resolved for it.
 */
export interface PoolPair {
  readonly pool: string;
  readonly stages: ReadonlyArray<{
    readonly hostname: string;
    readonly setup?: string | undefined;
    /** The application part the pair serves ("box"), where zcp names it. */
    readonly part?: string | undefined;
  }>;
}

/**
 * The pairs an envelope keys by a dev pool: each pool's snapshot that carries `stages[]`
 * (spec-mate §2.8a.3).
 */
export function poolPairsIn(
  services: ReadonlyArray<Pick<ZeropsServiceSnapshot, "hostname" | "runtimeClass" | "stages">>,
): ReadonlyArray<PoolPair> {
  return services.flatMap((snapshot) => {
    if (snapshot.runtimeClass !== "pool") return [];
    const stages = snapshot.stages ?? [];
    return stages.length === 0 ? [] : [{ pool: snapshot.hostname, stages }];
  });
}

interface ServicePairsInput {
  /** The project's services, in its order; a service without a group pairs with another without. */
  readonly services: ReadonlyArray<{
    readonly hostname: string;
    readonly group?: string;
    /**
     * The type-version string. A pool or a Box is infrastructure an app uses, never a dev or a
     * preview half, whatever its name and category say; a caller that omits the type keeps the
     * name-and-group reading.
     */
    readonly type?: string;
  }>;
  /** The pairs zcp's envelope keys by a dev pool (`poolPairsIn`); a pool the services do not list pairs nothing. */
  readonly poolPairs?: ReadonlyArray<PoolPair> | undefined;
  /**
   * The dev pools among the services, by hostname: a stage zcp keys by no pool pairs, by its stem,
   * with the pool of that stem (`apistage` with `apipool`), as a zcp from before pool pairs left it,
   * or while no envelope is read, even where the tier on `main` still names the dev service the part
   * retired.
   */
  readonly pools?: ReadonlyArray<string> | undefined;
}

const STAGE_SUFFIX = "stage";
const DEV_SUFFIX = "dev";

const POOL_SUFFIX = "pool";

/**
 * A pair's name from its dev half's hostname: without `dev` or `pool` — `app` for `appdev` and for
 * `apppool`; a hostname that is only the suffix stays whole.
 */
export function pairName(dev: string): string {
  const suffix = [DEV_SUFFIX, POOL_SUFFIX].find(
    (candidate) => dev.length > candidate.length && dev.endsWith(candidate),
  );
  return suffix === undefined ? dev : dev.slice(0, -suffix.length);
}

interface Declared {
  readonly dev: string;
  readonly setup: string | undefined;
}

export function servicePairs(input: ServicePairsInput): ServicePairing {
  // A pool or a Box stands outside every pair: it is in no group to pair within, so it is neither
  // a dev half nor a preview half, and a tier that declares it as a runtime pairs nothing for it.
  // The one exception is the envelope's: a pool zcp keys a migrated part by is its pair's dev half.
  const pairable = input.services.filter(
    (service) => service.type === undefined || !isPoolOrSandboxServiceType(service.type),
  );
  const groupOf = new Map(pairable.map((service) => [service.hostname, service.group]));
  const beside = (preview: string, dev: string) =>
    dev !== preview && groupOf.has(dev) && groupOf.get(dev) === groupOf.get(preview);
  // A pool the project no longer holds pairs nothing; the first link naming a stage wins.
  const held = new Set(input.services.map((service) => service.hostname));
  const pools = new Set(input.pools ?? []);
  const linked = new Map<string, Declared>();
  for (const { pool, stages } of input.poolPairs ?? []) {
    if (!held.has(pool)) continue;
    for (const { hostname, setup } of stages)
      if (hostname !== pool && !linked.has(hostname)) linked.set(hostname, { dev: pool, setup });
  }

  const pairOf = (hostname: string): { dev: string; preview: ServicePreview } | undefined => {
    const link = linked.get(hostname);
    if (link !== undefined)
      return { dev: link.dev, preview: { hostname, setup: link.setup, source: "envelope" } };
    if (!isStageHostname(hostname)) return undefined;
    const stem = hostname.slice(0, -STAGE_SUFFIX.length);
    const pool = `${stem}${POOL_SUFFIX}`;
    // A part migrated to its pool: the tier on `main` may still name the dev service it retired.
    if (pools.has(pool) && held.has(pool))
      return { dev: pool, preview: { hostname, setup: undefined, source: "stem" } };
    const dev = [`${stem}${DEV_SUFFIX}`, stem].find((candidate) => beside(hostname, candidate));
    return dev === undefined
      ? undefined
      : { dev, preview: { hostname, setup: undefined, source: "stem" } };
  };

  const previewsByDev = new Map<string, Array<ServicePreview>>();
  const devOf = new Map<string, string>();
  for (const { hostname } of pairable) {
    const paired = pairOf(hostname);
    if (paired === undefined) continue;
    devOf.set(hostname, paired.dev);
    const previews = previewsByDev.get(paired.dev) ?? [];
    previews.push(paired.preview);
    previewsByDev.set(paired.dev, previews);
  }
  const pairs = input.services.flatMap(({ hostname }) => {
    const previews = previewsByDev.get(hostname);
    return previews === undefined ? [] : [{ name: pairName(hostname), dev: hostname, previews }];
  });
  return { pairs, devOf };
}
