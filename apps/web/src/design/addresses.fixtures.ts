import type {
  AddressDomain,
  PlaceAddresses,
  PlaceIps,
  PublicAddress,
} from "@t3tools/client-runtime/data/projections/place";
import { fixtureDns } from "@t3tools/client-runtime/data/projections/place/__fixtures__/domainDns";
import type { AddressesPageProps } from "~/components/zerops/addresses/AddressesPage";

import type states from "./addresses.states";

const appTarget = { serviceId: "svc-app", serviceName: "app", port: 3000, path: "/" };
const checkedAt = "2026-10-14T11:58:00Z";
const IPS: PlaceIps = {
  v6: "2001:db8:4a7:1d::1",
  sharedV4: "198.51.100.42",
  zone: "shop.prg1-zerops.zone.example",
  zoneHasSharedV4: true,
};

function domain(
  routingId: string,
  domainName: string,
  face: AddressDomain["face"],
  details: Partial<AddressDomain> = {},
): AddressDomain {
  return {
    routingId,
    domainName,
    routingDomains: [domainName],
    targets: [appTarget],
    sslEnabled: true,
    face,
    url: `https://${domainName}`,
    resolvedIps: [],
    nameServers: [],
    dns: fixtureDns(domainName, IPS),
    ...details,
  };
}

const blogNames = ["blog.example", "www.blog.example"];
const shopNames = ["shop.example", "www.shop.example"];
const blogDns = { routingDomains: blogNames, nameServers: ["ns1.dns-provider.example"], checkedAt };
const shopRouting = { routingDomains: shopNames };

const dnsCloudflare = domain("rt-a", "atlas.test", "dns", {
  nameServers: ["dana.ns.cloudflare.com", "rob.ns.cloudflare.com"],
  checkedAt,
});
const dnsUnregistered = domain("rt-b", "birch.test", "dns", {
  nameServers: ["l.gtld-servers.net"],
  checkedAt,
});
const dnsElsewhere = domain("rt-c", "cedar.test", "elsewhere", {
  nameServers: ["ns1.dns-provider.example"],
  resolvedIps: ["203.0.113.9"],
  checkedAt,
});
const dnsWildcard = domain("rt-d", "*.dune.test", "dns", { checkedAt });
const dnsUnknownZone = domain("rt-g", "garnet.co.test", "dns", {
  nameServers: ["ns1.dns-provider.example"],
  checkedAt,
});
const certificate = domain("rt-e", "ember.test", "certificate", {
  nameServers: ["ns1.dns-provider.example"],
  checkedAt,
});
const certificateRefused = domain("rt-f", "fjord.test", "certificate-failed", {
  sslError: "the challenge at /.well-known/acme-challenge/ answered 403",
  nameServers: ["dana.ns.cloudflare.com"],
  checkedAt,
});

function publicAddress(
  serviceId: string,
  service: string,
  port: number,
  host: string,
  ownDomain: boolean,
  state: PublicAddress["state"],
): PublicAddress {
  return {
    service,
    serviceId,
    port,
    url: `https://${host}`,
    host,
    ownDomain,
    state,
    answers: "serves",
    open: state === "live",
  };
}

const appAddress = {
  serviceId: "svc-app",
  serviceName: "app",
  on: true,
  hosts: [
    {
      port: 3000,
      url: "https://app-96cc-3000.prg1.zerops.app",
      host: "app-96cc-3000.prg1.zerops.app",
    },
  ],
  port: 3000,
};
const apiAddress = {
  serviceId: "svc-api",
  serviceName: "api",
  on: true,
  hosts: [
    {
      port: 8080,
      url: "https://api-96cc-8080.prg1.zerops.app",
      host: "api-96cc-8080.prg1.zerops.app",
    },
  ],
  port: 8080,
};

const dbPortFields = {
  serviceId: "svc-db",
  serviceName: "db",
  publicIpType: "IP_V6",
  publicPort: 6432,
  internalPort: 6432,
  internalProtocol: "tcp",
  firewallPolicy: "WHITELIST",
  ranges: ["2001:db8::1/128", "2001:db8:2::/48"],
} as const;

const dbPort = {
  ...dbPortFields,
  id: "port-db",
  face: "live",
  address: "[2001:db8:4a7:1d::1]:6432",
} as const;

