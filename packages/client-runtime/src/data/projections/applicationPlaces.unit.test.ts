import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { liveZerops, ORG, zeropsVersion } from "../__fixtures__/account.ts";
import { projectServicesScope } from "../families/service.ts";
import {
  hqAppDeploysScope,
  hqAppsScope,
  hqStructuresScope,
  type HqAppDeploysValue,
  type HqAppValue,
  type HqStructureValue,
} from "../families/hqNavigation.ts";
import {
  routingsAheadScope,
  routingsScope,
  type PublicRoutingValue,
} from "../families/publicRouting.ts";
import { emptyAccount, type AccountState, type ScopeKey } from "../model.ts";
import { reduceAccount, type AccountInput } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import type { StreamEvent } from "../streamMachine.ts";
import {
  applicationPlaces,
  frontDoorGone,
  placeAddressesOf,
  placeDoors,
} from "./place/applicationPlaces.ts";
import { placeKind, placeAnswers, productionPlace } from "./place/index.ts";
import { placeAddressLines } from "./place/appAddresses.ts";
import { isOpen } from "./place/addressAnswers.ts";
import { placeWritesOf } from "./place/placeWrites.ts";
import { serviceRuns } from "./serviceRuns.ts";
import { stopRuns } from "./stopRuns.ts";
import { runtimeRead } from "../../zerops/__fixtures__/addressFacts.ts";
import { placeSites } from "../../zerops/changeSites.ts";
import { project as projectRef } from "../../zerops/data/__fixtures__/index.ts";
import { dnsAdvice, type PlaceIps, type PublicAddress } from "../../zerops/placeAddresses.ts";
import { servedAddressNote, servedUrls } from "../../zerops/servedAddresses.ts";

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
    via:
      scope === hqAppsScope(ORG) ||
      scope === hqAppDeploysScope(ORG) ||
      scope === hqStructuresScope(ORG)
        ? "hq-stream"
        : "zerops-realtime",
    members: rows.map(({ id }) => id),
    rows: rows.map((row) => ({ ...row, revision })),
  } as AccountInput,
  event(scope, { kind: "baseline-committed" }),
];

/**
 * An application as navigation sends it, its `app:`, `deploys:` and `structure:` records,
 * baselined and live.
 */
const navigated = (
  { environments, ...app }: HqAppValue & HqAppDeploysValue & { readonly id: string },
  structure: HqStructureValue,
): ReadonlyArray<AccountInput> => {
  const revision = { kind: "hq", incarnation: "test", revision: 1 };
  return [
    ...baselined(hqAppsScope(ORG), [{ family: "hqApp", id: app.id, value: app }], revision),
    ...baselined(
      hqAppDeploysScope(ORG),
      [{ family: "hqAppDeploys", id: app.id, value: { id: app.id, environments } }],
      revision,
    ),
    ...baselined(
      hqStructuresScope(ORG),
      [{ family: "hqStructure", id: app.id, value: { id: app.id, ...structure } }],
      revision,
    ),
  ];
};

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

