import { expect, it } from "vite-plus/test";

import type { ZeropsTopologyService } from "../../zerops/topology.ts";
import { detailScopeOf } from "../demand.ts";
import { emptyAccount } from "../model.ts";
import { readsOfState } from "../store.ts";
import { projectSpendScope } from "../families/projectSpend.ts";
import { usageScope } from "../families/usage.ts";
import { usageHistoryScope } from "../families/usageHistory.ts";
import type { ProjectTopologySnapshot } from "./inventoryTopology.ts";
import { mateServices, placeServices, placeSpend } from "./place/index.ts";
import { mateServicesOf, placeResourcesOf } from "./place/placeServices.ts";

const service = (serviceId: string, hostname: string): ZeropsTopologyService => ({
  serviceId,
  hostname,
  type: "nodejs@22",
  status: "ACTIVE",
  group: "runtimes",
  transient: false,
  routes: [],
  ports: [],
});
const topology = (
  services: ReadonlyArray<ZeropsTopologyService>,
  usageRead: boolean,
  error?: string,
): ProjectTopologySnapshot => ({
  view: { project: { id: "zerops-prod", name: "shop-prod" }, services, warnings: [], usageRead },
  liveness: "live",
  lastReadAt: undefined,
  error,
});
const UNREAD: ProjectTopologySnapshot = {
  view: undefined,
  liveness: undefined,
  lastReadAt: undefined,
  error: undefined,
};
const running = (containers: number) => ({
  containers,
  cores: { used: 0.1, limit: 1 },
  memoryGb: { used: 0.2, limit: 0.5 },
  diskGb: { used: 0.1, limit: 1 },
});

// witness: packages/client-runtime/src/data/projections/place/placeServices.ts | used: a.used + b.used, → used: b.used,
it("PJ267: A place's resources list each service it meters with its use, and the place's total sums them all; a service with no container has no meter; breaks: a place card drops a service or the Overview shows one service's use as the place's", () => {
  const api = {
    ...service("svc-api", "api"),
    usage: {
      containers: 2,
      cores: { used: 0.05, limit: 0.1 },
      memoryGb: { used: 1.25, limit: 4 },
      diskGb: { used: 3, limit: 10 },
    },
  };
  const db = {
    ...service("svc-db", "db"),
    group: "data" as const,
    usage: {
      containers: 1,
      cores: { used: 0.1, limit: 0.2 },
      memoryGb: { used: 0.1, limit: 0.125 },
      diskGb: { used: 7, limit: 20 },
    },
  };
  const bucket = { ...service("svc-files", "files"), group: "infrastructure" as const };
  const resources = placeResourcesOf(topology([api, db, bucket], true));
  expect(resources?.kind).toBe("known");
  if (resources?.kind !== "known") return;
  expect(resources.services.map(({ hostname, usage }) => [hostname, usage])).toEqual([
    ["api", api.usage],
    ["db", db.usage],
  ]);
  const { containers, cores, memoryGb, diskGb } = resources.total;
  expect(containers).toBe(3);
  expect([cores, memoryGb, diskGb].flatMap(({ used, limit }) => [used, limit])).toEqual(
    [0.15, 0.3, 1.35, 4.125, 10, 30].map((figure) => expect.closeTo(figure, 9)),
  );
});

