import type { AddressPlace, Answers, AppAddress, AppAddressesInput } from "./appAddresses.ts";
import { isBrowsableUrl } from "./mateParts.ts";
import { devServersOf, lifecycleLeases } from "./serviceMap.ts";

export const knownNotServing = (status: string) => status === "stopped" || status === "crashed";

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
    if (
      copies?.state !== "known" ||
      (copies.freshness.kind !== "live" && copies.freshness.kind !== "settled")
    )
      return "unknown";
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

export function offered({ place, answers }: Pick<AppAddress, "place" | "answers">): boolean {
  return answers === "serves" || (place !== "draft" && answers === "unknown");
}
