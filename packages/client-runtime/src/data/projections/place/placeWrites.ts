/**
 * The Addresses page's writes as the account's store holds them: each one an operation the store
 * lists by its kind and project (`projectOperationsKey`), the last of each control the one that
 * counts. One whose end is not known yet holds its control busy and is drawn on the place at once
 * (a domain or port being added appears, one being removed or changed says so): the organization's
 * search finds a write seconds after Zerops took it, and the end is read from those facts. One whose
 * end is out of sight (the routings not observed for now) stays under way: it was sent, and the
 * facts settle it once they are seen again. One that ended refused or failed says why until the
 * person lets go of it (`operation-dismissed`); one whose answer was lost may have landed, so it is
 * not offered again. A domain removed says so until let go of: its DNS records are the person's.
 *
 * @module data/projections/place/placeWrites
 */
import type { OperationRecord } from "../../model.ts";
import {
  ADDRESS_WRITE_NAMES,
  addressControlOf,
  type AddressWriteIntent,
} from "../../operations/addressWrites.ts";
import { projectOperationsKey } from "../../operations/receipts.ts";
import type { Projection, ProjectionReads } from "../../store.ts";
import type { OperationProgress } from "../../../zerops/operationProgress.ts";
import {
  dnsAdvice,
  type AddressDomain,
  type DirectPort,
  type PlaceAddresses,
} from "../../../zerops/placeAddresses.ts";
import { sameValue } from "../equal.ts";
import { operationEnd } from "../operationEnd.ts";
import type { ProjectKey } from "../processes.ts";
import { PROJECT_PORTS_LISTING } from "../../families/publicPortRouting.ts";
import { addressesOfPlace } from "./applicationPlaces.ts";

/** A write that ended without doing what it was for, as its end says it. */
export interface AddressStop {
  /** The control it held: `addressControlOf`. */
  readonly control: string;
  readonly requestId: string;
  readonly write: AddressWriteIntent;
  readonly end: OperationProgress;
}

export interface PlaceWrites {
  /** The place as `placePage` reads it, with our writes under way drawn on it. */
  readonly place: PlaceAddresses;
  /** Writes under way, by the control they hold, with the kind of each. */
  readonly busy: Readonly<Record<string, AddressWriteIntent["kind"]>>;
  /** Why the last write of a control stopped, oldest first; none the person let go of. */
  readonly stops: ReadonlyArray<AddressStop>;
  /** Controls whose last write's answer was lost: it may have landed. */
  readonly unsure: ReadonlyArray<string>;
  /** Domains whose removal ended done, the place not holding them again; none let go of. */
  readonly removed: ReadonlyArray<{
    readonly control: string;
    readonly requestId: string;
    readonly domainName: string;
  }>;
}

const byName = (left: AddressDomain, right: AddressDomain) =>
  left.domainName.localeCompare(right.domainName, "en");

/** The place with our writes under way shown on it. */
function withOwnWrites(
  place: PlaceAddresses,
  own: ReadonlyArray<AddressWriteIntent>,
): PlaceAddresses {
  if (own.length === 0) return place;
  let zerops = place.zerops;
  let domains = [...place.domains];
  let ports = [...place.ports];
  const serviceName = (serviceId: string) =>
    [...place.webTargets, ...place.portTargets].find((each) => each.serviceId === serviceId)
      ?.serviceName ?? serviceId;
  for (const write of own) {
    switch (write.kind) {
      case "disable-subdomain-access":
        zerops = zerops.map((address) =>
          address.serviceId === write.serviceId ? { ...address, closing: true as const } : address,
        );
        break;
      case "add-domain":
        for (const name of write.domains) {
          if (domains.some((domain) => domain.domainName === name)) continue;
          domains.push({
            routingId: `own:${write.domains[0]}`,
            domainName: name,
            routingDomains: write.domains,
            targets: [
              {
                serviceId: write.serviceId,
                serviceName: serviceName(write.serviceId),
                port: write.port,
                path: "/",
              },
            ],
            sslEnabled: true,
            face: "adding",
            url: `https://${name}`,
            resolvedIps: [],
            nameServers: [],
            dns: dnsAdvice(name, place.ips),
          });
        }
        break;
      case "remove-domain":
        domains = domains.map((domain) =>
          domain.domainName === write.domainName ? { ...domain, face: "removing" } : domain,
        );
        break;
      case "open-port": {
        if (
          ports.some(
            (port) =>
              port.publicPort === write.publicPort && port.publicIpType === write.publicIpType,
          )
        )
          break;
        const opening: DirectPort = {
          id: `own:${write.publicIpType}:${write.publicPort}`,
          serviceId: write.serviceId,
          serviceName: serviceName(write.serviceId),
          publicIpType: write.publicIpType,
          publicPort: write.publicPort,
          internalPort: write.internalPort,
          internalProtocol: write.internalProtocol,
          firewallPolicy: write.firewallPolicy,
          ranges: write.firewallIpRanges,
          face: "opening",
        };
        ports.push(opening);
        break;
      }
      case "change-port":
      case "close-port":
        ports = ports.map((port) =>
          port.id === write.portRoutingId
            ? { ...port, face: write.kind === "close-port" ? "removing" : "changing" }
            : port,
        );
        break;
      default:
        break;
    }
  }
  return {
    ...place,
    zerops,
    domains: [...domains].sort(byName),
    ports: [...ports].sort((left, right) => left.publicPort - right.publicPort),
  };
}

