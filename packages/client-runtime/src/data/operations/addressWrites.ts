/**
 * A place's addresses written at Zerops, as its Addresses page asks: a domain added or removed,
 * its DNS looked up again, a service's zerops.app address switched, a port opened, changed or
 * closed, and the project's own IPv4 asked for.
 *
 * A domain or port write is in place once Zerops answers it: nothing publishes it after (Zerops
 * dropped publishing public routings; its own app sends none since). It is done once the routings
 * show it, the project's routings held until then. A write a process follows (a zerops.app address
 * switched, an IPv4 asked for) follows that process and its facts, holding the project's process
 * history until then. What the facts show of a write is its handle (`address:`), as the vault's are:
 * how a lost answer is found again, never by asking again. Nothing is said from a listing not read
 * in full.
 *
 * @module data/operations/addressWrites
 */
import type { ZeropsPortRoutingWrite } from "../../zerops/api/routing.ts";
import {
  PROJECT_PORTS_LISTING,
  projectPortsScope,
  type PublicPortRoutingValue,
} from "../families/publicPortRouting.ts";
import { PROJECT_ROUTINGS_LISTING } from "../families/publicRouting.ts";
import { linkKeys, type OperationReceipt, type ScopeKey } from "../model.ts";
import { drawnRouting, projectRoutings } from "../projections/place/applicationPlaces.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import type { IntentOf, OperationKind, Settlement } from "./kind.ts";
import { historyHolding, settledByProcess } from "./processEnd.ts";

/** A port as a write sends it: the service it opens, where, and who may connect. */
export type PortRoutingWrite = ZeropsPortRoutingWrite & { readonly serviceId: string };

interface InProject {
  /** The organization whose link observes the project. */
  readonly orgId: string;
  readonly projectId: string;
}

declare module "../model.ts" {
  interface OperationIntents {
    readonly "add-domain": InProject & {
      /** The domains, put on one routing: `shop.com` and `www.shop.com` answer alike. */
      readonly domains: ReadonlyArray<string>;
      readonly serviceId: string;
      readonly port: number;
    };
    readonly "remove-domain": InProject & {
      readonly routingId: string;
      readonly domainName: string;
      /** The routing's other domains, kept; none, and the routing goes. */
      readonly keep: ReadonlyArray<string>;
      /** The routing as it reads, sent again with `keep`. */
      readonly locations: ReadonlyArray<{
        readonly path: string;
        readonly port: number;
        readonly serviceStackId: string;
      }>;
      readonly sslEnabled: boolean;
      /** The routing's CDN as it reads: Zerops turns an unsaid one off. */
      readonly cdnEnabled?: boolean;
    };
    readonly "check-domain-dns": InProject & {
      readonly routingId: string;
      /** The routing's latest DNS check when the person pressed; absent, it was never checked. */
      readonly lastCheckedAt?: string;
    };
    readonly "enable-subdomain-access": InProject & { readonly serviceId: string };
    readonly "disable-subdomain-access": InProject & { readonly serviceId: string };
    readonly "open-port": InProject & PortRoutingWrite;
    readonly "change-port": InProject & PortRoutingWrite & { readonly portRoutingId: string };
    readonly "close-port": InProject & { readonly portRoutingId: string };
    readonly "request-ipv4": InProject;
  }
}

type AddressKind =
  | "add-domain"
  | "remove-domain"
  | "enable-subdomain-access"
  | "disable-subdomain-access"
  | "open-port"
  | "change-port"
  | "close-port"
  | "request-ipv4";

/** The kinds whose writes are the project's domain routings. */
const DOMAIN_KINDS: ReadonlySet<AddressKind> = new Set(["add-domain", "remove-domain"]);
/** The kinds whose writes are the project's open ports. */
const PORT_KINDS: ReadonlySet<AddressKind> = new Set(["open-port", "change-port", "close-port"]);

