import type { CrewHost, Crewmate } from "@t3tools/contracts";
import type { HqMateWork } from "@t3tools/shared/hqStream";

import type { Answers, AppAddress, AppAddressesInput } from "./appAddresses.ts";
import { crewTryOf } from "./crew/crewTry.ts";
import { isBrowsableUrl } from "./mateParts.ts";
import type { ZeropsPublicRoute } from "./publicRoutes.ts";

type Mate = NonNullable<AppAddress["mate"]>;
type WorkLine = HqMateWork["lines"][number];

export type AddressInventory = { readonly work: HqMateWork; readonly linked: boolean };

export interface AddressCrew {
  readonly snapshot: {
    readonly hosts: ReadonlyArray<CrewHost>;
    readonly crewmates: ReadonlyArray<Crewmate>;
  } | null;
  readonly current: boolean;
  readonly routes: ReadonlyArray<Pick<ZeropsPublicRoute, "service" | "port" | "url">>;
}

function draftCopyAddress(
  url: string | undefined,
  copy: Omit<AppAddress, "key" | "host" | "url" | "place">,
): AppAddress | undefined {
  if (url === undefined || !isBrowsableUrl(url)) return undefined;
  const host = new URL(url).hostname;
  return { ...copy, key: host, host, url, place: "draft" };
}

/** The owner-only inventory already supplies the address it observed running for this branch. */
export function inventoryCopyAddress(
  mate: Mate,
  line: Pick<WorkLine, "branch" | "address" | "at">,
  report: { readonly at: string; readonly linked: boolean },
): AppAddress | undefined {
  return draftCopyAddress(line.address, {
    kind: "copy",
    mate,
    answers: report.linked && line.at === report.at ? "serves" : "unknown",
    tab: `Draft · ${line.branch}`,
    line: ["Draft", line.branch, "not a draft yet"],
    versionKey: line.branch,
  });
}

export function isUnattachedWork(line: WorkLine): boolean {
  if (line.change !== undefined) return false;
  return line.unsaved > 0 || line.unpushed > 0 || line.writes !== undefined;
}

/** A crew port serves the writer's app, or dev serves the copy it actually switched to. */
export function crewCopyAddress(
  mate: Mate,
  crewmate: Crewmate,
  crew: AddressCrew,
  inventory: AddressInventory | undefined,
) {
  const host = crew.snapshot?.hosts.find(({ host }) => host === crewmate.host);
  const tries = crewTryOf(host, crewmate);
  if (tries === null) return null;
  const routes = crew.routes.filter(({ service }) => service === crewmate.host);
  let url: string | undefined;
  let running = false;
  if (tries.where === "own") {
    url = crewmate.app?.url ?? routes.find(({ port }) => port === crewmate.app?.port)?.url;
    running = tries.state.kind === "running";
  } else if (tries.state.kind === "shown") {
    const served = host?.served;
    running = served?.by === "crewmate" && served.handle === crewmate.handle;
    // The dev route belongs to the tree until the server confirms the switch.
    if (running) {
      const crewPorts = new Set(host?.crewPorts.map(({ port }) => port));
      url = routes.find(({ port }) => !crewPorts.has(port))?.url;
    }
  }
  const piece = inventory?.work.lines.find(
    (line) =>
      line.change !== undefined &&
      line.host === crewmate.host &&
      line.branch === crewmate.lane?.branch &&
      line.holder?.crewmate?.handle === crewmate.handle,
  );
  const change =
    piece?.change === undefined ? undefined : { repo: piece.repo, number: piece.change };
  const answers: Answers = crew.current ? (running ? "serves" : "empty") : "unknown";
  const address = draftCopyAddress(url, {
    kind: "crew",
    mate,
    ...(change === undefined ? {} : { change }),
    answers,
    tab: `Draft · ${crewmate.displayName}`,
    line: [
      "Draft",
      crewmate.displayName,
      ...(change === undefined ? [] : [`for #${change.number}`]),
    ],
    versionKey: crewmate.lane?.branch,
  });
  return { tries, address };
}

export function copyAddressesOf(
  mate: AppAddressesInput["mates"][number],
): ReadonlyArray<AppAddress> {
  const { inventory, crew, projectId, name } = mate;
  const identity = { projectId, name };
  const addresses: AppAddress[] = [];
  if (crew?.snapshot != null) {
    for (const crewmate of crew.snapshot.crewmates) {
      const copy = crewCopyAddress(identity, crewmate, crew, inventory)?.address;
      if (copy !== undefined) addresses.push(copy);
    }
  }
  if (inventory !== undefined) {
    for (const line of inventory.work.lines) {
      if (!isUnattachedWork(line)) continue;
      const copy = inventoryCopyAddress(identity, line, {
        at: inventory.work.at,
        linked: inventory.linked,
      });
      if (copy !== undefined) addresses.push(copy);
    }
  }
  return addresses;
}
