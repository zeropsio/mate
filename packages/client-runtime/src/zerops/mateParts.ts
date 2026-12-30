/**
 * A pool's slot routes balance across containers. Only the servers on a held, verified lease
 * can supply its workspace addresses. A repository holder supplies none while a pool exists.
 */
import { isZeropsLeaseHeld, type ZeropsDevServer, type ZeropsLease } from "@t3tools/contracts";

import { isPoolServiceType } from "./infrastructureType.ts";
import { servicePairs, type PoolPair } from "./servicePairs.ts";

export interface MatePartEntry {
  /** Unique within the Mate: `dev:<alias>`, `dev:<hostname>`, `preview:<hostname>`, then a port's. */
  readonly key: string;
  /** The service the entry is on (a dev service, a lease's alias, a preview's hostname). */
  readonly service: string;
  readonly url: string | undefined;
  /** The target port of a classic dev service's route. */
  readonly routePort?: number | undefined;
  /** The browsable addresses besides its primary one. */
  readonly otherAddresses: ReadonlyArray<{
    readonly url: string;
    readonly routePort?: number | undefined;
  }>;
}

/** A part of a Mate's application: its dev entries and its preview, each by its service. */
export interface MatePart {
  readonly key: string;
  /** The service its dev side is: a dev service, or the dev pool its workspaces are on. */
  readonly devService: string;
  /**
   * Its dev runs only in a workspace the Mate takes while it works on the part — a dev pool's, or
   * a repository holder's while pools stand — so with none held, nothing runs.
   */
  readonly pooled: boolean;
  readonly dev: ReadonlyArray<MatePartEntry>;
  readonly preview: MatePartEntry | undefined;
}

/** A public address of the Mate that is no part's: a tool beside the app (mailpit), by its service. */
interface MateOtherAddress {
  readonly key: string;
  readonly service: string;
  /** The port, only where its service answers on a second one. */
  readonly port: number | undefined;
  readonly url: string;
}

interface MateParts {
  /** By their dev service's hostname, then their preview's. */
  readonly parts: ReadonlyArray<MatePart>;
  readonly others: ReadonlyArray<MateOtherAddress>;
}

/** A lease as the reader needs it, from the newest envelope the Mate's conversation read. */
export type MatePartLease = Pick<
  ZeropsLease,
  "alias" | "pool" | "state" | "unverified" | "devServers"
>;

export interface MatePartsInput {
  /** The Mate's project's services, in its order; a type tells a pool or a Box from a runtime. */
  readonly services: ReadonlyArray<{
    readonly hostname: string;
    readonly group?: string;
    readonly type?: string;
  }>;
  /** Its public routes, including every port the service answers on. */
  readonly routes: ReadonlyArray<{
    readonly service: string;
    readonly url: string;
    readonly port?: number | undefined;
  }>;
  /** The control plane's hostname (zcp), never listed: it serves Mate itself. */
  readonly controlPlane?: string | undefined;
  /** Its dev pools by hostname; every service of a pool's type, and every pool a lease is of, is one too. */
  readonly pools?: ReadonlyArray<string> | undefined;
  /** The pairs its envelope keys by a dev pool (`poolPairsIn`). */
  readonly poolPairs?: ReadonlyArray<PoolPair> | undefined;
  /** Preview services HQ names for the Mate, including ones without a local pair yet. */
  readonly previewParts?:
    | ReadonlyArray<{ readonly repo: string; readonly part: string }>
    | undefined;
  /**
   * The services its envelope marks as a repository's stand-in (`standIn`, `standInsOf`): while
   * a pool stands, a holder keeps the code and runs nothing, so its routes open nothing.
   */
  readonly standIns?: ReadonlyArray<string> | undefined;
  /** The Mate tier on `main` (`servicePairs`). */
  readonly tier?: string | undefined;
  /** zcp's leases in the newest envelope read; absent while none is read. */
  readonly leases?: ReadonlyArray<MatePartLease> | undefined;
}