const isAddressWrite = (
  record: OperationRecord,
): record is OperationRecord & { readonly intent: AddressWriteIntent } =>
  (ADDRESS_WRITE_NAMES as ReadonlyArray<string>).includes(record.intent.kind);

/** The project's address writes, the last of each control, in the order they were sent. */
function lastOfEachControl(read: ProjectionReads, { orgId, projectId }: ProjectKey) {
  const held: Array<{
    readonly requestId: string;
    readonly intent: AddressWriteIntent;
    readonly record: OperationRecord;
  }> = [];
  for (const kind of ADDRESS_WRITE_NAMES)
    for (const requestId of read.index(
      "operations",
      projectOperationsKey(kind, orgId, projectId),
    )) {
      const record = read.operation(requestId);
      if (record !== undefined && isAddressWrite(record))
        held.push({ requestId, intent: record.intent, record });
    }
  // Sent order across kinds; one picked up again after a restart has no time and goes first.
  held.sort((left, right) => (left.record.sentAt ?? 0) - (right.record.sentAt ?? 0));
  const last = new Map<string, (typeof held)[number]>();
  for (const each of held) {
    const control = addressControlOf(each.intent);
    last.delete(control);
    last.set(control, each);
  }
  return last;
}

export function placeWritesOf(read: ProjectionReads, key: ProjectKey): PlaceWrites {
  const busy: Record<string, AddressWriteIntent["kind"]> = {};
  const own: AddressWriteIntent[] = [];
  const stops: AddressStop[] = [];
  const unsure: string[] = [];
  const removedNames: Array<PlaceWrites["removed"][number]> = [];
  for (const [control, { requestId, intent, record }] of lastOfEachControl(read, key)) {
    const end = read.derived(operationEnd, { requestId, orgId: key.orgId });
    // Under way, or sent and out of sight for now: drawn as under way until its facts are seen.
    if (end === null || end.stage === "unobserved") {
      busy[control] = intent.kind;
      own.push(intent);
      continue;
    }
    if (end.stage === "uncertain") unsure.push(control);
    if (record.dismissed === true) continue;
    if (end.stage === "done" && end.outcome === "succeeded") {
      if (intent.kind === "remove-domain")
        removedNames.push({ control, requestId, domainName: intent.domainName });
      continue;
    }
    stops.push({ control, requestId, write: intent, end });
  }
  const place = withOwnWrites(read.derived(addressesOfPlace, key), own);
  const removed = removedNames.filter(
    ({ domainName }) => !place.domains.some((domain) => domain.domainName === domainName),
  );
  return { place, busy, stops, unsure, removed };
}

/** The door's `placeWrites`, defined beside its rule. */
export const writesOfPlace: Projection<ProjectKey, PlaceWrites> = {
  name: "placeWrites",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: placeWritesOf,
  equals: sameValue,
  // It draws the place, so it holds what the place is read from: a page opened by its link alone
  // (a phone, no menu beside it) reads its own facts.
  demand: (read, key) => [
    ...(addressesOfPlace.demand?.(read, key) ?? []),
    { family: "publicPortRouting", listing: PROJECT_PORTS_LISTING, ownerId: key.projectId },
  ],
};
