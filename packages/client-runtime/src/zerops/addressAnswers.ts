import type { AddressPlace, Answers, AppAddress, AppAddressesInput } from "./appAddresses.ts";
import { isBrowsableUrl } from "./mateParts.ts";
import { devServersOf, lifecycleLeases } from "./serviceMap.ts";

const knownNotServing = (status: string) =>
  status === "starting" || status === "stopped" || status === "crashed";

export function answersOf(
  {
    place,
    projectId,
    service,
    host,
    routePort,
  }: {
    readonly place: AddressPlace;
    readonly projectId: string | undefined;
    readonly service: string;
    readonly host: string;
    readonly routePort?: number | undefined;
  },
  { mates, services }: AppAddressesInput,
): Answers {
  if (projectId === undefined) return "unknown";
  if (place === "draft") {
    const copies = mates.find((mate) => mate.projectId === projectId)?.copies;
    const lease = lifecycleLeases(copies)?.find(({ alias }) => alias === service);
    const servers = lease === undefined ? devServersOf(service, copies) : lease.devServers;
    if (servers === undefined) return "unknown";
    // Classic routes name their target port. A pool URL names the forwarded listener.
    const matching = servers.filter((server) =>
      routePort !== undefined && server.port !== undefined
        ? server.port === routePort
        : server.url !== undefined &&
          isBrowsableUrl(server.url) &&
          new URL(server.url).hostname === host,
    );
    if (matching.some(({ status }) => status === "running")) return "serves";
    if (matching.length > 0)
      return matching.every(({ status }) => knownNotServing(status)) ? "empty" : "unknown";
    return routePort === undefined &&
      servers.some(
        ({ status, port, url }) =>
          port !== undefined &&
          !knownNotServing(status) &&
          (url === undefined || !isBrowsableUrl(url)),
      )
      ? "unknown"
      : "empty";
  }

  const runtime = services[projectId]?.find(({ name }) => name === service);
  if (runtime === undefined) return "unknown";
  if (runtime.status === "STOPPED") return "stopped";
  if (runtime.status === "READY_TO_DEPLOY") return "empty";
  const version = runtime.activeAppVersion;
  if (version == null || version.source === "NONE") return "empty";
  return runtime.status === "ACTIVE" ? "serves" : "unknown";
}

export function offered(address: AppAddress): boolean {
  return address.answers === "serves" || address.answers === "unknown";
}