const placeAddresses: Omit<PlaceAddresses, "open" | "lacksOwnDomain"> = {
  state: "ready",
  domains: [
    domain("rt-blog", "blog.example", "dns", blogDns),
    domain("rt-shop", "shop.example", "live", shopRouting),
    domain("rt-blog", "www.blog.example", "dns", blogDns),
    domain("rt-shop", "www.shop.example", "live", shopRouting),
  ],
  zerops: [appAddress, apiAddress],
  addresses: [
    publicAddress("svc-app", "app", 3000, "shop.example", true, "live"),
    publicAddress("svc-app", "app", 3000, "www.shop.example", true, "live"),
    publicAddress("svc-api", "api", 8080, "blog.example", true, "pending"),
    publicAddress("svc-api", "api", 8080, "www.blog.example", true, "pending"),
    publicAddress("svc-app", "app", 3000, appAddress.hosts[0]!.host, false, "live"),
    publicAddress("svc-api", "api", 8080, apiAddress.hosts[0]!.host, false, "live"),
  ],
  ips: IPS,
  portsState: "ready",
  ports: [dbPort],
  webTargets: [
    { serviceId: "svc-app", serviceName: "app", port: 3000, protocol: "tcp" },
    { serviceId: "svc-api", serviceName: "api", port: 8080, protocol: "tcp" },
  ],
  portTargets: [{ serviceId: "svc-db", serviceName: "db", port: 6432, protocol: "tcp" }],
  readsProject: false,
  nothingDeployed: false,
};
const addresses: PlaceAddresses = {
  ...placeAddresses,
  open: placeAddresses.addresses.filter(({ state }) => state === "live"),
  lacksOwnDomain: false,
};

const none: PlaceAddresses = {
  state: "reading",
  domains: [],
  zerops: [],
  addresses: [],
  ips: { zoneHasSharedV4: false },
  portsState: "reading",
  ports: [],
  webTargets: [],
  portTargets: [],
  readsProject: false,
  nothingDeployed: false,
  open: [],
  lacksOwnDomain: false,
};

const ownV4 = { ...addresses.ips, ownV4: "203.0.113.24" };
const liveDomain = domain("rt-s", "shop.example", "live");
const directPlace = { ...addresses, domains: [liveDomain] };
const fresh: PlaceAddresses = {
  ...addresses,
  domains: [],
  ports: [],
  zerops: [appAddress, { ...apiAddress, on: false, hosts: [] }],
};
const offer = { state: "known", price: 3, enabled: false } as const;
const ignore = () => {};

function fixture(
  place: PlaceAddresses,
  overrides: Partial<Omit<AddressesPageProps, "place">> = {},
): AddressesPageProps {
  return {
    again: ignore,
    // Each domain's records as the door answers them for the place's own IPs.
    place: {
      ...place,
      domains: place.domains.map((each) => ({
        ...each,
        dns: fixtureDns(each.domainName, place.ips),
      })),
    },
    busy: new Map(),
    canBuyIpv4: true,
    canWrite: true,
    domain: undefined,
    forget: ignore,
    ipv4: offer,
    nowMs: Date.parse("2026-10-14T12:00:00Z"),
    onWrite: async () => false,
    placeKind: "production",
    placeName: "Production",
    projectId: "p1",
    removed: [],
    startAdding: false,
    trouble: new Map(),
    unsure: new Set(),
    zeropsUrl: "https://app.zerops.io/project/p1",
    ...overrides,
  };
}