// witness: packages/client-runtime/src/zerops/serviceMap.ts |   serviceStands(status) === "stopped"; →   serviceStands(status) === "stopping";
it("PJ-STOPPEDSCALES: A stopped service in a place's resources is stopped and runs no containers, where a running one says its containers; breaks: production's services list a stopped service as running one container", () => {
  const scaling = { containers: { min: 1, max: 1 } };
  const stopped = {
    ...service("svc-press", "press"),
    status: "STOPPED" as const,
    scaling,
    usage: running(1),
  };
  const api = { ...service("svc-api", "api"), scaling, usage: running(1) };
  const resources = placeResourcesOf(topology([stopped, api], true));
  expect(
    resources?.kind === "known" ? resources.services.map((row) => [row.stopped, row.scaling]) : [],
  ).toEqual([
    [true, undefined],
    [false, "1 container"],
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/placeServices.ts | if (snapshot.error !== undefined) return undefined; → if (snapshot.error === undefined) return undefined;
it("PJ268: A place's resources hold their room while they are read and stand absent, not as zeros, where the project is not read or its resources could not be read; breaks: a place the reader cannot read shows zero use", () => {
  const services = [service("svc-api", "api")];
  expect(placeResourcesOf(topology(services, false))).toMatchObject({
    kind: "waiting",
    services: [{ serviceId: "svc-api", hostname: "api" }],
  });
  expect(placeResourcesOf(topology(services, false, "Zerops refused the stats."))).toBeUndefined();
  expect(placeResourcesOf(topology(services, true))).toBeUndefined();
  expect(placeResourcesOf(UNREAD)).toBeUndefined();
});

const theosProject = (usageRead: boolean, extra: Partial<ProjectTopologySnapshot> = {}) =>
  ({
    ...topology(
      [
        { ...service("svc-db", "db"), type: "postgresql@16", group: "data" },
        {
          ...service("svc-stage", "appstage"),
          scaling: { containers: { min: 1, max: 10 } },
          usage: running(1),
        },
        {
          ...service("svc-zcp", "zcp"),
          type: "zcp@1",
          group: "infrastructure",
          usage: running(1),
        },
        {
          ...service("svc-pool", "apppool"),
          type: "swarm@1",
          group: "infrastructure",
          scaling: { containers: { min: 0, max: 3 } },
          usage: running(3),
        },
        { ...service("svc-api", "api"), scaling: { containers: { min: 1, max: 1 } } },
      ],
      usageRead,
    ),
    ...extra,
  }) satisfies ProjectTopologySnapshot;

// witness: packages/client-runtime/src/data/projections/place/placeServices.ts | return [...listed].sort((left, right) => left.rank - right.rank).map(({ service }) => service); → return listed.map(({ service }) => service);
it("PJ269: A Mate's block in Dev lists its own project's services in the application's order, its computer, its Draft pools, its Previews, then the rest, its parts named Mate computer, Draft pool and Preview, told apart by their part where it has several, the rest by hostname, each with how it scales; breaks: the Preview stands above the Mate computer, or two Previews read alike", () => {
  const listed = mateServicesOf(theosProject(true));
  expect(listed?.map(({ name, scaling }) => [name, scaling])).toEqual([
    ["Mate computer", "1 container"],
    ["Draft pool", "3 containers · up to 3"],
    ["Preview", "1 container · up to 10"],
    ["db", undefined],
    ["api", "1 container"],
  ]);
  const twoParts = mateServicesOf(
    topology(
      [
        { ...service("svc-zcp", "zcp"), type: "zcp@1", group: "infrastructure" },
        { ...service("svc-webpool", "webpool"), type: "swarm@1", group: "infrastructure" },
        { ...service("svc-apipool", "apipool"), type: "swarm@1", group: "infrastructure" },
        service("svc-webstage", "webstage"),
        service("svc-apistage", "apistage"),
      ],
      true,
    ),
  );
  expect(twoParts?.map(({ name }) => name)).toEqual([
    "Mate computer",
    "Draft pool · web",
    "Draft pool · api",
    "Preview · web",
    "Preview · api",
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/placeServices.ts | resources?.kind === "waiting" → resources?.kind !== "known"
it("PJ270: A service of a Mate's project whose use was not read shows no meters, never zeros; breaks: a Mate whose project's stats were refused shows empty meters for every service", () => {
  const refused = mateServicesOf(theosProject(false, { error: "Zerops refused the stats." }));
  expect(refused?.map(({ usage }) => usage)).toEqual([
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
  const read = mateServicesOf(theosProject(true));
  expect(
    read?.map(({ hostname, usage }) => [
      hostname,
      typeof usage === "object" ? usage.containers : usage,
    ]),
  ).toEqual([
    ["zcp", 1],
    ["apppool", 3],
    ["appstage", 1],
    ["db", undefined],
    ["api", undefined],
  ]);
  expect(mateServicesOf(theosProject(false))?.[0]?.usage).toBe("waiting");
});

// witness: packages/client-runtime/src/data/projections/place/placeServices.ts | if (view === undefined || snapshot.servicesFailure !== undefined) return undefined; → if (view === undefined) return undefined;
it("PJ271: A Mate whose project cannot be read lists no services in Dev; breaks: a refused project still lists the services held from an earlier read", () => {
  expect(mateServicesOf(UNREAD)).toBeUndefined();
  expect(
    mateServicesOf(
      theosProject(true, {
        error: "Zerops refused the services list.",
        servicesFailure: "Zerops refused the services list.",
      }),
    ),
  ).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/place/placeServices.ts | ? [2, partOf(PLACE_WORDS.preview, previews, pairName(dev)), serviceMark(service)] → ? [2, partOf(PLACE_WORDS.preview, previews, pairName(dev)), "runtime"]
it("PJ272: A service of a Mate's project draws the same mark in Dev as the same kind of service in a band, and the Mate's computer and Draft pools draw what they are; breaks: a static Preview draws a server in Dev while a band draws a static service as a globe", () => {
  const snapshot = topology(
    [
      { ...service("svc-zcp", "zcp"), type: "zcp@1", group: "infrastructure", usage: running(1) },
      {
        ...service("svc-pool", "webpool"),
        type: "swarm@1",
        group: "infrastructure",
        usage: running(1),
      },
      { ...service("svc-stage", "webstage"), type: "alpine/static@1.0", usage: running(1) },
      { ...service("svc-db", "db"), type: "postgresql@16", group: "data", usage: running(1) },
    ],
    true,
  );
  expect(mateServicesOf(snapshot)?.map(({ name, mark }) => [name, mark])).toEqual([
    ["Mate computer", "computer"],
    ["Draft pool", "pool"],
    ["Preview", "static"],
    ["db", "data"],
  ]);
  const band = placeResourcesOf(snapshot)?.services ?? [];
  expect(
    band
      .filter(({ serviceId }) => serviceId === "svc-stage" || serviceId === "svc-db")
      .map(({ mark }) => mark),
  ).toEqual(["static", "data"]);
});

// witness: packages/client-runtime/src/zerops/serviceMap.ts | if (service.mode === "HA" && → if (service.mode === "NON_HA" &&
it("PJ273: A managed HA service reads its scaling as HA with its containers, in Dev and in a band alike; breaks: an HA database reads as a plain container count, as if one container failing took it down", () => {
  const snapshot = topology(
    [
      {
        ...service("svc-db", "db"),
        type: "postgresql@16",
        group: "data",
        mode: "HA",
        usage: running(3),
      },
    ],
    true,
  );
  expect(mateServicesOf(snapshot)?.map(({ scaling }) => scaling)).toEqual(["HA · 3"]);
  const resources = placeResourcesOf(snapshot);
  expect(
    resources?.kind === "known" ? resources.services.map(({ scaling }) => scaling) : [],
  ).toEqual(["HA · 3"]);
});

// witness: packages/client-runtime/src/data/projections/place/index.ts | [{ family: "usage", ownerId: usageOwnerOf(orgId, projectId) }]; → [{ family: "usage", ownerId: projectId }];
it("PJ283: A place's services and its spend hold, while drawn, the very reads their answers come from: its project's current use and its last day's, a Mate's services the same, and billing's read of the place; breaks: a place's meters or its service costs read as waiting for as long as it is shown", () => {
  const scopesOf = (demands: ReadonlyArray<Parameters<typeof detailScopeOf>[1]> | undefined) =>
    (demands ?? []).map((demand) => detailScopeOf("acme", demand));
  const key = { orgId: "acme", projectId: "zerops-prod", viewer: undefined };
  const reads = readsOfState(emptyAccount);
  expect({
    services: scopesOf(placeServices.demand?.(reads, key)),
    dev: scopesOf(mateServices.demand?.(reads, key)),
    spend: scopesOf(placeSpend.demand?.(reads, key)),
  }).toEqual({
    services: [
      usageScope("acme", "acme/zerops-prod"),
      usageHistoryScope("acme", "acme/zerops-prod"),
    ],
    dev: [usageScope("acme", "acme/zerops-prod"), usageHistoryScope("acme", "acme/zerops-prod")],
    spend: [projectSpendScope("acme", "zerops-prod")],
  });
});
