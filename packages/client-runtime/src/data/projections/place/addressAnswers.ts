/**
 * `place.addresses`' answers: whether the service behind an address serves, and whether the address
 * is open. The place directory says it once on each address it lists (`placePage`, `appAddresses`).
 *
 * @module data/projections/place/addressAnswers
 */
import type { ZeropsService } from "../../../zerops/api/service.ts";
import { isBrowsableUrl } from "../../../zerops/mateParts.ts";
import { copyServiceDown, serviceRunsCode, servicesDown } from "../../../zerops/platformStatus.ts";
import type { HqRun } from "@t3tools/shared/hqChanges";

import type {
  AddressPlace,
  Answers,
  PreviewSleep,
  PublicAddressState,
} from "../../../zerops/placeAddresses.ts";
import { devServersOf, lifecycleLeases } from "../../../zerops/serviceMap.ts";
import type { AppAddressesInput } from "./appAddresses.ts";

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
    if (copyServiceDown(service, servicesDown(services[projectId] ?? []))) return "stopped";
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

  return serviceAnswers(services[projectId]?.find(({ name }) => name === service));
}

/** Whether a service serves, by the platform's word on it: the one rule for every place's address. */
export function serviceAnswers(
  runtime: Pick<ZeropsService, "status" | "activeAppVersion"> | undefined,
): Answers {
  if (runtime === undefined) return "unknown";
  // A runtime imported `startWithoutCode` is not known here: what serves there is a process started
  // in it (a Mate's dev server), which the platform does not report.
  const version = runtime.activeAppVersion ?? null;
  switch (serviceRunsCode(runtime.status, version)) {
    case "running":
      return "serves";
    case "stopped":
      return "stopped";
    case "empty":
      return "empty";
    default:
      return version === null ? "empty" : "unknown";
  }
}

/**
 * An address is open when it is routed live and serves: the one rule every surface opens,
 * offers and counts an address by. A place's address whose service is not read yet counts as
 * serving; a Draft's serves only on its copy's word. An address with no `place` is a project's
 * own, judged by the platform as a place's is (`placeAddressesOf`).
 */
export function isOpen({
  place,
  state,
  answers,
}: {
  readonly place?: AddressPlace;
  readonly state: PublicAddressState;
  readonly answers: Answers;
}): boolean {
  return state === "live" && (answers === "serves" || (place !== "draft" && answers === "unknown"));
}

/**
 * How a preview of a Mate that wakes previews, or a Draft's asleep dev copy of a Mate that wakes
 * dev copies, stands by its run (zcp's runs own their state): asleep or waking it is stopped and
 * named so; running it serves. Any other state leaves it to the platform's word (`serviceAnswers`),
 * as a preview of a Mate that cannot wake is.
 */
export function previewRunStands(
  state: HqRun["state"],
): { readonly answers: Answers; readonly sleep?: PreviewSleep } | undefined {
  if (state === "asleep" || state === "waking") return { answers: "stopped", sleep: state };
  if (state === "running") return { answers: "serves" };
  return undefined;
}
