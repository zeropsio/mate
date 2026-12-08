/**
 * What runs in a place's Zerops project and what it uses: each service with its kind's mark, its
 * type's words, how it scales and its CPU, RAM and Disk used over its limit. A service whose use
 * was not read has no meter, never a zero.
 */
import { PLACE_WORDS } from "../../../zerops/phaseWords.ts";
import {
  formatAmount,
  zeropsServiceRow,
  zeropsTypeLabel,
  zeropsTypeShort,
} from "../../../zerops/serviceMap.ts";
import { pairName, servicePairs } from "../../../zerops/servicePairs.ts";
import {
  isPoolServiceType,
  type ZeropsServiceUsage,
  type ZeropsTopologyService,
} from "../../../zerops/topology.ts";
import type { ProjectTopologySnapshot } from "../inventoryTopology.ts";
import type { MateService, PlaceResources, PlaceService, ServiceMark } from "./index.ts";

/** A service's kind for its mark, read once for Dev and the bands. */
function serviceMark(
  service: Pick<ZeropsTopologyService, "type" | "group">,
): Exclude<ServiceMark, "computer" | "pool" | "core"> {
  if (zeropsTypeLabel(service.type).toLowerCase().startsWith("static")) return "static";
  if (service.group === "data") return "data";
  return service.group === "infrastructure" ? "storage" : "runtime";
}

const placeService = (service: ZeropsTopologyService): PlaceService => ({
  serviceId: service.serviceId,
  hostname: service.hostname,
  mark: serviceMark(service),
  type: zeropsTypeShort(service),
});

const addPair = (a: ZeropsServiceUsage["cores"], b: ZeropsServiceUsage["cores"]) => ({
  used: a.used + b.used,
  limit: a.limit + b.limit,
});

/** What several services hold together. */
function usageTotal(usages: ReadonlyArray<ZeropsServiceUsage>): ZeropsServiceUsage {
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

/**
 * A place's resources from its project's topology: each service's use over its limit and their
 * total. A project the reader cannot read, or whose resources could not be read, has none: no
 * zeros stand for what nobody read. A service with no container (a bucket, a shared disk) holds
 * nothing to meter.
 */
export function placeResourcesOf(snapshot: ProjectTopologySnapshot): PlaceResources | undefined {
  const view = snapshot.view;
  if (view === undefined || view.services.length === 0) return undefined;
  if (!view.usageRead) {
    if (snapshot.error !== undefined) return undefined;
    return { kind: "waiting", services: view.services.map(placeService) };
  }
  const services = view.services.flatMap((service) => {
    const usage = service.usage;
    if (usage === undefined) return [];
    return [{ ...placeService(service), usage, scaling: serviceScaling(service) }];
  });
  if (services.length === 0) return undefined;
  return { kind: "known", services, total: usageTotal(services.map(({ usage }) => usage)) };
}

const EN_DASH = "–";
const containers = (count: number) =>
  `${String(count)} ${count === 1 ? "container" : "containers"}`;

/**
 * How a service scales, from its autoscaling envelope: the containers it runs of the range it may
 * run ("3 of 0–3"), a managed HA service's count ("HA · 3"), its count alone where the range does
 * not move or the platform states none; none before either is read.
 */
function serviceScaling(
  service: Pick<ZeropsTopologyService, "usage" | "scaling" | "mode">,
): string | undefined {
  const range = service.scaling?.containers;
  const running = service.usage?.containers;
  if (service.mode === "HA" && running !== undefined) return `HA · ${String(running)}`;
  if (range === undefined) return running === undefined ? undefined : containers(running);
  if (range.min === range.max) return containers(running ?? range.max);
  const span = `${formatAmount(range.min)}${EN_DASH}${formatAmount(range.max)}`;
  return running === undefined ? `${span} containers` : `${String(running)} of ${span}`;
}

/** A Mate's zcp service, as d_899b1717 names it: the hostname and the type only point there. */
const MATE_COMPUTER = "Mate computer";
const CONTROL_PLANE = "Zerops Control Plane";

/**
 * A Mate's own project's services as Dev lists them, in the application's order: the Mate's
 * computer (zcp), its Draft pools, its Previews, then every other service in the project's order,
 * each named by what it is, with its scaling and its use. None while the services are not read or
 * where Zerops refused them: an unreadable project lists nothing.
 */
export function mateServicesOf(
  snapshot: ProjectTopologySnapshot,
): ReadonlyArray<MateService> | undefined {
  const view = snapshot.view;
  if (view === undefined || snapshot.servicesFailure !== undefined) return undefined;
  const services = view.services;
  const pools = services.filter(({ type }) => isPoolServiceType(type)).map((s) => s.hostname);
  const { devOf } = servicePairs({ services, pools });
  const resources = placeResourcesOf(snapshot);
  const usageOf = (serviceId: string): MateService["usage"] =>
    resources?.kind === "waiting"
      ? "waiting"
      : resources?.services.find((service) => service.serviceId === serviceId)?.usage;
  const previews = services.filter(({ hostname }) => devOf.has(hostname)).length;
  // A part of several reads with its part's name: "Preview · web", "Preview · api".
  const partOf = (word: string, count: number, part: string) =>
    count > 1 ? `${word} · ${part}` : word;
  const listed = services.map((service) => {
    const platform = zeropsServiceRow(service, "service");
    const dev = devOf.get(service.hostname);
    const [rank, name, mark]: readonly [number, string, ServiceMark] = platform.isControlPlane
      ? [0, MATE_COMPUTER, "computer"]
      : pools.includes(service.hostname)
        ? [1, partOf(`${PLACE_WORDS.draft} pool`, pools.length, pairName(service.hostname)), "pool"]
        : dev !== undefined
          ? [2, partOf(PLACE_WORDS.preview, previews, pairName(dev)), serviceMark(service)]
          : [3, service.hostname, serviceMark(service)];
    const type = platform.isControlPlane
      ? CONTROL_PLANE
      : (platform.typeShort ?? platform.typeLabel);
    return {
      rank,
      service: {
        serviceId: service.serviceId,
        hostname: service.hostname,
        name,
        kind: `${service.hostname} · ${type}`,
        mark,
        scaling: serviceScaling(service),
        usage: usageOf(service.serviceId),
      },
    };
  });
  return [...listed].sort((left, right) => left.rank - right.rank).map(({ service }) => service);
}
