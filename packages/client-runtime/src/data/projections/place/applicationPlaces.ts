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
 * Each address says too whether its service serves (`serviceAnswers`). The one address people open
 * at the place is marked `frontDoor` here and nowhere else: the best of the application's front
 * door's (HQ's `frontDoor`, the part people open), whose addresses come first, or, where the place
 * runs no such part, of its one part. Every surface that names a place's address reads that mark.
 *
 * `placeAddressesOf` (the door's `placePage`) is one project's whole read, the Addresses page's
 * detail included (its own domains and how far each is from answering, the switches, the IPs, the
 * open ports), and its `open` addresses: the ones routed live whose service serves (`isOpen`),
 * which every surface counts and offers;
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
import { isOpen, serviceAnswers } from "./addressAnswers.ts";
import { isZcpService, subdomainClosing } from "../../../zerops/candidates.ts";
import { derivePublicRoutes, isPlatformSubdomain } from "../../../zerops/publicRoutes.ts";
import { frontDoorOf } from "../../../zerops/addressFirst.ts";
import { platformTone, servicesDown } from "../../../zerops/platformStatus.ts";
import { serviceVersionOf } from "../../../zerops/serviceVersion.ts";
import { isRuntimeService } from "../../../zerops/topology.ts";
import {
  dnsAdvice,
  NOT_READ_ADDRESSES,
  type AddressDomain,
  type PlaceAddresses,
  type PlaceDoor,
  type PlaceIps,
  type PublicAddress,
  type UnmarkedDoor,
  type ZeropsAddress,
} from "../../../zerops/placeAddresses.ts";
import type { ServiceValue } from "../../../zerops/projectServices.ts";
import { hqAppsScope, knownStructure, knownAppDeploys } from "../../families/hqNavigation.ts";
import { projectsScope } from "../../families/project.ts";
import {
  projectPortsScope,
  type PublicPortRoutingValue,
} from "../../families/publicPortRouting.ts";
import {
  PROJECT_ROUTINGS_LISTING,
  projectRoutingsScope,
  ROUTINGS_AHEAD,
  routingsAheadScope,
  routingsScope,
  type PublicRoutingDomain,
  type PublicRoutingValue,
} from "../../families/publicRouting.ts";
import { linkKeys } from "../../model.ts";
import type { Projection, ProjectionReads } from "../../store.ts";
import { appEnvironments } from "../appEnvironments.ts";
import { sameValue } from "../equal.ts";
import { scopeFreshness } from "../freshness.ts";
import { certificateServes, domainFace, placeIps } from "./placeDomains.ts";
import { projectProcesses, type ProjectKey } from "../processes.ts";
import type { ApplicationPlace } from "./index.ts";
import { projectServices, projectsServices } from "../services.ts";
import type { DetailDemand } from "../../demand.ts";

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
    read.phase(routingsScope(orgId)) === "refused" &&
    read.phase(linkKeys.zerops(orgId)) !== "refused"
  );
}

/**
 * One project's routings, from the organization's listing; until it answers, from the project's own
 * read ahead of it; where it is refused, from the project's listing.
 */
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
    if (read.phase(own) === "refused") return { kind: "failed", readsProject: true };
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
  if (read.coverage(routingsScope(orgId)) !== "unknown")
    return {
      kind: "read",
      complete: freshness.complete,
      rows: rowsOf(read.index("routingProject", projectId)),
      readsProject: false,
    };
  const ahead = routingsAheadScope(orgId, projectId);
  const coverage = read.coverage(ahead);
  return coverage === "unknown"
    ? { kind: "reading", readsProject: false }
    : {
        kind: "read",
        complete: coverage === "complete",
        rows: rowsOf(read.members(ahead).ids),
        readsProject: false,
      };
}

/**
 * Whether a routing serves at one of its domains: each domain carries its own DNS check and
 * certificate, so an apex found and certified serves while its pair still waits. The one verdict
 * both the place's addresses (`state`, then `open`) and its Domains (`face`) read: a person's own
 * domain by its face, a platform one by its certificate or DNS alone.
 */