const DEV_SUFFIX = "dev";
const STAGE_SUFFIX = "stage";
const POOL_SUFFIX = "pool";

const addressOf = (url: string, routePort?: number) => ({
  url,
  ...(routePort === undefined ? {} : { routePort }),
});

/** An http(s) address with no credentials in it: one a link may open. */
export function isBrowsableUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password
    );
  } catch {
    return false;
  }
}

/** A `{name}dev` runtime is the dev before its stage exists, as every Mate's starts. */
const isDevHostname = (hostname: string) =>
  hostname.length > DEV_SUFFIX.length && hostname.endsWith(DEV_SUFFIX);

const withoutSuffix = (hostname: string, suffix: string) =>
  hostname.length > suffix.length && hostname.endsWith(suffix)
    ? hostname.slice(0, -suffix.length)
    : hostname;

/** Published URLs on a held, verified workspace. */
export function poolWorkspaceServers(
  lease: Pick<ZeropsLease, "state" | "unverified" | "devServers">,
): { readonly servers: ReadonlyArray<ZeropsDevServer & { readonly url: string }> | undefined } {
  if (lease.state !== "held") return { servers: undefined };
  if (lease.unverified === true) return { servers: undefined };
  const servers = (lease.devServers ?? []).filter(
    (server): server is ZeropsDevServer & { readonly url: string } =>
      server.url !== undefined && isBrowsableUrl(server.url),
  );
  return { servers };
}