export default {
  default: fixture(addresses),
  "focused-domain": fixture(
    { ...fresh, domains: [dnsCloudflare], ips: addresses.ips },
    { domain: dnsCloudflare.domainName },
  ),
  "read-only": fixture(addresses, { canWrite: false, canBuyIpv4: false }),
  "mate-workspace": fixture(fresh, {
    placeKind: "mate",
    placeName: "Amos",
    projectId: "p3",
    zeropsUrl: "https://app.zerops.io/project/p3",
  }),
  add: fixture(addresses, { startAdding: true }),
  own: fixture({ ...addresses, ips: ownV4 }),
  settled: fixture({
    ...addresses,
    domains: [liveDomain],
    ports: [],
    zerops: [
      appAddress,
      {
        ...apiAddress,
        hosts: [
          ...apiAddress.hosts,
          {
            port: 8081,
            url: "https://api-96cc-8081.prg1.zerops.app",
            host: "api-96cc-8081.prg1.zerops.app",
          },
        ],
      },
    ],
    webTargets: [
      ...addresses.webTargets,
      { serviceId: "svc-api", serviceName: "api", port: 8081, protocol: "tcp" },
    ],
  }),
  fresh: fixture(fresh),
  faces: fixture({
    ...addresses,
    domains: [
      dnsWildcard,
      dnsCloudflare,
      dnsUnregistered,
      dnsElsewhere,
      certificate,
      certificateRefused,
      dnsUnknownZone,
    ],
  }),
  empty: fixture({
    ...none,
    state: "ready",
    portsState: "ready",
    ips: addresses.ips,
    nothingDeployed: true,
  }),
  fail: fixture(addresses, {
    startAdding: true,
    trouble: new Map([["add-domain", "example.net is already in use on Platform."]]),
  }),
  reading: fixture(none, { ipv4: { state: "reading" } }),
  partial: fixture({ ...addresses, state: "reading" }),
  "read-refused": fixture({ ...none, state: "failed" }, { ipv4: { state: "unavailable" } }),
  "stage-no-domain": fixture(fresh, {
    projectId: "p2",
    placeKind: "stage",
    placeName: "Stage",
    zeropsUrl: "https://app.zerops.io/project/p2",
  }),
  "no-web-service": fixture({ ...addresses, domains: [], zerops: [], webTargets: [] }),
  "dns-cloudflare": fixture({ ...addresses, domains: [dnsCloudflare] }),
  "dns-unregistered": fixture({ ...addresses, domains: [dnsUnregistered] }),
  "dns-elsewhere": fixture({ ...addresses, domains: [dnsElsewhere] }),
  "dns-wildcard": fixture({ ...addresses, domains: [dnsWildcard] }),
  "dns-unknown-zone": fixture({ ...addresses, domains: [dnsUnknownZone] }),
  certificate: fixture({ ...addresses, domains: [certificate] }),
  "certificate-refused": fixture({ ...addresses, domains: [certificateRefused] }),
  "domain-adding": fixture(
    { ...fresh, domains: [domain("own:shop.example", "shop.example", "adding")] },
    { busy: new Map([["add-domain", "add-domain"]]) },
  ),
  "domain-setting-up": fixture(
    {
      ...fresh,
      ips: addresses.ips,
      domains: [domain("rt-n", "shop.example", "setting-up")],
    },
    { domain: "shop.example" },
  ),
  "domain-checking": fixture(
    {
      ...fresh,
      ips: addresses.ips,
      domains: [domain("rt-n", "shop.example", "checking", { checkedAt })],
    },
    { domain: "shop.example", busy: new Map([["check:rt-n", "check-domain-dns"]]) },
  ),
  "domain-removed": fixture(fresh, {
    removed: [{ control: "remove:shop.example", domainName: "shop.example" }],
  }),
  "domain-removing": fixture(
    { ...addresses, domains: [{ ...liveDomain, face: "removing" }] },
    { busy: new Map([["remove:shop.example", "remove-domain"]]) },
  ),
  "zerops-changing": fixture(
    {
      ...directPlace,
      zerops: [
        { ...appAddress, on: false, hosts: [] },
        { ...apiAddress, on: false, hosts: [] },
      ],
    },
    {
      busy: new Map([
        ["zerops:svc-app", "disable-subdomain-access"],
        ["zerops:svc-api", "enable-subdomain-access"],
      ]),
    },
  ),
  "ports-reading": fixture({ ...directPlace, ips: ownV4, ports: [], portsState: "reading" }),
  "ports-refused": fixture({ ...directPlace, ips: ownV4, ports: [], portsState: "failed" }),
  "port-opening": fixture(
    {
      ...directPlace,
      ports: [
        {
          id: "own:IP_V6:6432",
          ...dbPortFields,
          face: "opening",
        },
      ],
    },
    { busy: new Map([["open-port", "open-port"]]) },
  ),
  "port-changing": fixture(
    { ...directPlace, ports: [{ ...dbPort, face: "changing" }] },
    { busy: new Map([["port:port-db", "change-port"]]) },
  ),
  "port-closing": fixture(
    { ...directPlace, ports: [{ ...dbPort, face: "removing" }] },
    { busy: new Map([["port:port-db", "close-port"]]) },
  ),
  "ipv4-reading": fixture(directPlace, { ipv4: { state: "reading" } }),
  "ipv4-refused": fixture(directPlace, { ipv4: { state: "unavailable" } }),
  "ipv4-assigning": fixture(directPlace, { ipv4: { ...offer, enabled: true } }),
  "ipv4-uncertain": fixture(directPlace, { unsure: new Set(["request-ipv4"]) }),
} satisfies Record<(typeof states.states)[number]["id"], AddressesPageProps>;
