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
import type { PlaceWorkKey } from "./project-place-work.fixtures";

const IPS = { v6: "2a02:e00:ffec:3a::1", sharedV4: "185.215.164.100", zoneHasSharedV4: false };

const address = (
  host: string,
  service: string,
  ownDomain: boolean,
  open = true,
): PlaceAddresses["addresses"][number] => ({
  service,
  serviceId: service,
  port: 3000,
  url: `https://${host}`,
  host,
  ownDomain,
  state: open ? "live" : "pending",
  answers: "serves",
  open,
});

/** A part that serves the web with its Zerops address off: listed at the host turning it on publishes. */
const off = (service: string): PlaceAddresses["addresses"][number] => ({
  ...address(`${service}-44f8-3000.prg1.zerops.app`, service, false, false),
  state: "off",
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

export type PlacePageKey = keyof typeof placePageRecords;

const SHOP_DOMAINS = [
  "shop.example",
  "www.shop.example",
  "shop.example.co.uk",
  "www.shop.example.co.uk",
  "shop.example.de",
  "boutique.example",
];
const zerops = (service: string) => address(`${service}-1d6a-3000.prg1.zerops.app`, service, false);
/** A service HQ stopped: still listed, and its address answers nothing. */
const stoppedService = (name: string, cents: number, tierStop: BandServiceRow["tierStop"]) => ({
  ...service(name, "Node.js 22", "runtime", usage(0, 0, 0.1, 0), cents),
  stopped: true,
  scaling: undefined,
  tierStop,
});

/**
 * What a state's work changes of its place's answers, by its work's key: a part with no public
 * address, and a production of eight parts, its front door on six domains, one part turning its
 * address on, one with none, and two that HQ stopped.
 */
const MIXED_PRODUCTION: Partial<PlacePageRecord> = {
  addresses: read([zerops("web")]),
  services: services(
    service("web", "Bun 1.4", "runtime", usage(0.1, 0.21, 0.2, 2), 18),
    service("bot", "Bun 1.4", "runtime", usage(0.02, 0.12, 0.1), 7),
    service("chat", "Bun 1.4", "runtime", usage(0.04, 0.18, 0.1), 9),
    service("jobs", "Bun 1.4", "runtime", usage(0.02, 0.14, 0.1), 7),
    service("db", "PostgreSQL 18", "data", usage(0.05, 0.31, 0.4, 3), 26),
  ),
};
export const placeWorkAnswers: Partial<Record<PlaceWorkKey, Partial<PlacePageRecord>>> = {
  "first-release": MIXED_PRODUCTION,
  "parts-offer": MIXED_PRODUCTION,
  "parts-working": MIXED_PRODUCTION,
  "parts-signed-out": MIXED_PRODUCTION,
  inside: { addresses: read([off("app")]) },
  "many-parts": {
    addresses: read(
      [
        ...SHOP_DOMAINS.slice(0, 5).map((host) => address(host, "app", true)),
        address("boutique.example", "app", true, false),
        zerops("app"),
        address("api.shop.example", "api", true),
        zerops("api"),
        zerops("admin"),
        zerops("docs"),
        address("status-1d6a-3000.prg1.zerops.app", "status", false, false),
        { ...zerops("worker"), answers: "stopped", open: false },
        { ...zerops("mailer"), answers: "stopped", open: false },
        off("search"),
      ],
      [
        ...SHOP_DOMAINS.slice(0, 5).map((host) => domain(host, "live")),
        domain("boutique.example", "certificate"),
        domain("api.shop.example", "live"),
      ],
    ),
    services: services(
      service("app", "Bun 1.2", "runtime", usage(0.1, 0.21, 0.2, 2), 1120),
      service("api", "Node.js 22", "runtime", usage(0.08, 0.3, 0.1), 640),
      service("admin", "Node.js 22", "runtime", usage(0.01, 0.12, 0.1), 210),
      service("docs", "Static 1.0", "static", usage(0.01, 0.04, 0.02), 90),
      service("status", "Static 1.0", "static", usage(0.01, 0.04, 0.02), 90),
      service("search", "Meilisearch 1.10", "data", usage(0.04, 0.44, 0.6), 410),
      service("db", "PostgreSQL 17", "data", usage(0.05, 0.31, 0.4), 980),
      stoppedService("worker", 30, { why: "No longer in the setup", deletable: true }),
      stoppedService("mailer", 20, {
        why: "Rolled back to v0.1.1",
        deletable: false,
      }),
      core(70),
    ),
  },
};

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
