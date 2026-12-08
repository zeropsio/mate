/**
 * An application's places and every address they answer at, by one rule. HQ owns which places an
 * application has (its environments: tier, name, target); Zerops owns how the internet reaches a
 * project (each service's subdomain switch and ports, the organization's routings and port
 * routings, the project's row). This module joins them and is the only place that says whether an
 * address serves:
 *
 * - `live`: a routing serves it (its certificate active, or its DNS checked, per domain);
 * - `pending`: routed, or its service's switch is on, and nothing serves it yet;
 * - `off`: its service serves the web with the switch off; the address turning it on publishes.
 *
 * `projectAddresses` is one project's whole read, the Addresses page's detail included (its own
 * domains and how far each is from answering, the switches, the IPs, the open ports);
 * `applicationPlaces` is the application's places, each with its doors: one address per service
 * it serves, or the person's own address where production is deployed outside Mate. Never a read
 * of their own.
 *
 * A viewer the organization's routing search refuses reads the project's own listing instead:
 * `readsProject` asks the surface showing it to demand that listing.
 *
 * @module data/projections/place/applicationPlaces
 */
import type { ZeropsProject } from "../../../zerops/api/project.ts";
import { isZcpService } from "../../../zerops/candidates.ts";
import { derivePublicRoutes, isPlatformSubdomain } from "../../../zerops/publicRoutes.ts";
import { isRuntimeService } from "../../../zerops/topology.ts";
import type {
  AddressDomain,
  PlaceAddresses,
  PlaceDoor,
  PlaceIps,
  PublicAddress,
  ZeropsAddress,
} from "../../../zerops/placeAddresses.ts";
import type { ServiceValue } from "../../../zerops/projectServices.ts";
import { projectsScope } from "../../families/project.ts";
import {
  portRoutingsScope,
  type PublicPortRoutingValue,
} from "../../families/publicPortRouting.ts";
import {
  projectRoutingsScope,
  routingsScope,
  type PublicRoutingValue,
} from "../../families/publicRouting.ts";
import { linkKeys } from "../../model.ts";
import type { Projection, ProjectionReads } from "../../store.ts";
import { appEnvironments } from "../appEnvironments.ts";
import { sameValue } from "../equal.ts";
import { scopeFreshness } from "../freshness.ts";
import { certificateServes, domainFace, placeIps } from "./placeDomains.ts";
import type { ProjectKey } from "../processes.ts";
import { projectServices } from "../services.ts";

/**
 * Where the project's routings stand: the ones read, by id, or why there are none to show.
 * `readsProject`: the organization's search is refused to the viewer, so the project's own
 * listing is what a surface demands.
 */
type ProjectRoutings = (
  | {
      readonly kind: "read";
      readonly complete: boolean;
      readonly rows: ReadonlyArray<{ readonly id: string; readonly value: PublicRoutingValue }>;
    }
  | { readonly kind: "reading" | "failed" }
) & { readonly readsProject: boolean };

/**
 * Whether the organization's routing search was refused to the viewer alone, its link up: the
 * project's own listing is what the viewer may read. A refused link refuses every scope with it,
 * and asks for nothing per project.
 */
function refusedAlone(read: ProjectionReads, orgId: string): boolean {
  return (
    read.stream(routingsScope(orgId)).phase === "refused" &&
    read.stream(linkKeys.zerops(orgId)).phase !== "refused"
  );
}

/** One project's routings, from the organization's listing or, where it is refused, the project's. */
export function projectRoutings(
  read: ProjectionReads,
  { orgId, projectId }: ProjectKey,
): ProjectRoutings {
  const rowsOf = (ids: Iterable<string>) => {
    const found: { id: string; value: PublicRoutingValue }[] = [];
    for (const id of ids) {
      const fact = read.fact("publicRouting", id);
      if (fact.kind === "known") found.push({ id, value: fact.value });
    }
    return found;
  };
  if (refusedAlone(read, orgId)) {
    const own = projectRoutingsScope(orgId, projectId);
    if (read.stream(own).phase === "refused") return { kind: "failed", readsProject: true };
    const coverage = read.coverage(own);
    if (coverage === "unknown") return { kind: "reading", readsProject: true };
    return {
      kind: "read",
      complete: coverage === "complete",
      rows: rowsOf(read.members(own).ids),
      readsProject: true,
    };
  }
  const freshness = scopeFreshness(read, routingsScope(orgId));
  if (freshness.unavailableReason !== undefined) return { kind: "failed", readsProject: false };
  return read.coverage(routingsScope(orgId)) !== "unknown"
    ? {
        kind: "read",
        complete: freshness.complete,
        rows: rowsOf(read.index("routingProject", projectId)),
        readsProject: false,
      }
    : { kind: "reading", readsProject: false };
}