function domainServes(
  routing: PublicRoutingValue,
  domain: PublicRoutingDomain,
  ips: PlaceIps,
): boolean {
  if (routing.isEditable !== false) return domainFace(routing, domain, ips) === "live";
  return routing.sslEnabled ? certificateServes(domain) : domain.dnsCheckStatus === "OK";
}

const reachable = (service: ServiceValue) => service.isSystem !== true && !isZcpService(service);

/**
 * The front door's addresses first, then own domains, then by service and port. No service's name
 * decides which part a place stands at: only the application's front door does.
 */
const byDoorThenOwnThenServiceThenPort =
  (frontDoor: string | undefined) =>
  (left: Omit<PublicAddress, "open">, right: Omit<PublicAddress, "open">) =>
    Number(right.service === frontDoor) - Number(left.service === frontDoor) ||
    Number(right.ownDomain) - Number(left.ownDomain) ||
    left.service.localeCompare(right.service, "en") ||
    left.port - right.port;

const STATE_ORDER = { live: 0, pending: 1, off: 2 } as const;

/**
 * The one rule: every address of one project and where it stands. Each of a routing's domains is live
 * where it serves (`domainServes`), pending where it does not; a service's switch only corroborates publication,
 * so its zerops.app address without a serving routing is pending, unless the switch is being
 * turned off (`withClosedSwitches`). A web service reached by none, its switch off, is
 * offered at the address turning it on publishes. The front door's first, then own domains, then
 * by service and port; the off ones last. `frontDoor` is the application's (`placeFrontDoor`): the
 * place runs it where it holds an address of that service, in any state. One address is marked as
 * where people open the place (`frontDoorAt`).
 */