type Rows<V> = ReadonlyArray<{ readonly id: string; readonly value: V }>;

/**
 * The project's domain routings as a complete listing holds them, from the one source the page
 * draws them from (`projectRoutings`); `null` while it is not complete.
 */
function routingsIn(read: ProjectionReads, orgId: string, projectId: string) {
  const routings = projectRoutings(read, { orgId, projectId });
  return routings.kind === "read" && routings.complete ? routings.rows : null;
}

/** The project's ports as its complete listing holds them; `null` while it is not complete. */
function portsIn(
  read: ProjectionReads,
  orgId: string,
  projectId: string,
): Rows<PublicPortRoutingValue> | null {
  const listing = read.members(projectPortsScope(orgId, projectId));
  if (listing.coverage !== "complete") return null;
  const rows: { id: string; value: PublicPortRoutingValue }[] = [];
  for (const id of listing.ids) {
    const fact = read.fact("publicPortRouting", id);
    if (fact.kind === "known") rows.push({ id, value: fact.value });
  }
  return rows;
}

/**
 * Whether a complete listing no longer holds the routing: leaving says it serves nothing, though
 * the fact stays known (the families' leaving is `removed`). `null` while no listing is complete.
 */
function leftListing(read: ProjectionReads, scopes: ReadonlyArray<ScopeKey>, id: string) {
  for (const scope of scopes) {
    const listing = read.members(scope);
    if (listing.coverage === "complete") return !listing.ids.includes(id);
  }
  return null;
}

const sameSet = (left: ReadonlyArray<string>, right: ReadonlyArray<string>) =>
  left.length === right.length && left.every((item) => right.includes(item));

/**
 * What the facts show of a write — its handles, none while they show nothing of it — and when
 * Zerops last changed each fact it was read from (`stamps`): an end is read only from what came
 * after the write's process.
 */
interface Evidence {
  readonly shown: ReadonlyArray<string>;
  readonly stamps: ReadonlyArray<string | undefined>;
}

/** A routing removed once a complete listing no longer holds it; `null` while none is complete. */
function removal(
  handle: string,
  fact: { readonly kind: string; readonly value?: { readonly lastUpdate?: string } },
  left: boolean | null,
): Evidence | null {
  if (left === null) return null;
  return {
    shown: left ? [handle] : [],
    stamps: fact.kind === "known" ? [fact.value?.lastUpdate] : [],
  };
}

/**
 * What the facts show of each write: nothing shown while they show nothing of it, `null` while
 * what they would be read from is not read in full.
 */