/** Whether a routing serves: its domains say, the platform's rows saying nothing else of it. */
function serves(routing: PublicRoutingValue, ips: PlaceIps): boolean {
  return (
    routing.domains.length > 0 &&
    routing.domains.every((domain) =>
      routing.isEditable === false
        ? routing.sslEnabled
          ? certificateServes(domain)
          : domain.dnsCheckStatus === "OK"
        : domainFace(routing, domain, ips) === "live",
    )
  );
}

const reachable = (service: ServiceValue) => service.isSystem !== true && !isZcpService(service);

/**
 * A place serving a backend and a storefront stands at the storefront: a service named `web` comes
 * before the others' addresses of the same kind.
 */
const PLACE_SERVICE = "web";

const byOwnThenServiceThenPort = (left: PublicAddress, right: PublicAddress) =>
  Number(right.ownDomain) - Number(left.ownDomain) ||
  Number(right.service === PLACE_SERVICE) - Number(left.service === PLACE_SERVICE) ||
  left.service.localeCompare(right.service, "en") ||
  left.port - right.port;

const STATE_ORDER = { live: 0, pending: 1, off: 2 } as const;

/**
 * The one rule: every address of one project and where it stands. A routing's domains are live
 * where it serves, pending where it does not; a service's switch only corroborates publication,
 * so its zerops.app address without a serving routing is pending (including the gap between a
 * routing's delete and the switch's off push). A web service reached by none, its switch off, is
 * offered at the address turning it on publishes. Own domains first, then the `web` service's,
 * then by service and port; the off ones last.
 */