export function mateParts(input: MatePartsInput): MateParts {
  const leases = input.leases ?? [];
  const pools = new Set([
    ...(input.pools ?? []),
    ...input.services.flatMap((service) =>
      service.type !== undefined && isPoolServiceType(service.type) ? [service.hostname] : [],
    ),
    ...leases.map((lease) => lease.pool),
  ]);
  // Before any pool stands, a stand-in is still where the code runs.
  const holders = new Set(pools.size === 0 ? [] : (input.standIns ?? []));
  const routes = input.routes.filter(
    (route) =>
      route.service !== input.controlPlane &&
      !pools.has(route.service) &&
      !holders.has(route.service) &&
      isBrowsableUrl(route.url),
  );
  // Routes and the services listing are read separately: a routed service is held before the
  // listing shows it, and a pool a lease is of is held before the listing names it.
  const listed = new Set(input.services.map((service) => service.hostname));
  const services = [
    ...input.services.filter((service) => service.hostname !== input.controlPlane),
    ...[...new Set([...routes.map((route) => route.service), ...pools])]
      .filter((hostname) => !listed.has(hostname))
      .map((hostname) => ({ hostname })),
  ];
  const held = new Set(services.map((service) => service.hostname));
  const { pairs } = servicePairs({
    services,
    tier: input.tier,
    poolPairs: input.poolPairs,
    pools: [...pools],
  });

  // A preview a dev pool serves is that pool's: zcp's pair first, then the stem's pool.
  const poolOf = new Map<string, string>();
  for (const { pool, stages } of input.poolPairs ?? [])
    if (held.has(pool))
      for (const { hostname } of stages) if (!poolOf.has(hostname)) poolOf.set(hostname, pool);
  const servingPool = (preview: string): string | undefined => {
    const linked = poolOf.get(preview);
    if (linked !== undefined) return linked;
    const pool = `${withoutSuffix(preview, STAGE_SUFFIX)}${POOL_SUFFIX}`;
    return preview.endsWith(STAGE_SUFFIX) && pools.has(pool) && held.has(pool) ? pool : undefined;
  };

  const routesOf = (service: string) => routes.filter((route) => route.service === service);
  const entryOf = (key: string, service: string): MatePartEntry => {
    const [first, ...rest] = routesOf(service);
    return {
      key,
      service,
      url: first?.url,
      otherAddresses: rest.map((route) => addressOf(route.url)),
    };
  };
  /**
   * A dev service's address: one link, on the port its preview opens where it has that port, else
   * its lowest, with the remaining ports' URLs alongside it.
   */
  const serviceDev = (
    dev: string,
    previewPort: number | undefined,
  ): ReadonlyArray<MatePartEntry> => {
    const own = [...routesOf(dev)].sort((left, right) => (left.port ?? 0) - (right.port ?? 0));
    const first =
      own.find((route) => previewPort !== undefined && route.port === previewPort) ?? own[0];
    if (first === undefined) return [];
    return [
      {
        key: `dev:${dev}`,
        service: dev,
        ...addressOf(first.url, first.port),
        otherAddresses: own
          .filter((route) => route !== first)
          .map(({ url, port }) => addressOf(url, port)),
      },
    ];
  };
  const devOf = (dev: string, previewPort?: number): ReadonlyArray<MatePartEntry> => {
    if (!pools.has(dev)) return serviceDev(dev, previewPort);
    return [...leases]
      .filter((lease) => lease.pool === dev && isZeropsLeaseHeld(lease.state))
      .sort((left, right) => left.alias.localeCompare(right.alias, "en", { numeric: true }))
      .map((lease): MatePartEntry => {
        const running = (poolWorkspaceServers(lease).servers ?? []).filter(
          (server) => server.status === "running",
        );
        const url = running[0]?.url;
        const otherAddresses = running
          .filter((server) => server.url !== url)
          .map((server) => addressOf(server.url));
        return {
          key: `dev:${lease.alias}`,
          service: lease.alias,
          url,
          otherAddresses,
        };
      });
  };
  // Each preview with the dev that serves it: the pool where one does, else its pair's dev.
  const previewsOf = new Map<string, Array<string>>();
  for (const pair of pairs)
    for (const preview of pair.previews) {
      const dev = servingPool(preview.hostname) ?? pair.dev;
      previewsOf.set(dev, [...(previewsOf.get(dev) ?? []), preview.hostname]);
    }

  if (input.previewParts?.length) {
    const paired = new Set([...previewsOf.values()].flat());
    for (const { repo, part } of input.previewParts) {
      if (!held.has(part) || paired.has(part)) continue;
      const dev = servingPool(part) ?? repo;
      previewsOf.set(dev, [...(previewsOf.get(dev) ?? []), part]);
      paired.add(part);
    }
  }

  const used = new Set<string>();
  const parts: Array<MatePart> = [];
  for (const [dev, previews] of previewsOf) {
    used.add(dev);
    for (const preview of previews) used.add(preview);
    const devEntries = previews.includes(dev)
      ? []
      : devOf(dev, routesOf(previews[0] ?? "")[0]?.port);
    // Several previews of one dev are several parts of one codebase.
    for (const preview of previews)
      parts.push({
        key: `part:${previews.length > 1 ? preview : dev}`,
        devService: dev,
        pooled: pools.has(dev) || holders.has(dev),
        dev: devEntries,
        preview: entryOf(`preview:${preview}`, preview),
      });
  }
  for (const { hostname } of services) {
    if (used.has(hostname) || !(pools.has(hostname) || isDevHostname(hostname))) continue;
    used.add(hostname);
    const dev = devOf(hostname);
    if (dev.length > 0)
      parts.push({
        key: `part:${hostname}`,
        devService: hostname,
        pooled: pools.has(hostname),
        dev,
        preview: undefined,
      });
  }
  const others = routes
    .filter((route) => !used.has(route.service))
    .map((route) => ({
      key: route.url,
      service: route.service,
      port:
        new Set(routesOf(route.service).map((own) => own.port)).size > 1 ? route.port : undefined,
      url: route.url,
    }));
  const order = (part: MatePart) => [part.devService, part.preview?.service ?? ""] as const;
  return {
    parts: parts.sort((left, right) => {
      const [leftDev, leftPreview] = order(left);
      const [rightDev, rightPreview] = order(right);
      return (
        leftDev.localeCompare(rightDev, "en", { numeric: true }) ||
        leftPreview.localeCompare(rightPreview, "en", { numeric: true })
      );
    }),
    others,
  };
}