// witness: packages/client-runtime/src/data/projections/place/appAddresses.ts | byRoute.set(route.key, { → byRoute.set(route.host, {
it("PJ-SHARED-DOMAIN: Stage lists both services when one domain routes the site and its API to different ports.", () => {
  const domain = serving("p1", "s1", 3000, "shop.example");
  const activeAppVersion = { id: "v1", source: "GIT" };
  const doors = placeDoors(
    addressesOf(
      [
        ...liveZerops({
          running: [],
          projects: [{ id: "p1" }],
          services: [
            { id: "s1", projectId: "p1", name: "web", activeAppVersion },
            { id: "s2", projectId: "p1", name: "api", activeAppVersion },
          ],
        }),
        ...routings({
          r1: {
            ...domain,
            locations: [...domain.locations, { path: "/api", port: 8080, serviceStackId: "s2" }],
          },
        }),
      ],
      "p1",
    ),
  );
  expect(doors.map(({ service }) => service)).toEqual(["api", "web"]);
  for (const addresses of [doors, doors.toReversed()]) {
    const lines = placeAddressLines({
      places: [
        { role: "stage", projectId: "p1", name: undefined, addresses, versionKey: undefined },
      ],
      mates: [],
      services: {},
      formatMoment: () => undefined,
    });
    expect(
      lines.browserAddresses
        .filter(({ listed }) => listed)
        .map(({ part }) => part)
        .sort(),
    ).toEqual(["api", "web"]);
  }
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | rows: rowsOf(read.members(ahead).ids), → rows: [],
it("PJ-ROUTINGS-AHEAD: A place's addresses stand from its project's own routings until the organization's search answers, then from that search; breaks: a place says nothing of where it answers for as long as Zerops' search is slow", () => {
  const known = liveZerops({
    running: [],
    projects: [{ id: "p1", publicZone: "fte8c51d7.prg1-zerops.zone", zeropsSubdomainHost: "7f49" }],
    services: [
      {
        id: "s1",
        projectId: "p1",
        name: "web",
        subdomainAccess: true,
        ports: [{ port: 4001, scheme: "http" }],
      },
    ],
  });
  const { projectId: _unsaid, ...own } = serving("p1", "s1", 4001, "shop.example.com");
  const ahead = baselined(routingsAheadScope(ORG, "p1"), [
    { family: "publicRouting", id: "r1", value: own },
  ]);
  const domains = (inputs: ReadonlyArray<AccountInput>) =>
    addressesOf(inputs, "p1").flatMap(({ host, ownDomain }) => (ownDomain ? [host] : []));
  expect(domains(known)).toEqual([]);
  expect(domains([...known, ...ahead])).toEqual(["shop.example.com"]);
  expect(domains([...known, ...ahead, ...routings({})])).toEqual([]);
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | state: "pending", → state: "live",
it("PJ234: An address a serving routing reaches is live; one only routed, or only its service's switch names, is pending; breaks: a place shows an address that answers nothing as open, or one surface says live where another says not yet", () => {
  const inputs = [
    ...liveZerops({
      running: [],
      projects: [
        { id: "p1", publicZone: "fte8c51d7.prg1-zerops.zone", zeropsSubdomainHost: "7f49" },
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
      r1: serving("p1", "s1", 4001, "web-7f49-4001.prg1.zerops.app", false),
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
    { host: "api-7f49-3000.prg1.zerops.app", state: "pending" },
    { host: "web-7f49-4001.prg1.zerops.app", state: "live" },
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | .map((address) => ({ ...address, open: isOpen(address) })); → .map((address) => ({ ...address, open: address.state === "live" }));
it("PJ288: A Mate's open addresses are counted and offered by one rule: the place's open addresses are the ones routed live whose service serves, and a count of them is their number; breaks: a surface counts or offers an address that answers nothing as open", () => {
  const inputs = [
    ...liveZerops({
      running: [],
      projects: [
        { id: "p1", publicZone: "fte8c51d7.prg1-zerops.zone", zeropsSubdomainHost: "8d0b" },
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
      r1: serving("p1", "s1", 4001, "web-8d0b-4001.prg1.zerops.app", false),
      r2: serving("p1", "s2", 3000, "api-8d0b-3000.prg1.zerops.app", false),
    }),
  ];
  const place = placeAddressesOf(readsOfState(apply(emptyAccount, inputs)), {
    orgId: ORG,
    projectId: "p1",
  });
  expect(place.addresses.map(({ state }) => state).sort()).toEqual(["live", "live", "pending"]);
  expect(place.open.map(({ host }) => host)).toEqual(["web-8d0b-4001.prg1.zerops.app"]);
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | ...(down.length > 0 ? { down } : {}), →
it("PJ-PLACE-DOWN: A project's addresses name its services that stop, are stopped or are gone; breaks: a crewmate's copy on a pool that stops is offered to open", () => {
  const services = (["ACTIVE", "STOPPING", "STOPPED"] as const).map((status, index) => ({
    id: `s${index}`,
    projectId: "p1",
    name: status.toLowerCase(),
    status,
  }));
  const inputs = [
    ...liveZerops({ running: [], projects: [{ id: "p1" }], services }),
    ...routings({}),
  ];
  const place = placeAddressesOf(readsOfState(apply(emptyAccount, inputs)), {
    orgId: ORG,
    projectId: "p1",
  });
  expect([...(place.down ?? [])].sort()).toEqual(["stopped", "stopping"]);
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | unrouted(service) && subdomainClosing(processes, service.id, service.lastUpdate) → false
it("PJ-CLOSING: An address being turned off is off once its routing is gone, though the service's record still says on, until a later record or an enable says otherwise; breaks: an address just turned off is listed as Turning on", () => {
  const states = (
    processes: ReadonlyArray<{ readonly action: "enable" | "disable"; readonly at: string }>,
    options: { readonly routed?: boolean; readonly lastUpdate?: string } = {},
  ) =>
    addressesOf(
      [
        ...liveZerops({
          running: processes.map(({ action, at }, index) => ({
            id: `process-${index}`,
            projectId: "p1",
            serviceStackIds: ["s1"],
            actionName: `stack.${action}SubdomainAccess`,
            status: "FINISHED" as const,
            created: `2026-12-24T10:${at}:00Z`,
            finished: `2026-12-24T10:${at}:02Z`,
          })),
          projects: [{ id: "p1", publicZone: ZONE, zeropsSubdomainHost: "84d8" }],
          services: [
            {
              id: "s1",
              projectId: "p1",
              name: "web",
              subdomainAccess: true,
              ports: [{ port: 4001, scheme: "http" }],
              ...(options.lastUpdate === undefined ? {} : { lastUpdate: options.lastUpdate }),
            },
          ],
        }),
        ...routings(
          options.routed === true
            ? { r1: serving("p1", "s1", 4001, "web-84d8-4001.prg1.zerops.app", false) }
            : {},
        ),
      ],
      "p1",
    ).map(({ state }) => state);
  const off = { action: "disable", at: "10" } as const;
  expect(states([off])).toEqual(["off"]);
  expect(states([off], { routed: true })).toEqual(["live"]);
  expect(states([off, { action: "enable", at: "11" }])).toEqual(["pending"]);
  expect(states([off], { lastUpdate: "2026-12-24T10:12:00Z" })).toEqual(["pending"]);
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | state: "off", → state: "pending",
it("PJ235: A web service whose switch is off is offered, after every address that serves or is coming, at the address turning it on publishes; breaks: an offer stands as a place's address", () => {
  const inputs = [
    ...liveZerops({
      running: [],
      projects: [
        { id: "p1", publicZone: "fte8c51d7.prg1-zerops.zone", zeropsSubdomainHost: "84d8" },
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
    ...routings({ r1: serving("p1", "s2", 4001, "web-84d8-4001.prg1.zerops.app", false) }),
  ];
  expect(addressesOf(inputs, "p1").map(({ host, state }) => ({ host, state }))).toEqual([
    { host: "web-84d8-4001.prg1.zerops.app", state: "live" },
    { host: "admin-84d8-8080.prg1.zerops.app", state: "off" },
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | Number(right.ownDomain) - Number(left.ownDomain) || → Number(left.ownDomain) - Number(right.ownDomain) ||
it("PJ236: A place's own domain comes before its zerops.app addresses, whichever service sorts first; breaks: a place row shows the platform's host while it has a domain of its own", () => {
  const inputs = [
    ...liveZerops({
      running: [],
      projects: [
        { id: "p1", publicZone: "fte8c51d7.prg1-zerops.zone", zeropsSubdomainHost: "2e1c" },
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
      r1: serving("p1", "s1", 3000, "api-2e1c-3000.prg1.zerops.app", false),
      r2: serving("p1", "s2", 80, "shop.example.com"),
    }),
  ];
  expect(addressesOf(inputs, "p1").map(({ host, ownDomain }) => ({ host, ownDomain }))).toEqual([
    { host: "shop.example.com", ownDomain: true },
    { host: "api-2e1c-3000.prg1.zerops.app", ownDomain: false },
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | const answers = serviceAnswers(service); → const answers = "serves";
it("PJ289: An address is open when it is routed live and its service serves: every address of a place says both; breaks: Places, the Mate page's open count or the Overview opens a site whose service is stopped or holds nothing", () => {
  const deployed = { id: "v1", source: "GIT" };
  const inputs = [
    ...liveZerops({
      running: [],
      projects: [{ id: "p1", publicZone: ZONE, zeropsSubdomainHost: "7f49" }],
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
    ["api.example.com", "live", false],
    ["docs.example.com", "live", false],
    ["shop.example.com", "pending", false],
    ["web.example.com", "live", true],
  ]);
});

// witness: packages/client-runtime/src/zerops/platformStatus.ts | version.kind === "deployed" → version.kind === "deployed" || version.kind === "unstated"
it("PJ-ADDRESS-VERSION: When a push gives only a new version ID, Stage keeps its live link and waits for evidence of code before marking the service running.", () => {
  const { project, runtime, routes } = runtimeRead.stage;
  const { id, projectId, name, status } = runtime;
  const { port, host } = routes[0]!;
  const key = { orgId: ORG, projectId };
  const listed = apply(emptyAccount, [
    ...liveZerops({ projects: [project], services: [runtime], running: [] }),
    ...routings({ route: serving(projectId, id, port, host, false) }),
  ]);
  const scope = projectServicesScope(ORG, projectId);
  const pushed = (versionId: string) =>
    reduceAccount(listed, {
      kind: "rows",
      scope,
      generation: 1,
      method: "push",
      via: "zerops-realtime",
      rows: [
        {
          family: "service",
          id,
          value: { id, projectId, name, status, activeAppVersion: { id: versionId } },
          revision: zeropsVersion(2),
        },
      ],
    }).state;
  const standing = (state: AccountState) => {
    const read = readsOfState(state);
    const version = serviceRuns.derive(read, { orgId: ORG, serviceId: id });
    const runs = stopRuns.derive(read, {
      orgId: ORG,
      project: projectRef(projectId),
      detail: false,
    });
    const deployment = runs.state === "known" ? runs.value[0]?.deployment : undefined;
    const { open } = placeAddressesOf(read, key);
    const sites = placeSites("stage", placeDoors(open), { groupId: "app" }, new Set<string>());
    return [
      typeof version === "string" ? version : version.source,
      deployment?.state === "known" ? deployment.value.kind : deployment?.state,
      open[0]?.answers,
      sites?.changed[0]?.mark,
    ];
  };
  const pending = pushed("new-version");
  expect(standing(pending)).toEqual([null, "unread", "unknown", "unknown"]);
  const value = {
    ...runtime,
    activeAppVersion: { ...runtime.activeAppVersion, id: "new-version" },
    lastUpdate: "2026-12-01T18:00:00Z",
  };
  const read = reduceAccount(pending, {
    kind: "rows",
    scope,
    generation: 1,
    method: "read",
    via: "zerops-read",
    rows: [{ family: "service", id, value, revision: { kind: "zerops", version: null } }],
  }).state;
  const running = ["CLI", "running", "serves", "running"];
  expect(standing(read)).toEqual(running);
  expect(standing(pushed(runtime.activeAppVersion!.id!))).toEqual(running);
});

// witness: packages/client-runtime/src/zerops/platformStatus.ts | if (version.kind === "empty") return "empty"; → if (version.kind === "empty" || version.kind === "without-code") return "empty";
it("PJ290: A project's address on a runtime started without code is open while its route is live: what serves there is a process started in it, which the platform does not report; breaks: a Mate's page, its project menu or a crew try finds no address while its Draft's dev server answers", () => {
  const inputs = [
    ...liveZerops({
      running: [],
      projects: [{ id: "p1", publicZone: ZONE, zeropsSubdomainHost: "76d5" }],
      services: [
        {
          id: "s1",
          projectId: "p1",
          name: "appdev",
          subdomainAccess: true,
          serviceStackTypeInfo: { serviceStackTypeCategory: "USER" },
          ports: [{ port: 3000, scheme: "http" }],
          activeAppVersion: { id: "placeholder", source: "NONE" },
        },
      ],
    }),
    ...routings({ r1: serving("p1", "s1", 3000, "appdev-76d5-3000.prg1.zerops.app", false) }),
  ];
  const place = placeAddressesOf(readsOfState(apply(emptyAccount, inputs)), {
    orgId: ORG,
    projectId: "p1",
  });
  expect(place.open.map(({ host }) => host)).toEqual(["appdev-76d5-3000.prg1.zerops.app"]);
  expect(place.nothingDeployed).toBe(false);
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

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | (held.frontDoor !== true && held.state === "pending" && address.state === "live") → (held.frontDoor !== true && false)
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
        { id: "p1", publicZone: "fte8c51d7.prg1-zerops.zone", zeropsSubdomainHost: "2e1c" },
      ],
      services: [
        {
          id: "s1",
          projectId: "p1",
          name: "app",
          activeAppVersion: null,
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
      frontDoor: true,
    },
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | if (routing.isEditable !== false) return domainFace(routing, domain, ips) === "live"; → if (routing.isEditable !== false) return certificateServes(domain);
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

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | state: domainServes(routing, domain, ips) ? "live" : "pending", → state: routing.domains.every((each) => domainServes(routing, each, ips)) ? "live" : "pending",
it("PJ-ONEVERDICT: A place's own domain is open on Production exactly where its Domains face says live: an apex found and certified serves while its www still waits, and a domain found pointing elsewhere is never open; breaks: Production offers a link that opens someone else's site, or the apex reads live on Domains and not yet on Production", () => {
  const projectId = "p1";
  const inputs = [
    ...liveZerops({
      running: [],
      projects: [{ id: projectId, publicZone: ZONE, publicIpV4Shared: true, publicIpV6: V6 }],
      services: [
        {
          id: "s1",
          projectId,
          name: "web",
          activeAppVersion: { id: "v1", source: "GIT" },
          ports: [{ port: 80, scheme: "http" }],
        },
      ],
    }),
    ...routings({
      pair: {
        projectId,
        isEditable: true,
        sslEnabled: true,
        domains: [
          { domainName: "shop.example.test", dnsCheckStatus: "OK", sslStatus: "ACTIVE" },
          { domainName: "www.shop.example.test", dnsCheckStatus: "PENDING" },
        ],
        locations: [{ path: "/", port: 80, serviceStackId: "s1" }],
      },
      away: {
        projectId,
        isEditable: true,
        sslEnabled: true,
        domains: [
          {
            domainName: "away.example.test",
            dnsCheckStatus: "FAILED",
            resolvedIps: ["203.0.113.9"],
          },
        ],
        locations: [{ path: "/", port: 80, serviceStackId: "s1" }],
      },
    }),
  ];
  const place = placeAddressesOf(readsOfState(apply(emptyAccount, inputs)), {
    orgId: ORG,
    projectId,
  });
  const own = place.addresses.filter(({ ownDomain }) => ownDomain);
  expect(
    own
      .map(({ host, state, open }) => ({ host, state, open }))
      .sort((a, b) => a.host.localeCompare(b.host)),
  ).toEqual([
    { host: "away.example.test", state: "pending", open: false },
    { host: "shop.example.test", state: "live", open: true },
    { host: "www.shop.example.test", state: "pending", open: false },
  ]);
  expect(place.domains.map(({ domainName, face }) => ({ domainName, face }))).toEqual([
    { domainName: "away.example.test", face: "elsewhere" },
    { domainName: "shop.example.test", face: "live" },
    { domainName: "www.shop.example.test", face: "setting-up" },
  ]);
  for (const address of own)
    expect(address.open).toBe(
      place.domains.find(({ domainName }) => domainName === address.host)?.face === "live",
    );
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
  services: [],
  delta: null,
  inFlight: false,
  creationsFailed: [],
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
  } satisfies HqAppValue & HqAppDeploysValue;
  return [
    ...liveZerops({
      running: [],
      projects: [
        { id: "prod", publicZone: "fte8c51d7.prg1-zerops.zone", zeropsSubdomainHost: "84d8" },
        { id: "stage", publicZone: "fte8c51d7.prg1-zerops.zone", zeropsSubdomainHost: "7f49" },
        { id: "europe", publicZone: "fte8c51d7.prg1-zerops.zone", zeropsSubdomainHost: "8d0b" },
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
      r1: serving("prod", "prod-kanboard", 4001, "kanboard-84d8-4001.prg1.zerops.app", false),
    }),
    ...navigated(app, {
      createdAt: "2026-12-01T23:28:00Z",
      contents: { empty: false, deletingProjectIds: [] },
      projectIds: ["prod", "stage", "europe"],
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
  } satisfies HqAppValue & HqAppDeploysValue;
  const linesOf = (inputs: ReadonlyArray<AccountInput>, appId: string) =>
    placeAnswers.derive(readsOfState(apply(emptyAccount, inputs)), { orgId: ORG, appId });
  const shop = linesOf(
    navigated(app, {
      createdAt: "2026-12-01T23:28:00Z",
      contents: { empty: false, deletingProjectIds: [] },
      projectIds: ["zerops-prod", "zerops-stage"],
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
      hosts: ["kanboard-84d8-4001.prg1.zerops.app live"],
    },
    {
      environmentId: "stage",
      projectId: "stage",
      hosts: ["kanboard-7f49-4001.prg1.zerops.app pending"],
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
        frontDoor: true,
      },
    ],
    readsProject: false,
  });
  expect(outsideOf("HTTPS://board.example.com/")?.doors[0]?.host).toBe("board.example.com");
  expect(outsideOf(null)?.doors).toEqual([]);
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts |           frontDoor: true, →           ...{},
it("PJ-OUTSIDEDOOR: A production deployed outside Mate is opened at the one address its person gave, marked as where people open it like any place's; breaks: the change card's Open site and the Browser name no address for an application whose production runs elsewhere", () => {
  const outside = placesOf(kanboard({ address: "https://board.example.com" }))?.find(
    ({ environmentId }) => environmentId === "outside",
  );
  expect(
    outside?.doors.filter(({ frontDoor }) => frontDoor === true).map(({ host }) => host),
  ).toEqual(["board.example.com"]);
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
          zeropsSubdomainHost: "96cc",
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

/**
 * Shop as one application: Production `shop-prod` and Stage `shop-stage`, each running the parts
 * listed, every one with one HTTP port and its subdomain on but the `closed` ones; the routings
 * given serve, the rest only pending. `frontDoor` is HQ's word on the application.
 */
const shop = ({
  frontDoor,
  production,
  stage = [],
  closed = [],
  hidden = [],
  serves,
}: {
  readonly frontDoor?: string;
  /** Places HQ holds that the reader is not shown (`hiddenEnvironments`). */
  readonly hidden?: ReadonlyArray<{ readonly id: string; readonly tier: "stage" | "production" }>;
  readonly production: ReadonlyArray<string>;
  readonly stage?: ReadonlyArray<string>;
  readonly closed?: ReadonlyArray<string>;
  readonly serves: Readonly<Record<string, PublicRoutingValue>>;
}): ReadonlyArray<AccountInput> => {
  const app = {
    id: "shop",
    name: "Shop",
    environments: [
      environment("shop-prod", "production", "production", ["release"], 1),
      environment("shop-stage", "stage", "stage", ["main"], 2),
    ],
  } satisfies HqAppValue & HqAppDeploysValue;
  const structure = {
    createdAt: "2026-12-01T23:28:00Z",
    contents: { empty: false, deletingProjectIds: [] },
    projectIds: ["shop-prod", "shop-stage"],
    ...(frontDoor === undefined ? {} : { frontDoor }),
    ...(hidden.length === 0 ? {} : { hiddenEnvironments: hidden }),
  } satisfies HqStructureValue;
  const parts = (projectId: string, names: ReadonlyArray<string>) =>
    names.map((name) => ({
      id: `${projectId}-${name}`,
      projectId,
      name,
      subdomainAccess: !closed.includes(name),
      ports: [{ port: 3000, scheme: "http" }],
      activeAppVersion: { id: `${projectId}-${name}-v1`, source: "GIT" },
    }));
  return [
    ...liveZerops({
      running: [],
      projects: [
        { id: "shop-prod", publicZone: "fte8c51d7.prg1-zerops.zone", zeropsSubdomainHost: "87c" },
        { id: "shop-stage", publicZone: "fte8c51d7.prg1-zerops.zone", zeropsSubdomainHost: "9fd" },
      ],
      services: [...parts("shop-prod", production), ...parts("shop-stage", stage)],
    }),
    ...routings(serves),
    ...navigated(app, structure),
  ];
};
const placeOf = (inputs: ReadonlyArray<AccountInput>, projectId: string) =>
  placeAddressesOf(readsOfState(apply(emptyAccount, inputs)), { orgId: ORG, projectId });

// witness: packages/client-runtime/src/zerops/servedAddresses.ts | place.open.map(({ url }) => url) → place.addresses.map(({ url }) => url)
it("PJ-SERVED: A Mate hears which Production addresses are open even when the switch and routing change in either order.", () => {
  const { project, runtime, routes } = runtimeRead.production;
  const { host, port, url } = routes[0]!;
  const platform = serving(project.id, runtime.id, port, host, false);
  const domain = serving(project.id, runtime.id, port, "shop.example");
  const urls = (service: typeof runtime, listings: ReadonlyArray<AccountInput>) => {
    const known = liveZerops({ projects: [project], services: [service], running: [] });
    return servedUrls(placeOf([...known, ...listings], project.id));
  };
  expect(urls(runtime, [])).toBeUndefined();
  expect(urls(runtime, routings({}))).toEqual([]);
  expect(urls({ ...runtime, subdomainAccess: false }, routings({ platform }))).toEqual([url]);
  const both = routings({ platform, domain });
  const open = ["https://shop.example", url];
  const told = { keys: new Set(open), urls: open };
  expect(urls(runtime, both)).toEqual(open);
  const stopped = urls({ ...runtime, status: "STOPPED" }, both);
  expect(stopped).toEqual([]);
  expect(servedAddressNote("Production", told, stopped!, String)).toBeDefined();
});

// witness: packages/client-runtime/src/data/projections/place/placeWrites.ts | address.serviceId === write.serviceId → address.serviceId !== write.serviceId
it("PJ-CLOSINGSWITCH: While a Zerops address closes, only its own switch reports the pending closure.", () => {
  const key = { orgId: ORG, projectId: "shop-prod" };
  const intent = { ...key, kind: "disable-subdomain-access", serviceId: "shop-prod-api" } as const;
  const inputs = shop({
    production: ["api", "app"],
    serves: {
      api: serving(key.projectId, intent.serviceId, 3000, "api-87c-3000.prg1.zerops.app", false),
    },
  });
  const pending = apply(emptyAccount, [
    ...inputs,
    { kind: "operation-recorded", requestId: "close", intent },
  ]);
  const closing = (state: AccountState) =>
    placeWritesOf(readsOfState(state), key).place.zerops.flatMap((address) =>
      address.closing ? [address.serviceName] : [],
    );
  expect(closing(pending)).toEqual(["api"]);
  expect(closing(apply(pending, [{ kind: "operation-unsent", requestId: "close" }]))).toEqual([]);
});

const marked = (inputs: ReadonlyArray<AccountInput>, projectId: string) =>
  placeOf(inputs, projectId).addresses.map(({ host, frontDoor }) => [host, frontDoor]);

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | Number(right.service === frontDoor) - Number(left.service === frontDoor) || → Number(left.service === frontDoor) - Number(right.service === frontDoor) ||
it("PJ-FRONTDOOR: A place running the application's front door lists the front door's addresses first, its own domain before its zerops.app host, then the other parts' own domains, and marks the front door's own domain alone as where people open it; breaks: Production's Live at and Open site name the API server instead of the shop", () => {
  const inputs = shop({
    frontDoor: "app",
    production: ["api", "app", "worker"],
    serves: {
      r1: serving("shop-prod", "shop-prod-app", 3000, "app-87c-3000.prg1.zerops.app", false),
      r2: serving("shop-prod", "shop-prod-api", 3000, "api-87c-3000.prg1.zerops.app", false),
      r3: serving("shop-prod", "shop-prod-api", 3000, "api.shop.example"),
      r4: serving("shop-prod", "shop-prod-app", 3000, "shop.example"),
    },
  });
  expect(marked(inputs, "shop-prod")).toEqual([
    ["shop.example", true],
    ["app-87c-3000.prg1.zerops.app", undefined],
    ["api.shop.example", undefined],
    ["api-87c-3000.prg1.zerops.app", undefined],
    ["worker-87c-3000.prg1.zerops.app", undefined],
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | left.service.localeCompare(right.service, "en") || → Number(right.service === "web") - Number(left.service === "web") || left.service.localeCompare(right.service, "en") ||
it("PJ-NODOOR: Where the application names no front door, no part's name decides a place's order: own domains first, then by service, and no address of its several parts is marked as where people open it; breaks: a service named web stands as the place's address by its name", () => {
  const inputs = shop({
    production: ["api", "web"],
    serves: {
      r1: serving("shop-prod", "shop-prod-api", 3000, "api-87c-3000.prg1.zerops.app", false),
      r2: serving("shop-prod", "shop-prod-web", 3000, "web-87c-3000.prg1.zerops.app", false),
    },
  });
  expect(marked(inputs, "shop-prod")).toEqual([
    ["api-87c-3000.prg1.zerops.app", undefined],
    ["web-87c-3000.prg1.zerops.app", undefined],
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | const door = addresses.some(({ service }) => service === frontDoor) ? frontDoor : undefined; → const door = frontDoor;
it("PJ-DOORAWAY: A front door a place runs no address of, a part only Stage runs or one renamed or removed, is none there: the place opens at its one part, while Stage, which runs the front door, opens at the front door's; breaks: Production opens nowhere because its front door is a part it does not run", () => {
  const inputs = shop({
    frontDoor: "mail",
    production: ["app"],
    stage: ["app", "mail"],
    serves: {},
  });
  expect(marked(inputs, "shop-prod")).toEqual([["app-87c-3000.prg1.zerops.app", true]]);
  expect(marked(inputs, "shop-stage")).toEqual([
    ["mail-9fd-3000.prg1.zerops.app", true],
    ["app-9fd-3000.prg1.zerops.app", undefined],
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | : parts.length === 1 → : parts.length >= 1
it("PJ-DOORMARK: One address at most is marked as where people open a place: the front door's, open or not yet while another part already answers; its one part's where the application names no front door; none where several parts hold addresses and none is named; breaks: the release's Live step names whichever part opened first, or names nothing for a one-part app", () => {
  const apiServes = {
    r1: serving("shop-prod", "shop-prod-api", 3000, "api-87c-3000.prg1.zerops.app", false),
  };
  const opened = (inputs: ReadonlyArray<AccountInput>) =>
    placeOf(inputs, "shop-prod")
      .addresses.filter(({ frontDoor }) => frontDoor === true)
      .map(({ host, open }) => [host, open]);
  expect(opened(shop({ frontDoor: "app", production: ["api", "app"], serves: apiServes }))).toEqual(
    [["app-87c-3000.prg1.zerops.app", false]],
  );
  expect(opened(shop({ production: ["api"], serves: apiServes }))).toEqual([
    ["api-87c-3000.prg1.zerops.app", true],
  ]);
  expect(opened(shop({ production: ["api", "app"], serves: apiServes }))).toEqual([]);
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | const reached = addresses.filter(({ state }) => state !== "off"); → const reached = addresses;
it("PJ-DOOROFF: An address offered off, its part's switch off and nothing routing to it, is never marked as where people open a place: a front door offered off marks nothing, never another part, and a part offered off does not count beside the one that answers; breaks: the Live step says the shop opens at a host nothing answers at, or a mail catcher makes the one-part shop name no address", () => {
  const appServes = {
    r1: serving("shop-prod", "shop-prod-app", 3000, "app-87c-3000.prg1.zerops.app", false),
  };
  const apiServes = {
    r1: serving("shop-prod", "shop-prod-api", 3000, "api-87c-3000.prg1.zerops.app", false),
  };
  expect(
    marked(
      shop({ frontDoor: "app", production: ["api", "app"], closed: ["app"], serves: apiServes }),
      "shop-prod",
    ),
  ).toEqual([
    ["api-87c-3000.prg1.zerops.app", undefined],
    ["app-87c-3000.prg1.zerops.app", undefined],
  ]);
  expect(
    marked(shop({ production: ["app", "mail"], closed: ["mail"], serves: appServes }), "shop-prod"),
  ).toEqual([
    ["app-87c-3000.prg1.zerops.app", true],
    ["mail-87c-3000.prg1.zerops.app", undefined],
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts |       return { name, gone }; →       return { name, gone: false };
it("PJ-DOORGONE: A front door the application names that no place runs, renamed or removed, is gone where several parts answer, and only elsewhere where another place still runs it; breaks: every row says the front door does not run here, and nobody can pick another", () => {
  const gone = shop({ frontDoor: "shop", production: ["app", "api"], stage: ["app"], serves: {} });
  expect(placeOf(gone, "shop-prod").unmarked).toEqual({
    kind: "gone",
    part: "shop",
    parts: ["api", "app"],
  });
  const elsewhere = shop({
    frontDoor: "shop",
    production: ["app", "api"],
    stage: ["app", "shop"],
    serves: {},
  });
  expect(placeOf(elsewhere, "shop-prod").unmarked).toEqual({ kind: "absent", part: "shop" });
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts |         (structure?.hiddenEnvironments ?? []).length > 0, →         false,
it("PJ-DOORGONEHIDDEN: A front door no place the reader is shown runs is never gone while HQ holds a place hidden from them: it may run there, and the places shown say only that it runs elsewhere; breaks: a reader who cannot see Production is told the shop's front door runs in no place and offered to have a Mate pick another for everyone", () => {
  const inputs = shop({
    frontDoor: "shop",
    production: ["api", "admin"],
    hidden: [{ id: "shop-live", tier: "production" }],
    serves: {},
  });
  expect(placeOf(inputs, "shop-prod").unmarked).toEqual({ kind: "absent", part: "shop" });
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts |     (services) => services !== undefined && !services.some((service) => service.name === name), →     (services) => !(services ?? []).some((service) => service.name === name),
it("PJ-DOORGONEUNREAD: A front door is gone only once every place's services are read and none runs it: a place still unread, or one outside Zerops, may run it; breaks: while Production's services are on their way, every row says the front door runs in no place and offers to pick another", () => {
  const app = [{ name: "app" }, { name: "api" }];
  expect(frontDoorGone("shop", [app, app], false)).toBe(true);
  expect(frontDoorGone("shop", [app, undefined], false)).toBe(false);
  expect(frontDoorGone("shop", [app, [{ name: "shop" }]], false)).toBe(false);
  expect(frontDoorGone("shop", [app], true)).toBe(false);
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts |       : !door.open && door.state === "pending"; →       : !door.open && door.state === "off";
it("PJ-OPENING: Where people open a place is on its way from its first deploy settling until its routing serves, and no longer once it does or where nothing brings one; breaks: Put live says it is live with no address to open, or waits for good for an app that has none", () => {
  const at = (
    service: {
      readonly status: "ACTIVE" | "UPGRADING";
      readonly subdomainAccess?: boolean;
      readonly port?: number;
    },
    routed: Readonly<Record<string, PublicRoutingValue>> = {},
  ) =>
    placeAddressesOf(
      readsOfState(
        apply(emptyAccount, [
          ...liveZerops({
            running: [],
            projects: [{ id: "p1", publicZone: ZONE, zeropsSubdomainHost: "7f49" }],
            services: [
              {
                id: "s1",
                projectId: "p1",
                name: "app",
                status: service.status,
                subdomainAccess: service.subdomainAccess ?? false,
                serviceStackTypeInfo: { serviceStackTypeCategory: "USER" },
                ports: service.port === undefined ? [] : [{ port: service.port, scheme: "http" }],
              },
            ],
          }),
          ...routings(routed),
        ]),
      ),
      { orgId: ORG, projectId: "p1" },
    ).opening;
  const host = "app-7f49-3000.prg1.zerops.app";
  const on = { status: "ACTIVE", subdomainAccess: true, port: 3000 } as const;
  expect(at({ status: "UPGRADING" })).toBe(true);
  expect(at(on)).toBe(true);
  expect(at(on, { r1: serving("p1", "s1", 3000, host, false) })).toBeUndefined();
  // A worker answers at no address, and one switched off is nobody's to wait for.
  expect(at({ status: "ACTIVE" })).toBeUndefined();
  expect(at({ status: "ACTIVE", port: 3000 })).toBeUndefined();
});