export function publicAddresses(
  project: ZeropsProject,
  services: ReadonlyArray<ServiceValue>,
  routings: ReadonlyArray<PublicRoutingValue>,
): ReadonlyArray<PublicAddress> {
  const byUrl = new Map<string, PublicAddress>();
  const byId = new Map(services.filter(reachable).map((service) => [service.id, service] as const));
  const ips = placeIps(project);
  const put = (address: PublicAddress) => {
    const held = byUrl.get(address.url);
    // An address whose routing does not serve yet serves nothing, whatever else says so.
    if (held === undefined || STATE_ORDER[address.state] > STATE_ORDER[held.state])
      byUrl.set(address.url, address);
  };
  for (const routing of routings) {
    const state = serves(routing, ips) ? "live" : "pending";
    for (const location of routing.locations) {
      const service = byId.get(location.serviceStackId);
      if (service === undefined) continue;
      for (const { domainName } of routing.domains) {
        const url = `${routing.sslEnabled ? "https" : "http"}://${domainName}${location.path === "/" ? "" : location.path}`;
        put({
          service: service.name,
          serviceId: service.id,
          port: location.port,
          url,
          host: url.replace(/^https?:\/\//u, ""),
          ownDomain: !isPlatformSubdomain(domainName),
          state,
        });
      }
    }
  }
  for (const service of byId.values()) {
    if (service.subdomainAccess === true) {
      for (const route of derivePublicRoutes(project, [service]))
        if (!byUrl.has(route.url))
          byUrl.set(route.url, {
            ...route,
            serviceId: service.id,
            ownDomain: false,
            state: "pending",
          });
      continue;
    }
    // A service its own domain reaches, or is being put on, is open to the internet already: its
    // subdomain being off is no reason to offer it as closed.
    if ([...byUrl.values()].some((address) => address.serviceId === service.id)) continue;
    const [first] = derivePublicRoutes(project, [{ ...service, subdomainAccess: true }]);
    if (first !== undefined)
      byUrl.set(first.url, { ...first, serviceId: service.id, ownDomain: false, state: "off" });
  }
  return [...byUrl.values()].sort(
    (left, right) =>
      Number(left.state === "off") - Number(right.state === "off") ||
      byOwnThenServiceThenPort(left, right),
  );
}

/** A place read in full that holds no domain of its own: a domain is worth offering. */
export function lacksOwnDomain(place: PlaceAddresses): boolean {
  return place.state === "ready" && place.domains.length === 0;
}

/** Where a client connects to an open port. */
function portAddress(port: PublicPortRoutingValue, ips: PlaceIps): string | undefined {
  if (port.publicIpType === "IP_V6")
    return ips.v6 === undefined ? undefined : `[${ips.v6}]:${port.publicPort}`;
  return ips.ownV4 === undefined ? undefined : `${ips.ownV4}:${port.publicPort}`;
}

export interface DnsRecord {
  readonly type: "A" | "AAAA" | "CNAME";
  /** The record's name: the domain itself, in full. */
  readonly name: string;
  readonly value: string;
}

/**
 * The records a domain needs at the person's DNS provider. An A at the project's own IPv4, else
 * at the region's shared one, and an AAAA at its IPv6: the pair works for a domain and for any
 * subdomain of it. On the shared IPv4 the AAAA is required, not only advised: the shared address
 * tells its projects' domains apart by it.
 *
 * `cname` is the one-record way, at the project's zone: for a subdomain, or an apex where the DNS
 * provider flattens CNAMEs. The zone answers on the project's IPv6, and on the shared IPv4 only
 * while that is included in it (`ipv4`); with an IPv4 of the project's own, whether the zone
 * answers there is unread, so no CNAME is offered.
 *
 * A wildcard (`*.shop.com`) takes the same records under its own name, and its certificate a
 * CNAME more: `_acme-challenge.shop.com` at `shop.com.zerops.zone`, Zerops' DNS-01 answer.
 */
export function dnsAdvice(
  domainName: string,
  ips: PlaceIps,
): {
  readonly records: ReadonlyArray<DnsRecord>;
  /** Both records are needed: the A points at the shared IPv4. */
  readonly bothRequired: boolean;
  readonly cname?: DnsRecord & { readonly ipv4: boolean };
  readonly certificate?: DnsRecord;
} {
  const v4 = ips.ownV4 ?? ips.sharedV4;
  const records: DnsRecord[] = [];
  if (v4 !== undefined) records.push({ type: "A", name: domainName, value: v4 });
  if (ips.v6 !== undefined) records.push({ type: "AAAA", name: domainName, value: ips.v6 });
  const wildcardOf = domainName.startsWith("*.") ? domainName.slice(2) : undefined;
  return {
    records,
    bothRequired: ips.ownV4 === undefined && v4 !== undefined,
    ...(ips.zone !== undefined && (ips.zoneHasSharedV4 || ips.ownV4 === undefined)
      ? {
          cname: {
            type: "CNAME" as const,
            name: domainName,
            value: ips.zone,
            ipv4: ips.zoneHasSharedV4,
          },
        }
      : {}),
    ...(wildcardOf === undefined
      ? {}
      : {
          certificate: {
            type: "CNAME" as const,
            name: `_acme-challenge.${wildcardOf}`,
            value: `${wildcardOf}.zerops.zone`,
          },
        }),
  };
}

/**
 * The ports a domain may point at: the ones Zerops routes HTTP to, or that declare an HTTP scheme
 * (set at deploy, before any routing exists) — zcp's `webPorts` holds the Chief to the same.
 */
const webPorts = (service: ServiceValue) =>
  (service.ports ?? []).filter(
    (port) => port.httpRouting === true || port.scheme === "http" || port.scheme === "https",
  );

/** Each web service's switch, with its zerops.app addresses from the one rule while it is on. */
function zeropsSwitches(
  services: ReadonlyArray<ServiceValue>,
  addresses: ReadonlyArray<PublicAddress>,
): ReadonlyArray<ZeropsAddress> {
  return services.filter(reachable).flatMap((service): ReadonlyArray<ZeropsAddress> => {
    const ports = webPorts(service)
      .map((port) => port.port)
      .sort((left, right) => left - right);
    const first = ports[0];
    if (first === undefined) return [];
    const on = service.subdomainAccess === true;
    return [
      {
        serviceId: service.id,
        serviceName: service.name,
        on,
        hosts: on
          ? addresses
              .filter(
                (address) =>
                  address.serviceId === service.id && !address.ownDomain && address.state !== "off",
              )
              .map(({ port, url, host }) => ({ port, url, host }))
          : [],
        port: first,
      },
    ];
  });
}

const choice = (service: ServiceValue, port: { port: number; protocol?: string }) => ({
  serviceId: service.id,
  serviceName: service.name,
  port: port.port,
  protocol: port.protocol ?? "tcp",
});

function domainsOf(
  routings: ReadonlyArray<{ readonly id: string; readonly value: PublicRoutingValue }>,
  names: ReadonlyMap<string, string>,
  ips: PlaceIps,
): ReadonlyArray<AddressDomain> {
  return routings
    .filter(({ value }) => value.isEditable === true)
    .flatMap(({ id, value }) => {
      const targets = value.locations.map((location) => ({
        serviceId: location.serviceStackId,
        serviceName: names.get(location.serviceStackId) ?? location.serviceStackId,
        port: location.port,
        path: location.path,
      }));
      const path = targets[0]?.path ?? "/";
      return value.domains.map((domain) => ({
        routingId: id,
        domainName: domain.domainName,
        routingDomains: value.domains.map(({ domainName }) => domainName),
        targets,
        sslEnabled: value.sslEnabled,
        face: domainFace(value, domain, ips),
        url: `${value.sslEnabled ? "https" : "http"}://${domain.domainName}${path === "/" ? "" : path}`,
        resolvedIps: domain.resolvedIps ?? [],
        nameServers: domain.nameServers ?? [],
        ...(domain.lastDnsCheckAt === undefined ? {} : { checkedAt: domain.lastDnsCheckAt }),
        ...(domain.sslError === undefined ? {} : { sslError: domain.sslError }),
      }));
    })
    .sort((left, right) => left.domainName.localeCompare(right.domainName, "en"));
}

function portsOf(
  read: ProjectionReads,
  { orgId, projectId }: ProjectKey,
  names: ReadonlyMap<string, string>,
  ips: PlaceIps,
): Pick<PlaceAddresses, "portsState" | "ports"> {
  const scope = portRoutingsScope(orgId);
  if (scopeFreshness(read, scope).unavailableReason !== undefined)
    return { portsState: "failed", ports: [] };
  if (read.coverage(scope) === "unknown") return { portsState: "reading", ports: [] };
  const rows: { id: string; value: PublicPortRoutingValue }[] = [];
  for (const id of read.index("portRoutingProject", projectId)) {
    const fact = read.fact("publicPortRouting", id);
    if (fact.kind === "known") rows.push({ id, value: fact.value });
  }
  rows.sort(
    (left, right) =>
      left.value.publicPort - right.value.publicPort || left.id.localeCompare(right.id, "en"),
  );
  const ports = rows.map(({ id, value }) => {
    const address = portAddress(value, ips);
    return {
      id,
      serviceId: value.serviceStackId,
      serviceName: names.get(value.serviceStackId) ?? value.serviceStackId,
      publicIpType: value.publicIpType,
      publicPort: value.publicPort,
      internalPort: value.internalPort,
      internalProtocol: value.internalProtocol,
      firewallPolicy: value.firewallPolicy,
      ranges: value.firewallIpRanges,
      face: "live" as const,
      ...(address === undefined ? {} : { address }),
    };
  });
  return { portsState: "ready", ports };
}

const NOTHING = {
  addresses: [],
  domains: [],
  zerops: [],
  ips: { zoneHasSharedV4: false },
  portsState: "reading",
  ports: [],
  webTargets: [],
  portTargets: [],
  nothingDeployed: false,
} satisfies Omit<PlaceAddresses, "state" | "readsProject">;

/** A project's addresses before anything of them is read, and outside an account. */
export const NOT_READ_ADDRESSES: PlaceAddresses = {
  state: "reading",
  ...NOTHING,
  readsProject: false,
};

/** One project's addresses by the one rule, with the Addresses page's detail of them. */
export const projectAddresses: Projection<ProjectKey, PlaceAddresses> = {
  name: "projectAddresses",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, key) => {
    const services = projectServices.derive(read, key);
    const routings = projectRoutings(read, key);
    const readsProject = routings.readsProject;
    const project = read.fact("project", key.projectId);
    // Deleted, taken from the viewer, or missing from the organization's whole roster: nothing
    // of it will be read here.
    const unseen =
      project.kind === "deleted" ||
      project.kind === "withheld" ||
      (project.kind === "unknown" && read.coverage(projectsScope(key.orgId)) === "complete");
    if (services.unavailableReason !== undefined || routings.kind === "failed" || unseen)
      return { state: "failed", ...NOTHING, readsProject };
    if (services.services === undefined || routings.kind !== "read" || project.kind !== "known")
      return { state: "reading", ...NOTHING, readsProject };
    const row = project.value as ZeropsProject;
    const ips = placeIps(row);
    const names = new Map(services.services.map((service) => [service.id, service.name]));
    const live = services.services.filter(reachable);
    const runtimes = live.filter(isRuntimeService);
    const addresses = publicAddresses(
      row,
      services.services,
      routings.rows.map(({ value }) => value),
    );
    return {
      state: routings.complete ? "ready" : "reading",
      addresses,
      domains: domainsOf(routings.rows, names, ips),
      zerops: zeropsSwitches(services.services, addresses),
      ips,
      ...portsOf(read, key, names, ips),
      webTargets: live.flatMap((service) => webPorts(service).map((port) => choice(service, port))),
      portTargets: live.flatMap((service) =>
        (service.ports ?? [])
          .filter((port) => port.portRouting === true)
          .map((port) => choice(service, port)),
      ),
      readsProject,
      nothingDeployed:
        runtimes.length > 0 && runtimes.every((service) => service.activeAppVersion === null),
    };
  },
  equals: sameValue,
};

