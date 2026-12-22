import type { CrewAttention, CrewHost, Crewmate } from "@t3tools/contracts";
import type { HqMateWork } from "@t3tools/shared/hqStream";

import type { Answers, AppAddress } from "./placeAddresses.ts";
import { crewTryOf, crewTryWait } from "./crew/crewTry.ts";
import { isBrowsableUrl } from "./mateParts.ts";
import { PHASE_WORDS } from "./phaseWords.ts";
import type { ZeropsPublicRoute } from "./publicRoutes.ts";

type Mate = NonNullable<AppAddress["mate"]>;

export interface AddressCrew {
  readonly snapshot: {
    readonly attention: ReadonlyArray<CrewAttention>;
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

/** A crew port serves the writer's app, or dev serves the copy it actually switched to. */
export function crewCopyAddress(
  mate: Mate,
  crewmate: Crewmate,
  crew: AddressCrew,
  work: HqMateWork | undefined,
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
  const piece = work?.lines.find(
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
    // Its routes are the Mate's live ones (`MateAddressFacts.routes`), or the crewmate's own app.
    state: "live",
    answers,
    // A copy on the Mate's live routes is open while its crewmate's app serves there.
    open: answers === "serves",
    listed: answers === "serves",
    tab: `${PHASE_WORDS.draft} · ${crewmate.displayName}`,
    line: [
      PHASE_WORDS.draft,
      crewmate.displayName,
      ...(change === undefined ? [] : [`for #${change.number}`]),
    ],
    versionKey: crewmate.lane?.branch,
  });
  return {
    tries,
    address,
    wait: crewTryWait(tries, crewmate, host, crew.snapshot?.attention ?? []),
  };
}

/** The crew action can open a serving copy before there is an HQ Draft for it. */
export function crewCopyAddresses(
  mate: Mate,
  crew: AddressCrew,
  work: HqMateWork | undefined,
): ReadonlyArray<AppAddress> {
  return (crew.snapshot?.crewmates ?? []).flatMap((crewmate) => {
    const address = crewCopyAddress(mate, crewmate, crew, work)?.address;
    return address?.open === true ? [address] : [];
  });
}
