import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { liveZerops, ORG, zeropsVersion } from "../__fixtures__/account.ts";
import { hqAppsScope, type HqAppValue } from "../families/hqNavigation.ts";
import { portRoutingsScope } from "../families/publicPortRouting.ts";
import { routingsScope, type PublicRoutingValue } from "../families/publicRouting.ts";
import { emptyAccount, type AccountState, type ScopeKey } from "../model.ts";
import { reduceAccount, type AccountInput } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import type { StreamEvent } from "../streamMachine.ts";
import { applicationPlaces, placeAddressesOf, placeDoors } from "./place/applicationPlaces.ts";
import { placeKind, placeAnswers, productionPlace } from "./place/index.ts";
import { isOpen } from "./place/addressAnswers.ts";
import { dnsAdvice, type PlaceIps, type PublicAddress } from "../../zerops/placeAddresses.ts";

const V6 = "2001:db8:4a7:1d::1";
const SHARED = "93.185.106.128";
const ZONE = "k3f9x2.prg1-zerops.zone";
const IPS: PlaceIps = { v6: V6, sharedV4: SHARED, zone: ZONE, zoneHasSharedV4: true };

const apply = (state: AccountState, inputs: ReadonlyArray<AccountInput>) =>
  inputs.reduce((current, input) => reduceAccount(current, input).state, state);
const event = (key: ScopeKey, streamEvent: StreamEvent): AccountInput => ({
  kind: "stream",
  key,
  now: 0,
  event: streamEvent,
});

/** A scope's attempt baselined with these rows, and live. */
const baselined = (
  scope: ScopeKey,
  rows: ReadonlyArray<{ readonly family: string; readonly id: string; readonly value: unknown }>,
  revision: unknown = zeropsVersion(1),
): ReadonlyArray<AccountInput> => [
  event(scope, { kind: "demand", demanded: true }),
  event(scope, { kind: "attempt" }),
  event(scope, { kind: "handshake" }),
  { kind: "baseline-begin", scope, generation: 1 },
  {
    kind: "baseline-commit",
    scope,
    generation: 1,
    via: scope === hqAppsScope(ORG) ? "hq-stream" : "zerops-realtime",
    members: rows.map(({ id }) => id),
    rows: rows.map((row) => ({ ...row, revision })),
  } as AccountInput,
  event(scope, { kind: "baseline-committed" }),
];

const routings = (byId: Readonly<Record<string, PublicRoutingValue>>) =>
  baselined(
    routingsScope(ORG),
    Object.entries(byId).map(([id, value]) => ({ family: "publicRouting", id, value })),
  );

/** A routing of one domain to one service's port, its certificate active and its DNS checked. */
const serving = (
  projectId: string,
  serviceStackId: string,
  port: number,
  domainName: string,
  isEditable = true,
): PublicRoutingValue => ({
  projectId,
  isEditable,
  sslEnabled: true,
  domains: [{ domainName, dnsCheckStatus: "OK", sslStatus: "ACTIVE" }],
  locations: [{ path: "/", port, serviceStackId }],
});

