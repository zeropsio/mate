import type { AddressPlace, Answers, AppAddress, AppAddressesInput } from "./appAddresses.ts";
import { addressRoleTitle, type AddressVersion } from "./mateAddresses.ts";
import { isBrowsableUrl } from "./mateParts.ts";
import { devServersOf, lifecycleLeases } from "./serviceMap.ts";

export function answersOf(
  {
    place,
    projectId,
    service,
    host,
  }: {
    readonly place: AddressPlace;
    readonly projectId: string | undefined;
    readonly service: string;
    readonly host: string;
  },
  { mates, services }: AppAddressesInput,
): Answers {
  if (projectId === undefined) return "unknown";
  if (place === "draft") {
    const copies = mates.find((mate) => mate.projectId === projectId)?.copies;
    const lease = lifecycleLeases(copies)?.find(({ alias }) => alias === service);
    const servers = lease === undefined ? devServersOf(service, copies) : lease.devServers;
    if (servers === undefined) return "unknown";
    return servers.some(
      ({ status, url }) =>
        status === "running" &&
        url !== undefined &&
        isBrowsableUrl(url) &&
        new URL(url).hostname === host,
    )
      ? "serves"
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

export function answerLine(
  version: AddressVersion,
  answers: Answers,
  line: ReadonlyArray<string>,
): ReadonlyArray<string> {
  if (version.role !== "preview") return line;
  if (answers === "stopped") return [...line, "stopped"];
  const { kind } = version.standing;
  if (kind === "birth" && answers === "serves") {
    return [addressRoleTitle.preview, "main as first built"];
  }
  if (answers === "empty" && (kind === "birth" || kind === "unknown")) {
    return [addressRoleTitle.preview, "nothing accepted yet"];
  }
  return line;
}