/**
 * A place's doors: one address per service, its first live one, else its first pending one, in
 * the projection's order. A second port or the platform's host beside an own domain is the same
 * page, not another door.
 */
export function placeDoors(addresses: ReadonlyArray<PublicAddress>): ReadonlyArray<PublicAddress> {
  const doorOf = new Map<string, PublicAddress>();
  for (const address of addresses) {
    if (address.state === "off") continue;
    const held = doorOf.get(address.serviceId);
    if (held === undefined || (held.state === "pending" && address.state === "live"))
      doorOf.set(address.serviceId, address);
  }
  return addresses.filter((address) => doorOf.get(address.serviceId) === address);
}

/**
 * The part an outside production's door names. Nothing of Zerops serves it, so it has no service of
 * its own; it is the place's main part, as the place's version lines name it.
 */
const OUTSIDE_PART = "main";

/**
 * Production deployed outside Mate answers at the address the person gave HQ, a domain of their
 * own, never a `*.zerops.app` host. Their word is the one source of it: Mate reads nothing that
 * says otherwise, so it stands live.
 */
function outsideDoors(address: string | null): ReadonlyArray<PlaceDoor> {
  return address === null
    ? []
    : [
        {
          service: OUTSIDE_PART,
          url: address,
          host: address.replace(/^https?:\/\//iu, "").replace(/\/$/u, ""),
          ownDomain: true,
          state: "live",
        },
      ];
}

/** One place of an application: an HQ environment with where it answers. */
export interface ApplicationPlace {
  /** HQ's id of the environment. */
  readonly environmentId: string;
  /** Its Zerops project; absent where it is delivered to Git or deployed outside Mate. */
  readonly projectId: string | undefined;
  /** Where it answers or is being made to (`placeDoors`, `outsideDoors`). */
  readonly doors: ReadonlyArray<PlaceDoor>;
  /** The project's routings are refused to the viewer: demand its own listing. */
  readonly readsProject: boolean;
}

export interface ApplicationPlacesRead {
  /** In HQ's order of the environments, an outside production last; `undefined` until HQ told them. */
  readonly places: ReadonlyArray<ApplicationPlace> | undefined;
}

/** An application's places, from HQ's environments, each with its project's doors. */
export const applicationPlaces: Projection<
  { readonly orgId: string; readonly appId: string },
  ApplicationPlacesRead
> = {
  name: "applicationPlaces",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: (read, key) => {
    const { environments, outside } = appEnvironments.derive(read, key);
    if (environments === undefined) return { places: undefined };
    const outsidePlace: ReadonlyArray<ApplicationPlace> =
      outside === undefined
        ? []
        : [
            {
              environmentId: outside.id,
              projectId: undefined,
              doors: outsideDoors(outside.target.address),
              readsProject: false,
            },
          ];
    return {
      places: [
        ...environments.map((environment): ApplicationPlace => {
          if (environment.target.kind !== "zerops")
            return {
              environmentId: environment.id,
              projectId: undefined,
              doors: [],
              readsProject: false,
            };
          const projectId = environment.target.projectId;
          const place = projectAddresses.derive(read, { orgId: key.orgId, projectId });
          return {
            environmentId: environment.id,
            projectId,
            doors: placeDoors(place.addresses),
            readsProject: place.readsProject,
          };
        }),
        ...outsidePlace,
      ],
    };
  },
  equals: sameValue,
};