const addressesOf = (inputs: ReadonlyArray<AccountInput>, projectId: string) =>
  placeAddressesOf(readsOfState(apply(emptyAccount, inputs)), { orgId: ORG, projectId }).addresses;

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | state: "pending", → state: "live",
it("PJ234: An address a serving routing reaches is live; one only routed, or only its service's switch names, is pending; breaks: a place shows an address that answers nothing as open, or one surface says live where another says not yet", () => {
  const inputs = [
    ...liveZerops({
      running: [],
      projects: [
        { id: "p1", publicZone: "fte2334ab.prg1-zerops.zone", zeropsSubdomainHost: "3d96" },
      ],
      services: [
        {
          id: "s1",
          projectId: "p1",
          name: "web",
          subdomainAccess: true,
          ports: [{ port: 4001, scheme: "http" }],
        },
        {
          id: "s2",
          projectId: "p1",
          name: "api",
          subdomainAccess: true,
          ports: [{ port: 3000, scheme: "http" }],
        },
      ],
    }),
    ...routings({
      r1: serving("p1", "s1", 4001, "web-3d96-4001.prg1.zerops.app", false),
      r2: {
        projectId: "p1",
        isEditable: true,
        sslEnabled: true,
        domains: [{ domainName: "api.example.com", sslStatus: "WAITING_FOR_DNS" }],
        locations: [{ path: "/", port: 3000, serviceStackId: "s2" }],
      },
    }),
  ];
  expect(addressesOf(inputs, "p1").map(({ host, state }) => ({ host, state }))).toEqual([
    { host: "api.example.com", state: "pending" },
    { host: "web-3d96-4001.prg1.zerops.app", state: "live" },
    { host: "api-3d96-3000.prg1.zerops.app", state: "pending" },
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | .map((address) => ({ ...address, open: isOpen(address) })); → .map((address) => ({ ...address, open: address.state === "live" }));
it("PJ288: A Mate's open addresses are counted and offered by one rule: the place's open addresses are the ones routed live whose service serves, and a count of them is their number; breaks: a surface counts or offers an address that answers nothing as open", () => {
  const inputs = [
    ...liveZerops({
      running: [],
      projects: [
        { id: "p1", publicZone: "fte2334ab.prg1-zerops.zone", zeropsSubdomainHost: "3d98" },
      ],
      services: [
        {
          id: "s1",
          projectId: "p1",
          name: "web",
          subdomainAccess: true,
          ports: [{ port: 4001, scheme: "http" }],
          activeAppVersion: { id: "v1", source: "GIT" },
        },
        {
          id: "s2",
          projectId: "p1",
          name: "api",
          status: "STOPPED",
          subdomainAccess: true,
          ports: [{ port: 3000, scheme: "http" }],
          activeAppVersion: { id: "v1", source: "GIT" },
        },
        {
          id: "s3",
          projectId: "p1",
          name: "docs",
          subdomainAccess: true,
          ports: [{ port: 8080, scheme: "http" }],
          activeAppVersion: { id: "v1", source: "GIT" },
        },
      ],
    }),
    ...routings({
      r1: serving("p1", "s1", 4001, "web-3d98-4001.prg1.zerops.app", false),
      r2: serving("p1", "s2", 3000, "api-3d98-3000.prg1.zerops.app", false),
    }),
  ];
  const place = placeAddressesOf(readsOfState(apply(emptyAccount, inputs)), {
    orgId: ORG,
    projectId: "p1",
  });
  expect(place.addresses.map(({ state }) => state).sort()).toEqual(["live", "live", "pending"]);
  expect(place.open.map(({ host }) => host)).toEqual(["web-3d98-4001.prg1.zerops.app"]);
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | state: "off", → state: "pending",
it("PJ235: A web service whose switch is off is offered, after every address that serves or is coming, at the address turning it on publishes; breaks: an offer stands as a place's address", () => {
  const inputs = [
    ...liveZerops({
      running: [],
      projects: [
        { id: "p1", publicZone: "fte2334ab.prg1-zerops.zone", zeropsSubdomainHost: "3d97" },
      ],
      services: [
        {
          id: "s1",
          projectId: "p1",
          name: "admin",
          subdomainAccess: false,
          ports: [{ port: 8080, scheme: "http" }],
        },
        {
          id: "s2",
          projectId: "p1",
          name: "web",
          subdomainAccess: true,
          ports: [{ port: 4001, scheme: "http" }],
        },
        { id: "s3", projectId: "p1", name: "db", ports: [{ port: 5432, scheme: "tcp" }] },
      ],
    }),
    ...routings({ r1: serving("p1", "s2", 4001, "web-3d97-4001.prg1.zerops.app", false) }),
  ];
  expect(addressesOf(inputs, "p1").map(({ host, state }) => ({ host, state }))).toEqual([
    { host: "web-3d97-4001.prg1.zerops.app", state: "live" },
    { host: "admin-3d97-8080.prg1.zerops.app", state: "off" },
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | Number(right.ownDomain) - Number(left.ownDomain) || → Number(left.ownDomain) - Number(right.ownDomain) ||
it("PJ236: A place's own domain comes before its zerops.app addresses, whichever service sorts first; breaks: a place row shows the platform's host while it has a domain of its own", () => {
  const inputs = [
    ...liveZerops({
      running: [],
      projects: [
        { id: "p1", publicZone: "fte2334ab.prg1-zerops.zone", zeropsSubdomainHost: "24cb" },
      ],
      services: [
        {
          id: "s1",
          projectId: "p1",
          name: "api",
          subdomainAccess: true,
          ports: [{ port: 3000, scheme: "http" }],
        },
        {
          id: "s2",
          projectId: "p1",
          name: "web",
          subdomainAccess: false,
          ports: [{ port: 80, scheme: "http" }],
        },
      ],
    }),
    ...routings({
      r1: serving("p1", "s1", 3000, "api-24cb-3000.prg1.zerops.app", false),
      r2: serving("p1", "s2", 80, "shop.example.com"),
    }),
  ];
  expect(addressesOf(inputs, "p1").map(({ host, ownDomain }) => ({ host, ownDomain }))).toEqual([
    { host: "shop.example.com", ownDomain: true },
    { host: "api-24cb-3000.prg1.zerops.app", ownDomain: false },
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | Number(right.service === PLACE_SERVICE) - Number(left.service === PLACE_SERVICE) || → Number(left.service === PLACE_SERVICE) - Number(right.service === PLACE_SERVICE) ||
it("PJ238: Among a place's own domains, and among its zerops.app hosts, the `web` service's come first; breaks: Production opens its API instead of its storefront", () => {
  const inputs = [
    ...liveZerops({
      running: [],
      projects: [
        { id: "p1", publicZone: "fte2334ab.prg1-zerops.zone", zeropsSubdomainHost: "24cb" },
      ],
      services: [
        {
          id: "s1",
          projectId: "p1",
          name: "api",
          subdomainAccess: true,
          ports: [{ port: 3000, scheme: "http" }],
        },
        {
          id: "s2",
          projectId: "p1",
          name: "web",
          subdomainAccess: true,
          ports: [{ port: 80, scheme: "http" }],
        },
      ],
    }),
    ...routings({
      r1: serving("p1", "s1", 3000, "api.example.com"),
      r2: serving("p1", "s2", 80, "shop.example.com"),
      r3: serving("p1", "s1", 3000, "api-24cb-3000.prg1.zerops.app", false),
      r4: serving("p1", "s2", 80, "web-24cb.prg1.zerops.app", false),
    }),
  ];
  expect(addressesOf(inputs, "p1").map(({ host }) => host)).toEqual([
    "shop.example.com",
    "api.example.com",
    "web-24cb.prg1.zerops.app",
    "api-24cb-3000.prg1.zerops.app",
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | const answers = serviceAnswers(service); → const answers = "serves";
it("PJ289: An address is open when it is routed live and its service serves: every address of a place says both; breaks: Places, the Mate page's open count or the Overview opens a site whose service is stopped or holds nothing", () => {
  const deployed = { id: "v1", source: "GIT" };
  const inputs = [
    ...liveZerops({
      running: [],
      projects: [{ id: "p1", publicZone: ZONE, zeropsSubdomainHost: "3d96" }],
      services: [
        { id: "s1", projectId: "p1", name: "web", activeAppVersion: deployed },
        { id: "s2", projectId: "p1", name: "api", status: "STOPPED", activeAppVersion: deployed },
        { id: "s3", projectId: "p1", name: "docs", activeAppVersion: null },
        { id: "s4", projectId: "p1", name: "shop", activeAppVersion: deployed },
      ],
    }),
    ...routings({
      r1: serving("p1", "s1", 80, "web.example.com"),
      r2: serving("p1", "s2", 80, "api.example.com"),
      r3: serving("p1", "s3", 80, "docs.example.com"),
      r4: {
        projectId: "p1",
        isEditable: true,
        sslEnabled: true,
        domains: [{ domainName: "shop.example.com", sslStatus: "WAITING_FOR_DNS" }],
        locations: [{ path: "/", port: 80, serviceStackId: "s4" }],
      },
    }),
  ];
  expect(
    addressesOf(inputs, "p1").map((address) => [address.host, address.state, isOpen(address)]),
  ).toEqual([
    ["web.example.com", "live", true],
    ["api.example.com", "live", false],
    ["docs.example.com", "live", false],
    ["shop.example.com", "pending", false],
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/addressAnswers.ts | if (version.source === "NONE") return "unknown"; → if (version.source === "NONE") return "empty";
it("PJ290: A project's address on a runtime started without code is open while its route is live: what serves there is a process started in it, which the platform does not report; breaks: a Mate's page, its project menu or a crew try finds no address while its Draft's dev server answers", () => {
  const inputs = [
    ...liveZerops({
      running: [],
      projects: [{ id: "p1", publicZone: ZONE, zeropsSubdomainHost: "3d95" }],
      services: [
        {
          id: "s1",
          projectId: "p1",
          name: "appdev",
          subdomainAccess: true,
          ports: [{ port: 3000, scheme: "http" }],
          activeAppVersion: { id: "placeholder", source: "NONE" },
        },
      ],
    }),
    ...routings({ r1: serving("p1", "s1", 3000, "appdev-3d95-3000.prg1.zerops.app", false) }),
  ];
  const place = placeAddressesOf(readsOfState(apply(emptyAccount, inputs)), {
    orgId: ORG,
    projectId: "p1",
  });
  expect(place.open.map(({ host }) => host)).toEqual(["appdev-3d95-3000.prg1.zerops.app"]);
});

const door = (
  serviceId: string,
  host: string,
  state: PublicAddress["state"],
  port = 80,
): PublicAddress => ({
  service: serviceId,
  serviceId,
  port,
  url: `https://${host}`,
  host,
  ownDomain: !host.endsWith(".zerops.app"),
  state,
  answers: "serves",
  open: state === "live",
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | if (held === undefined || (held.state === "pending" && address.state === "live")) → if (held === undefined)
it("PJ239: A place has one door per service: its first live address, else its first pending one; breaks: one service lists two doors, or a place opens an address that does not answer while another does", () => {
  const table: ReadonlyArray<
    readonly [string, ReadonlyArray<PublicAddress>, ReadonlyArray<string>]
  > = [
    [
      "an own domain beside its zerops.app host",
      [door("web", "shop.example", "live"), door("web", "web-1.prg1.zerops.app", "live")],
      ["shop.example live"],
    ],
    [
      "two ports of one service",
      [
        door("web", "web-1-80.prg1.zerops.app", "live"),
        door("web", "web-1-8080.prg1.zerops.app", "live", 8080),
      ],
      ["web-1-80.prg1.zerops.app live"],
    ],
    [
      "an own domain waiting for DNS beside a serving host",
      [door("web", "shop.example", "pending"), door("web", "web-1.prg1.zerops.app", "live")],
      ["web-1.prg1.zerops.app live"],
    ],
    [
      "a switch just turned on",
      [door("web", "web-1.prg1.zerops.app", "pending")],
      ["web-1.prg1.zerops.app pending"],
    ],
    [
      "an offer and two services",
      [
        door("web", "shop.example", "live"),
        door("api", "api-1.prg1.zerops.app", "live"),
        door("admin", "admin-1.prg1.zerops.app", "off"),
      ],
      ["shop.example live", "api-1.prg1.zerops.app live"],
    ],
  ];
  for (const [, addresses, doors] of table)
    expect(placeDoors(addresses).map(({ host, state }) => `${host} ${state}`)).toEqual(doors);
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | if ([...byUrl.values()].some((address) => address.serviceId === service.id)) continue; → if ([...byUrl.values()].some((address) => address.serviceId !== service.id)) continue;
it("PJ24: A service its own domain reaches is never offered to the internet, though its subdomain is off", () => {
  const inputs = [
    ...liveZerops({
      running: [],
      projects: [
        { id: "p1", publicZone: "fte2334ab.prg1-zerops.zone", zeropsSubdomainHost: "24cb" },
      ],
      services: [
        {
          id: "s1",
          projectId: "p1",
          name: "app",
          subdomainAccess: false,
          ports: [{ port: 80, scheme: "http" }],
        },
        { id: "s2", projectId: "p1", name: "db", ports: [{ port: 5432, scheme: "tcp" }] },
      ],
    }),
    ...routings({ r1: serving("p1", "s1", 80, "shop.example.com") }),
  ];
  expect(addressesOf(inputs, "p1")).toEqual([
    {
      service: "app",
      serviceId: "s1",
      port: 80,
      url: "https://shop.example.com",
      host: "shop.example.com",
      ownDomain: true,
      state: "live",
      answers: "empty",
      open: false,
    },
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | : domainFace(routing, domain, ips) === "live", → : certificateServes(domain),
it("PJ186: An active certificate offers a custom domain only after its DNS check passes", () => {
  const projectId = "p1";
  const base = liveZerops({
    running: [],
    projects: [{ id: projectId }],
    services: [{ id: "s1", projectId, name: "app", ports: [{ port: 80, scheme: "http" }] }],
  });
  const cases = [
    { domainName: "missing-dns.example.test", sslStatus: "ACTIVE" },
    { domainName: "failed-dns.example.test", dnsCheckStatus: "FAILED", sslStatus: "ACTIVE" },
    {
      domainName: "failed-tls.example.test",
      dnsCheckStatus: "OK",
      sslStatus: "ACTIVE",
      sslError: "Installation failed",
    },
    { domainName: "live.example.test", dnsCheckStatus: "OK", sslStatus: "BEING_RENEWED" },
  ];
  const inputs = [
    ...base,
    ...routings(
      Object.fromEntries(
        cases.map((domain) => [
          domain.domainName,
          {
            projectId,
            isEditable: true,
            sslEnabled: true,
            domains: [domain],
            locations: [{ path: "/", port: 80, serviceStackId: "s1" }],
          },
        ]),
      ),
    ),
  ];
  const shown = addressesOf(inputs, projectId);
  expect(shown.filter(({ state }) => state === "live").map(({ host }) => host)).toEqual([
    "live.example.test",
  ]);
  expect(
    shown
      .filter(({ state }) => state === "pending")
      .map(({ host }) => host)
      .sort(),
  ).toEqual(["failed-dns.example.test", "failed-tls.example.test", "missing-dns.example.test"]);
});

const environment = (
  id: string,
  tier: "production" | "stage",
  name: string,
  sources: ReadonlyArray<string>,
  order: number,
) => ({
  id: HqEnvironmentId.make(id),
  name,
  tier,
  target: { kind: "zerops" as const, projectId: ProjectId.make(id) },
  jobs: [],
  sources: [...sources],
  order,
  keyHeld: true,
  keyInvalid: false,
  birth: null,
  release: null,
});

/**
 * Kanboard as production read it: Stage follows main with its subdomain switched on and its
 * routing not serving yet, production serves at its zerops.app address, and a second stage under
 * its own name. No Mate's listing holds any of the three projects.
 */
const kanboard = (outside?: { readonly address: string | null }): ReadonlyArray<AccountInput> => {
  const app = {
    id: "kanboard",
    name: "Kanboard",
    createdAt: "2026-12-01T23:28:00Z",
    contents: { empty: false, deletingProjectIds: [] },
    projectIds: ["prod", "stage", "europe"],
    environments: [
      ...(outside === undefined
        ? [environment("prod", "production", "production", ["release"], 1)]
        : []),
      environment("stage", "stage", "kanboard-stage", ["main"], 2),
      environment("europe", "stage", "europe", ["europe"], 3),
      ...(outside === undefined
        ? []
        : [
            {
              id: HqEnvironmentId.make("outside"),
              tier: "production" as const,
              name: "production",
              target: {
                kind: "outside" as const,
                address: outside.address,
                setBy: "u1",
                setAt: "2026-12-01T23:28:00Z",
              },
            },
          ]),
    ],
  } satisfies HqAppValue;
  return [
    ...liveZerops({
      running: [],
      projects: [
        { id: "prod", publicZone: "fte2334ab.prg1-zerops.zone", zeropsSubdomainHost: "3d97" },
        { id: "stage", publicZone: "fte2334ab.prg1-zerops.zone", zeropsSubdomainHost: "3d96" },
        { id: "europe", publicZone: "fte2334ab.prg1-zerops.zone", zeropsSubdomainHost: "3d98" },
      ],
      services: ["prod", "stage", "europe"].map((projectId) => ({
        id: `${projectId}-kanboard`,
        projectId,
        name: "kanboard",
        subdomainAccess: projectId !== "europe",
        ports: [{ port: 4001, scheme: "http" }],
      })),
    }),
    ...routings({
      r1: serving("prod", "prod-kanboard", 4001, "kanboard-3d97-4001.prg1.zerops.app", false),
    }),
    ...baselined(portRoutingsScope(ORG), []),
    ...baselined(hqAppsScope(ORG), [{ family: "hqApp", id: app.id, value: app }], {
      kind: "hq",
      incarnation: "test",
      revision: 1,
    }),
  ];
};

// witness: packages/client-runtime/src/data/projections/place/index.ts | ({ target }) => target.kind === "zerops" && target.projectId === projectId, → ({ target }) => target.kind === "zerops",
it("PJ284: A Zerops project is a Stage or the Production only as the HQ environment that targets it names it, and an application whose Production is outside Mate has no Production project; breaks: an ask on a Stage reads as one on Production, or an ask on a Mate's own project reads as one on a shared place", () => {
  const inMate = readsOfState(apply(emptyAccount, kanboard()));
  const outside = readsOfState(apply(emptyAccount, kanboard({ address: "kanboard.example.test" })));
  const kindOf = (projectId: string) => placeKind.derive(inMate, { orgId: ORG, projectId });
  expect(["prod", "stage", "europe", "mate"].map(kindOf)).toEqual([
    "production",
    "stage",
    "stage",
    null,
  ]);
  const production = (reads: typeof inMate) =>
    productionPlace.derive(reads, { orgId: ORG, appId: "kanboard" })?.id;
  expect([production(inMate), production(outside)]).toEqual(["prod", undefined]);
});

// witness: packages/client-runtime/src/data/projections/place/placeAnswers.ts | key: zerops ?? environment.id, → key: environment.id,
it("PJ285: A place and its pages open by its Zerops project, the id every door that opens them knows, while HQ's environment id differs, and by HQ's id where it has no Zerops project; breaks: on production every place's Addresses and Vault page reads forever", () => {
  // HQ mints its environment ids apart from the Zerops project ids (`gen_random_uuid()`).
  const app = {
    id: "shop",
    name: "Shop",
    createdAt: "2026-12-01T23:28:00Z",
    contents: { empty: false, deletingProjectIds: [] },
    projectIds: ["zerops-prod", "zerops-stage"],
    environments: [
      {
        ...environment("hq-env-prod", "production", "production", ["release"], 1),
        target: { kind: "zerops" as const, projectId: ProjectId.make("zerops-prod") },
      },
      {
        ...environment("hq-env-stage", "stage", "stage", ["main"], 2),
        target: { kind: "zerops" as const, projectId: ProjectId.make("zerops-stage") },
      },
    ],
  } satisfies HqAppValue;
  const linesOf = (inputs: ReadonlyArray<AccountInput>, appId: string) =>
    placeAnswers.derive(readsOfState(apply(emptyAccount, inputs)), { orgId: ORG, appId });
  const shop = linesOf(
    baselined(hqAppsScope(ORG), [{ family: "hqApp", id: app.id, value: app }], {
      kind: "hq",
      incarnation: "test",
      revision: 1,
    }),
    "shop",
  );
  expect([shop.production?.key, shop.stages["hq-env-stage"]?.key]).toEqual([
    "zerops-prod",
    "zerops-stage",
  ]);
  expect(linesOf(kanboard({ address: "kanboard.example.test" }), "kanboard").production?.key).toBe(
    "outside",
  );
});

const placesOf = (inputs: ReadonlyArray<AccountInput>) =>
  applicationPlaces.derive(readsOfState(apply(emptyAccount, inputs)), {
    orgId: ORG,
    appId: "kanboard",
  }).places;

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | doors: placeDoors(place.addresses), → doors: placeDoors(place.addresses).filter((address) => address.state === "live"),
it("PJ237: Every environment HQ records is a place with its project's live and pending addresses, whether or not a listing holds its project; breaks: Stage's switched-on address is missing from the navigation", () => {
  expect(
    placesOf(kanboard())?.map(({ environmentId, projectId, doors }) => ({
      environmentId,
      projectId,
      hosts: doors.map(({ host, state }) => `${host} ${state}`),
    })),
  ).toEqual([
    {
      environmentId: "prod",
      projectId: "prod",
      hosts: ["kanboard-3d97-4001.prg1.zerops.app live"],
    },
    {
      environmentId: "stage",
      projectId: "stage",
      hosts: ["kanboard-3d96-4001.prg1.zerops.app pending"],
    },
    { environmentId: "europe", projectId: "europe", hosts: [] },
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | state: "live", → state: "pending",
it("PJ240: A production deployed outside Mate is a place whose one door is the address its person gave, their own domain, open, named by its host however they spelled the scheme; none where they gave none; breaks: Settings or the navigation shows no address for it, shows it as not answering, or spells one address two ways", () => {
  const outsideOf = (address: string | null) =>
    placesOf(kanboard({ address }))?.find(({ environmentId }) => environmentId === "outside");
  expect(outsideOf("https://board.example.com")).toEqual({
    environmentId: "outside",
    projectId: undefined,
    doors: [
      {
        service: "main",
        url: "https://board.example.com",
        host: "board.example.com",
        ownDomain: true,
        state: "live",
        answers: "unknown",
        open: true,
      },
    ],
    readsProject: false,
  });
  expect(outsideOf("HTTPS://board.example.com/")?.doors[0]?.host).toBe("board.example.com");
  expect(outsideOf(null)?.doors).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/placeAddresses.ts | bothRequired: ips.ownV4 === undefined && v4 !== undefined, → bothRequired: ips.ownV4 !== undefined && v4 !== undefined,
it("PJ25: On the shared IPv4 a domain needs both its A and its AAAA record, or one CNAME", () => {
  expect(dnsAdvice("shop.com", IPS)).toEqual({
    records: [
      { type: "A", name: "shop.com", value: SHARED },
      { type: "AAAA", name: "shop.com", value: V6 },
    ],
    bothRequired: true,
    cnames: [{ type: "CNAME", name: "shop.com", value: ZONE, ipv4: true }],
    certificates: [],
  });
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | .filter((port) => port.portRouting === true) → .filter((port) => port.portRouting !== undefined)
it("PJ26: A domain may point only at a web port, and only a port the service may open is offered", () => {
  const inputs = [
    ...liveZerops({
      running: [],
      projects: [
        {
          id: "p1",
          name: "Shop",
          publicZone: ZONE,
          zeropsSubdomainHost: "4c1e",
          publicIpV6: V6,
          publicIpV4Shared: true,
        },
      ],
      services: [
        {
          id: "s1",
          projectId: "p1",
          name: "app",
          subdomainAccess: true,
          ports: [{ port: 3000, scheme: "http", httpRouting: true, portRouting: false }],
        },
        {
          id: "s2",
          projectId: "p1",
          name: "db",
          ports: [
            { port: 5432, scheme: "postgresql", httpRouting: false, portRouting: false },
            { port: 6432, scheme: "postgresql", httpRouting: false, portRouting: true },
          ],
        },
      ],
    }),
    ...routings({}),
    ...baselined(portRoutingsScope(ORG), []),
  ];
  const shown = placeAddressesOf(readsOfState(apply(emptyAccount, inputs)), {
    orgId: ORG,
    projectId: "p1",
  });
  expect(shown.webTargets).toEqual([
    { serviceId: "s1", serviceName: "app", port: 3000, protocol: "tcp" },
  ]);
  expect(shown.portTargets).toEqual([
    { serviceId: "s2", serviceName: "db", port: 6432, protocol: "tcp" },
  ]);
});