const SHOWS: {
  readonly [K in AddressKind]: (read: ProjectionReads, intent: IntentOf<K>) => Evidence | null;
} = {
  "add-domain": (read, intent) => {
    const routings = routingsIn(read, intent.orgId, intent.projectId);
    if (routings === null) return null;
    // Shown once the page would draw it: an add is never done while its row is not there yet.
    const ours = routings.filter(
      ({ value }) =>
        drawnRouting(value) &&
        sameSet(
          value.domains.map(({ domainName }) => domainName),
          intent.domains,
        ) &&
        value.locations.some(
          ({ serviceStackId, port }) => serviceStackId === intent.serviceId && port === intent.port,
        ),
    );
    return {
      shown: ours.map(({ id }) => `address:routing:${id}`),
      stamps: ours.map(({ value }) => value.lastUpdate),
    };
  },
  "remove-domain": (read, intent) => {
    const fact = read.fact("publicRouting", intent.routingId);
    if (intent.keep.length === 0) {
      // Gone once the listing the page draws from no longer holds it: settled from another
      // listing, the page would draw the routing again after its removal ended.
      const routings = routingsIn(read, intent.orgId, intent.projectId);
      return removal(
        `address:gone:${intent.routingId}`,
        fact,
        routings === null ? null : !routings.some(({ id }) => id === intent.routingId),
      );
    }
    if (fact.kind !== "known") return null;
    return {
      shown: sameSet(
        fact.value.domains.map(({ domainName }) => domainName),
        intent.keep,
      )
        ? [`address:kept:${intent.routingId}`]
        : [],
      stamps: [fact.value.lastUpdate],
    };
  },
  "enable-subdomain-access": (read, intent) => subdomainEvidence(read, intent.serviceId, true),
  "disable-subdomain-access": (read, intent) => subdomainEvidence(read, intent.serviceId, false),
  "open-port": (read, intent) => {
    const ports = portsIn(read, intent.orgId, intent.projectId);
    if (ports === null) return null;
    const ours = ports.filter(
      ({ value }) =>
        value.publicPort === intent.publicPort &&
        value.publicIpType === intent.publicIpType &&
        value.serviceStackId === intent.serviceId,
    );
    return {
      shown: ours.map(({ id }) => `address:port:${id}`),
      stamps: ours.map(({ value }) => value.lastUpdate),
    };
  },
  "change-port": (read, intent) => {
    const fact = read.fact("publicPortRouting", intent.portRoutingId);
    if (fact.kind !== "known") return null;
    const port = fact.value;
    return {
      shown:
        port.publicPort === intent.publicPort &&
        port.internalPort === intent.internalPort &&
        port.internalProtocol === intent.internalProtocol &&
        port.firewallPolicy === intent.firewallPolicy &&
        sameSet(port.firewallIpRanges, intent.firewallIpRanges)
          ? [`address:port:${intent.portRoutingId}`]
          : [],
      stamps: [port.lastUpdate],
    };
  },
  "close-port": (read, intent) => {
    const fact = read.fact("publicPortRouting", intent.portRoutingId);
    return removal(
      `address:gone:${intent.portRoutingId}`,
      fact,
      leftListing(read, [projectPortsScope(intent.orgId, intent.projectId)], intent.portRoutingId),
    );
  },
  "request-ipv4": (read, intent) => {
    const project = read.fact("project", intent.projectId);
    if (project.kind !== "known") return null;
    return {
      shown:
        typeof project.value.publicIpV4 === "string" ? [`address:ipv4:${intent.projectId}`] : [],
      stamps: [project.value.lastUpdate],
    };
  },
};

/** The service's own read confirms the requested state. */
function subdomainEvidence(
  read: ProjectionReads,
  serviceId: string,
  enabled: boolean,
): Evidence | null {
  const service = read.fact("service", serviceId);
  if (service.kind !== "known") return null;
  return {
    shown:
      service.value.subdomainAccess === enabled
        ? [`address:${enabled ? "opened" : "closed"}:${serviceId}`]
        : [],
    stamps: [service.value.lastUpdate],
  };
}

/**
 * The own row that shows a write a process follows: held, and read again once that process ends,
 * since no push is promised to bring it.
 */
const ownRow = (kind: AddressKind, intent: object, projectId: string) => {
  if (kind === "request-ipv4")
    return { family: "project" as const, listing: "project" as const, ownerId: projectId };
  return "serviceId" in intent && typeof intent.serviceId === "string"
    ? { family: "service" as const, listing: "service" as const, ownerId: intent.serviceId }
    : null;
};

/** Whether a process follows the write: its receipt is that process's. */
const followsProcess = (receipt: OperationReceipt) =>
  receipt.affected.some(({ family }) => family === "process");

function showsFor<K extends AddressKind>(kind: K) {
  return SHOWS[kind] as (read: ProjectionReads, intent: IntentOf<K>) => Evidence | null;
}

