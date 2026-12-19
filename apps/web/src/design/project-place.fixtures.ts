/**
 * Each place's page as its owners answer it: the addresses (`placePage`), services and their use
 * (`placeServices`), cost (`placeSpend`) and Vault count, for the projects production showed on
 * 2026-12-09, and each place card's
 * footer on Places. Flows import these; none computes an answer.
 */
import type { AddressDomain, PlaceAddresses } from "@t3tools/client-runtime/data/projections/place";
import { fixtureDns } from "@t3tools/client-runtime/data/projections/place/__fixtures__/domainDns";

import type { BandServiceRow } from "~/components/settingsNext/places/places.logic";
import type { PlaceFooterFacts } from "~/components/settingsNext/places/PlacesView";

import type { PlaceRowsRecord } from "./project-places.fixtures";

const IPS = { v6: "2a02:e00:ffec:3a::1", sharedV4: "185.215.164.100", zoneHasSharedV4: false };

const address = (host: string, service: string, ownDomain: boolean, open = true) => ({
  service,
  serviceId: service,
  port: 3000,
  url: `https://${host}`,
  host,
  ownDomain,
  state: open ? ("live" as const) : ("pending" as const),
  answers: "serves" as const,
  open,
});

const domain = (
  domainName: string,
  face: AddressDomain["face"],
  checkedAt?: string,
): AddressDomain => ({
  routingId: domainName,
  domainName,
  routingDomains: [domainName],
  targets: [{ serviceId: "app", serviceName: "app", port: 3000, path: "/" }],
  sslEnabled: true,
  face,
  url: `https://${domainName}`,
  resolvedIps: [],
  nameServers: [],
  ...(checkedAt === undefined ? {} : { checkedAt }),
  dns: fixtureDns(domainName, IPS),
});

const read = (
  addresses: PlaceAddresses["addresses"],
  domains: ReadonlyArray<AddressDomain> = [],
): PlaceAddresses => ({
  state: "ready",
  addresses,
  domains,
  zerops: [],
  ips: IPS,
  portsState: "ready",
  ports: [],
  webTargets: [],
  portTargets: [],
  readsProject: false,
  nothingDeployed: false,
  open: addresses.filter(({ open }) => open),
  lacksOwnDomain: false,
});

const usage = (cores: number, memoryGb: number, diskGb: number, containers = 1) => ({
  containers,
  cores: { used: cores, limit: 1 },
  memoryGb: { used: memoryGb, limit: 0.5 },
  diskGb: { used: diskGb, limit: 1 },
});

/** A metered service's row on the page, with its 30 days' cents. */
const service = (
  serviceId: string,
  type: string,
  mark: "runtime" | "static" | "data",
  use: ReturnType<typeof usage>,
  cents: number,
): BandServiceRow => ({
  serviceId,
  name: serviceId,
  mark,
  kind: `${serviceId} · ${type}`,
  stopped: false,
  scaling: `${use.containers} container${use.containers === 1 ? "" : "s"}`,
  usage: use,
  cents,
});

/** The project's core, a row only where it cost something. */
const core = (cents: number): BandServiceRow => ({
  serviceId: "core",
  name: "core",
  mark: "core",
  kind: undefined,
  stopped: false,
  scaling: undefined,
  usage: undefined,
  cents,
});

const services = (...rows: ReadonlyArray<BandServiceRow>) => ({
  rows,
  cents: rows.reduce((total, { cents }) => total + (cents ?? 0), 0),
});

/** One place's page answers. */
export interface PlacePageRecord {
  readonly addresses: PlaceAddresses;
  readonly services: {
    readonly rows: ReadonlyArray<BandServiceRow>;
    readonly cents: number | undefined;
  };
  readonly vault: string;
}

export const placePageRecords = {
  "nursery-production": {
    addresses: read(
      [
        address("shop.example", "app", true),
        address("app-1d6a-3000.prg1.zerops.app", "app", false),
      ],
      [domain("shop.example", "live")],
    ),
    services: services(
      service("app", "Bun 1.2", "runtime", usage(0.1, 0.21, 0.2), 1120),
      service("db", "PostgreSQL 17", "data", usage(0.05, 0.31, 0.4), 980),
      core(70),
    ),
    vault: "4 values",
  },
  "xyz-production": {
    addresses: read([address("app-44f8-3000.prg1.zerops.app", "app", false)]),
    services: services(service("app", "Node.js 22", "runtime", usage(0.02, 0.46, 0.1), 210)),
    vault: "No values yet",
  },
  "p2team-production": {
    addresses: read(
      [
        address("app-1dce-3000.prg1.zerops.app", "app", false),
        address("p2-team.example.com", "app", true, false),
        address("www.p2-team.example.com", "app", true, false),
      ],
      [
        domain("p2-team.example.com", "dns", "2026-12-09T09:40:00Z"),
        domain("www.p2-team.example.com", "dns", "2026-12-09T09:40:00Z"),
      ],
    ),
    services: services(service("app", "Static 1.0", "static", usage(0.01, 0.05, 0.02), 140)),
    vault: "2 values",
  },
  "nursery-stage": {
    addresses: read([address("app-616b-3000.prg1.zerops.app", "app", false)]),
    services: services(
      service("app", "Node.js 24", "runtime", usage(0.04, 0.22, 0.1), 143),
      service("cache", "Valkey 7.2", "data", usage(0.02, 0.12, 0.05), 217),
      service("db", "PostgreSQL 18", "data", usage(0.05, 0.3, 0.4), 369),
    ),
    vault: "4 values",
  },
  "teashop-production": {
    addresses: read([]),
    services: services(core(70)),
    vault: "No values yet",
  },
  "p2red-production": {
    addresses: read([]),
    services: services(service("app", "Node.js 22", "runtime", usage(0, 0.02, 0.01), 22)),
    vault: "No values yet",
  },
} satisfies Readonly<Record<string, PlacePageRecord>>;

/** xyz Production's one address while its app answers on 3000 only inside. */
export const insideAddresses = read([
  address("app-44f8-3000.prg1.zerops.app", "app", false, false),
]);

export type PlacePageKey = keyof typeof placePageRecords;

/** Each place card's footer on Places, by its row's id. */
export const placeFooterRecords: Partial<
  Record<PlaceRowsRecord, Readonly<Record<string, PlaceFooterFacts>>>
> = {
  nursery: {
    "nursery-production": { facts: ["2 services", "4 Vault values"], cents: 2170 },
    "nursery-stage": { facts: ["2 services", "4 Vault values"], cents: 935 },
    dev: { facts: [], cents: 4844 },
  },
  p2team: {
    "p2team-production": { facts: ["1 service", "2 Vault values"], cents: 140 },
    dev: {
      facts: ["Mate computers $2.12", "Model tokens at least $1.00"],
      cents: 312,
      atLeast: true,
    },
  },
  xyz: {
    "xyz-production": { facts: ["1 service", "No Vault values"], cents: 210 },
    "xyz-stage": { facts: ["1 service", "No Vault values"], cents: 96 },
  },
};