function publicAddresses(
  project: ZeropsProject,
  services: ReadonlyArray<ServiceValue>,
  routings: ReadonlyArray<PublicRoutingValue>,
  frontDoor: { readonly name: string; readonly gone: boolean } | undefined,
): {
  readonly addresses: ReadonlyArray<PublicAddress>;
  readonly unmarked: UnmarkedDoor | undefined;
} {
  const byUrl = new Map<string, Omit<PublicAddress, "open">>();
  const byId = new Map(services.filter(reachable).map((service) => [service.id, service] as const));
  const ips = placeIps(project);
  const put = (address: Omit<PublicAddress, "open">) => {
    const held = byUrl.get(address.url);
    // An address whose routing does not serve yet serves nothing, whatever else says so.
    if (held === undefined || STATE_ORDER[address.state] > STATE_ORDER[held.state])
      byUrl.set(address.url, address);
  };
  for (const routing of routings) {
    for (const location of routing.locations) {
      const service = byId.get(location.serviceStackId);
      if (service === undefined) continue;
      const answers = serviceAnswers(service);
      for (const domain of routing.domains) {
        const { domainName } = domain;
        const url = `${routing.sslEnabled ? "https" : "http"}://${domainName}${location.path === "/" ? "" : location.path}`;
        put({
          service: service.name,
          serviceId: service.id,
          port: location.port,
          url,
          host: url.replace(/^https?:\/\//u, ""),
          ownDomain: !isPlatformSubdomain(domainName),
          state: domainServes(routing, domain, ips) ? "live" : "pending",
          answers,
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
            answers: serviceAnswers(service),
          });
      continue;
    }
    // A service its own domain reaches, or is being put on, is open to the internet already: its
    // subdomain being off is no reason to offer it as closed.
    if ([...byUrl.values()].some((address) => address.serviceId === service.id)) continue;
    const [first] = derivePublicRoutes(project, [{ ...service, subdomainAccess: true }]);
    if (first !== undefined)
      byUrl.set(first.url, {
        ...first,
        serviceId: service.id,
        ownDomain: false,
        state: "off",
        answers: serviceAnswers(service),
      });
  }
  const sorted = [...byUrl.values()]
    .sort(
      (left, right) =>
        Number(left.state === "off") - Number(right.state === "off") ||
        byDoorThenOwnThenServiceThenPort(frontDoor?.name)(left, right),
    )
    .map((address) => ({ ...address, open: isOpen(address) }));
  const { opened, unmarked } = frontDoorAt(
    sorted,
    frontDoor?.name,
    frontDoor?.gone === true,
    frontDoor !== undefined && services.some((service) => service.name === frontDoor.name),
  );
  return {
    addresses: sorted.map((address) =>
      address === opened ? { ...address, frontDoor: true } : address,
    ),
    unmarked,
  };
}

/**
 * The address people open at a place, or why it has none (`UnmarkedDoor`). The front door's where
 * the place runs it: a front door it runs no address of (a part only another place has, or one
 * renamed or removed) is none here, and the place stands at no part by name. A front door the
 * place runs with no address yet (`runsDoor`: its first deploy failed before it had one) is where
 * it opens, not up yet: none is marked, never another part. Where it runs none,
 * its one part's where a single service holds a live or pending address; none where several do,
 * since no name says which people open. Of that part, its first open address, else its first live
 * or pending one in the place's order: a part not up yet is still where the place opens. An
 * address offered `off` is never one: nothing answers at its host until a person publishes it.
 */
export function frontDoorAt<Address extends Pick<PublicAddress, "service" | "state" | "open">>(
  addresses: ReadonlyArray<Address>,
  frontDoor: string | undefined,
  /** The named front door runs in no place of the application (`placeFrontDoor`'s `gone`). */
  gone = false,
  /** The place runs a service by the front door's name, whatever addresses it has. */
  runsDoor = false,
): { readonly opened?: Address; readonly unmarked?: UnmarkedDoor } {
  const door = addresses.some(({ service }) => service === frontDoor) ? frontDoor : undefined;
  if (door === undefined && runsDoor) return {};
  const reached = addresses.filter(({ state }) => state !== "off");
  const parts = [...new Set(reached.map(({ service }) => service))];
  const part =
    door !== undefined
      ? reached.filter(({ service }) => service === door)
      : parts.length === 1
        ? reached
        : [];
  const opened =
    part.find(({ open }) => open) ??
    part.find(({ state }) => state === "live") ??
    part.find(({ state }) => state === "pending");
  if (opened !== undefined) return { opened };
  // The front door runs here only at addresses offered off.
  if (door !== undefined) return { unmarked: { kind: "off", part: door } };
  if (parts.length === 0) return {};
  // Several parts answer: the front door named runs in another place, in none, or none is named.
  if (frontDoor === undefined) return { unmarked: { kind: "unnamed", parts } };
  return {
    unmarked: gone ? { kind: "gone", part: frontDoor, parts } : { kind: "absent", part: frontDoor },
  };
}

/**
 * Whether the front door `name` runs in no place of the application, renamed or removed: every
 * place is read and none runs a service by that name. `places` is each place's services, none
 * where unread or outside Zerops; `hidden` that HQ holds places the reader is not shown
 * (`hiddenEnvironments`). A place unread, outside Zerops or hidden may run it: never gone then.
 */
export function frontDoorGone(
  name: string,
  places: ReadonlyArray<ReadonlyArray<{ readonly name: string }> | undefined>,
  hidden: boolean,
): boolean {
  if (hidden) return false;
  return places.every(
    (services) => services !== undefined && !services.some((service) => service.name === name),
  );
}

/**
 * The application's front door (HQ's `frontDoor`) for a project HQ holds as one of its Stages or
 * its Production, and whether it is `gone` (`frontDoorGone`). None for any other project, a
 * Mate's own among them, whose parts are named otherwise (`appstage`).
 */
const placeFrontDoor: Projection<
  ProjectKey,
  { readonly name: string; readonly gone: boolean } | undefined
> = {
  name: "placeFrontDoor",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, { orgId, projectId }) => {
    for (const appId of read.members(hqAppsScope(orgId)).ids) {
      const places = knownAppDeploys(read, appId)?.environments ?? [];
      if (!places.some(({ target }) => target.kind === "zerops" && target.projectId === projectId))
        continue;
      const structure = knownStructure(read, appId);
      const name = structure?.frontDoor;
      if (name === undefined) return undefined;
      const gone = frontDoorGone(
        name,
        places.map(({ target }) =>
          target.kind === "zerops"
            ? read.derived(projectServices, { orgId, projectId: target.projectId }).services
            : undefined,
        ),
        (structure?.hiddenEnvironments ?? []).length > 0,
      );
      return { name, gone };
    }
    return undefined;
  },
  equals: sameValue,
};

/** Where a client connects to an open port. */
function portAddress(port: PublicPortRoutingValue, ips: PlaceIps): string | undefined {
  if (port.publicIpType === "IP_V6")
    return ips.v6 === undefined ? undefined : `[${ips.v6}]:${port.publicPort}`;
  return ips.ownV4 === undefined ? undefined : `${ips.ownV4}:${port.publicPort}`;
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

/** Whether a routing is one of the person's own domains, as the page draws them. */
export const drawnRouting = (routing: PublicRoutingValue) => routing.isEditable === true;

function domainsOf(
  routings: ReadonlyArray<{ readonly id: string; readonly value: PublicRoutingValue }>,
  names: ReadonlyMap<string, string>,
  ips: PlaceIps,
): ReadonlyArray<AddressDomain> {
  return routings
    .filter(({ value }) => drawnRouting(value))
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
        ...(value.cdnEnabled === undefined ? {} : { cdnEnabled: value.cdnEnabled }),
        face: domainFace(value, domain, ips),
        url: `${value.sslEnabled ? "https" : "http"}://${domain.domainName}${path === "/" ? "" : path}`,
        resolvedIps: domain.resolvedIps ?? [],
        nameServers: domain.nameServers ?? [],
        ...(domain.lastDnsCheckAt === undefined ? {} : { checkedAt: domain.lastDnsCheckAt }),
        ...(domain.sslError === undefined ? {} : { sslError: domain.sslError }),
        dns: dnsAdvice(domain.domainName, ips),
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
  const scope = projectPortsScope(orgId, projectId);
  if (scopeFreshness(read, scope).unavailableReason !== undefined)
    return { portsState: "failed", ports: [] };
  if (read.coverage(scope) === "unknown") return { portsState: "reading", ports: [] };
  const rows: { id: string; value: PublicPortRoutingValue }[] = [];
  for (const id of read.members(scope).ids) {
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

/**
 * The project's services, a switch on its way off read as off once its zerops.app routing is gone:
 * the service's record says so only seconds later, and nothing is coming at that address.
 */
function withClosedSwitches(
  read: ProjectionReads,
  key: ProjectKey,
  services: ReadonlyArray<ServiceValue>,
  routings: ReadonlyArray<{ readonly value: PublicRoutingValue }>,
): ReadonlyArray<ServiceValue> {
  const routed = new Set(
    routings
      .filter(({ value }) =>
        value.domains.some(({ domainName }) => isPlatformSubdomain(domainName)),
      )
      .flatMap(({ value }) => value.locations.map(({ serviceStackId }) => serviceStackId)),
  );
  const unrouted = (service: ServiceValue) =>
    service.subdomainAccess === true && !routed.has(service.id);
  if (!services.some(unrouted)) return services;
  const processes = read.derived(projectProcesses, key).retained ?? [];
  return services.map((service) =>
    unrouted(service) && subdomainClosing(processes, service.id, service.lastUpdate)
      ? { ...service, subdomainAccess: false }
      : service,
  );
}

/** One project's addresses by the one rule, with the Addresses page's detail of them (`placePage`). */
export function placeAddressesOf(read: ProjectionReads, key: ProjectKey): PlaceAddresses {
  const services = read.derived(projectServices, key);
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
    return { ...NOT_READ_ADDRESSES, state: "failed", readsProject };
  if (services.services === undefined || routings.kind !== "read" || project.kind !== "known")
    return { ...NOT_READ_ADDRESSES, readsProject };
  const row = project.value as ZeropsProject;
  const ips = placeIps(row);
  const names = new Map(services.services.map((service) => [service.id, service.name]));
  const switched = withClosedSwitches(read, key, services.services, routings.rows);
  const live = switched.filter(reachable);
  const runtimes = live.filter(isRuntimeService);
  const down = servicesDown(services.services);
  const frontDoor = read.derived(placeFrontDoor, key);
  const { addresses, unmarked } = publicAddresses(
    row,
    switched,
    routings.rows.map(({ value }) => value),
    frontDoor,
  );
  const domains = domainsOf(routings.rows, names, ips);
  const state = routings.complete ? "ready" : "reading";
  const door = frontDoorOf(addresses);
  const opening =
    door === undefined
      ? addresses.length === 0 && runtimes.some(({ status }) => platformTone(status) === "busy")
      : !door.open && door.state === "pending";
  return {
    state,
    addresses,
    open: addresses.filter(({ open }) => open),
    ...(opening ? { opening } : {}),
    ...(down.length > 0 ? { down } : {}),
    lacksOwnDomain: state === "ready" && domains.length === 0,
    domains,
    zerops: zeropsSwitches(switched, addresses),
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
      runtimes.length > 0 &&
      runtimes.every((service) => serviceVersionOf(service).kind === "empty"),
    unmarked,
  };
}

/**
 * The project's own routings, where the organization's search is refused to the viewer alone
 * (`readsProject`): the listing its addresses are read from in their place.
 */
export function placeRoutingsDemand(
  read: ProjectionReads,
  key: ProjectKey,
): ReadonlyArray<DetailDemand> {
  return projectRoutings(read, key).readsProject
    ? [{ family: "publicRouting", listing: PROJECT_ROUTINGS_LISTING, ownerId: key.projectId }]
    : [];
}

/** One place's routings read ahead until the organization's search answers: never one per stop of a menu. */
function routingsAheadDemand(read: ProjectionReads, key: ProjectKey): ReadonlyArray<DetailDemand> {
  return !projectRoutings(read, key).readsProject &&
    read.coverage(routingsScope(key.orgId)) === "unknown"
    ? [{ family: "publicRouting", listing: ROUTINGS_AHEAD, ownerId: key.projectId }]
    : [];
}

/**
 * The door's `placePage`, defined beside its rule so the atom host reads it without the door.
 * Holds the project's services and its own routings, where the viewer reads them so or until the
 * organization's answer.
 */
export const addressesOfPlace: Projection<ProjectKey, PlaceAddresses> = {
  name: "placePage",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: placeAddressesOf,
  equals: sameValue,
  demand: (read, key) => [
    ...(projectsServices.demand?.(read, { orgId: key.orgId, projectIds: [key.projectId] }) ?? []),
    ...placeRoutingsDemand(read, key),
    ...routingsAheadDemand(read, key),
  ],
};

/**
 * A place's doors: one address per service, the one marked as where people open the place
 * (`frontDoorAt`), else its first live one, else its first pending one, in the projection's order.
 * A second port or the platform's host beside an own domain is the same page, not another door.
 */
export function placeDoors(addresses: ReadonlyArray<PublicAddress>): ReadonlyArray<PublicAddress> {
  const doorOf = new Map<string, PublicAddress>();
  for (const address of addresses) {
    if (address.state === "off") continue;
    const held = doorOf.get(address.serviceId);
    if (
      held === undefined ||
      address.frontDoor === true ||
      (held.frontDoor !== true && held.state === "pending" && address.state === "live")
    )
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
 * says otherwise, so it stands live, and whether it serves is unread.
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
          answers: "unknown",
          // Live on the person's word, and nothing says it does not serve (`isOpen`).
          open: true,
          // Its one part, so where people open it (`frontDoorAt`).
          frontDoor: true,
        },
      ];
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
    const { environments, outside } = read.derived(appEnvironments, key);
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
          const place = placeAddressesOf(read, { orgId: key.orgId, projectId });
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