/** A matching address can be another person's work. Only a direct answer names what the write affected. */
export const addressWriteMade: Projection<{ requestId: string; orgId: string }, boolean | null> = {
  name: "addressWriteMade",
  keyOf: ({ requestId, orgId }) => `${orgId}:${requestId}`,
  equals: Object.is,
  derive: (read, { requestId, orgId }) => {
    const operation = read.operation(requestId);
    if (!operation) return false;
    const { receipt, intent } = operation;
    if (receipt?.acceptance.kind !== "accepted" || receipt.affected.length === 0) return false;
    if (read.phase(linkKeys.zerops(orgId)) === "paused") return null;
    if (!followsProcess(receipt)) {
      if (receipt.outcome.kind !== "pending") return receipt.outcome.kind === "succeeded";
      if (!(intent.kind in SHOWS)) return false;
      const write = intent as IntentOf<AddressKind>;
      return showsFor(write.kind)(read, write)?.shown.length ? true : null;
    }
    const end = settledByProcess(read, receipt, () => "");
    return end === null ? null : end.kind === "succeeded";
  },
};

/**
 * Whether Zerops changed every fact after the process the receipt follows ended, as its row
 * says: somebody's change since, read in full.
 */
function changedSinceEnd(
  read: ProjectionReads,
  receipt: OperationReceipt,
  stamps: ReadonlyArray<string | undefined>,
) {
  const process = read.fact("process", receipt.handles[0] ?? "");
  if (process.kind !== "known" || process.value.finished === undefined) return false;
  const ended = Date.parse(process.value.finished);
  return (
    stamps.length > 0 && stamps.every((stamp) => stamp !== undefined && Date.parse(stamp) > ended)
  );
}

/** What the person is told when the process that follows it fails. */
const FAILED: { readonly [K in AddressKind]: string } = {
  "add-domain": "Zerops couldn't put the domain in place.",
  "remove-domain": "Zerops couldn't remove the domain.",
  "enable-subdomain-access": "Zerops couldn't open the address.",
  "disable-subdomain-access": "Zerops couldn't close the address.",
  "open-port": "Zerops couldn't open the port.",
  "change-port": "Zerops couldn't change the port.",
  "close-port": "Zerops couldn't close the port.",
  "request-ipv4": "Zerops couldn't give the project its own IPv4.",
};

function addressKind<K extends AddressKind>(kind: K): OperationKind<K> {
  const shows = showsFor(kind);
  // Every address intent is one project's (`InProject`); the generic kind cannot say so.
  const projectOf = (intent: IntentOf<K>) => (intent as unknown as InProject).projectId;
  return {
    kind,
    executor: "zerops",
    reflected: (read, intent) => (shows(read, intent)?.shown.length ?? 0) > 0,
    settledBy: (read, intent, receipt): Settlement | null => {
      const evidence = shows(read, intent);
      if ((evidence?.shown.length ?? 0) > 0) return { kind: "succeeded" };
      if (!followsProcess(receipt)) return null;
      const end = settledByProcess(read, receipt, () => FAILED[kind]);
      if (end?.kind !== "succeeded") return end;
      // Finished while the facts don't show it yet: done once Zerops changed them after it ended
      // (somebody's change since), never on facts from before it, which would take back what the
      // sheet shows as the write's.
      return evidence !== null && changedSinceEnd(read, receipt, evidence.stamps) ? end : null;
    },
    followsProcess: true,
    reflectedIn: (intent, receipt) =>
      followsProcess(receipt) ? ownRow(kind, intent, projectOf(intent)) : null,
    observedIn: (intent, receipt) => {
      if (followsProcess(receipt)) return historyHolding(projectOf(intent), receipt);
      if (receipt.outcome.kind !== "pending") return null;
      // Held while no screen holds them. The organization's domain routings are its navigation;
      // the project's own listing is what a viewer refused them reads.
      const ownerId = projectOf(intent);
      if (DOMAIN_KINDS.has(kind))
        return { family: "publicRouting", listing: PROJECT_ROUTINGS_LISTING, ownerId };
      return PORT_KINDS.has(kind)
        ? { family: "publicPortRouting", listing: PROJECT_PORTS_LISTING, ownerId }
        : null;
    },
    effectHandles: (read, intent) => shows(read, intent)?.shown ?? null,
  };
}

export const addDomain = addressKind("add-domain");
export const removeDomain = addressKind("remove-domain");
export const disableSubdomainAccess = addressKind("disable-subdomain-access");
export const openPort = addressKind("open-port");
const changePort = addressKind("change-port");
export const closePort = addressKind("close-port");
export const requestIpv4 = addressKind("request-ipv4");

/** The latest DNS check of a routing's domains, on Zerops's clock. */
function latestCheck(domains: ReadonlyArray<{ readonly lastDnsCheckAt?: string }>) {
  let latest: number | undefined;
  for (const { lastDnsCheckAt } of domains) {
    const at = lastDnsCheckAt === undefined ? Number.NaN : Date.parse(lastDnsCheckAt);
    if (!Number.isNaN(at) && (latest === undefined || at > latest)) latest = at;
  }
  return latest;
}

/**
 * Whether Zerops answered the look the person asked for: the routing's domains were checked after
 * the check they had when pressed, and none is being checked now. A routing gone has nothing left
 * to look up.
 */
function checkAnswered(read: ProjectionReads, intent: IntentOf<"check-domain-dns">) {
  const routings = routingsIn(read, intent.orgId, intent.projectId);
  if (routings === null) return false;
  const routing = routings.find(({ id }) => id === intent.routingId);
  // Gone from the listing the page draws: nothing is left to look up.
  if (routing === undefined) return true;
  const { domains } = routing.value;
  if (domains.some(({ dnsCheckStatus }) => dnsCheckStatus === "CHECKING")) return false;
  const latest = latestCheck(domains);
  const before = intent.lastCheckedAt === undefined ? Number.NaN : Date.parse(intent.lastCheckedAt);
  return latest !== undefined && (Number.isNaN(before) || latest > before);
}

/**
 * Looking a domain up again: Zerops's answer to the press only starts the look; it is done once
 * the routing's row carries a check newer than the one shown at the press (pushed by the routings'
 * update stream).
 */
const checkDomainDns: OperationKind<"check-domain-dns"> = {
  kind: "check-domain-dns",
  executor: "zerops",
  reflected: checkAnswered,
  settledBy: (read, intent) => (checkAnswered(read, intent) ? { kind: "succeeded" } : null),
  observedIn: (intent, receipt) =>
    receipt.outcome.kind === "pending"
      ? { family: "publicRouting", listing: PROJECT_ROUTINGS_LISTING, ownerId: intent.projectId }
      : null,
};

export const ADDRESS_WRITE_KINDS = [
  addDomain,
  removeDomain,
  checkDomainDns,
  addressKind("enable-subdomain-access"),
  disableSubdomainAccess,
  openPort,
  changePort,
  closePort,
  requestIpv4,
] as const;

/** The kinds the Addresses page writes, the DNS look it asks for included. */
export const ADDRESS_WRITE_NAMES = ADDRESS_WRITE_KINDS.map(({ kind }) => kind);

/** One write of the Addresses page, as recorded. */
export type AddressWriteIntent = IntentOf<(typeof ADDRESS_WRITE_KINDS)[number]["kind"]>;

type WithoutOrg<T> = T extends unknown ? Omit<T, "orgId"> : never;

/** The control a write holds busy: one control's press, so the same press takes no second one. */
export function addressControlOf(write: WithoutOrg<AddressWriteIntent>): string {
  switch (write.kind) {
    case "add-domain":
      return "add-domain";
    case "remove-domain":
      return `remove:${write.domainName}`;
    case "check-domain-dns":
      return `check:${write.routingId}`;
    case "enable-subdomain-access":
    case "disable-subdomain-access":
      return `zerops:${write.serviceId}`;
    case "open-port":
      return "open-port";
    case "change-port":
    case "close-port":
      return `port:${write.portRoutingId}`;
    case "request-ipv4":
      return "request-ipv4";
  }
}
